import { Request, Response } from "express";

import AppError from "../errors/AppError";
import { logger } from "../utils/logger";
import { decode, encode } from "./wire";

// The "whatsapp" container's side of RemoteProvider: runs the operation on the real provider and answers with its result or its error.
// Only the names the real provider has can be called (never an inherited or a made-up one).
export interface ProviderServerDeps {
  provider: Record<string, any>;
  // true once this process owns the leader lock (the QR sessions are here): before that, and in a copy that lost the lock, nothing is done
  isLeader: () => boolean;
  // the "init" call carries only the id: the row is read here
  loadWhatsapp: (id: number) => Promise<any | null>;
  // while a copy of the history runs (the number must not be restarted by the watchdog)
  historyMark?: (id: number, on: boolean) => void;
}

const errorBody = (err: any) => {
  const app = err instanceof AppError;
  return { kind: app ? "app" : "error", message: String(err?.message || err).slice(0, 500), ...(app ? { statusCode: err.statusCode, data: err.data } : {}) };
};

export const providerCallHandler = (deps: ProviderServerDeps) => async (req: Request, res: Response): Promise<void> => {
  const method = String(req.params.method || "");
  const fn = Object.prototype.hasOwnProperty.call(deps.provider, method) ? deps.provider[method] : undefined;
  if (typeof fn !== "function") {
    res.status(404).json({ error: { kind: "app", message: "ERR_NOT_FOUND", statusCode: 404 } });
    return;
  }
  if (!deps.isLeader()) {
    // not the container that owns the sessions: nothing is started or sent from here (two containers on one login get the number flagged)
    res.status(503).json({ error: { kind: "app", message: "ERR_WHATSAPP_NOT_LEADER", statusCode: 503 } });
    return;
  }
  const args: any[] = Array.isArray(req.body?.args) ? decode(req.body.args) : [];
  try {
    if (method === "init") {
      const row = await deps.loadWhatsapp(Number(args[0]));
      if (!row) throw new AppError("ERR_NO_WAPP_FOUND", 404);
      await fn(row);
      res.json({ result: null });
      return;
    }
    if (method === "importChats") {
      const id = Number(args[0]);
      res.status(200).set({ "content-type": "application/x-ndjson", "cache-control": "no-store" });
      // each chat is written and the call goes on only when the network took it (so a slow reader slows the phone reading down too)
      const write = (line: unknown): Promise<void> => new Promise(resolve => { if (res.write(`${JSON.stringify(line)}\n`)) resolve(); else res.once("drain", () => resolve()); });
      let closed = false;
      res.on("close", () => { closed = true; });
      deps.historyMark?.(id, true);
      try {
        const summary = await fn(
          id,
          args[1],
          async (chat: unknown) => { if (closed) throw new Error("the api container went away"); await write({ chat: encode(chat) }); },
          (done: number, total: number) => { if (!closed) res.write(`${JSON.stringify({ progress: [done, total] })}\n`); }
        );
        await write({ done: summary ?? null });
      } catch (err) {
        if (!closed) await write({ error: errorBody(err) });
      } finally {
        deps.historyMark?.(id, false);
        res.end();
      }
      return;
    }
    const result = await fn(...args);
    res.json({ result: encode(result === undefined ? null : result) });
  } catch (err) {
    // a failure of the operation itself (a number that is not on WhatsApp, a session not open): the same error the caller would have had in one process
    logger.warn(`WhatsApp provider ${method} failed: ${String((err as any)?.message || err).slice(0, 200)}`);
    if (!res.headersSent) res.status(err instanceof AppError ? err.statusCode : 500).json({ error: errorBody(err) });
  }
};
