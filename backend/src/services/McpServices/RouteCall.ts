import { Request } from "express";

import AppError from "../../errors/AppError";

// Runs a route of the app (its guards and its controller, in order) as the person of the MCP request: the same code the screen calls, so
// the rules of the role and of the polos are exactly the app's. An answer of error (4xx/5xx) becomes an AppError with its code.
type Handler = (req: any, res: any, next: (err?: any) => void) => any;
export const callRoute = async (req: Request, handlers: Handler[], input: { params?: any; body?: any; query?: any }): Promise<{ status: number; body: any }> => {
  const sub: any = {
    user: req.user,
    apiToken: (req as any).apiToken,
    mcpCaller: (req as any).mcpCaller,
    params: input.params || {},
    body: input.body || {},
    query: input.query || {},
    headers: {},
    ip: req.ip,
    get: () => undefined,
    header: () => undefined
  };
  const out = { status: 200, body: undefined as any };
  const res: any = {
    statusCode: 200,
    status(code: number) { out.status = code; this.statusCode = code; return this; },
    json(v: any) { out.body = v; return this; },
    send(v: any) { out.body = v; return this; },
    end() { return this; },
    set() { return this; },
    setHeader() { return this; },
    on() { return this; }
  };
  for (const handler of handlers) {
    let advanced = false;
    // eslint-disable-next-line no-await-in-loop
    await new Promise<void>((resolve, reject) => {
      const next = (err?: any) => { advanced = true; if (err) reject(err); else resolve(); };
      Promise.resolve()
        .then(() => handler(sub, res, next))
        .then(() => { if (!advanced) resolve(); }, reject);
    });
    if (!advanced) break;
  }
  if (out.status >= 400) {
    const b = out.body || {};
    throw new AppError(typeof b.error === "string" && /^ERR_[A-Z0-9_]+$/.test(b.error) ? b.error : "ERR_MCP_ACTION_FAILED", out.status, Array.isArray(b.issues) ? { issues: b.issues } : undefined);
  }
  return out;
};

