import "express-async-errors";
import express from "express";
import request from "supertest";
import { createHash, randomBytes } from "crypto";
import { beforeEach, describe, expect, it, vi } from "vitest";

// "Conectar um assistente de IA" com a própria conta: o OAuth 2.1 do MCP (docs/API-V1.md). O banco é um mapa em memória: as regras que
// rodam (PKCE, endereço exato, código de um uso, troca do refresh com detecção de reuso, recurso) são as reais.
const db = vi.hoisted(() => ({ tables: {} as Record<string, any[]>, seq: 1, users: {} as Record<number, any> }));

vi.mock("../../src/database", () => ({ default: { getDialect: () => "postgres", query: async () => [] } }));
vi.mock("../../src/helpers/AppSettings", async orig => ({ ...(await orig<any>()), getSetting: vi.fn(async (_k: string, d: string) => d) }));
vi.mock("../../src/services/ChannelServices/SendToContact", () => ({ default: vi.fn() }));
vi.mock("../../src/services/ChannelServices/ResolveOutboundContact", () => ({ resolveOutboundContact: vi.fn() }));
vi.mock("../../src/services/WhatsappService/ListWhatsAppsService", () => ({ default: vi.fn() }));
vi.mock("../../src/helpers/GetDefaultWhatsApp", () => ({ default: vi.fn() }));
// the normal login of the system: "Bearer pessoa-<id>" (the real isAuth checks the JWT; here only who it is matters)
vi.mock("../../src/middleware/isAuth", () => ({
  default: async (req: any, _res: any, next: any) => {
    const m = /^Bearer pessoa-(\d+)$/.exec(String(req.headers.authorization || ""));
    const u = m ? db.users[Number(m[1])] : null;
    if (!u) {
      const err: any = new Error("ERR_SESSION_EXPIRED");
      err.statusCode = 401;
      throw err;
    }
    req.user = { id: String(u.id), profile: u.profile, role: u.role, coordArea: null };
    return next();
  }
}));

vi.mock("../../src/models/McpOAuthClient", async () => ({ default: (await import("./helpers/memoryModel")).memoryModel(db, "clients") }));
vi.mock("../../src/models/McpOAuthCode", async () => ({ default: (await import("./helpers/memoryModel")).memoryModel(db, "codes") }));
vi.mock("../../src/models/McpOAuthGrant", async () => ({ default: (await import("./helpers/memoryModel")).memoryModel(db, "grants") }));
vi.mock("../../src/models/McpOAuthToken", async () => ({ default: (await import("./helpers/memoryModel")).memoryModel(db, "tokens") }));
vi.mock("../../src/models/User", () => ({ default: { findByPk: async (id: any) => db.users[Number(id)] || null } }));

import oauthRoutes from "../../src/routes/oauthRoutes";
import apiV1Routes from "../../src/routes/apiV1Routes";
import ApiToken from "../../src/models/ApiToken";
import { revokeAllOf, sha256 } from "../../src/services/McpServices/OAuth";

process.env.PUBLIC_URL = "https://api.exemplo.test";
process.env.FRONTEND_URL = "https://app.exemplo.test";
process.env.MCP_OAUTH_TOKEN_FAIL_MAX = "1000";
process.env.MCP_OAUTH_REGISTER_RATE_MAX = "1000";

const app = express();
app.set("trust proxy", true);
app.use(express.json());
app.use(["/oauth/token", "/oauth/revoke"], express.urlencoded({ extended: false }));
app.use(oauthRoutes);
app.use("/api/v1", apiV1Routes);
app.use((err: any, _req: any, res: any, _next: any) => res.status(err.statusCode || 500).json({ error: err.message, ...(err.data ? { data: err.data } : {}) }));

const MCP = "https://api.exemplo.test/api/v1/mcp";
const REDIRECT = "https://claude.ai/api/mcp/auth_callback";
let ipSeq = 1;
const ip = () => `10.0.${Math.floor(ipSeq / 250)}.${(ipSeq++ % 250) + 1}`;

const pkce = () => {
  const verifier = randomBytes(32).toString("base64url");
  return { verifier, challenge: createHash("sha256").update(verifier).digest("base64url") };
};
const register = (body: any) => request(app).post("/oauth/register").set("X-Forwarded-For", ip()).send(body);
const newClient = async (uris = [REDIRECT]) => (await register({ client_name: "Claude", redirect_uris: uris })).body.client_id as string;
const authParams = (clientId: string, challenge: string, over: any = {}) => ({
  response_type: "code", client_id: clientId, redirect_uri: REDIRECT, state: "xyz", code_challenge: challenge, code_challenge_method: "S256",
  scope: "mcp:read mcp:write", resource: MCP, ...over
});
const approve = async (clientId: string, challenge: string, userId = 5, over: any = {}) => {
  const res = await request(app).post("/oauth/authorize/approve").set("Authorization", `Bearer pessoa-${userId}`).send(authParams(clientId, challenge, over));
  return res;
};
const codeOf = (redirectTo: string) => new URL(redirectTo).searchParams.get("code") as string;
const token = (body: any) => request(app).post("/oauth/token").set("X-Forwarded-For", ip()).type("form").send(body);
const connect = async (userId = 5) => {
  const clientId = await newClient();
  const { verifier, challenge } = pkce();
  const code = codeOf((await approve(clientId, challenge, userId)).body.redirectTo);
  const res = await token({ grant_type: "authorization_code", code, code_verifier: verifier, client_id: clientId, redirect_uri: REDIRECT, resource: MCP });
  return { clientId, ...res.body };
};
const mcp = (access: string, method = "tools/list", params: any = {}) =>
  request(app).post("/api/v1/mcp").set("Authorization", `Bearer ${access}`).send({ jsonrpc: "2.0", id: 1, method, params });

beforeEach(() => {
  db.tables = {};
  db.seq = 1;
  db.users = {
    5: { id: 5, name: "Consultora Ana", profile: "user", role: "consultor", coordArea: null },
    6: { id: 6, name: "Coordenação Bia", profile: "user", role: "coordenacao", coordArea: null },
    1: { id: 1, name: "Admin", profile: "admin", role: "admin", coordArea: null },
    8: { id: 8, name: "Relacionamento", profile: "user", role: "relacionamento", coordArea: null }
  };
  vi.spyOn(ApiToken, "findOne").mockResolvedValue(null as any);
});

describe("OAuth do MCP: metadados", () => {
  it("o recurso aponta o servidor de autorização; o servidor pede PKCE S256 e clientes públicos", async () => {
    const pr = await request(app).get("/.well-known/oauth-protected-resource/api/v1/mcp");
    expect(pr.body).toMatchObject({ resource: MCP, authorization_servers: ["https://api.exemplo.test"] });
    expect((await request(app).get("/.well-known/oauth-protected-resource")).body.resource).toBe(MCP);
    const as = (await request(app).get("/.well-known/oauth-authorization-server")).body;
    expect(as).toMatchObject({
      issuer: "https://api.exemplo.test",
      authorization_endpoint: "https://api.exemplo.test/oauth/authorize",
      token_endpoint: "https://api.exemplo.test/oauth/token",
      registration_endpoint: "https://api.exemplo.test/oauth/register",
      code_challenge_methods_supported: ["S256"],
      token_endpoint_auth_methods_supported: ["none"]
    });
  });
  it("MCP sem token: 401 com WWW-Authenticate apontando os metadados", async () => {
    const res = await request(app).post("/api/v1/mcp").send({ jsonrpc: "2.0", id: 1, method: "ping" });
    expect(res.status).toBe(401);
    expect(res.headers["www-authenticate"]).toBe('Bearer resource_metadata="https://api.exemplo.test/.well-known/oauth-protected-resource/api/v1/mcp"');
  });
});

describe("OAuth do MCP: registro dinâmico", () => {
  it("aceita https e loopback; recusa http de fora, fragmento, esquema próprio e cliente com segredo", async () => {
    const ok = await register({ client_name: "Claude <b>", redirect_uris: [REDIRECT, "http://127.0.0.1:33418/callback"] });
    expect(ok.status).toBe(201);
    expect(ok.body.client_id).toMatch(/^mcp_[0-9a-f]{32}$/);
    expect(ok.body.client_name).toBe("Claude b");
    expect(ok.body.token_endpoint_auth_method).toBe("none");
    expect(ok.body.client_secret).toBeUndefined();
    for (const uris of [["http://exemplo.com/cb"], ["https://x.com/cb#a"], ["cursor://callback"], ["https://u:p@x.com/cb"], []]) {
      const res = await register({ redirect_uris: uris });
      expect(res.status).toBe(400);
      expect(res.body.error).toBe("invalid_redirect_uri");
    }
    expect((await register({ redirect_uris: [REDIRECT], token_endpoint_auth_method: "client_secret_basic" })).body.error).toBe("invalid_client_metadata");
    expect((await register({ redirect_uris: [REDIRECT], grant_types: ["client_credentials"] })).body.error).toBe("invalid_client_metadata");
  });
  it("sem teto global que um atacante esgote: redes diferentes continuam registrando", async () => {
    process.env.MCP_OAUTH_REGISTER_DAILY_MAX = "2";
    try {
      for (let i = 0; i < 5; i += 1) expect((await register({ redirect_uris: [REDIRECT] })).status).toBe(201);
    } finally {
      delete process.env.MCP_OAUTH_REGISTER_DAILY_MAX;
    }
  });
  it("limite por rede: a mesma rede para depois de 10 registros na hora", async () => {
    const same = "10.9.9.9";
    const statuses: number[] = [];
    for (let i = 0; i < 11; i += 1) statuses.push((await request(app).post("/oauth/register").set("X-Forwarded-For", same).send({ redirect_uris: [REDIRECT] })).status);
    expect(statuses.slice(0, 10).every(s => s === 201)).toBe(true);
    expect(statuses[10]).toBe(429);
  });
  it("cliente sem conexão há mais de 24 h some no próximo registro; com conexão, fica", async () => {
    const idle = await newClient();
    const used = await connect();
    const old = new Date(Date.now() - 25 * 3600000);
    db.tables.clients.forEach(c => { c.createdAt = old; });
    await newClient();
    const ids = db.tables.clients.map(c => c.clientId);
    expect(ids).not.toContain(idle);
    expect(ids).toContain(used.clientId);
    expect(ids).toHaveLength(2);
  });
});

describe("OAuth do MCP: autorização", () => {
  it("pedido certo vai para a tela de consentimento com os parâmetros", async () => {
    const clientId = await newClient();
    const res = await request(app).get("/oauth/authorize").query(authParams(clientId, pkce().challenge));
    expect(res.status).toBe(302);
    expect(res.headers.location).toMatch(/^https:\/\/app\.exemplo\.test\/conectar-assistente\?/);
    expect(new URL(res.headers.location).searchParams.get("client_id")).toBe(clientId);
  });
  it("endereço de volta diferente do registrado: nunca redireciona (página de erro sem moldura)", async () => {
    const clientId = await newClient();
    const res = await request(app).get("/oauth/authorize").query(authParams(clientId, pkce().challenge, { redirect_uri: "https://atacante.test/cb" }));
    expect(res.status).toBe(400);
    expect(res.headers.location).toBeUndefined();
    expect(res.headers["x-frame-options"]).toBe("DENY");
    expect(res.headers["content-security-policy"]).toMatch(/frame-ancestors 'none'/);
    // a prefix of the registered one is not the registered one
    expect((await request(app).get("/oauth/authorize").query(authParams(clientId, pkce().challenge, { redirect_uri: `${REDIRECT}/x` }))).status).toBe(400);
    expect((await request(app).get("/oauth/authorize").query(authParams("mcp_nao_existe", pkce().challenge))).status).toBe(400);
  });
  it("sem PKCE, com plain ou sem state: volta ao assistente com erro", async () => {
    const clientId = await newClient();
    for (const over of [{ code_challenge: undefined }, { code_challenge_method: "plain" }, { state: undefined }, { scope: "admin" }, { resource: "https://outro.test/mcp" }]) {
      const res = await request(app).get("/oauth/authorize").query(JSON.parse(JSON.stringify(authParams(clientId, pkce().challenge, over))));
      expect(res.status).toBe(302);
      const back = new URL(res.headers.location);
      expect(back.origin + back.pathname).toBe(REDIRECT);
      expect(back.searchParams.get("error")).toBeTruthy();
      expect(back.searchParams.get("code")).toBeNull();
    }
  });
  it("consentimento: exige o login do sistema e mostra o assistente, o endereço e as ferramentas do perfil", async () => {
    const clientId = await newClient();
    const q = authParams(clientId, pkce().challenge);
    expect((await request(app).get("/oauth/authorize/info").query(q)).status).toBe(401);
    expect((await request(app).post("/oauth/authorize/approve").send(q)).status).toBe(401);
    const res = await request(app).get("/oauth/authorize/info").set("Authorization", "Bearer pessoa-5").query(q);
    expect(res.body).toMatchObject({ assistente: "Claude", endereco: "claude.ai", local: false });
    expect(res.body.permissoes.map((p: any) => p.key)).toEqual(["mcp:read", "mcp:write"]);
    const names = res.body.ferramentas.map((t: any) => t.nome);
    expect(names).toContain("buscar_lead");
    expect(names).not.toContain("criar_agente"); // consultor does not manage agents
    const coord = await request(app).get("/oauth/authorize/info").set("Authorization", "Bearer pessoa-6").query(q);
    expect(coord.body.ferramentas.map((t: any) => t.nome)).toContain("criar_agente");
    const bad = await request(app).get("/oauth/authorize/info").set("Authorization", "Bearer pessoa-5").query({ ...q, redirect_uri: "https://atacante.test" });
    expect(bad.status).toBe(400);
    expect(bad.body.error).toBe("ERR_OAUTH_INVALID_CLIENT");
    expect(bad.body.data).toBeUndefined();
  });
  it("Cancelar devolve access_denied ao assistente", async () => {
    const clientId = await newClient();
    const res = await request(app).post("/oauth/authorize/deny").set("Authorization", "Bearer pessoa-5").send(authParams(clientId, pkce().challenge));
    const back = new URL(res.body.redirectTo);
    expect(back.searchParams.get("error")).toBe("access_denied");
    expect(back.searchParams.get("state")).toBe("xyz");
  });
});

describe("OAuth do MCP: troca do código", () => {
  it("código + verificador certos: tokens; o código é guardado só como hash", async () => {
    const clientId = await newClient();
    const { verifier, challenge } = pkce();
    const ap = await approve(clientId, challenge);
    const back = new URL(ap.body.redirectTo);
    expect(back.searchParams.get("state")).toBe("xyz");
    expect(back.searchParams.get("iss")).toBe("https://api.exemplo.test");
    const code = back.searchParams.get("code") as string;
    expect(JSON.stringify(db.tables.codes)).not.toContain(code);
    expect(db.tables.codes[0].codeHash).toBe(sha256(code));
    const res = await token({ grant_type: "authorization_code", code, code_verifier: verifier, client_id: clientId, redirect_uri: REDIRECT });
    expect(res.status).toBe(200);
    expect(res.headers["cache-control"]).toBe("no-store");
    expect(res.body).toMatchObject({ token_type: "Bearer", expires_in: 3600, scope: "mcp:read mcp:write" });
    expect(res.body.access_token).toMatch(/^mcp_at_/);
    expect(res.body.refresh_token).toMatch(/^mcp_rt_/);
    expect(JSON.stringify(db.tables.tokens)).not.toContain(res.body.access_token);
  });
  it("PKCE ausente ou errado: recusado", async () => {
    const clientId = await newClient();
    const { challenge } = pkce();
    const code = codeOf((await approve(clientId, challenge)).body.redirectTo);
    const missing = await token({ grant_type: "authorization_code", code, client_id: clientId, redirect_uri: REDIRECT });
    expect(missing.status).toBe(400);
    expect(missing.body.error).toBe("invalid_request");
    const wrong = await token({ grant_type: "authorization_code", code, code_verifier: pkce().verifier, client_id: clientId, redirect_uri: REDIRECT });
    expect(wrong.status).toBe(400);
    expect(wrong.body.error).toBe("invalid_grant");
  });
  it("redirect_uri diferente, outro cliente ou código vencido: invalid_grant", async () => {
    const clientId = await newClient([REDIRECT, "https://claude.ai/outro"]);
    const other = await newClient();
    const { verifier, challenge } = pkce();
    const code = codeOf((await approve(clientId, challenge)).body.redirectTo);
    expect((await token({ grant_type: "authorization_code", code, code_verifier: verifier, client_id: clientId, redirect_uri: "https://claude.ai/outro" })).body.error).toBe("invalid_grant");
    expect((await token({ grant_type: "authorization_code", code, code_verifier: verifier, client_id: other, redirect_uri: REDIRECT })).body.error).toBe("invalid_grant");
    db.tables.codes[0].expiresAt = new Date(Date.now() - 1000);
    expect((await token({ grant_type: "authorization_code", code, code_verifier: verifier, client_id: clientId, redirect_uri: REDIRECT })).body.error).toBe("invalid_grant");
  });
  it("código usado duas vezes: recusado e a conexão criada com ele cai", async () => {
    const clientId = await newClient();
    const { verifier, challenge } = pkce();
    const code = codeOf((await approve(clientId, challenge)).body.redirectTo);
    const body = { grant_type: "authorization_code", code, code_verifier: verifier, client_id: clientId, redirect_uri: REDIRECT };
    const first = await token(body);
    expect(first.status).toBe(200);
    expect((await mcp(first.body.access_token, "ping")).status).toBe(200);
    const again = await token(body);
    expect(again.body.error).toBe("invalid_grant");
    expect(db.tables.grants[0].revokedAt).toBeTruthy();
    expect((await mcp(first.body.access_token, "ping")).status).toBe(401);
  });
});

describe("OAuth do MCP: refresh token", () => {
  it("troca a cada uso; o antigo access token deixa de valer", async () => {
    const c = await connect();
    const r1 = await token({ grant_type: "refresh_token", refresh_token: c.refresh_token, client_id: c.clientId });
    expect(r1.status).toBe(200);
    expect(r1.body.refresh_token).not.toBe(c.refresh_token);
    expect((await mcp(c.access_token, "ping")).status).toBe(401);
    expect((await mcp(r1.body.access_token, "ping")).status).toBe(200);
  });
  it("reuso de um refresh já trocado derruba a conexão inteira", async () => {
    const c = await connect();
    const r1 = await token({ grant_type: "refresh_token", refresh_token: c.refresh_token, client_id: c.clientId });
    const reuse = await token({ grant_type: "refresh_token", refresh_token: c.refresh_token, client_id: c.clientId });
    expect(reuse.status).toBe(400);
    expect(reuse.body.error).toBe("invalid_grant");
    expect(db.tables.grants[0].revokedReason).toBe("reuso");
    expect((await mcp(r1.body.access_token, "ping")).status).toBe(401);
    expect((await token({ grant_type: "refresh_token", refresh_token: r1.body.refresh_token, client_id: c.clientId })).body.error).toBe("invalid_grant");
  });
  it("prazo absoluto: 90 dias depois de conectar, o refresh é recusado", async () => {
    const c = await connect();
    db.tables.grants[0].createdAt = new Date(Date.now() - 91 * 86400000);
    const res = await token({ grant_type: "refresh_token", refresh_token: c.refresh_token, client_id: c.clientId });
    expect(res.status).toBe(400);
    expect(res.body.error).toBe("invalid_grant");
    // before the deadline it still works
    const d = await connect();
    db.tables.grants[1].createdAt = new Date(Date.now() - 89 * 86400000);
    expect((await token({ grant_type: "refresh_token", refresh_token: d.refresh_token, client_id: d.clientId })).status).toBe(200);
  });
  it("refresh de outro cliente: recusado", async () => {
    const c = await connect();
    const other = await newClient();
    expect((await token({ grant_type: "refresh_token", refresh_token: c.refresh_token, client_id: other })).body.error).toBe("invalid_grant");
  });
});

describe("OAuth do MCP: o token no MCP", () => {
  it("access token vencido: 401 com invalid_token", async () => {
    const c = await connect();
    db.tables.tokens.filter(t => t.kind === "access").forEach(t => { t.expiresAt = new Date(Date.now() - 1000); });
    const res = await mcp(c.access_token, "ping");
    expect(res.status).toBe(401);
    expect(res.headers["www-authenticate"]).toMatch(/error="invalid_token"/);
  });
  it("as ferramentas são as do perfil da pessoa, lido a cada chamada", async () => {
    const c = await connect(5);
    const names = (await mcp(c.access_token)).body.result.tools.map((t: any) => t.name);
    expect(names).toContain("criar_tarefa");
    expect(names).not.toContain("ligar_desligar_automacao");
    expect(names).not.toContain("criar_agente");
    db.users[5].role = "coordenacao";
    const after = (await mcp(c.access_token)).body.result.tools.map((t: any) => t.name);
    expect(after).toContain("criar_agente");
    // removed person: stops at once
    delete db.users[5];
    expect((await mcp(c.access_token, "ping")).status).toBe(401);
  });
  it("conexão só de leitura: nenhuma ferramenta que altera", async () => {
    const clientId = await newClient();
    const { verifier, challenge } = pkce();
    const code = codeOf((await approve(clientId, challenge, 5, { scope: "mcp:read" })).body.redirectTo);
    const t = (await token({ grant_type: "authorization_code", code, code_verifier: verifier, client_id: clientId, redirect_uri: REDIRECT })).body;
    const tools = (await mcp(t.access_token)).body.result.tools;
    expect(tools.length).toBeGreaterThan(0);
    expect(tools.every((x: any) => x.annotations.readOnlyHint)).toBe(true);
    const res = await mcp(t.access_token, "tools/call", { name: "criar_tarefa", arguments: { leadId: 1, titulo: "x", vence: "2027-01-01T09:00:00-04:00" } });
    expect(res.body.result.isError).toBe(true);
    expect(res.body.result.content[0].text).toMatch(/ERR_MCP_READ_ONLY/);
  });
  it("perfil sem permissão: a ferramenta é recusada mesmo se chamada pelo nome", async () => {
    const c = await connect(5);
    const res = await mcp(c.access_token, "tools/call", { name: "ligar_desligar_automacao", arguments: { automacaoId: 1, ligada: true, confirmar: true } });
    expect(res.body.result.isError).toBe(true);
    expect(res.body.result.content[0].text).toMatch(/ERR_MCP_ROLE/);
    const r2 = await mcp(c.access_token, "tools/call", { name: "criar_agente", arguments: { nome: "Secretaria" } });
    expect(r2.body.result.content[0].text).toMatch(/ERR_MCP_ROLE/);
  });
});

describe("OAuth do MCP: revogação e Assistentes conectados", () => {
  it("revogar o refresh token derruba a conexão; resposta sempre 200", async () => {
    const c = await connect();
    expect((await request(app).post("/oauth/revoke").type("form").send({ token: "qualquer" })).status).toBe(200);
    expect((await request(app).post("/oauth/revoke").type("form").send({ token: c.refresh_token })).status).toBe(200);
    expect((await mcp(c.access_token, "ping")).status).toBe(401);
  });
  it("senha trocada (revokeAllOf): derruba as conexões e também os códigos ainda não trocados", async () => {
    const c = await connect(5);
    const clientId = await newClient();
    const { verifier, challenge } = pkce();
    const code = codeOf((await approve(clientId, challenge, 5)).body.redirectTo);
    await revokeAllOf(5, "senha");
    expect((await mcp(c.access_token, "ping")).status).toBe(401);
    const res = await token({ grant_type: "authorization_code", code, code_verifier: verifier, client_id: clientId, redirect_uri: REDIRECT });
    expect(res.body.error).toBe("invalid_grant");
    expect(db.tables.grants.filter(g => !g.revokedAt)).toHaveLength(0);
  });
  it("cada pessoa vê e desconecta as suas; o admin vê e desconecta todas", async () => {
    const a = await connect(5);
    await connect(6);
    const mine = await request(app).get("/oauth/connections").set("Authorization", "Bearer pessoa-5");
    expect(mine.body.conexoes).toHaveLength(1);
    expect(mine.body.conexoes[0]).toMatchObject({ assistente: "Claude", endereco: "claude.ai", usuarioId: 5 });
    expect(JSON.stringify(mine.body)).not.toMatch(/mcp_(at|rt)_/);
    // ?todos=1 is ignored for who is not admin
    expect((await request(app).get("/oauth/connections?todos=1").set("Authorization", "Bearer pessoa-6")).body.conexoes).toHaveLength(1);
    expect((await request(app).get("/oauth/connections?todos=1").set("Authorization", "Bearer pessoa-1")).body.conexoes).toHaveLength(2);
    const other = db.tables.grants.find(g => g.userId === 6);
    expect((await request(app).post(`/oauth/connections/${other.id}/revoke`).set("Authorization", "Bearer pessoa-5")).status).toBe(404);
    expect((await request(app).post(`/oauth/connections/${mine.body.conexoes[0].id}/revoke`).set("Authorization", "Bearer pessoa-5")).status).toBe(200);
    expect((await mcp(a.access_token, "ping")).status).toBe(401);
    expect((await request(app).post(`/oauth/connections/${other.id}/revoke`).set("Authorization", "Bearer pessoa-1")).status).toBe(200);
    expect(other.revokedReason).toBe("gestao");
  });
});
