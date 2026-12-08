import { Op } from "sequelize";

import AppError from "../../errors/AppError";
import Campaign from "../../models/Campaign";
import CampaignShipping from "../../models/CampaignShipping";
import Message from "../../models/Message";
import Ticket from "../../models/Ticket";
import Whatsapp from "../../models/Whatsapp";
import { getIO } from "../../libs/socket";
import { logger } from "../../utils/logger";
import { startOfTodayApp } from "../../helpers/AppTime";

// Protection for unofficial (QR code) WhatsApp connections. WhatsApp bans
// numbers that behave like bots: instant replies, bursts, cold mass messages
// from a young number, ignoring opt-outs. Everything that sends through such a
// connection goes through this module.

export const BOT_MARK = "‎";

const MIN_GAP_MS = 1500; // between any two sends on one connection
const MIN_GAP_AUTOMATED_MS = 1800;
const MAX_PER_MINUTE = 20;
const MAX_WAIT_MS = 25000; // longer than this and we refuse instead of queueing
const BREAKER_THRESHOLD = 5; // consecutive failures
const TYPING_MIN_MS = 1000;
const TYPING_CAP_MS = 3000;
const TYPING_JITTER_MS = 500;

// the fixed pace of a QR Code number, shown on the screen Conexões (read only)
export const SEND_PACE = {
  gapMs: MIN_GAP_MS,
  automatedGapMs: MIN_GAP_AUTOMATED_MS,
  perMinute: MAX_PER_MINUTE,
  typingMinMs: TYPING_MIN_MS,
  typingMaxMs: TYPING_CAP_MS + TYPING_JITTER_MS
};

const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));
const rand = (min: number, max: number) => Math.floor(min + Math.random() * (max - min + 1));

export const isUnofficial = (whatsapp: Pick<Whatsapp, "channel">): boolean =>
  (whatsapp.channel || "whatsapp") === "whatsapp";

const sentAt = new Map<number, number[]>();
const failures = new Map<number, number>();

// ---------------------------------------------------------------- pacing

// Waits until this connection may send again. Throws when it would have to
// wait too long (the caller reports the failure instead of piling up sends).
export const paceSend = async (
  whatsapp: Whatsapp,
  automated: boolean
): Promise<void> => {
  if (!isUnofficial(whatsapp)) return;

  const started = Date.now();
  for (;;) {
    const now = Date.now();
    const recent = (sentAt.get(whatsapp.id) || []).filter(t => now - t < 60000);
    const last = recent[recent.length - 1] || 0;
    const gap = automated ? MIN_GAP_AUTOMATED_MS : MIN_GAP_MS;

    let wait = Math.max(0, last + gap - now);
    if (recent.length >= MAX_PER_MINUTE) {
      wait = Math.max(wait, recent[0] + 60000 - now);
    }

    if (wait <= 0) {
      recent.push(now);
      sentAt.set(whatsapp.id, recent);
      return;
    }
    if (now - started + wait > MAX_WAIT_MS) {
      throw new AppError("ERR_RATE_LIMITED", 429);
    }
    await sleep(wait + rand(0, 400));
  }
};

// How long a person would take to type this (1s to 3.5s): the lead just wrote and is waiting, so the "typing…" is short
export const typingDelay = (text: string): number =>
  Math.min(TYPING_CAP_MS, TYPING_MIN_MS + text.length * 15) + rand(0, TYPING_JITTER_MS);

// ------------------------------------------------------------- limits

const ageInDays = (whatsapp: Whatsapp): number => {
  const since = whatsapp.connectedSince || whatsapp.createdAt;
  return Math.max(0, (Date.now() - new Date(since).getTime()) / 86400000);
};

// New numbers must warm up: the daily ceiling grows with the connection age.
export const dailyColdLimit = (whatsapp: Whatsapp): number => {
  const age = ageInDays(whatsapp);
  if (age < 7) return 20;
  if (age < 14) return 40;
  if (age < 30) return 80;
  return 150;
};

const startOfToday = (): Date => startOfTodayApp();

// how many campaign messages this connection sent today: one counted query, kept 20 s per connection (asked for every recipient of a
// campaign); each send that goes out adds one to the kept number, so the daily limit stays exact in between
const sentCache = new Map<number, { at: number; day: number; n: number }>();
export const sentTodayByCampaigns = async (whatsappId: number): Promise<number> => {
  const day = startOfToday().getTime();
  const kept = sentCache.get(whatsappId);
  if (kept && kept.day === day && Date.now() - kept.at < 20000) return kept.n;
  const campaigns = await Campaign.findAll({ where: { whatsappId }, attributes: ["id"] });
  const n = campaigns.length
    ? await CampaignShipping.count({ where: { campaignId: { [Op.in]: campaigns.map(c => c.id) }, status: "sent", sentAt: { [Op.gte]: startOfToday() } } })
    : 0;
  sentCache.set(whatsappId, { at: Date.now(), day, n });
  return n;
};
export const countCampaignSend = (whatsappId: number): void => {
  const kept = sentCache.get(whatsappId);
  if (kept) kept.n += 1;
};

export const hasConversed = async (contactId: number, whatsappId?: number): Promise<boolean> => {
  const incoming = await Message.count({
    where: { fromMe: false },
    include: [
      {
        model: Ticket,
        as: "ticket",
        attributes: [],
        where: { contactId, ...(whatsappId ? { whatsappId } : {}) },
        required: true
      }
    ]
  });
  return incoming > 0;
};

// Decides whether a campaign message may go out through this connection.
// Returns a human-readable reason when it must not.
export interface SendBlock {
  // "contact": skip this recipient; "daily": hold the whole campaign until tomorrow
  kind: "contact" | "daily";
  reason: string;
}

export const checkCampaignSend = async (
  whatsapp: Whatsapp,
  // null = number we have never seen (so, by definition, a cold contact)
  contact: { id: number; optOut?: boolean; consentAt?: Date | null; blockedAt?: Date | null } | null
): Promise<SendBlock | null> => {
  // blocked by the team (spam): never receives a campaign
  if (contact?.blockedAt) {
    return { kind: "contact", reason: "Contato bloqueado pela equipe." };
  }
  if (contact?.optOut) {
    return { kind: "contact", reason: "Contato pediu para não receber mensagens (SAIR)." };
  }
  if (!contact?.consentAt) {
    return { kind: "contact", reason: "Bloqueado: não há consentimento registrado para este contato." };
  }
  if (!isUnofficial(whatsapp)) return null;

  // warm = the person already wrote to THIS number (a reply on another connection does not make a number known to this one)
  const warm = contact ? await hasConversed(contact.id, whatsapp.id) : false;
  if (!warm && whatsapp.riskMode !== "relaxed") {
    return {
      kind: "contact",
      reason:
        "Bloqueado: contato nunca respondeu e a conexão não oficial está em modo seguro. Use a API oficial (Cloud) para contatos novos."
    };
  }

  const limit = dailyColdLimit(whatsapp) * (warm ? 2 : 1);
  const sent = await sentTodayByCampaigns(whatsapp.id);
  if (sent >= limit) {
    return {
      kind: "daily",
      reason: `Limite diário de campanhas desta conexão atingido (${limit}). Continua amanhã.`
    };
  }
  return null;
};

// ------------------------------------------- daily cap of automatic sends

// Every automatic send of a QR Code number (AI replies, flows, follow-ups, cadences, reminders) counts against a daily cap
// (setting qr_auto_daily_cap, 0 = no cap). Human sends never count and are never stopped.
// Default 300: the most the warm-up above lets a mature number (30+ days) send in campaigns to people who already talked to
// it (150 x 2). More automatic messages than that in one day is the bot-like volume that gets QR numbers banned; a number
// that really needs more should move to the official API (Cloud), where this cap does not apply.
export const QR_AUTO_DAILY_CAP_DEFAULT = 300;
export const QR_AUTO_WARN_RATIO = 0.8;

// sent = automatic sends of this number today BEFORE this one. "warn": this send reaches 80% of the cap; "block": the cap is reached.
export type AutoCapState = "ok" | "warn" | "block";
export const autoCapState = (sent: number, cap: number): AutoCapState => {
  if (!(cap > 0)) return "ok";
  if (sent >= cap) return "block";
  return sent + 1 >= Math.ceil(cap * QR_AUTO_WARN_RATIO) ? "warn" : "ok";
};

export const parseAutoCap = (raw: unknown): number => {
  if (raw === null || raw === undefined || String(raw).trim() === "") return QR_AUTO_DAILY_CAP_DEFAULT;
  const n = Number(raw);
  return Number.isFinite(n) && n >= 0 ? Math.floor(n) : QR_AUTO_DAILY_CAP_DEFAULT;
};

export const qrAutoDailyCap = async (): Promise<number> => {
  const { getSetting } = await import("../../helpers/AppSettings");
  return parseAutoCap(await getSetting("qr_auto_daily_cap", String(QR_AUTO_DAILY_CAP_DEFAULT)));
};

const dayKey = (): string => startOfToday().toISOString().slice(0, 10);

// counted in the database (not in memory): the same on every server and after a restart
export const automatedSentToday = async (whatsappId: number, transaction?: any): Promise<number> => {
  const OutboundDelivery = (await import("../../models/OutboundDelivery")).default;
  return OutboundDelivery.count({
    where: { whatsappId, automated: true, status: { [Op.in]: ["sending", "sent", "uncertain"] }, createdAt: { [Op.gte]: startOfToday() } } as any,
    transaction
  });
};

// 80%: the managers are warned once per day and number
export const warnAutoCap = async (whatsapp: Whatsapp, sent: number, cap: number): Promise<void> => {
  const { notifyManagers } = await import("../NotificationServices/Notify");
  await notifyManagers({
    kind: "qr_auto_cap", level: "warning", link: "/connections",
    title: `Número ${whatsapp.name}: ${Math.round((sent / cap) * 100)}% dos envios automáticos do dia`,
    body: `${sent} de ${cap} mensagens automáticas hoje. Ao chegar no limite, a IA, os fluxos e os lembretes param neste número até amanhã e as conversas vão para a equipe.`,
    dedupeKey: `qr-auto-cap:80:${whatsapp.id}:${dayKey()}`
  });
};

export const AUTO_CAP_NOTE = "Limite diário de envios automáticos do número atingido";
const handingOff = new Set<number>();

// 100%: the automatic send was refused. The conversation goes to the team (once per conversation and day) instead of the robot
// failing in silence, and the managers are told once per day and number.
export const onAutoCapReached = async (ticketId: number, whatsapp: Whatsapp, cap: number): Promise<void> => {
  logger.warn(`Automatic send refused: connection ${whatsapp.id} reached its daily cap of ${cap} automatic messages (ticket ${ticketId})`);
  const { notifyManagers } = await import("../NotificationServices/Notify");
  void notifyManagers({
    kind: "qr_auto_cap", level: "urgent", link: "/connections",
    title: `Número ${whatsapp.name}: limite de envios automáticos atingido`,
    body: `As ${cap} mensagens automáticas de hoje acabaram. A IA, os fluxos e os lembretes param neste número até amanhã e as conversas vão para a equipe. O limite fica em Configurações, Limites e orçamento.`,
    dedupeKey: `qr-auto-cap:100:${whatsapp.id}:${dayKey()}`
  });
  if (handingOff.has(ticketId)) return;
  handingOff.add(ticketId);
  try {
    const TicketEvent = (await import("../../models/TicketEvent")).default;
    const already = await TicketEvent.count({ where: { ticketId, type: "handoff", note: { [Op.like]: `${AUTO_CAP_NOTE}%` }, createdAt: { [Op.gte]: startOfToday() } } as any });
    if (already) return;
    const ticket = await Ticket.findByPk(ticketId);
    if (!ticket) return;
    await TicketEvent.create({ ticketId, type: "handoff", actorId: null, note: `${AUTO_CAP_NOTE} (${cap} por dia). O atendimento automático parou nesta conversa; uma pessoa continua.` } as any);
    if (ticket.aiActive) await ticket.update({ aiActive: false });
    // a person already has the conversation: the note is enough. Otherwise the same router the AI uses picks who takes it.
    if (ticket.userId) return;
    const { sideOfSegment } = await import("../ChannelServices/ConnectionTeam");
    const side = sideOfSegment(ticket.segment);
    if (side === "relationship") return;
    const { routeToCommercial } = await import("../CommercialServices/Router");
    await routeToCommercial(ticket, { why: "send_cap", team: side === "tutoria" ? "tutoria" : "comercial" });
  } finally {
    handingOff.delete(ticketId);
  }
};

export const getSafetyStatus = async (whatsapp: Whatsapp) => {
  const unofficial = isUnofficial(whatsapp);
  const limit = dailyColdLimit(whatsapp);
  return {
    unofficial,
    riskMode: whatsapp.riskMode || "strict",
    ageDays: Math.floor(ageInDays(whatsapp)),
    dailyLimit: unofficial ? limit : null,
    sentToday: unofficial ? await sentTodayByCampaigns(whatsapp.id) : null,
    failuresInRow: failures.get(whatsapp.id) || 0,
    perMinute: unofficial ? MAX_PER_MINUTE : null
  };
};

// ------------------------------------------------------- circuit breaker

// Pauses every running campaign of a connection and tells the admins.
export const tripBreaker = async (
  whatsappId: number,
  reason: string
): Promise<void> => {
  try {
    const [paused] = await Campaign.update(
      { status: "paused", pauseReason: reason.slice(0, 250) },
      { where: { whatsappId, status: "running" } }
    );
    logger.warn(`Safety breaker on connection ${whatsappId}: ${reason} (${paused} campaign(s) paused)`);
    // ESP-021 2C: a sign of block also pauses the slips of the number (only the administrator resumes them)
    import("../BilletServices/QrQueue").then(m => m.onBlockSignal(whatsappId, reason)).catch(() => undefined);
    // the administrators are told by e-mail too (at most once every 6 hours per number), not only the people online now
    const w = await Whatsapp.findByPk(whatsappId);
    if (w) {
      const { alertAdmins } = await import("../../workers/CloudHealth");
      await alertAdmins(w, `O número "${w.name}": ${reason}`).catch(() => undefined);
    }
    getIO().emit("safety", { action: "paused", whatsappId, reason, paused });
    const { notifyManagers } = await import("../NotificationServices/Notify");
    void notifyManagers({ kind: "safety_paused", level: "urgent", title: `Envios pausados no número ${w ? w.name : whatsappId}`, body: reason.slice(0, 300), link: "/connections", dedupeKey: `safety:${whatsappId}:${new Date().toISOString().slice(0, 13)}` });
    if (paused) {
      const rows = await Campaign.findAll({ where: { whatsappId, pauseReason: reason.slice(0, 250) } });
      rows.forEach(row => getIO().emit("campaign", { action: "update", row }));
    }
  } catch (err) {
    logger.error(`Safety breaker failed: ${err}`);
  }
};

export const recordSendResult = (whatsapp: Whatsapp, ok: boolean): void => {
  if (!isUnofficial(whatsapp)) return;
  if (ok) {
    failures.set(whatsapp.id, 0);
    return;
  }
  const count = (failures.get(whatsapp.id) || 0) + 1;
  failures.set(whatsapp.id, count);
  if (count === BREAKER_THRESHOLD) {
    tripBreaker(
      whatsapp.id,
      `${BREAKER_THRESHOLD} falhas seguidas de envio: campanhas pausadas por segurança.`
    );
  }
};

// Reasons that mean the session was kicked/blocked rather than a network blip
const SEVERE_DISCONNECT = /LOGOUT|CONFLICT|BAN|BLOCK|UNPAIRED|UNLAUNCHED/i;
export const onDisconnected = (whatsappId: number, reason: string): void => {
  if (SEVERE_DISCONNECT.test(reason || "")) {
    tripBreaker(whatsappId, `Conexão encerrada pelo WhatsApp (${reason}). Campanhas pausadas.`);
  }
};

// ---------------------------------------------------------------- opt-out

// "nao tenho interesse" is also the refusal button of a prospecting template; "numero errado": the message reached the wrong person
const OPT_OUT = ["sair", "parar", "stop", "cancelar", "descadastrar", "remover", "nao quero receber", "nao tenho interesse", "numero errado"];
const OPT_IN = ["voltar", "reativar"];

const normalize = (text: string): string =>
  (text || "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z\s]/g, "")
    .trim();

export const optKeyword = (body: string): "out" | "in" | null => {
  const text = normalize(body);
  if (OPT_OUT.includes(text)) return "out";
  if (OPT_IN.includes(text)) return "in";
  return null;
};
