import { createHash, randomBytes } from "crypto";
import { Op } from "sequelize";

import { getFrontendUrl, getPublicUrl } from "../../helpers/PublicUrl";
import McpOAuthClient from "../../models/McpOAuthClient";
import McpOAuthCode from "../../models/McpOAuthCode";
import McpOAuthGrant from "../../models/McpOAuthGrant";
import McpOAuthToken from "../../models/McpOAuthToken";
import User from "../../models/User";
import { logger } from "../../utils/logger";

// "Conectar um assistente de IA" com a própria conta: o servidor de autorização OAuth 2.1 do servidor MCP, como pede a especificação de
// autorização do MCP (2025-06-18): metadados do recurso (RFC 9728) e do servidor (RFC 8414), registro dinâmico de clientes públicos
// (RFC 7591), código de autorização com PKCE S256 obrigatório, tokens presos ao endereço do MCP (RFC 8707) e refresh token trocado a cada
// uso, com detecção de reuso. Códigos e tokens são guardados só como SHA-256; nenhum token vai para o registro (log).

export const OAUTH_SCOPES: Record<string, string> = {
  "mcp:read": "Consultar leads, funil, tarefas, conversas (com dados pessoais escondidos), metas e indicadores que o seu perfil já vê",
  "mcp:write": "Agir em seu nome: mover etapa, criar e concluir tarefas, anotar, etiquetar, transferir conversa e criar rascunhos"
};
export const DEFAULT_SCOPES = ["mcp:read", "mcp:write"];

export const ACCESS_PREFIX = "mcp_at_";
const REFRESH_PREFIX = "mcp_rt_";
const CODE_PREFIX = "mcp_ac_";
export const ACCESS_TTL_S = 3600;
const REFRESH_TTL_MS = 30 * 86400000;
const CODE_TTL_MS = 10 * 60000;
// a connection lasts at most this long from the "Permitir", however often its refresh token is renewed (then the person connects again)
export const GRANT_MAX_MS = 90 * 86400000;
// the registration is open (the spec asks it): a limit per network in the route (routes/oauthRoutes), never a cap for everyone that an
// attacker could use up; a client that made no connection in 24 hours is removed at the next registration, so the table does not fill
const IDLE_CLIENT_MS = 86400000;
const MAX_REDIRECTS = 5;

export const sha256 = (v: string): string => createHash("sha256").update(String(v)).digest("hex");
const secret = (prefix: string): string => `${prefix}${randomBytes(32).toString("base64url")}`;

export class OAuthError extends Error {
  constructor(public error: string, public description: string, public status = 400) {
    super(error);
  }
}

// ------------------------------------------------------------------ addresses and metadata
export const issuer = (): string => getPublicUrl();
export const mcpResource = (): string => `${getPublicUrl()}/api/v1/mcp`;
export const resourceMetadataUrl = (): string => `${getPublicUrl()}/.well-known/oauth-protected-resource/api/v1/mcp`;
export const consentUrl = (): string => `${getFrontendUrl()}/conectar-assistente`;
const sameResource = (a: string, b: string): boolean => String(a || "").replace(/\/+$/, "") === String(b || "").replace(/\/+$/, "");

export const protectedResourceMetadata = () => ({
  resource: mcpResource(),
  authorization_servers: [issuer()],
  scopes_supported: Object.keys(OAUTH_SCOPES),
  bearer_methods_supported: ["header"],
  resource_name: "Ingressa CRM"
});

export const authorizationServerMetadata = () => ({
  issuer: issuer(),
  authorization_endpoint: `${issuer()}/oauth/authorize`,
  token_endpoint: `${issuer()}/oauth/token`,
  registration_endpoint: `${issuer()}/oauth/register`,
  revocation_endpoint: `${issuer()}/oauth/revoke`,
  response_types_supported: ["code"],
  response_modes_supported: ["query"],
  grant_types_supported: ["authorization_code", "refresh_token"],
  code_challenge_methods_supported: ["S256"],
  token_endpoint_auth_methods_supported: ["none"],
  revocation_endpoint_auth_methods_supported: ["none"],
  scopes_supported: Object.keys(OAUTH_SCOPES),
  authorization_response_iss_parameter_supported: true
});

// ------------------------------------------------------------------ the address the person goes back to
// https anywhere, or http only on this computer (loopback: the assistants of the terminal open a local port). No fragment, no user:password.
export const validRedirectUri = (raw: any): boolean => {
  if (typeof raw !== "string" || !raw || raw.length > 500) return false;
  let u: URL;
  try { u = new URL(raw); } catch (_) { return false; }
  if (u.hash || u.username || u.password) return false;
  if (u.protocol === "https:") return !!u.hostname;
  if (u.protocol === "http:") return ["localhost", "127.0.0.1", "[::1]"].includes(u.hostname);
  return false;
};
export const hostOf = (uri: string): string => { try { return new URL(uri).host; } catch (_) { return ""; } };

const scopesFrom = (raw: any): string[] | null => {
  if (raw === undefined || raw === null || raw === "") return DEFAULT_SCOPES.slice();
  const asked = [...new Set(String(raw).split(/\s+/).filter(Boolean))];
  if (!asked.length || asked.some(s => !OAUTH_SCOPES[s])) return null;
  // writing implies reading (an assistant that acts must see what it acts on)
  return asked.includes("mcp:write") && !asked.includes("mcp:read") ? ["mcp:read", ...asked] : asked;
};
export const scopeLabels = (scopes: string[]) => scopes.map(key => ({ key, label: OAUTH_SCOPES[key] || key }));

// the clients registered more than 24 hours ago that never made a connection (a revoked one still counts: its record stays)
const removeIdleClients = async (): Promise<void> => {
  const old = await McpOAuthClient.findAll({ where: { createdAt: { [Op.lt]: new Date(Date.now() - IDLE_CLIENT_MS) } } as any, attributes: ["id"], limit: 500 });
  if (!old.length) return;
  const ids = old.map(c => c.id);
  const used = new Set((await McpOAuthGrant.findAll({ where: { clientId: { [Op.in]: ids } } as any, attributes: ["clientId"] })).map(g => g.clientId));
  const idle = ids.filter(id => !used.has(id));
  if (idle.length) await McpOAuthClient.destroy({ where: { id: { [Op.in]: idle } } as any });
};

// ------------------------------------------------------------------ RFC 7591: dynamic registration (public clients only)
export const registerClient = async (body: any) => {
  const b = body && typeof body === "object" ? body : {};
  const uris: any[] = Array.isArray(b.redirect_uris) ? b.redirect_uris : [];
  if (!uris.length || uris.length > MAX_REDIRECTS || !uris.every(validRedirectUri)) {
    throw new OAuthError("invalid_redirect_uri", "Use de 1 a 5 endereços https (ou http só em localhost/127.0.0.1), sem fragmento.");
  }
  const method = b.token_endpoint_auth_method === undefined ? "none" : String(b.token_endpoint_auth_method);
  if (method !== "none") throw new OAuthError("invalid_client_metadata", "Só clientes públicos (token_endpoint_auth_method none, com PKCE).");
  const grants: string[] = Array.isArray(b.grant_types) ? b.grant_types.map(String) : ["authorization_code", "refresh_token"];
  if (!grants.includes("authorization_code") || grants.some(g => !["authorization_code", "refresh_token"].includes(g))) {
    throw new OAuthError("invalid_client_metadata", "grant_types aceitos: authorization_code e refresh_token.");
  }
  const responses: string[] = Array.isArray(b.response_types) ? b.response_types.map(String) : ["code"];
  if (responses.some(r => r !== "code")) throw new OAuthError("invalid_client_metadata", "response_types aceito: code.");
  if (b.scope !== undefined && !scopesFrom(b.scope)) throw new OAuthError("invalid_client_metadata", "Escopos aceitos: mcp:read e mcp:write.");
  await removeIdleClients().catch(() => undefined);
  // the name is what the client says it is: shown on the consent page as given, with the address it goes back to beside it
  const name = String(b.client_name || "").replace(/[\u0000-\u001f\u007f<>]/g, "").replace(/\s+/g, " ").trim().slice(0, 100) || "Assistente sem nome";
  const client = await McpOAuthClient.create({ clientId: `mcp_${randomBytes(16).toString("hex")}`, name, redirectUris: uris } as any);
  return {
    client_id: client.clientId,
    client_id_issued_at: Math.floor(new Date(client.createdAt).getTime() / 1000),
    client_name: client.name,
    redirect_uris: client.redirectUris,
    grant_types: ["authorization_code", "refresh_token"],
    response_types: ["code"],
    token_endpoint_auth_method: "none",
    scope: DEFAULT_SCOPES.join(" ")
  };
};

// ------------------------------------------------------------------ the request of authorization
export interface AuthorizeRequest { client: McpOAuthClient; redirectUri: string; state: string; codeChallenge: string; scopes: string[]; resource: string }

// Two kinds of problem. A client or an address that is not exactly a registered one: the person is NEVER sent there (open redirect);
// `redirectable` false. Any other problem: the person may go back to the client with ?error= (redirectable true).
export class AuthorizeError extends OAuthError {
  constructor(error: string, description: string, public redirectable: boolean, public redirectUri = "", public state = "") {
    super(error, description, 400);
  }
}

export const checkAuthorize = async (q: any): Promise<AuthorizeRequest> => {
  const p = q && typeof q === "object" ? q : {};
  const str = (k: string): string => (typeof p[k] === "string" ? p[k] : "");
  const client = str("client_id") ? await McpOAuthClient.findOne({ where: { clientId: str("client_id") } }) : null;
  if (!client) throw new AuthorizeError("invalid_client", "Assistente não registrado.", false);
  const uris = client.redirectUris || [];
  // exact match with a registered address (the only one, when it is the only one and the client did not say)
  const redirectUri = str("redirect_uri") || (uris.length === 1 ? uris[0] : "");
  if (!redirectUri || !uris.includes(redirectUri)) throw new AuthorizeError("invalid_request", "Endereço de volta diferente do registrado.", false);
  const state = str("state");
  const fail = (error: string, description: string) => new AuthorizeError(error, description, true, redirectUri, state);
  if (str("response_type") !== "code") throw fail("unsupported_response_type", "Use response_type=code.");
  if (!state || state.length > 500) throw fail("invalid_request", "Falta o state.");
  if (str("code_challenge_method") !== "S256") throw fail("invalid_request", "PKCE obrigatório com code_challenge_method=S256.");
  const codeChallenge = str("code_challenge");
  if (!/^[A-Za-z0-9_-]{43}$/.test(codeChallenge)) throw fail("invalid_request", "code_challenge inválido.");
  const scopes = scopesFrom(p.scope);
  if (!scopes) throw fail("invalid_scope", "Escopos aceitos: mcp:read e mcp:write.");
  const resource = str("resource") || mcpResource();
  if (!sameResource(resource, mcpResource())) throw fail("invalid_target", "Este servidor só autoriza o próprio MCP.");
  return { client, redirectUri, state, codeChallenge, scopes, resource: mcpResource() };
};

export const redirectWith = (redirectUri: string, params: Record<string, string>): string => {
  const u = new URL(redirectUri);
  Object.entries(params).forEach(([k, v]) => { if (v) u.searchParams.set(k, v); });
  return u.toString();
};

// "Permitir": the code of one use, tied to the client, the address, the PKCE challenge and the person
export const approve = async (req: AuthorizeRequest, userId: number): Promise<string> => {
  const code = secret(CODE_PREFIX);
  await McpOAuthCode.destroy({ where: { expiresAt: { [Op.lt]: new Date(Date.now() - 86400000) } } as any }).catch(() => undefined);
  await McpOAuthCode.create({
    codeHash: sha256(code), clientId: req.client.id, userId, redirectUri: req.redirectUri, codeChallenge: req.codeChallenge,
    scopes: req.scopes.join(" "), resource: req.resource, expiresAt: new Date(Date.now() + CODE_TTL_MS)
  } as any);
  return redirectWith(req.redirectUri, { code, state: req.state, iss: issuer() });
};
export const deny = (req: AuthorizeRequest): string => redirectWith(req.redirectUri, { error: "access_denied", state: req.state, iss: issuer() });

// ------------------------------------------------------------------ tokens
const issueTokens = async (grant: McpOAuthGrant) => {
  const access = secret(ACCESS_PREFIX);
  const refresh = secret(REFRESH_PREFIX);
  const now = Date.now();
  await McpOAuthToken.destroy({ where: { grantId: grant.id, expiresAt: { [Op.lt]: new Date(now - 86400000) } } as any }).catch(() => undefined);
  await McpOAuthToken.bulkCreate([
    { grantId: grant.id, kind: "access", tokenHash: sha256(access), expiresAt: new Date(now + ACCESS_TTL_S * 1000) },
    { grantId: grant.id, kind: "refresh", tokenHash: sha256(refresh), expiresAt: new Date(now + REFRESH_TTL_MS) }
  ] as any);
  return { access_token: access, token_type: "Bearer", expires_in: ACCESS_TTL_S, refresh_token: refresh, scope: grant.scopes };
};

export const revokeGrant = async (grant: McpOAuthGrant, reason: string, by: number | null): Promise<void> => {
  if (!grant.revokedAt) {
    grant.set({ revokedAt: new Date(), revokedReason: reason, revokedBy: by } as any);
    await grant.save();
  }
  await McpOAuthToken.destroy({ where: { grantId: grant.id } });
  // the audit: who connected or disconnected what (ids only)
  logger.info(`MCP OAuth: conexão #${grant.id} desconectada (${reason}; usuário #${grant.userId}; por #${by ?? "sistema"})`);
};

const clientOf = async (clientId: any): Promise<McpOAuthClient> => {
  const client = typeof clientId === "string" && clientId ? await McpOAuthClient.findOne({ where: { clientId } }) : null;
  if (!client) throw new OAuthError("invalid_client", "Assistente não registrado.", 401);
  return client;
};
const badGrant = () => new OAuthError("invalid_grant", "Código ou token inválido, vencido ou já usado.");

export const exchangeCode = async (b: any) => {
  const client = await clientOf(b.client_id);
  const code = typeof b.code === "string" ? b.code : "";
  const verifier = typeof b.code_verifier === "string" ? b.code_verifier : "";
  if (!code) throw new OAuthError("invalid_request", "Falta o code.");
  if (!/^[A-Za-z0-9._~-]{43,128}$/.test(verifier)) throw new OAuthError("invalid_request", "PKCE obrigatório: code_verifier ausente ou inválido.");
  const row = await McpOAuthCode.findOne({ where: { codeHash: sha256(code) } });
  if (!row || row.clientId !== client.id) throw badGrant();
  if (row.usedAt) {
    // a code used twice: the connection it made is taken down (someone else may have it)
    const grant = row.grantId ? await McpOAuthGrant.findByPk(row.grantId) : null;
    if (grant) await revokeGrant(grant, "reuso", null);
    throw badGrant();
  }
  if (new Date(row.expiresAt).getTime() <= Date.now()) throw badGrant();
  if (typeof b.redirect_uri !== "string" || b.redirect_uri !== row.redirectUri) throw badGrant();
  if (b.resource !== undefined && !sameResource(String(b.resource), row.resource)) throw new OAuthError("invalid_target", "Recurso diferente do autorizado.");
  if (createHash("sha256").update(verifier).digest("base64url") !== row.codeChallenge) throw badGrant();
  // one use, also for two calls at the same time: only the one that marks it goes on
  const [marked] = await McpOAuthCode.update({ usedAt: new Date() } as any, { where: { id: row.id, usedAt: null } as any });
  if (!marked) throw badGrant();
  const user = await User.findByPk(row.userId, { attributes: ["id"] });
  if (!user) throw badGrant();
  const grant = await McpOAuthGrant.create({ clientId: client.id, userId: row.userId, scopes: row.scopes, resource: row.resource } as any);
  await McpOAuthCode.update({ grantId: grant.id } as any, { where: { id: row.id } });
  logger.info(`MCP OAuth: conexão #${grant.id} criada (usuário #${grant.userId}; cliente #${client.id})`);
  return issueTokens(grant);
};

export const refresh = async (b: any) => {
  const client = await clientOf(b.client_id);
  const raw = typeof b.refresh_token === "string" ? b.refresh_token : "";
  if (!raw) throw new OAuthError("invalid_request", "Falta o refresh_token.");
  const row = await McpOAuthToken.findOne({ where: { tokenHash: sha256(raw), kind: "refresh" } });
  const grant = row ? await McpOAuthGrant.findByPk(row.grantId) : null;
  if (!row || !grant || grant.revokedAt || grant.clientId !== client.id) throw badGrant();
  // the absolute deadline of the connection: no renewal after 90 days
  if (Date.now() - new Date(grant.createdAt).getTime() > GRANT_MAX_MS) {
    await revokeGrant(grant, "prazo", null);
    throw badGrant();
  }
  if (row.usedAt) {
    // reuse of a rotated refresh token: someone else has a copy. The whole connection falls (the person connects again).
    await revokeGrant(grant, "reuso", null);
    throw badGrant();
  }
  if (new Date(row.expiresAt).getTime() <= Date.now()) throw badGrant();
  if (b.resource !== undefined && !sameResource(String(b.resource), grant.resource)) throw new OAuthError("invalid_target", "Recurso diferente do autorizado.");
  const [marked] = await McpOAuthToken.update({ usedAt: new Date() } as any, { where: { id: row.id, usedAt: null } as any });
  if (!marked) {
    await revokeGrant(grant, "reuso", null);
    throw badGrant();
  }
  if (!(await User.findByPk(grant.userId, { attributes: ["id"] }))) throw badGrant();
  // the old access tokens of the connection end with the rotation
  await McpOAuthToken.destroy({ where: { grantId: grant.id, kind: "access" } });
  return issueTokens(grant);
};

// RFC 7009: always 200; a refresh token takes the whole connection, an access token only itself
export const revokeToken = async (raw: any): Promise<void> => {
  if (typeof raw !== "string" || !raw) return;
  const row = await McpOAuthToken.findOne({ where: { tokenHash: sha256(raw) } });
  if (!row) return;
  if (row.kind === "refresh") {
    const grant = await McpOAuthGrant.findByPk(row.grantId);
    if (grant) await revokeGrant(grant, "assistente", null);
  } else await row.destroy();
};

// ------------------------------------------------------------------ the MCP endpoint: who is this access token
export interface OAuthCaller { grant: McpOAuthGrant; user: User; scopes: string[] }
const USE_EVERY_MS = 60000;

export const authenticateAccess = async (raw: string): Promise<OAuthCaller | null> => {
  if (!raw.startsWith(ACCESS_PREFIX)) return null;
  const row = await McpOAuthToken.findOne({ where: { tokenHash: sha256(raw), kind: "access" } });
  if (!row || new Date(row.expiresAt).getTime() <= Date.now()) return null;
  const grant = await McpOAuthGrant.findByPk(row.grantId);
  if (!grant || grant.revokedAt || !sameResource(grant.resource, mcpResource())) return null;
  // the person as they are NOW (a changed role counts at once; a removed user stops here)
  const user = await User.findByPk(grant.userId, { attributes: ["id", "profile", "role", "coordArea"] });
  if (!user) return null;
  if (!grant.lastUsedAt || Date.now() - new Date(grant.lastUsedAt).getTime() > USE_EVERY_MS) {
    McpOAuthGrant.update({ lastUsedAt: new Date() } as any, { where: { id: grant.id } }).catch(() => undefined);
  }
  return { grant, user, scopes: String(grant.scopes || "").split(/\s+/).filter(Boolean) };
};

// ------------------------------------------------------------------ "Assistentes conectados"
export const listConnections = async (userId: number | null) => {
  const rows = await McpOAuthGrant.findAll({
    where: { revokedAt: null, ...(userId ? { userId } : {}) } as any,
    include: [
      { model: McpOAuthClient, as: "client", attributes: ["id", "name", "redirectUris"] },
      { model: User, as: "user", attributes: ["id", "name"] }
    ],
    order: [["createdAt", "DESC"]],
    limit: 500
  });
  return rows.map(g => ({
    id: g.id,
    assistente: g.client ? g.client.name : "Assistente",
    endereco: g.client && g.client.redirectUris && g.client.redirectUris[0] ? hostOf(g.client.redirectUris[0]) : "",
    usuarioId: g.userId,
    usuario: g.user ? g.user.name : null,
    permissoes: String(g.scopes || "").split(/\s+/).filter(Boolean),
    conectadoEm: g.createdAt,
    ultimoUso: g.lastUsedAt || null
  }));
};

// the person disconnects their own; the administration any
export const revokeConnection = async (id: number, actor: { id: number; isAdmin: boolean }): Promise<boolean> => {
  const grant = await McpOAuthGrant.findByPk(id);
  if (!grant || grant.revokedAt || (!actor.isAdmin && grant.userId !== actor.id)) return false;
  await revokeGrant(grant, grant.userId === actor.id ? "pessoa" : "gestao", actor.id);
  return true;
};

// a changed password (or e-mail) ends the connections of the person, as it ends the sessions, and the codes not exchanged yet
export const revokeAllOf = async (userId: number, reason: string): Promise<void> => {
  await McpOAuthCode.update({ usedAt: new Date() } as any, { where: { userId, usedAt: null } as any });
  const grants = await McpOAuthGrant.findAll({ where: { userId, revokedAt: null } as any });
  for (const g of grants) await revokeGrant(g, reason, userId); // eslint-disable-line no-await-in-loop
};
