import { createHash } from "crypto";
import { Op } from "sequelize";

import MetaWebhookEvent from "../../models/MetaWebhookEvent";
import Whatsapp from "../../models/Whatsapp";
import { getConfig } from "../../channels/types";
import { logger } from "../../utils/logger";
import { limiter } from "../../helpers/Concurrency";
import { beat } from "../../helpers/WorkerBeat";

// The webhooks of the Meta are stored before the 200 (see the routes) and processed here: right away, and again every few seconds for
// what failed or was left behind by a restart. Up to 5 tries, waiting longer each time; a message already saved is skipped by its id.
const MAX_ATTEMPTS = 5;
const STUCK_MS = 2 * 60000;

export const webhookKey = (whatsappId: number | null, raw: Buffer | string | undefined, body: unknown): string =>
  createHash("sha256").update(`${whatsappId || "app"}:`).update(raw && (raw as any).length ? (raw as any) : JSON.stringify(body || {})).digest("hex");

// stores the delivery (a repeated one is the same row) and says whether it is new
export const storeWebhook = async (whatsappId: number | null, raw: Buffer | undefined, body: unknown): Promise<MetaWebhookEvent> => {
  const key = webhookKey(whatsappId, raw, body);
  const [row] = await MetaWebhookEvent.findOrCreate({
    where: { key },
    defaults: { key, whatsappId, body: JSON.stringify(body || {}), status: "pending", attempts: 0, nextAt: new Date() } as any
  });
  return row;
};

// the connection an entry of the app webhook belongs to: a Page (object "page") is a Messenger connection made by the Facebook login, by
// the Page id; anything else is an Instagram account connected by the login, by its account id
export const connectionForEntry = <W extends { channel: string }>(connections: W[], object: string | undefined, entryId: unknown, configOf: (w: W) => Record<string, any> = w => getConfig(w as any)): W | null =>
  connections.find(w => {
    const c = configOf(w);
    if (object === "page") return w.channel === "messenger" && c.mode === "fb_login" && String(c.pageId) === String(entryId);
    // an official number connected by "Entrar com o Facebook" (Cadastro Incorporado): the entry is its WhatsApp Business account; the number
    // of each event is found after (channels/CloudRouting, only among the numbers of the same app)
    if (object === "whatsapp_business_account") return w.channel === "whatsapp_cloud" && !!c.wabaId && String(c.wabaId) === String(entryId);
    return w.channel === "instagram" && c.mode === "oauth" && String(c.igUserId) === String(entryId);
  }) || null;

// the app webhook (Instagram and Facebook Pages by login): each entry goes to the connection of its account or Page
const processApp = async (body: any): Promise<void> => {
  const { processMetaWebhook } = await import("../../channels/meta");
  const channelOf: Record<string, string> = { page: "messenger", whatsapp_business_account: "whatsapp_cloud" };
  const connections = await Whatsapp.findAll({ where: { channel: channelOf[String(body?.object)] || "instagram" } as any });
  let first: unknown = null;
  for (const entry of body?.entry || []) {
    const whatsapp = connectionForEntry(connections, body?.object, entry.id);
    if (!whatsapp) {
      logger.warn(`Meta app webhook: no connection for ${body?.object === "page" ? "page" : "account"} ${entry.id}`);
      continue;
    }
    try {
      // eslint-disable-next-line no-await-in-loop
      await processMetaWebhook(whatsapp, { entry: [entry] }, true);
    } catch (err) {
      if (!first) first = err;
    }
  }
  if (first) throw first;
};

export const processEvent = async (id: number): Promise<void> => {
  // claimed by one worker only: a slow event is not processed twice
  const [claimed] = await MetaWebhookEvent.update({ status: "processing" } as any, { where: { id, status: "pending" } as any });
  if (!claimed) return;
  const row = await MetaWebhookEvent.findByPk(id);
  if (!row) return;
  try {
    const body = JSON.parse(row.body || "{}");
    if (row.whatsappId) {
      const whatsapp = await Whatsapp.findByPk(row.whatsappId);
      // the connection was removed: nothing to deliver to
      if (whatsapp) {
        const { processMetaWebhook } = await import("../../channels/meta");
        await processMetaWebhook(whatsapp, body, true);
      }
    } else await processApp(body);
    await MetaWebhookEvent.update({ status: "done", processedAt: new Date(), error: null } as any, { where: { id } });
  } catch (err) {
    const attempts = (row.attempts || 0) + 1;
    const last = attempts >= MAX_ATTEMPTS;
    logger.warn(`Meta webhook ${id} failed (attempt ${attempts}${last ? ", giving up" : ""}): ${(err as Error)?.message || err}`);
    await MetaWebhookEvent.update(
      { status: last ? "failed" : "pending", attempts, error: String((err as Error)?.message || err).slice(0, 500), nextAt: new Date(Date.now() + 10000 * 2 ** attempts) } as any,
      { where: { id } }
    );
  }
};

// at most META_WEBHOOK_CONCURRENCY (4) deliveries processed at the same time: a burst of the Meta (a campaign's statuses) waits in line
// instead of taking every connection of the database; each one is already stored, so nothing is lost while it waits
const runLimited = limiter(Number(process.env.META_WEBHOOK_CONCURRENCY) || 4);

// processes now, without waiting for the sweep (the route calls this after the 200)
export const kickWebhook = (id: number): void => {
  runLimited(() => processEvent(id)).catch(err => logger.error(`Meta webhook ${id}: ${err}`));
};

const SWEEP_MS = Number(process.env.META_WEBHOOK_SWEEP_MS) || 10000;
let running = false;
export const sweepWebhooks = async (): Promise<void> => {
  if (running) return;
  running = true;
  try {
    // left in "processing" by a restart in the middle: back to the queue
    await MetaWebhookEvent.update({ status: "pending" } as any, { where: { status: "processing", updatedAt: { [Op.lt]: new Date(Date.now() - STUCK_MS) } } as any });
    const due = await MetaWebhookEvent.findAll({ where: { status: "pending", nextAt: { [Op.lte]: new Date() } } as any, order: [["id", "ASC"]], limit: 20, attributes: ["id"] });
    for (const row of due) {
      // eslint-disable-next-line no-await-in-loop
      await runLimited(() => processEvent(row.id));
    }
    // a sweep that ended: the sign of life of this task (one that hangs or fails before here shows as stopped in /health?deep=1)
    beat("webhooks-meta", SWEEP_MS);
  } catch (err) {
    logger.error(`Meta webhook sweep: ${err}`);
  } finally {
    running = false;
  }
};

export const startMetaWebhookQueue = (): void => {
  sweepWebhooks().catch(() => undefined);
  setInterval(sweepWebhooks, SWEEP_MS);
};
