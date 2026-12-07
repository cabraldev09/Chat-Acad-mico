import { createHmac } from "crypto";
import { Op } from "sequelize";
import Webhook from "../../models/Webhook";
import Delivery from "../../models/WebhookDelivery";
import { safeRequest } from "../../helpers/SafeUrl";
import { afterCommit } from "../../helpers/TransactionContext";
import { logger } from "../../utils/logger";
import { afterAttempt, isPaused, BREAKER_FAILURES } from "./Breaker";

export const WEBHOOK_EVENTS = ["message.received", "message.sent", "ticket.created", "ticket.updated", "ticket.closed", "contact.created", "lead.created", "lead.updated", "lead.stage_changed", "lead.won", "lead.lost", "lead.enrolled", "lead.merged", "task.created", "task.done", "note.created", "onboarding.done", "proposal.sent", "proposal.viewed", "payment.paid", "ai.handoff", "ai.unknown_question"];
// events with free text of a person: only a webhook that marks them one by one receives them, never "*" (all events) (X-1)
export const EXPLICIT_ONLY = ["note.created"];
export const listensTo = (events: unknown, event: string): boolean =>
  Array.isArray(events) && (events.includes(event) || (events.includes("*") && !EXPLICIT_ONLY.includes(event)));
let busy = false;

// Enqueue in the caller's transaction. Delivery failures never roll back business data.
const dispatchWebhook = async (event: string, data: unknown): Promise<void> => {
  const hooks = await Webhook.findAll({ where: { active: true } });
  const targets = hooks.filter(h => {
    try { return listensTo(JSON.parse(h.events), event); } catch (_) { return false; }
  });
  if (!targets.length) return;
  const payload = JSON.stringify({ event, timestamp: new Date().toISOString(), data });
  await Delivery.bulkCreate(targets.map(hook => ({ webhookId: hook.id, payload, status: "pending", attempts: 0, nextAttemptAt: new Date() })));
  afterCommit(() => { processWebhookQueue().catch(err => logger.warn(`Webhook queue: ${err.message}`)); });
};

// the administration is told once per pause (only the name of the webhook, never the address or the content)
const tellPaused = async (hook: Webhook): Promise<void> => {
  const { notify, adminIds } = await import("../NotificationServices/Notify");
  await notify(await adminIds(), {
    kind: "webhook_paused",
    level: "warning",
    title: "Webhook pausado",
    body: `O webhook "${hook.name}" falhou ${BREAKER_FAILURES} vezes seguidas e foi pausado por 1 hora. As entregas esperam e ele volta sozinho; confira o endereço em Integrações > Webhooks.`,
    link: "/integrations",
    dedupeKey: `webhook-paused:${hook.id}:${new Date(hook.pausedUntil || Date.now()).toISOString().slice(0, 13)}`
  });
};

export const processWebhookQueue = async (): Promise<void> => {
  if (busy) return;
  busy = true;
  try {
    // A process may have stopped during delivery. The receiver deduplicates by delivery id.
    await Delivery.update({ status: "pending", claimedAt: null }, { where: { status: "sending", claimedAt: { [Op.lt]: new Date(Date.now() - 60000) } } });
    const rows = await Delivery.findAll({ where: { status: "pending", nextAttemptAt: { [Op.lte]: new Date() } }, order: [["nextAttemptAt", "ASC"]], limit: 20 });
    for (const row of rows) {
      const [claimed] = await Delivery.update({ status: "sending", claimedAt: new Date() }, { where: { id: row.id, status: "pending" } });
      if (!claimed) continue;
      const hook = await Webhook.findByPk(row.webhookId);
      // the row was claimed by a where-update: its copy in memory still says "pending", so it is written back by id (an update of the copy
      // would skip a status that did not change for it and leave the delivery stuck in "sending" until the 60 s rescue)
      const save = (patch: Record<string, any>) => Delivery.update(patch, { where: { id: row.id } });
      if (!hook?.active) { await save({ status: "cancelled", claimedAt: null }); continue; }
      // a paused webhook (circuit breaker): the delivery waits for the end of the pause, without spending an attempt
      if (isPaused(hook)) { await save({ status: "pending", claimedAt: null, nextAttemptAt: hook.pausedUntil }); continue; }
      const payload = JSON.parse(row.payload);
      const headers: Record<string, string> = { "Content-Type": "application/json", "X-Whaticket-Event": payload.event, "X-Whaticket-Delivery": String(row.id) };
      if (hook.secret) headers["X-Whaticket-Signature"] = `sha256=${createHmac("sha256", hook.secret).update(row.payload).digest("hex")}`;
      let status = 0;
      let error: string | null = null;
      try {
        const response = await safeRequest({ url: hook.url, method: "POST", data: row.payload, headers, timeout: 10000, validateStatus: () => true, maxContentLength: 65536 });
        status = response.status;
        if (status < 200 || status >= 300) error = `HTTP ${status}`;
      } catch (err) { error = String(err.message).slice(0, 500); }
      const attempts = row.attempts + 1;
      await save({ status: !error ? "delivered" : attempts >= 8 ? "failed" : "pending", attempts, claimedAt: null, lastError: error, nextAttemptAt: new Date(Date.now() + Math.min(3600000, 5000 * 2 ** attempts)) });
      const breaker = afterAttempt(hook, !error);
      await hook.update({ lastStatus: status, lastError: breaker.justPaused ? `Pausado por 1 hora depois de ${BREAKER_FAILURES} falhas seguidas. Última: ${error}` : error, lastAt: new Date(), failStreak: breaker.failStreak, pausedUntil: breaker.pausedUntil });
      if (breaker.justPaused) await tellPaused(hook).catch(err => logger.warn(`Webhook ${hook.id} paused, notice not sent: ${err.message}`));
    }
    // Retain delivery diagnostics for 30 days, then bound queue storage growth.
    await Delivery.destroy({ where: { status: { [Op.in]: ["delivered", "cancelled"] }, updatedAt: { [Op.lt]: new Date(Date.now() - 30 * 86400000) } } });
  } finally { busy = false; }
};
export const startWebhookQueue = (): void => {
  processWebhookQueue().catch(err => logger.warn(`Webhook queue: ${err.message}`));
  setInterval(() => processWebhookQueue().catch(err => logger.warn(`Webhook queue: ${err.message}`)), 5000);
};
export default dispatchWebhook;
