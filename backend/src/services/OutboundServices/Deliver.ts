import { isReactiveReply } from "../../helpers/ReactiveReply";
import { AsyncLocalStorage } from "async_hooks";
import { randomUUID } from "crypto";
import { Op } from "sequelize";
import sequelize from "../../database";
import Ticket from "../../models/Ticket";
import Contact from "../../models/Contact";
import Whatsapp from "../../models/Whatsapp";
import Message from "../../models/Message";
import OutboundDelivery from "../../models/OutboundDelivery";
import { getSetting } from "../../helpers/AppSettings";
import { dayBounds, monthStartApp } from "../../helpers/AppTime";
import { estimateSendUsd, SendCategory } from "../ChannelServices/MetaRates";
import AppError from "../../errors/AppError";
import { isWithinBusinessHours } from "../AutomationServices/BusinessHours";
import { inMessagingWindow, validateTemplate } from "./Policy";
import { lastInboundAt } from "./LastInbound";
import { inHumanAgentWindow, withHumanAgentTag } from "../../helpers/HumanAgentTag";
import { currentActorId } from "../../helpers/Actor";
import { automatedSentToday, autoCapState, onAutoCapReached, qrAutoDailyCap, warnAutoCap } from "../SafetyServices/SendGuard";
import { logger } from "../../utils/logger";

const context = new AsyncLocalStorage<number>();
// Only errors that prove the provider did not accept the message are safe to retry.
// Generic send errors can hide a timeout after provider acceptance and must stay uncertain.
// ERR_WHATSAPP_UNAVAILABLE: the request never reached the whatsapp container (APP_ROLE=api), so nothing went out
const REFUSALS = ["ERR_REPLY_WINDOW_CLOSED", "ERR_RATE_LIMITED", "ERR_WAPP_NOT_INITIALIZED", "ERR_PROVIDER_REFUSED", "ERR_WHATSAPP_UNAVAILABLE"];
export interface SendPolicy {
  key?: string;
  automated?: boolean;
  // a message of a campaign: held by the campaign's own daily ceiling (SendGuard warm-up), outside the cap of automatic messages
  campaign?: boolean;
  optOutNotice?: boolean;
  outsideHoursNotice?: boolean;
  template?: { name: string; language: string; params: string[]; header?: { type: "document"; mediaId: string; filename: string } } | null;
  // ESP-021, 3A: the only way a template of the slips goes out while outbound_allow_templates is off. Set ONLY by the service that sends an
  // approved batch of slips (never built from a request): with billets_templates_enabled on and the name among the saved templates of the
  // slips. Campaigns, the tutoring and everything else stay behind the global switch.
  allowScope?: "billets" | null;
  // who the send is for (default: the person of the request, or the creator of the campaign the worker is sending)
  userId?: number | null;
  // typed by a person of the team (SendWhatsAppMessage and SendWhatsAppMedia with an author and not automated): only such a send may use
  // the HUMAN_AGENT tag of Instagram and Messenger (helpers/HumanAgentTag)
  byHuman?: boolean;
}

// the scope "billets" (3A): the switch of the slips on, and a template saved for them
export const billetScopeAllows = async (options: Pick<SendPolicy, "allowScope" | "template">): Promise<boolean> => {
  if (options.allowScope !== "billets" || !options.template) return false;
  if (await getSetting("billets_templates_enabled", "false") !== "true") return false;
  const { billetTemplateNames } = await import("../BilletServices/Templates");
  return (await billetTemplateNames()).has(options.template.name);
};

export const deliver = async <T extends { id: any }>(ticket: Ticket, options: SendPolicy, send: () => Promise<T>): Promise<T> => {
  // Nested calls from SendToContact are already reserved; direct inbox/bot sends use the same gate.
  if (context.getStore() === ticket.id) return send();
  const key = options.key || randomUUID();
  const prior = await OutboundDelivery.findOne({ where: { key } });
  if (prior) {
    if (prior.contactId !== ticket.contactId || prior.whatsappId !== ticket.whatsappId) throw new AppError("ERR_DELIVERY_KEY_CONFLICT", 409);
    if (prior.status === "sent" && prior.externalId) return { id: prior.externalId } as T;
    // the channel refused it before anything went out: the same key may try again
    if (prior.status === "refused") await prior.destroy();
    else throw new AppError("ERR_DELIVERY_UNCERTAIN", 409);
  }
  const [contact, whatsapp] = await Promise.all([Contact.findByPk(ticket.contactId), Whatsapp.findByPk(ticket.whatsappId)]);
  if (!contact || !whatsapp) throw new AppError("ERR_NO_WAPP_FOUND", 404);
  if (contact.optOut && !options.optOutNotice) throw new AppError("ERR_CONTACT_OPTED_OUT", 409);
  if (options.automated && !options.optOutNotice && !options.outsideHoursNotice && !isReactiveReply() && !isWithinBusinessHours(whatsapp)) throw new AppError("ERR_OUTSIDE_BUSINESS_HOURS", 409);
  const channel = whatsapp.channel || "whatsapp";
  const inboundAt = await lastInboundAt(contact.id, whatsapp.id);
  let humanAgent = false;
  if (options.template) {
    if (channel !== "whatsapp_cloud" || !validateTemplate(options.template)) throw new AppError("ERR_TEMPLATE_INVALID", 400);
    if (await getSetting("outbound_allow_templates", "false") !== "true" && !(await billetScopeAllows(options))) throw new AppError("ERR_TEMPLATES_NOT_AUTHORIZED", 409);
  } else if (!inMessagingWindow(channel, inboundAt)) {
    // Instagram and Messenger: a person may answer until 7 days with the tag HUMAN_AGENT, when the administration turned it on
    humanAgent = !!options.byHuman && !options.automated && inHumanAgentWindow(channel, inboundAt) && (await getSetting("outbound_meta_human_agent", "false")) === "true";
    if (!humanAgent) throw new AppError("ERR_MESSAGING_WINDOW_CLOSED", 409);
  }
  const meta = ["whatsapp_cloud", "instagram", "messenger"].includes(channel);
  // the category of this send: the template's (as the Meta last classified it) or an answer inside the 24 h
  let category: SendCategory | null = null;
  if (meta) category = options.template ? await (await import("../CampaignServices/Templates")).categoryOf(options.template.name) : "SERVICE";
  const [templateUsd, serviceUsd, dailyMessages, dailyUsd, monthlyUsd] = await Promise.all([
    getSetting("outbound_meta_template_usd", ""), getSetting("outbound_meta_service_usd", ""),
    getSetting("outbound_daily_messages", "0"), getSetting("outbound_daily_usd", "0"), getSetting("outbound_monthly_usd", "0")
  ]);
  // only the Meta channels count against the month (a QR Code send has no cost of the Meta)
  const monthStart = meta ? monthStartApp() : new Date();
  const counted = { [Op.in]: ["sending", "sent", "uncertain"] };
  // the answers of this number in the month: the first 1.000 are free
  const serviceUsedThisMonth = channel === "whatsapp_cloud" && category === "SERVICE"
    ? await OutboundDelivery.count({ where: { whatsappId: whatsapp.id, category: "SERVICE", status: counted, createdAt: { [Op.gte]: monthStart } } as any })
    : 0;
  const rate = meta && category ? estimateSendUsd({ channel, category, serviceUsedThisMonth, templateUsd, serviceUsd }) : null;
  // the daily cap of automatic sends of a QR Code number (SendGuard): AI, flows, follow-ups, cadences and reminders. A person's send
  // never counts and is never stopped; the notice that confirms an opt-out always goes; a campaign has its own ceiling.
  const autoCounted = !!options.automated && !options.campaign;
  const cap = autoCounted && !options.optOutNotice && channel === "whatsapp" ? await qrAutoDailyCap() : 0;
  let autoSent = 0;
  const row = await sequelize.transaction(async transaction => {
    if (sequelize.getDialect() === "postgres") await sequelize.query("SELECT pg_advisory_xact_lock(918272)", { transaction });
    const concurrent = await OutboundDelivery.findOne({ where: { key }, transaction });
    if (concurrent) throw new AppError(concurrent.contactId !== ticket.contactId || concurrent.whatsappId !== ticket.whatsappId ? "ERR_DELIVERY_KEY_CONFLICT" : "ERR_DELIVERY_UNCERTAIN", 409);
    const where = { createdAt: { [Op.gte]: dayBounds().start }, status: counted };
    if (Number(dailyMessages) > 0 && await OutboundDelivery.count({ where, transaction }) >= Number(dailyMessages)) throw new AppError("ERR_OUTBOUND_BUDGET", 409);
    if (meta && Number(dailyUsd) > 0) {
      if (rate === null) throw new AppError("ERR_OUTBOUND_RATE_REQUIRED", 409);
      const spent = Number(await OutboundDelivery.sum("estimatedUsd", { where, transaction }) || 0);
      if (spent + rate > Number(dailyUsd)) throw new AppError("ERR_OUTBOUND_BUDGET", 409);
    }
    // the cap of the month (Operação e custos): what was estimated since the first day of the month, plus this message
    if (meta && rate && Number(monthlyUsd) > 0) {
      const spent = Number(await OutboundDelivery.sum("estimatedUsd", { where: { createdAt: { [Op.gte]: monthStart }, status: counted }, transaction }) || 0);
      if (spent + rate > Number(monthlyUsd)) throw new AppError("ERR_OUTBOUND_MONTH_BUDGET", 409);
    }
    if (cap > 0) {
      autoSent = await automatedSentToday(whatsapp.id, transaction);
      if (autoCapState(autoSent, cap) === "block") throw new AppError("ERR_QR_AUTO_DAILY_CAP", 409);
    }
    return OutboundDelivery.create({ key, ticketId: ticket.id, contactId: contact.id, whatsappId: whatsapp.id, channel, category, status: "sending", estimatedUsd: rate, userId: options.userId ?? currentActorId(), automated: autoCounted } as any, { transaction });
  }).catch(async err => {
    // the robot that tried does not fail in silence: the conversation goes to the team and the managers are told
    if (err instanceof AppError && err.message === "ERR_QR_AUTO_DAILY_CAP") await onAutoCapReached(ticket.id, whatsapp, cap).catch(e => logger.warn(`Auto cap handoff of ticket ${ticket.id} failed: ${e}`));
    throw err;
  });
  if (cap > 0 && autoCapState(autoSent, cap) === "warn") void warnAutoCap(whatsapp, autoSent + 1, cap).catch(e => logger.warn(`Auto cap warning failed: ${e}`));
  try {
    const result = await context.run(ticket.id, () => (humanAgent ? withHumanAgentTag(send) : send()));
    await row.update({ status: "sent", externalId: String(result.id), error: null });
    return result;
  } catch (err) {
    // the channel said no (it answered with a refusal, nothing reached the phone): "refused", and a retry with the same key may go.
    // A timeout or a persistence failure after sending is not proof of non-delivery: "uncertain", never sent again by itself.
    const refused = err instanceof AppError && REFUSALS.includes(err.message);
    await row.update({ status: refused ? "refused" : "uncertain", error: String(err.message || err).slice(0, 500) });
    throw err;
  }
};
