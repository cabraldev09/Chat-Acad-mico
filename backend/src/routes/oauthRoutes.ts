import express from "express";

import isAuth from "../middleware/isAuth";
import rateLimit from "../middleware/rateLimit";
import * as McpOAuth from "../controllers/McpOAuthController";

// "Conectar um assistente de IA" com a própria conta: o OAuth 2.1 do servidor MCP (docs/API-V1.md, "Servidor MCP").
// Públicas: os metadados (RFC 9728 e 8414), o registro dinâmico (RFC 7591), o início da autorização, a troca do código e a revogação.
// Com login: a tela de consentimento e "Assistentes conectados".
const r = express.Router();

const ipOf = (req: express.Request): string => req.ip || "unknown";
// the registration is open: few per hour and per day from one network (never a cap for everyone, which one network could use up; the
// clients that never connect are removed by the service after 24 hours)
const rateLimitRegister = rateLimit({ windowMs: 3600000, max: Number(process.env.MCP_OAUTH_REGISTER_RATE_MAX || 10), key: req => `oauth-reg:${ipOf(req)}` });
const rateLimitRegisterDay = rateLimit({ windowMs: 86400000, max: Number(process.env.MCP_OAUTH_REGISTER_IP_DAILY_MAX || 30), key: req => `oauth-reg-day:${ipOf(req)}` });
const rateLimitAuthorize = rateLimit({ windowMs: 60000, max: 60, key: req => `oauth-authz:${ipOf(req)}` });
const rateLimitToken = rateLimit({ windowMs: 60000, max: Number(process.env.MCP_OAUTH_TOKEN_RATE_MAX || 30), key: req => `oauth-token:${ipOf(req)}` });
// wrong codes and tokens: few tries per network (a right one gives the place back)
const rateLimitTokenFail = rateLimit({ windowMs: 15 * 60000, max: Number(process.env.MCP_OAUTH_TOKEN_FAIL_MAX || 20), key: req => `oauth-token-fail:${ipOf(req)}`, failuresOnly: true });
const rateLimitConsent = rateLimit({ windowMs: 60000, max: 30, key: req => `oauth-consent:${(req as any).user?.id || ipOf(req)}` });

// the address of the MCP is /api/v1/mcp: the metadata of the resource answers at the root and at the path of the resource (RFC 9728, 3.1)
r.get("/.well-known/oauth-protected-resource", McpOAuth.resourceMetadata);
r.get("/.well-known/oauth-protected-resource/api/v1/mcp", McpOAuth.resourceMetadata);
r.get("/.well-known/oauth-authorization-server", McpOAuth.serverMetadata);
r.post("/oauth/register", rateLimitRegister, rateLimitRegisterDay, McpOAuth.register);
r.get("/oauth/authorize", rateLimitAuthorize, McpOAuth.authorize);
r.post("/oauth/token", rateLimitToken, rateLimitTokenFail, McpOAuth.token);
r.post("/oauth/revoke", rateLimitToken, McpOAuth.revoke);
// the consent page of the system: the person's normal login (header, never cookie), so no other site approves in their name
r.get("/oauth/authorize/info", isAuth, rateLimitConsent, McpOAuth.info);
r.post("/oauth/authorize/approve", isAuth, rateLimitConsent, McpOAuth.approve);
r.post("/oauth/authorize/deny", isAuth, rateLimitConsent, McpOAuth.deny);
// "Assistentes conectados": each person their own; the administration all (?todos=1)
r.get("/oauth/connections", isAuth, McpOAuth.connections);
r.post("/oauth/connections/:id/revoke", isAuth, rateLimitConsent, McpOAuth.revokeConnection);

export default r;
