import { NextFunction, Request, Response } from "express";

import AppError from "../errors/AppError";
import rateLimit from "./rateLimit";
import { logger } from "../utils/logger";

// /webhooks/meta (Segurança G-05): the Meta sends its statuses in bursts and every delivery is signed, so it is not held by the limit of the
// other webhooks; but the route reads the body before the signature can be checked. Three cheap guards come BEFORE the body is read:
//  - a delivery without a signature header in the Meta's format is refused at once (the body is never read);
//  - the answers that FAILED (bad signature, wrong verify token, unknown connection) are limited per address and per webhook address, so a
//    stranger cannot keep making the server read bodies. A failure counts only once its answer is known (Auditor R2): a burst of signed
//    deliveries of a campaign, answered 200, never counts, however many arrive together; and the failures of one connection with a wrong
//    App Secret (W-3) block only that connection's address, not the good deliveries of the others that come from the same Meta servers
//    (see markConnectionFailure; the administration is told in the bell);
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

// A failure of a connection that exists (its App Secret is not the Meta app's, or it has none) is a mistake of configuration, not an attack:
// the route marks it, and it counts only on the path of that connection. With several connections wrong, the sum per address would block
// the good deliveries of the others, which come from the same servers of the Meta (and the Meta retries for days: hours late, out of order).
// The sum per address counts only the signs of an attack: the 401 of this guard (no signature, or a malformed one), a 400 (an id that is
// not a number), a 404 (an id that is no connection) and a wrong verify token. A 5xx is our own fault: only on its path.
export type FailedConnection = { key: string; name?: string };
export const markConnectionFailure = (res: Response, key: string, name?: string): void => {
  res.locals.metaConnectionFailure = { key, name } as FailedConnection;
};

// a path blocked by the failures of a connection: in the log and in the bell of the administration (no secret, only which connection).
// Anyone who knows the URL can send a forged signature to /meta/<id of a connection>: the notice must not say that the App Secret is
// wrong (that would lead someone to change a right secret), only that the deliveries did not match, and how many addresses failed.
export type BlockedConnection = FailedConnection & { addresses: number };
export type BlockHandler = (connection: BlockedConnection) => void;

export const blockedNotice = ({ key, name, addresses }: BlockedConnection): { title: string; body: string; log: string } => {
  const who = key === "app" ? "o app da Meta (Conexões › App da Meta)" : `a conexão ${name ? `"${String(name).slice(0, 60)}" (#${key})` : `#${key}`}`;
  const many = addresses === 1 ? "1 endereço" : `${addresses} endereços diferentes`;
  return {
    title: `Webhook da Meta: ${who} recebeu entregas com assinatura que não confere`,
    body:
      "Se o App Secret no CRM está igual ao do app da Meta, pode ser tentativa externa — confira antes de trocar. " +
      `Falharam na última hora, até este aviso: ${many} (os bloqueios seguintes do dia vão só para o log, com a contagem). As entregas desse caminho ficam pausadas por alguns minutos; a Meta tenta de novo depois.`,
    log: `Meta webhook: ${who} bloqueada por assinaturas que não conferem (${many} na última hora; App Secret errado ou tentativa externa)`
  };
};

// one notice per connection per day of the company (its timezone, not UTC: UTC turned the day at 21 h in Brasília)
export const blockedDedupeKey = (key: string, now: Date, tz: string): string => `meta-secret:${key}:${now.toLocaleDateString("en-CA", { timeZone: tz })}`;

const notifyBlocked: BlockHandler = connection => {
  const notice = blockedNotice(connection);
  logger.warn(notice.log);
  Promise.all([import("../services/NotificationServices/Notify"), import("../helpers/AppTime")])
    .then(async ([{ notify, adminIds }, { getAppTz }]) =>
      notify(await adminIds(), {
        kind: "meta_webhook",
        level: "warning",
        title: notice.title,
        body: notice.body,
        link: "/connections",
        dedupeKey: blockedDedupeKey(connection.key, new Date(), getAppTz())
      })
    )
    .catch(err => logger.warn(`Meta webhook: aviso não enviado (${(err as Error).message})`));
};

// the addresses that failed for each connection in the last hour (only counted, never shown); a few per connection, capped
const ADDRESS_WINDOW_MS = 60 * 60 * 1000;
const ADDRESSES_MAX = 1000;

export const makeMetaWebhookGuard = (opts: { rateMax: number; failMax: number; windowMs?: number; onBlock?: BlockHandler }) => {
  const onBlock = opts.onBlock || notifyBlocked;
  const windowMs = opts.windowMs || 60 * 1000;
  const ceiling = rateLimit({ windowMs, max: opts.rateMax });
  const failures = new Map<string, { count: number; resetAt: number }>();
  const addressesOf = new Map<string, Map<string, number>>();
  setInterval(() => {
    const now = Date.now();
    failures.forEach((v, k) => {
      if (v.resetAt <= now) failures.delete(k);
    });
    addressesOf.forEach((ips, k) => {
      ips.forEach((until, ip) => {
        if (until <= now) ips.delete(ip);
      });
      if (!ips.size) addressesOf.delete(k);
    });
  }, windowMs).unref();
  const noteAddress = (connection: string, ip: string, at: number): number => {
    const ips = addressesOf.get(connection) || new Map<string, number>();
    if (ips.has(ip) || ips.size < ADDRESSES_MAX) ips.set(ip, at + ADDRESS_WINDOW_MS);
    addressesOf.set(connection, ips);
    let live = 0;
    ips.forEach(until => {
      if (until > at) live += 1;
    });
    return live;
  };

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
        // our own 429 does not count (it would keep the block alive); every other error answer does, on its path
        if (res.statusCode < 400 || res.statusCode === 429) return;
        const connection: FailedConnection | undefined = res.locals.metaConnectionFailure;
        // on the sum of the address, only the signs of an attack (not a connection set wrong, not our own 5xx)
        const counted = connection || res.statusCode >= 500 ? keys.slice(0, 1) : keys;
        const at = Date.now();
        const addresses = connection ? noteAddress(connection.key, ip, at) : 0;
        for (const [key, max] of counted) {
          const cur = failures.get(key);
          if (cur && cur.resetAt > at) cur.count += 1;
          else failures.set(key, { count: 1, resetAt: at + windowMs });
          if (connection && key === keys[0][0] && failures.get(key)!.count === max) onBlock({ ...connection, addresses });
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
