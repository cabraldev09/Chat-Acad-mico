import express, { NextFunction, Request, Response, Router } from "express";
import http from "http";

import { logger } from "../utils/logger";
import { requireInternalSecret } from "./secret";

// The internal HTTP server of a container: a second port (INTERNAL_PORT, 8081), reached only through the compose network (never published on the host,
// never behind Caddy). Everything it serves asks for the internal secret first. It is its own small app: none of the public routes is mounted here.
export const buildInternalApp = (router: Router): express.Express => {
  const app = express();
  app.disable("x-powered-by");
  app.use(requireInternalSecret);
  // files travel inline (base64) in the provider calls
  app.use(express.json({ limit: "400mb" }));
  app.use("/internal", router);
  app.use((_req: Request, res: Response) => { res.status(404).json({ error: "ERR_NOT_FOUND" }); });
  app.use((err: any, _req: Request, res: Response, _next: NextFunction) => {
    logger.warn(`Internal server: ${String(err?.message || err).slice(0, 200)}`);
    if (!res.headersSent) res.status(err?.type === "entity.too.large" ? 413 : 400).json({ error: "ERR_INVALID_PARAMETER" });
  });
  return app;
};

export const startInternalServer = (router: Router, port = Number(process.env.INTERNAL_PORT) || 8081): http.Server => {
  const server = http.createServer(buildInternalApp(router));
  // a copy of the history or a big file may take minutes: no server-side timeouts (the client has its own)
  server.requestTimeout = 0;
  server.headersTimeout = 60000;
  server.keepAliveTimeout = 65000;
  server.listen(port, () => logger.info(`Internal server started on port: ${port}`));
  return server;
};
