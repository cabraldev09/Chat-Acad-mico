import { NextFunction, Request, Response } from "express";

import AppError from "../errors/AppError";
import rateLimit from "./rateLimit";

// /webhooks/meta (Segurança G-05): the Meta sends its statuses in bursts and every delivery is signed, so it is not held by the limit of the
// other webhooks; but the route reads the body before the signature can be checked. Three cheap guards come BEFORE the body is read:
//  - a delivery without a signature header in the Meta's format is refused at once (the body is never read);
//  - the answers that FAILED (bad signature, wrong verify token, unknown connection) are limited per address and per webhook address, so a
//    stranger cannot keep making the server read bodies. A failure counts only once its answer is known (Auditor R2): a burst of signed
//    deliveries of a campaign, answered 200, never counts, however many arrive together; and the failures of one connection with a wrong
//    App Secret (W-3) block only that connection's address, not the good deliveries of the others that come from the same Meta servers;
//  - a generous ceiling per address, far above a campaign's burst of real deliveries.
const SIGNATURE = /^sha256=[0-9a-f]{64}$/i;

// the requests of the Meta under /webhooks, in any case (Express matches /META as /meta: a test that minded the case let /META skip the
// guard and read 5 MB, Segurança W-1)
export const isMetaWebhookPath = (path: string): boolean => /^\/meta(\/|$)/i.test(String(path || ""));
// the largest body the Meta delivers (W-2): a forged signature in the right format makes the server read at most this
// (the Meta says "up to 3 MB" for WhatsApp, with no margin if it means MiB, and the same route receives Messenger and Instagram, with no
// official limit: 4 MB, Auditor)
export const metaBodyLimit = (): string => process.env.META_WEBHOOK_BODY_LIMIT || "4mb";

// the failures of one address, all its paths together, may reach this many times the limit of one path
export const IP_FACTOR = 4;

export const makeMetaWebhookGuard = (opts: { rateMax: number; failMax: number; windowMs?: number }) => {
  const windowMs = opts.windowMs || 60 * 1000;
  const ceiling = rateLimit({ windowMs, max: opts.rateMax });
  const failures = new Map<string, { count: number; resetAt: number }>();
  setInterval(() => {
    const now = Date.now();
    failures.forEach((v, k) => {
      if (v.resetAt <= now) failures.delete(k);
    });
  }, windowMs).unref();

  return (req: Request, res: Response, next: NextFunction): void => {
    ceiling(req, res, () => {
      // two counters of failures, both counted after the answer: per address + path (the path in lower case, Express matches /META as
      // /meta; cut short), so a connection with a wrong App Secret blocks only itself; and per address, all the paths together, with a
      // ceiling of 4 × failMax (Segurança W-7: changing /meta/1, /meta/2... gave a new quota per path)
      const ip = req.ip || "unknown";
      const keys: Array<[string, number]> = [[`${ip}|${String(req.path || "").toLowerCase().slice(0, 40)}`, opts.failMax], [`${ip}|*`, IP_FACTOR * opts.failMax]];
      const now = Date.now();
      for (const [key, max] of keys) {
        const entry = failures.get(key);
        if (entry && entry.resetAt > now && entry.count >= max) {
          res.setHeader("Retry-After", Math.ceil((entry.resetAt - now) / 1000));
          throw new AppError("ERR_TOO_MANY_REQUESTS", 429);
        }
      }
      res.on("finish", () => {
        // our own 429 does not count (it would keep the block alive); every other error answer does
        if (res.statusCode < 400 || res.statusCode === 429) return;
        const at = Date.now();
        for (const [key] of keys) {
          const cur = failures.get(key);
          if (cur && cur.resetAt > at) cur.count += 1;
          else failures.set(key, { count: 1, resetAt: at + windowMs });
        }
      });
      if (req.method === "POST" && !SIGNATURE.test(String(req.headers["x-hub-signature-256"] || ""))) {
        res.sendStatus(401);
        return;
      }
      next();
    });
  };
};

export const metaWebhookGuard = makeMetaWebhookGuard({
  rateMax: Number(process.env.META_WEBHOOK_RATE_MAX) || 3000,
  failMax: Number(process.env.META_WEBHOOK_FAIL_MAX) || 120
});
