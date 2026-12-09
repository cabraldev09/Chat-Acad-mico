import { Request, Response } from "express";

import AppError from "../errors/AppError";
import { roleOf } from "../helpers/Roles";
import * as OAuth from "../services/McpServices/OAuth";
import { toolsFor } from "../services/McpServices/Protocol";

// "Conectar um assistente de IA" (docs/API-V1.md, "Servidor MCP"): as rotas do OAuth 2.1 do MCP. As públicas falam o formato do OAuth
// ({ error, error_description }); as da tela de consentimento usam o login normal do sistema (Authorization: Bearer, nunca cookie: um
// site de fora não consegue aprovar em nome da pessoa).

const oauthFail = (res: Response, err: any): Response => {
  if (err instanceof OAuth.OAuthError) return res.status(err.status).json({ error: err.error, error_description: err.description });
  throw err;
};
const noStore = (res: Response): void => {
  res.set("Cache-Control", "no-store");
  res.set("Pragma", "no-cache");
};

export const resourceMetadata = (_req: Request, res: Response): Response => res.json(OAuth.protectedResourceMetadata());
export const serverMetadata = (_req: Request, res: Response): Response => res.json(OAuth.authorizationServerMetadata());

export const register = async (req: Request, res: Response): Promise<Response> => {
  noStore(res);
  try {
    return res.status(201).json(await OAuth.registerClient(req.body));
  } catch (err) {
    return oauthFail(res, err);
  }
};

// a short page of error (the address is not trusted: the person is not sent there)
const errorPage = (res: Response, text: string): Response =>
  res
    .status(400)
    .set("Content-Security-Policy", "default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'")
    .set("X-Frame-Options", "DENY")
    .type("html")
    .send(`<!doctype html><html lang="pt-BR"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Conectar assistente</title><body style="font-family:sans-serif;max-width:520px;margin:48px auto;padding:0 16px;line-height:1.5"><h1 style="font-size:20px">Não foi possível conectar o assistente</h1><p>${text}</p><p>Volte ao assistente e tente conectar de novo.</p></body></html>`);

// GET /oauth/authorize: checks the request and sends the person to the consent page of the system (where they sign in as always)
const AUTHORIZE_KEYS = ["response_type", "client_id", "redirect_uri", "state", "code_challenge", "code_challenge_method", "scope", "resource"];
export const authorize = async (req: Request, res: Response): Promise<Response | void> => {
  try {
    await OAuth.checkAuthorize(req.query);
  } catch (err: any) {
    if (err instanceof OAuth.AuthorizeError) {
      if (err.redirectable) return res.redirect(302, OAuth.redirectWith(err.redirectUri, { error: err.error, error_description: err.description, state: err.state, iss: OAuth.issuer() }));
      return errorPage(res, err.error === "invalid_client" ? "Este assistente não está registrado." : "O endereço de volta do assistente não confere com o registrado.");
    }
    throw err;
  }
  const params = new URLSearchParams();
  AUTHORIZE_KEYS.forEach(k => { if (typeof req.query[k] === "string") params.set(k, String(req.query[k])); });
  return res.redirect(302, `${OAuth.consentUrl()}?${params.toString()}`);
};

// the problems of the consent page, as error codes of the system (translated in pt.js)
const checkForPerson = async (input: any): Promise<OAuth.AuthorizeRequest> => {
  try {
    return await OAuth.checkAuthorize(input);
  } catch (err: any) {
    if (err instanceof OAuth.AuthorizeError) {
      throw new AppError(err.redirectable ? "ERR_OAUTH_INVALID_REQUEST" : "ERR_OAUTH_INVALID_CLIENT", 400, err.redirectable ? { redirectTo: OAuth.redirectWith(err.redirectUri, { error: err.error, state: err.state, iss: OAuth.issuer() }) } : undefined);
    }
    throw err;
  }
};

// GET /oauth/authorize/info: what the consent page shows (the assistant, where it goes back, what it may do with the person's profile)
export const info = async (req: Request, res: Response): Promise<Response> => {
  const r = await checkForPerson(req.query);
  const role = roleOf(req.user);
  const tools = toolsFor({ kind: "user", userId: Number(req.user.id), role, scopes: r.scopes, grantId: 0 });
  return res.json({
    assistente: r.client.name,
    endereco: OAuth.hostOf(r.redirectUri),
    local: /^http:/.test(r.redirectUri),
    permissoes: OAuth.scopeLabels(r.scopes),
    ferramentas: tools.map(t => ({ nome: t.name, titulo: t.title, altera: !t.annotations.readOnlyHint }))
  });
};

export const approve = async (req: Request, res: Response): Promise<Response> => {
  const r = await checkForPerson(req.body);
  return res.json({ redirectTo: await OAuth.approve(r, Number(req.user.id)) });
};

export const deny = async (req: Request, res: Response): Promise<Response> => {
  const r = await checkForPerson(req.body);
  return res.json({ redirectTo: OAuth.deny(r) });
};

export const token = async (req: Request, res: Response): Promise<Response> => {
  noStore(res);
  const b = req.body || {};
  try {
    if (b.grant_type === "authorization_code") return res.json(await OAuth.exchangeCode(b));
    if (b.grant_type === "refresh_token") return res.json(await OAuth.refresh(b));
    return res.status(400).json({ error: "unsupported_grant_type", error_description: "Use authorization_code ou refresh_token." });
  } catch (err) {
    return oauthFail(res, err);
  }
};

export const revoke = async (req: Request, res: Response): Promise<Response> => {
  await OAuth.revokeToken((req.body || {}).token);
  return res.status(200).json({});
};

// "Assistentes conectados": the person's own; the administration, with ?todos=1, everyone's
const isStrictAdmin = (req: Request): boolean => roleOf(req.user) === "admin";
export const connections = async (req: Request, res: Response): Promise<Response> => {
  const all = req.query.todos === "1" && isStrictAdmin(req);
  return res.json({ conexoes: await OAuth.listConnections(all ? null : Number(req.user.id)), todos: all });
};

export const revokeConnection = async (req: Request, res: Response): Promise<Response> => {
  const ok = await OAuth.revokeConnection(Number(req.params.id) || 0, { id: Number(req.user.id), isAdmin: isStrictAdmin(req) });
  if (!ok) throw new AppError("ERR_NOT_FOUND", 404);
  return res.json({ ok: true });
};
