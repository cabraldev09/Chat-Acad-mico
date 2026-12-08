import { Op, QueryTypes } from "sequelize";

import sequelize from "../../database";
import { getSetting, setSetting } from "../../helpers/AppSettings";
import { getBusinessConfig, isBusinessNow } from "../../helpers/BusinessTime";
import Contact from "../../models/Contact";
import Lead from "../../models/Lead";
import LeadCommercial from "../../models/LeadCommercial";
import LeadPilot from "../../models/LeadPilot";
import LeadStage from "../../models/LeadStage";
import LeadTask from "../../models/LeadTask";
import Message from "../../models/Message";
import Ticket from "../../models/Ticket";
import Whatsapp from "../../models/Whatsapp";
import { logger } from "../../utils/logger";
import { addBusinessDays, bestWindow, businessHours, businessOf, gridForLead, hourOf } from "../AnalyticsServices/ReplyHours";
import { fillTemplate, templateValues } from "../CampaignServices/Templates";
import SendToContact from "../ChannelServices/SendToContact";
import { addActivity } from "./LeadCore";
import { assertCanSend, renderRetentionText } from "./RetentionLog";
import { ensureTask } from "./Tasks";

// Onda 4, item 5: "Retorno automático". A sequence set by the management (after N business days without an answer, a text inside the
// 24 hours of the official API, or an approved template outside them) writes to the leads of the chosen open stages that stopped
// answering, by the number of their conversation, in their best hour (ReplyHours) and inside business hours. Every message goes through
// the same checks as the other automatic ones (assertCanSend: asked to stop, the safe mode and the daily ceiling of the QR Code numbers,
// the 24 hours of the official API). It stops by itself when the lead answers, is won or lost, a person writes in the conversation, or
// the lead asks to stop; when the steps run out, the owner gets a task with the summary of the conversation. OFF by default: it writes to
// real leads, so only the administration turns it on.

export interface PilotTemplate { name: string; language: string; body: string; keys: string[] }
export interface PilotStep { afterDays: number; text: string; template: PilotTemplate | null }
export interface PilotConfig { enabled: boolean; stageIds: number[]; steps: PilotStep[]; endAfterDays: number }

export const SETTING = "crm_pilot";
export const MAX_STEPS = 5;
const PER_TICK = 30;

export const DEFAULT_PILOT: PilotConfig = {
  enabled: false,
  stageIds: [],
  steps: [
    { afterDays: 2, text: "Oi, {{nome}}. Conseguiu ver a minha última mensagem? Posso te ajudar com alguma dúvida sobre o curso?", template: null },
    { afterDays: 3, text: "Oi, {{nome}}. Sigo à disposição para te ajudar com a matrícula. Quer que eu te explique o próximo passo?", template: null }
  ],
  endAfterDays: 2
};

const intIn = (v: any, min: number, max: number, dflt: number): number => {
  const n = Math.floor(Number(v));
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : dflt;
};

const cleanTemplate = (t: any): PilotTemplate | null => {
  if (!t || typeof t !== "object") return null;
  const name = String(t.name || "").trim();
  if (!/^[a-z0-9_]{1,512}$/.test(name)) return null;
  return {
    name,
    language: /^[a-zA-Z_]{2,10}$/.test(String(t.language || "")) ? String(t.language) : "pt_BR",
    body: String(t.body || "").slice(0, 1024),
    keys: Array.isArray(t.keys) ? t.keys.map((k: any) => String(k).slice(0, 60)).filter(Boolean).slice(0, 10) : []
  };
};

// what comes from the screen (or the stored setting), cleaned: unknown keys go away, numbers inside their limits, up to five steps,
// and a step needs a text (inside the 24 hours) or a template (outside them)
export const cleanPilot = (raw: any): PilotConfig => {
  const steps = (Array.isArray(raw?.steps) ? raw.steps : [])
    .slice(0, MAX_STEPS)
    .map((s: any) => ({ afterDays: intIn(s?.afterDays, 1, 30, 2), text: String(s?.text || "").trim().slice(0, 600), template: cleanTemplate(s?.template) }))
    .filter((s: PilotStep) => s.text || s.template);
  return {
    enabled: raw?.enabled === true,
    stageIds: Array.isArray(raw?.stageIds) ? [...new Set(raw.stageIds.map(Number).filter((n: number) => Number.isInteger(n) && n > 0))].slice(0, 50) as number[] : [],
    steps,
    endAfterDays: intIn(raw?.endAfterDays, 1, 30, 2)
  };
};

export const readPilot = async (): Promise<PilotConfig> => {
  try {
    const raw = await getSetting(SETTING, "");
    return raw ? cleanPilot(JSON.parse(raw)) : { ...DEFAULT_PILOT };
  } catch (e) {
    return { ...DEFAULT_PILOT };
  }
};

export const savePilot = async (config: PilotConfig): Promise<void> => setSetting(SETTING, JSON.stringify(config));

// ------------------------------------------------------------------------------------------------ the run

const end = async (pilot: LeadPilot, status: "replied" | "done" | "stopped", reason: string, now: Date): Promise<void> => {
  pilot.set({ status, stopReason: reason, endedAt: now, nextDueAt: null });
  await pilot.save();
};

const REASON_TEXT: Record<string, string> = {
  respondeu: "o lead respondeu",
  assumido: "uma pessoa escreveu na conversa",
  fechado: "o lead saiu do funil aberto (ganho, perdido ou matriculado)",
  descadastro: "o lead pediu para não receber mensagens",
  janela: "a janela de 24 horas fechou e o passo não tem modelo aprovado",
  sem_conversa: "a conversa do lead não está mais disponível",
  bloqueado: "o número não pode escrever para este lead no modo seguro",
  modelos: "os modelos aprovados não estão liberados para envio (Configurações, Limites e custos)",
  erro: "a mensagem não pôde ser enviada",
  fim: "os passos acabaram sem resposta"
};

// the steps ran out (or the sequence cannot go on): a task for the owner with what the conversation says, so nobody starts from zero
const handBack = async (pilot: LeadPilot, lead: Lead, raw: string, now: Date): Promise<void> => {
  // "erro:ERR_X": the reason is "erro", the code goes with it so the team sees what refused the message
  const [reason, code] = raw.split(":");
  await end(pilot, "done", reason, now);
  const [commercial, ticket] = await Promise.all([
    LeadCommercial.findOne({ where: { leadId: lead.id } as any }),
    pilot.ticketId ? Ticket.findByPk(pilot.ticketId, { attributes: ["id", "aiSummary"] }) : null
  ]);
  const summary = String((commercial as any)?.summary || (ticket as any)?.aiSummary || "").trim().slice(0, 600);
  const why = `${REASON_TEXT[reason] || reason}${code ? ` (${code})` : ""}`;
  if (lead.ownerId) {
    const task = await ensureTask({ key: `pilot:${pilot.id}`, leadId: lead.id, userId: lead.ownerId, title: "Retorno automático terminou: retomar o contato", dueAt: now, type: "whatsapp" });
    await LeadTask.update({ note: [`Motivo: ${why}.`, summary ? `Resumo: ${summary}` : null].filter(Boolean).join("\n") } as any, { where: { id: task.id, note: { [Op.is]: null } } as any });
  }
  await addActivity(lead.id, null, "system", `Retorno automático terminou: ${why}.${summary ? ` Resumo: ${summary}` : ""}`, { pilotId: pilot.id });
};

// new runs: leads of the chosen open stages, with an owner, whose latest conversation is waiting for them (the last message is ours) for
// at least the days of the first step, with no active run and no run since the last time they wrote
const enroll = async (config: PilotConfig, now: Date): Promise<number> => {
  const first = config.steps[0];
  const business = businessOf(await getBusinessConfig());
  const rows = (await sequelize.query(
    `SELECT l.id AS "leadId", t.id AS "ticketId", t."lastMessageAt" AS "lastAt"
       FROM "Leads" l
       JOIN "LeadStages" s ON s.id = l."stageId" AND s.type = 'open'
       JOIN "Contacts" c ON c.id = l."contactId" AND c."optOut" IS NOT TRUE
       JOIN LATERAL (SELECT t.id, t."lastMessageAt", t."lastMessageFromMe" FROM "Tickets" t
                      WHERE t."contactId" = l."contactId" AND t."isGroup" = false AND t."isHistorical" = false AND t."whatsappId" IS NOT NULL
                      ORDER BY t."updatedAt" DESC LIMIT 1) t ON true
      WHERE l."isHistorical" = false AND l."enrolledAt" IS NULL AND l."ownerId" IS NOT NULL
        ${config.stageIds.length ? `AND l."stageId" IN (:stageIds)` : ""}
        AND t."lastMessageFromMe" = true AND t."lastMessageAt" < :since
        AND NOT EXISTS (SELECT 1 FROM "LeadPilots" p WHERE p."leadId" = l.id
                         AND (p.status = 'active' OR p."startedAt" > COALESCE(l."lastInboundAt", 'epoch'::timestamptz)))
      ORDER BY t."lastMessageAt" DESC LIMIT 200`,
    { replacements: { stageIds: config.stageIds.length ? config.stageIds : [0], since: new Date(now.getTime() - first.afterDays * 86400000) }, type: QueryTypes.SELECT }
  )) as Array<{ leadId: number; ticketId: number; lastAt: Date }>;
  let created = 0;
  for (const r of rows) {
    const due = addBusinessDays(new Date(r.lastAt), first.afterDays, business);
    if (due > now) continue;
    try {
      // eslint-disable-next-line no-await-in-loop
      await LeadPilot.create({ leadId: r.leadId, ticketId: r.ticketId, step: 0, status: "active", startedAt: now, nextDueAt: due } as any);
      created += 1;
    } catch (err) {
      // another server took the same lead (the unique index on the active run): fine
    }
  }
  return created;
};

// is now a good moment for this lead? Inside business hours, and in the lead's best hours among the business ones; a step that has
// waited a whole day for that hour goes at the next business hour anyway (a lead with no data at all, too)
const goodMoment = async (lead: Lead, pilot: LeadPilot, now: Date): Promise<boolean> => {
  const business = businessOf(await getBusinessConfig());
  if (!isBusinessNow(business, now)) return false;
  if (pilot.nextDueAt && now.getTime() - new Date(pilot.nextDueAt).getTime() >= 86400000) return true;
  const { grid } = await gridForLead({ contactId: lead.contactId, courseId: lead.courseId });
  const window = grid ? bestWindow(grid, businessHours(business)) : null;
  if (!window) return true;
  const { hour } = hourOf(now);
  return hour >= window.from && hour < window.to;
};

const stopReasonOf = async (pilot: LeadPilot, lead: Lead, contact: Contact | null): Promise<{ status: "replied" | "stopped"; reason: string } | null> => {
  const stage = lead.stageId ? await LeadStage.findByPk(lead.stageId, { attributes: ["type"] }) : null;
  if (lead.enrolledAt || !stage || stage.type !== "open") return { status: "stopped", reason: "fechado" };
  if (!contact || contact.optOut) return { status: "stopped", reason: "descadastro" };
  if (!pilot.ticketId) return { status: "stopped", reason: "sem_conversa" };
  const since = pilot.startedAt;
  const [answered, human] = await Promise.all([
    Message.count({ where: { ticketId: pilot.ticketId, fromMe: false, createdAt: { [Op.gt]: since } } as any }),
    Message.count({ where: { ticketId: pilot.ticketId, fromMe: true, authorUserId: { [Op.gt]: 0 }, createdAt: { [Op.gt]: since } } as any })
  ]);
  if (answered) return { status: "replied", reason: "respondeu" };
  if (human) return { status: "stopped", reason: "assumido" };
  return null;
};

const sendStep = async (pilot: LeadPilot, lead: Lead, contact: Contact, step: PilotStep, now: Date): Promise<"sent" | "wait" | string> => {
  const ticket = await Ticket.findByPk(pilot.ticketId);
  const whatsapp = ticket?.whatsappId ? await Whatsapp.findByPk(ticket.whatsappId) : null;
  if (!ticket || !whatsapp) return "sem_conversa";
  let outsideWindow = false;
  try {
    ({ outsideWindow } = await assertCanSend(contact, whatsapp, { allowTemplate: !!step.template && whatsapp.channel === "whatsapp_cloud" }));
  } catch (err) {
    const code = (err as any)?.message;
    if (code === "ERR_CONTACT_OPTED_OUT") return "descadastro";
    if (code === "ERR_CLOUD_WINDOW_CLOSED") return "janela";
    if (code === "ERR_RETENTION_COLD") return "bloqueado";
    // the daily ceiling or the gap between messages of a QR Code number: the next round tries again
    return "wait";
  }
  const name = lead.name || contact.name || "";
  let body = renderRetentionText(step.text, name);
  let template: { name: string; language: string; params: string[] } | null = null;
  if (outsideWindow) {
    if (!step.template) return "janela";
    const filled = fillTemplate(step.template.keys, await templateValues(contact.id, name, contact.number || ""), step.template.body || null);
    template = { name: step.template.name, language: step.template.language, params: filled.params };
    body = filled.text || `[Modelo: ${step.template.name}]`;
  }
  if (!body) return "janela";
  try {
    await SendToContact({ contact, whatsapp, body, template, ticketId: ticket.id, idempotencyKey: `pilot:${pilot.id}:${pilot.step}` });
  } catch (err) {
    const code = (err as any)?.message;
    // a moment the number cannot write (its business hours, the daily ceiling of the QR Code, the ceiling of the month): the next round
    if (["ERR_OUTSIDE_BUSINESS_HOURS", "ERR_QR_AUTO_DAILY_CAP", "ERR_RETENTION_DAILY_LIMIT", "ERR_OUTBOUND_BUDGET", "ERR_OUTBOUND_MONTH_BUDGET"].includes(code)) return "wait";
    if (code === "ERR_TEMPLATES_NOT_AUTHORIZED" || code === "ERR_TEMPLATE_INVALID" || code === "ERR_TEMPLATES_UNSUPPORTED") return "modelos";
    if (code === "ERR_CONTACT_OPTED_OUT") return "descadastro";
    if (code === "ERR_MESSAGING_WINDOW_CLOSED" || code === "ERR_CLOUD_WINDOW_CLOSED") return "janela";
    // anything else does not loop every ten minutes: the consultant takes it from here
    logger.warn(`Retorno automático: o passo ${pilot.step + 1} do lead ${pilot.leadId} não saiu: ${code}`);
    return `erro:${String(code || "desconhecido").slice(0, 34)}`;
  }
  return "sent";
};

// one round: new runs, then the due steps (at most 30 messages a round). `now` is a parameter for the tests.
export const runPilot = async (now: Date = new Date()): Promise<{ enrolled: number; sent: number; ended: number }> => {
  const out = { enrolled: 0, sent: 0, ended: 0 };
  const config = await readPilot();
  if (!config.enabled || !config.steps.length) return out;
  out.enrolled = await enroll(config, now);
  const business = businessOf(await getBusinessConfig());
  const due = await LeadPilot.findAll({ where: { status: "active", nextDueAt: { [Op.lte]: now } } as any, order: [["nextDueAt", "ASC"]], limit: 200 });
  for (const pilot of due) {
    if (out.sent >= PER_TICK) break;
    try {
      // eslint-disable-next-line no-await-in-loop
      const lead = await Lead.findByPk(pilot.leadId);
      if (!lead) {
        // eslint-disable-next-line no-await-in-loop
        await end(pilot, "stopped", "fechado", now);
        out.ended += 1;
        continue;
      }
      // eslint-disable-next-line no-await-in-loop
      const contact = lead.contactId ? await Contact.findByPk(lead.contactId) : null;
      // eslint-disable-next-line no-await-in-loop
      const stop = await stopReasonOf(pilot, lead, contact);
      if (stop) {
        // eslint-disable-next-line no-await-in-loop
        await end(pilot, stop.status, stop.reason, now);
        // eslint-disable-next-line no-await-in-loop
        await addActivity(lead.id, null, "system", `Retorno automático parou: ${REASON_TEXT[stop.reason]}.`, { pilotId: pilot.id });
        out.ended += 1;
        continue;
      }
      if (pilot.step >= config.steps.length) {
        // eslint-disable-next-line no-await-in-loop
        await handBack(pilot, lead, "fim", now);
        out.ended += 1;
        continue;
      }
      // eslint-disable-next-line no-await-in-loop
      if (!(await goodMoment(lead, pilot, now))) continue;
      const step = config.steps[pilot.step];
      // eslint-disable-next-line no-await-in-loop
      const result = await sendStep(pilot, lead, contact!, step, now);
      if (result === "wait") continue;
      if (result !== "sent") {
        // eslint-disable-next-line no-await-in-loop
        await handBack(pilot, lead, result, now);
        out.ended += 1;
        continue;
      }
      const next = pilot.step + 1;
      pilot.set({ step: next, lastSentAt: now, nextDueAt: addBusinessDays(now, next < config.steps.length ? config.steps[next].afterDays : config.endAfterDays, business) });
      // eslint-disable-next-line no-await-in-loop
      await pilot.save();
      // eslint-disable-next-line no-await-in-loop
      await addActivity(lead.id, null, "system", `Retorno automático: passo ${next} de ${config.steps.length} enviado${step.template && !step.text ? " (modelo aprovado)" : ""}.`, { pilotId: pilot.id, step: next });
      out.sent += 1;
    } catch (err) {
      logger.warn(`Retorno automático: o lead ${pilot.leadId} não recebeu o passo ${pilot.step + 1}: ${(err as Error).message}`);
    }
  }
  return out;
};

// the screen: how the sequence is going (the last 30 days)
export const pilotStatus = async (): Promise<{ active: number; replied: number; done: number; stopped: number }> => {
  const rows = (await sequelize.query(
    `SELECT status, COUNT(*) AS n FROM "LeadPilots" WHERE status = 'active' OR "endedAt" > now() - interval '30 days' GROUP BY status`,
    { type: QueryTypes.SELECT }
  )) as Array<{ status: string; n: any }>;
  const by = (s: string) => Number(rows.find(r => r.status === s)?.n || 0);
  return { active: by("active"), replied: by("replied"), done: by("done"), stopped: by("stopped") };
};

// turned off: the active runs stop now, nothing more goes out
export const stopAllPilots = async (now: Date = new Date()): Promise<void> => {
  await LeadPilot.update({ status: "stopped", stopReason: "desligado", endedAt: now, nextDueAt: null } as any, { where: { status: "active" } as any });
};
