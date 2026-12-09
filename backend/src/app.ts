import "./bootstrap";
import privateFiles from "./middleware/privateFiles";
import "reflect-metadata";
import "express-async-errors";
import express, { Request, Response, NextFunction } from "express";
import cors from "cors";
import { corsOrigin } from "./helpers/AllowedOrigins";
import cookieParser from "cookie-parser";
import * as Sentry from "@sentry/node";

import sequelize from "./database";
import uploadConfig from "./config/upload";
import AppError from "./errors/AppError";
import routes from "./routes";
import { planGuard } from "./helpers/Plan";
import { logger } from "./utils/logger";
import webchatRoutes from "./routes/webchatRoutes";
import publicOgRoutes from "./routes/publicOgRoutes";
import enrollmentFormPublicRoutes from "./routes/enrollmentFormPublicRoutes";
import metaWebhookRoutes from "./routes/metaWebhookRoutes";
import * as ChannelOAuth from "./controllers/ChannelOAuthController";
import * as FacebookLogin from "./controllers/FacebookLoginController";
import * as TiktokLogin from "./controllers/TiktokController";
import leadFormRoutes, { referralRouter } from "./routes/leadFormRoutes";
import courseLandingRoutes from "./routes/courseLandingRoutes";
import aproveitamentoRoutes from "./routes/aproveitamentoRoutes";
import poloPagePublicRoutes from "./routes/poloPagePublicRoutes";
import plansPublicRoutes from "./routes/plansPublicRoutes";
import flowHookPublicRoutes from "./routes/flowHookPublicRoutes";
import affiliatePortalRoutes from "./routes/affiliatePortalRoutes";
import proposalPublicRoutes from "./routes/proposalPublicRoutes";
import efiWebhookRoutes from "./routes/efiWebhookRoutes";
import resendWebhookRoutes from "./routes/resendWebhookRoutes";
import securityHeaders from "./middleware/securityHeaders";
import rateLimit from "./middleware/rateLimit";
import { isMetaWebhookPath, metaBodyLimit, metaWebhookGuard } from "./middleware/metaWebhookGuard";
import { staleWorkers } from "./helpers/WorkerBeat";
import { redactUrl } from "./helpers/Redact";
import { INTERNAL_HEADER, internalSecret, safeEqual, secretIsValid } from "./internal/secret";

Sentry.init({
  dsn: process.env.SENTRY_DSN,
  // the secrets in an address (the Efí webhook, the verify token of the Meta) never go to Sentry
  beforeSend: event => {
    if (event.request?.url) event.request.url = redactUrl(event.request.url);
    // the query goes apart too (the verify token of the Meta)
    if (typeof event.request?.query_string === "string") event.request.query_string = redactUrl(event.request.query_string);
    return event;
  }
});

const app = express();

app.disable("x-powered-by");
// behind a reverse proxy/tunnel the real client IP comes in X-Forwarded-For
if (process.env.TRUST_PROXY) {
  const value = process.env.TRUST_PROXY;
  app.set("trust proxy", /^\d+$/.test(value) ? Number(value) : value === "true" ? true : value === "false" ? false : value);
}
app.use(securityHeaders);
// the modules that are not in the plan of this installation (resale, helpers/Plan) answer 404, public pages included (affiliates, aproveitamento)
app.use(planGuard);

// Railway/Docker health check: answers only when the database does too
app.get("/health", async (req: Request, res: Response) => {
  try {
    await sequelize.query("SELECT 1");
    // ?deep=1: also the background tasks (sends, schedules, campaigns, Meta webhooks, WhatsApp watchdog). One without a sign of life for
    // more than 3 of its intervals answers 503, so an external monitor sees it; which ones, only with the internal secret
    if (req.query.deep) {
      const stopped = staleWorkers();
      if (stopped.length) {
        const insider = secretIsValid(internalSecret()) && safeEqual(String(req.headers[INTERNAL_HEADER] || ""), internalSecret());
        res.status(503).json({ ok: false, workersStopped: stopped.length, ...(insider ? { workers: stopped } : {}) });
        return;
      }
    }
    // version: the commit that is running, so a deploy can be checked from outside (nothing else about the server is told to an anonymous caller)
    res.json({
      ok: true,
      version: String(process.env.GIT_SHA || process.env.RAILWAY_GIT_COMMIT_SHA || "").slice(0, 7) || undefined,
      // a test server that lets the screen sweep create its data (ALLOW_SWEEP=1, only in CI or locally); a real server never says so
      ...(process.env.ALLOW_SWEEP === "1" ? { sweepable: true } : {})
    });
  } catch (e) {
    res.status(503).json({ ok: false });
  }
});

// brute-force / abuse protection on the unauthenticated entry points
// login: only WRONG answers count, per person (IP + e-mail: 10 in 15 min) and per network (60), so a polo behind one address is not locked out
// by a colleague's typo and a right password is never refused
// Auth CORS must precede its limits so browsers can read 429 responses. The
// public widget keeps its own origin:true CORS handler below.
app.use("/auth", cors({ credentials: true, origin: corsOrigin(), exposedHeaders: ["X-Total-Count"] }));
const loginPerAccount = rateLimit({ windowMs: 15 * 60 * 1000, max: Number(process.env.LOGIN_RATE_MAX) || 10, failuresOnly: true, key: req => `${req.ip}|${String(req.body?.email || "").trim().toLowerCase()}` });
const loginPerNetwork = rateLimit({ windowMs: 15 * 60 * 1000, max: (Number(process.env.LOGIN_RATE_MAX) || 10) * 6, failuresOnly: true });
const publicLimiter = rateLimit({ windowMs: 60 * 1000, max: 120 });
const webhookLimiter = rateLimit({ windowMs: 60 * 1000, max: 600 });
// the Meta sends its statuses in bursts (a campaign) and every delivery is signed: it has its own guard (middleware/metaWebhookGuard), and a batch can be large
const metaWebhook = (req: Request) => isMetaWebhookPath(req.path);
app.use("/auth/login", express.json({ limit: "20kb" }), loginPerNetwork, loginPerAccount);
// recovery by e-mail: few tries per address and per network (the service also limits each person per hour)
app.use("/auth/forgot", rateLimit({ windowMs: 15 * 60 * 1000, max: 6 }));
app.use("/auth/reset", rateLimit({ windowMs: 15 * 60 * 1000, max: 20 }));
// every page load renews the session, so this one is far more generous
// the renewal of the login: 400 calls in 15 minutes for each network address (a few people behind one address, each with several tabs) and, apart,
// only the REFUSED calls (no cookie, a bad or old one: the 401s) are counted, at most 30 in 15 minutes: an anonymous loop is stopped early (429) and
// does not fill the log. Like the failures of the login, it is per address: once reached, that address waits (the renewals that work are not what
// fills it, so a normal use never reaches it)
app.use("/auth/refresh_token", rateLimit({ windowMs: 15 * 60 * 1000, max: Number(process.env.REFRESH_FAIL_MAX) || 30, failuresOnly: true }));
app.use("/auth/refresh_token", rateLimit({ windowMs: 15 * 60 * 1000, max: 400 }));

// Public endpoints (embedded web chat, provider webhooks): no cookies, any origin
app.use("/webchat", cors({ origin: true }), publicLimiter, express.json(), webchatRoutes);
app.use("/leadform", cors({ origin: true }), publicLimiter, leadFormRoutes);
app.use("/r", cors({ origin: true }), publicLimiter, referralRouter);
app.use("/public/courses", cors({ origin: true }), publicLimiter, courseLandingRoutes);
// the page "Descubra quantas matérias você aproveita" (off by default: 404 until the administrator turns it on)
app.use("/public/aproveitamento", cors({ origin: true }), publicLimiter, aproveitamentoRoutes);
// the prices of the plans of the resale (the site and the environments of the clients read them): read only
app.use("/public/planos", cors({ origin: true }), publicLimiter, plansPublicRoutes);
// the capture page and the links page of a polo (the pages are in the site: /p/<endereço> and /l/<endereço>)
app.use("/public/polo-pages", cors({ origin: true }), publicLimiter, poloPagePublicRoutes);
// the link previews of /p, /l and /curso (the Vercel sends only the readers of link previews here; /p of the API is the proposal)
app.use("/public/og", publicLimiter, publicOgRoutes);
// "Webhook recebido": another system starts an automation (the secret of the address is the key; JSON of up to 64 KB)
app.use("/public/flow-hooks", cors({ origin: true }), publicLimiter, express.json({ limit: "64kb" }), flowHookPublicRoutes);
app.use("/affiliate-portal", cors({ origin: true }), publicLimiter, affiliatePortalRoutes);
app.use("/p", publicLimiter, proposalPublicRoutes);
// the enrollment form of the lead's personal link (the page is in the site; only its origins call it)
app.use("/ficha-publica", cors({ origin: corsOrigin() }), publicLimiter, enrollmentFormPublicRoutes);
// where Instagram sends the person back after the login (signed state; no cookie needed)
app.use("/oauth/instagram/callback", publicLimiter, (req, res, next) => ChannelOAuth.callback(req, res).catch(next));
// where the Facebook login (Pages) sends the person back (signed state, like the Instagram one)
app.use("/oauth/facebook/callback", publicLimiter, (req, res, next) => FacebookLogin.callback(req, res).catch(next));
// where the TikTok login (Login Kit, the accounts of Publicações) sends the person back (signed state, like the others)
app.use("/oauth/tiktok/callback", publicLimiter, (req, res, next) => TiktokLogin.callback(req, res).catch(next));
const keepRaw = (req: any, _res: Response, buf: Buffer) => {
  req.rawBody = buf;
};
const webhookJson = express.json({ limit: "5mb", verify: keepRaw });
const metaJson = express.json({ limit: metaBodyLimit(), verify: keepRaw });
app.use(
  "/webhooks",
  (req: Request, res: Response, next: any) => (metaWebhook(req) ? metaWebhookGuard(req, res, next) : webhookLimiter(req, res, next)),
  // the body of the Meta has its own ceiling, the size of its largest delivery (W-2): a forged signature in the right format makes the
  // server read at most that, never the 5 MB of the other webhooks
  (req: Request, res: Response, next: any) => (metaWebhook(req) ? metaJson(req, res, next) : webhookJson(req, res, next)),
  express.urlencoded({ extended: false }),
  metaWebhookRoutes,
  efiWebhookRoutes,
  resendWebhookRoutes
);

// the public part of the OAuth of the MCP server and the MCP itself (docs/API-V1.md, "Servidor MCP"): any origin, because an assistant may
// run in a browser; no cookie is used there (only the Authorization header), so no credentials. The token and the revocation take forms.
const MCP_PUBLIC = new Set([
  "/.well-known/oauth-protected-resource",
  "/.well-known/oauth-protected-resource/api/v1/mcp",
  "/.well-known/oauth-authorization-server",
  "/oauth/register",
  "/oauth/token",
  "/oauth/revoke",
  "/api/v1/mcp"
]);
const mcpCors = cors({ origin: true, exposedHeaders: ["WWW-Authenticate"] });
const appCors = cors({
  credentials: true,
  origin: corsOrigin(),
  // the lists the screen pages through say how many there are in this header
  exposedHeaders: ["X-Total-Count"]
});
app.use((req: Request, res: Response, next: NextFunction) => (MCP_PUBLIC.has(req.path) ? mcpCors(req, res, next) : appCors(req, res, next)));
app.use(["/oauth/token", "/oauth/revoke"], express.urlencoded({ extended: false, limit: "20kb" }));
app.use(cookieParser());
// 2 MB: flow drawings and proposal snapshots are larger than the 100 KB default
app.use(express.json({ limit: "2mb" }));

app.use(
  "/public",
  privateFiles,
  express.static(uploadConfig.directory, {
    index: false,
    dotfiles: "deny",
    // names are unique per file, so browsers can keep pictures, voice notes and PDFs instead of fetching them again
    maxAge: 0,
    cacheControl: false,
    setHeaders: (res, filePath) => {
      // an uploaded file never runs in the origin of the API (it could use the session of whoever opens it): only pictures, sounds, videos and PDFs open
      // inside the browser; any other type (html, xhtml, svg, svgz, xml, js...) is a download
      res.setHeader("X-Content-Type-Options", "nosniff");
      if (!/\.(jpe?g|png|gif|webp|avif|bmp|ico|mp3|ogg|oga|opus|m4a|aac|wav|mp4|webm|mov|3gp|pdf)$/i.test(filePath)) {
        res.setHeader("Content-Disposition", "attachment");
      } else if (!/\.pdf$/i.test(filePath)) {
        res.setHeader("Content-Security-Policy", "default-src 'none'; sandbox");
      }
    }
  })
);
app.use(routes);



app.use(async (err: Error, req: Request, res: Response, _: NextFunction) => {
  if (err instanceof AppError) {
    logger.warn(err);
    return res.status(err.statusCode).json({ error: err.message, ...(err.data ? { data: err.data } : {}) });
  }

  // the request itself was refused by a parser: tell the person what to do (not a server error, nothing for Sentry)
  const kind = (err as any)?.type;
  if (kind === "entity.too.large") return res.status(413).json({ error: "ERR_PAYLOAD_TOO_LARGE" });
  if (kind === "entity.parse.failed") return res.status(400).json({ error: "ERR_INVALID_JSON" });
  if (err.name === "MulterError") {
    return (err as any).code === "LIMIT_FILE_SIZE" ? res.status(413).json({ error: "ERR_FILE_TOO_LARGE" }) : res.status(400).json({ error: "ERR_UPLOAD" });
  }

  // a value that is not valid for its column (for example text where a number is expected) is the caller's
  // mistake: answer 400, not a server error
  const code = (err as any)?.parent?.code;
  if (code === "22P02" || code === "22003" || code === "22007") {
    logger.warn({ request: `${req.method} ${redactUrl(req.originalUrl)}`, message: err.message });
    return res.status(400).json({ error: "ERR_INVALID_PARAMETER" });
  }

  // an id that is not a number reaches the query as NaN ("column nan does not exist"): nothing is there to find
  if (code === "42703" && /column "nan" does not exist/i.test(err.message)) {
    logger.warn({ request: `${req.method} ${redactUrl(req.originalUrl)}`, message: err.message });
    return res.status(404).json({ error: "ERR_NOT_FOUND" });
  }
  // a reference to a record that does not exist (insert) is a missing thing; deleting what is still in use is a conflict
  if (code === "23503") {
    logger.warn({ request: `${req.method} ${redactUrl(req.originalUrl)}`, message: err.message });
    return /^update or delete/i.test(err.message) ? res.status(409).json({ error: "ERR_IN_USE" }) : res.status(404).json({ error: "ERR_NOT_FOUND" });
  }

  // a second record with the same unique value (a tag or a queue with a name that exists): the person changes the name, not a server error
  if (code === "23505" || err.name === "SequelizeUniqueConstraintError") {
    logger.warn({ request: `${req.method} ${redactUrl(req.originalUrl)}`, message: err.message });
    return res.status(409).json({ error: "ERR_DUPLICATED" });
  }

  // one line that names the request, so a 500 on the screen can be found in the log
  Sentry.captureException(err);
  // never the whole object: a database error carries the SQL and its parameters (names, phones, CPF of the request)
  const parent: any = (err as any).parent;
  logger.error({ request: `${req.method} ${redactUrl(req.originalUrl)}`, message: err.message, name: err.name, dbCode: parent?.code, stack: err.stack });
  return res.status(500).json({ error: "Internal server error" });
});

export default app;
