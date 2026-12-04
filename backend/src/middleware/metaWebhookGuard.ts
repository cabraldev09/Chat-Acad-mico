import { NextFunction, Request, Response } from "express";

import rateLimit from "./rateLimit";

// /webhooks/meta (Segurança G-05): the Meta sends its statuses in bursts and every delivery is signed, so it is not held by the limit of the
// other webhooks; but the route reads up to 5 MB of body before the signature can be checked. Three cheap guards come BEFORE the body is
// read: a delivery without a signature header in the Meta's format is refused at once (the body is never read); the answers that failed
// (bad signature, wrong verify token) are limited per address, so a stranger cannot keep making the server read big bodies; and a generous
// ceiling per address, far above a campaign's burst of real deliveries (which are signed and answered 200, so never count as failures).
const SIGNATURE = /^sha256=[0-9a-f]{64}$/i;

export const makeMetaWebhookGuard = (opts: { rateMax: number; failMax: number; windowMs?: number }) => {
  const windowMs = opts.windowMs || 60 * 1000;
  const ceiling = rateLimit({ windowMs, max: opts.rateMax });
  const failures = rateLimit({ windowMs, max: opts.failMax, failuresOnly: true });
  return (req: Request, res: Response, next: NextFunction): void => {
    ceiling(req, res, () =>
      failures(req, res, () => {
        if (req.method === "POST" && !SIGNATURE.test(String(req.headers["x-hub-signature-256"] || ""))) {
          res.sendStatus(401);
          return;
        }
        next();
      })
    );
  };
};

export const metaWebhookGuard = makeMetaWebhookGuard({
  rateMax: Number(process.env.META_WEBHOOK_RATE_MAX) || 3000,
  failMax: Number(process.env.META_WEBHOOK_FAIL_MAX) || 120
});
