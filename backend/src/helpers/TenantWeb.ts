import express from "express";
import fs from "fs";
import path from "path";
import { IncomingMessage, RequestListener, ServerResponse } from "http";

import { logger } from "../utils/logger";

// THE SCREENS OF A CLIENT'S ENVIRONMENT (ESP-017): the operation's screens live on Vercel; each client's API serves its own, from the build
// that comes in the image, on the host of its FRONTEND_URL (the API stays on the host of PUBLIC_URL). Only where SERVE_WEB_DIR is set
// (deploy/tenants/novo-cliente.sh); the operation never sets it. The screens learn where the API is from /env.js, written here.
const hostOf = (url: string | undefined): string => {
  try { return new URL(String(url || "").split(",")[0].trim()).hostname.toLowerCase(); } catch (e) { return ""; }
};

// the security headers of the screens are the ones of vercel.json (copied into the image). Its policy names the API of the operation: here this
// client's API is added to the same directives (and the operation's taken out), whatever address the operation uses
const BASIC: Record<string, string> = { "X-Content-Type-Options": "nosniff", "X-Frame-Options": "SAMEORIGIN", "Referrer-Policy": "strict-origin-when-cross-origin" };
const withApi = (csp: string, api: URL): string => csp.split(";").map(part => {
  const words = part.trim().split(/\s+/).filter(w => !/\.sslip\.io$/.test(w));
  if (words[0] === "connect-src") words.push(api.origin, `wss://${api.host}`);
  if (words[0] === "frame-src") words.push(api.origin);
  return words.join(" ");
}).filter(Boolean).join("; ");
export const webHeaders = (vercelJson: string, api: URL): Record<string, string> => {
  try {
    const all = JSON.parse(vercelJson).headers.find((h: any) => h.source === "/(.*)").headers as Array<{ key: string; value: string }>;
    return Object.fromEntries(all.map(h => [h.key, h.key === "Content-Security-Policy" ? withApi(h.value, api) : h.value]));
  } catch (e) {
    logger.warn("Screens of the client: the security headers of vercel.json were not read; only the basic ones are sent");
    return BASIC;
  }
};

export const withTenantWeb = (app: RequestListener, env: NodeJS.ProcessEnv = process.env): RequestListener => {
  const dir = String(env.SERVE_WEB_DIR || "");
  const front = hostOf(env.FRONTEND_URL);
  const index = dir ? path.join(dir, "index.html") : "";
  if (!front || !index || front === hostOf(env.PUBLIC_URL) || !fs.existsSync(index)) return app;
  const api = new URL(String(env.PUBLIC_URL));
  const headersFile = path.join(dir, "headers.json");
  const headers = webHeaders(fs.existsSync(headersFile) ? fs.readFileSync(headersFile, "utf8") : "", api);
  // /env.js is a file of the same site (the policy forbids scripts written inside the page)
  const page = fs.readFileSync(index, "utf8").replace("<script", '<script src="/env.js"></script>\n    <script');
  const config = `window.ENV=${JSON.stringify({ VITE_BACKEND_URL: `${String(env.PUBLIC_URL).replace(/\/$/, "")}/` })};\n`;

  const web = express();
  web.disable("x-powered-by");
  web.use((_req, res, next) => { res.set(headers); next(); });
  web.get("/env.js", (_req, res) => res.set("Cache-Control", "no-store").type("application/javascript").send(config));
  web.get(["/", "/index.html"], (_req, res) => res.set("Cache-Control", "no-cache").type("html").send(page));
  web.use("/assets", express.static(path.join(dir, "assets"), { immutable: true, maxAge: "365d", fallthrough: false }));
  web.use(express.static(dir, { index: false }));
  // every other address is a screen (the router of the page decides which)
  web.get("*", (_req, res) => res.set("Cache-Control", "no-cache").type("html").send(page));

  return (req: IncomingMessage, res: ServerResponse) => {
    const host = String(req.headers.host || "").split(":")[0].toLowerCase();
    return host === front ? (web as unknown as RequestListener)(req, res) : app(req, res);
  };
};
