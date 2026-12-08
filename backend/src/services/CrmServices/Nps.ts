import { institutionName } from "../../helpers/Institution";
import { poloSql } from "../../helpers/PoloScope";
import { Op, QueryTypes } from "sequelize";

import sequelize from "../../database";
import { getSetting } from "../../helpers/AppSettings";
import { getAppTz } from "../../helpers/AppTime";
import Lead from "../../models/Lead";
import LeadTask from "../../models/LeadTask";
import NpsSurvey from "../../models/NpsSurvey";
import { logger } from "../../utils/logger";
import SendToContact from "../ChannelServices/SendToContact";
import { emitEvent } from "../FlowServices/Events";
import { getIO } from "../../libs/socket";
import { assertCanSend, logRetention, renderRetentionText } from "./RetentionLog";
import { setLabel } from "./Labels";
import { addActivity, resolveRelationshipTarget } from "./LeadCore";
import Contact from "../../models/Contact";
import Ticket from "../../models/Ticket";
import Whatsapp from "../../models/Whatsapp";
import UpdateTicketService from "../TicketServices/UpdateTicketService";
import { isRelationshipConnection } from "../RelationshipServices/Relationship";
import { detractorAction } from "./NpsDetractor";

// Satisfaction survey (NPS) by WhatsApp: "from 0 to 10, how much would you recommend us?". The student answers with the
// number; right after, the next message is taken as the reason. Nine and ten are promoters, seven and eight are neutral, zero to
// six are detractors: a detractor becomes a task for the tutor and the label "Detrator NPS". It starts off: the administration
// turns it on and chooses the moments (right after the onboarding, and 30 and 90 days after the enrollment).
export const DETRACTOR_LABEL = { name: "Detrator NPS", color: "#DC2626" };
export const NPS_KINDS = ["onboarding", "d30", "d90"] as const;
// K10: the survey that goes when a person finalizes a conversation of a number with it on (Whatsapps.npsOnClose). It is not a moment
// of the schedule above: it counts in the numbers beside them.
export const CLOSE_KIND = "close";
const SUMMARY_KINDS: string[] = [...NPS_KINDS, CLOSE_KIND];
// the question without one written by the administration: with the name of the institution of the installation
export const defaultQuestion = (): string => `Olá, {{nome}}! De 0 a 10, o quanto você recomendaria a ${institutionName()} para um amigo? Responda só com o número.`;
const THANKS = "Obrigado pela nota! Se quiser, conte em uma frase o motivo: isso nos ajuda a melhorar.";

// NPS of a list of answered surveys: % of promoters minus % of detractors
const npsOf = (list: NpsSurvey[]): number | null => {
  if (!list.length) return null;
  const p = list.filter(r => categoryOf(Number(r.score)) === "promoter").length;
  const d = list.filter(r => categoryOf(Number(r.score)) === "detractor").length;
  return Math.round(((p - d) / list.length) * 100);
};

export const categoryOf = (score: number): "promoter" | "neutral" | "detractor" => (score >= 9 ? "promoter" : score >= 7 ? "neutral" : "detractor");

// On the official API the survey comes with buttons: first the group (recommend / neutral / do not recommend), then the exact
// score. The tap arrives as an ordinary message with the text of the button. On every other connection the student types the
// number from 0 to 10. A number typed on the official API works too.
export const GROUP_OPTIONS = [
  { id: "g-promoter", label: "Recomendo (9-10)", group: "promoter" },
  { id: "g-neutral", label: "Neutro (7-8)", group: "neutral" },
  { id: "g-detractor", label: "Não recomendo (0-6)", group: "detractor" }
] as const;
export const SECOND_STEP: Record<string, { text: string; options: string[] }> = {
  promoter: { text: "Que bom saber! Qual é a nota exata?", options: ["9", "10"] },
  neutral: { text: "Obrigado! Qual é a nota exata?", options: ["7", "8"] },
  detractor: { text: "Sentimos muito por isso. Qual é a nota exata?", options: ["0", "1", "2", "3", "4", "5", "6"] }
};
const groupOfLabel = (text: string): string | null => GROUP_OPTIONS.find(o => o.label.toLowerCase() === text.trim().toLowerCase())?.group || null;

export interface NpsConfig {
  enabled: boolean;
  moments: string[];
  question: string;
  // use the buttons when the connection is the official API
  buttons: boolean;
  // the approved template that opens the survey outside the 24 hours of the official API (its quick-reply buttons are the three groups)
  templateName: string;
  templateLanguage: string;
}

export const readNpsConfig = async (): Promise<NpsConfig> => {
  let moments: string[] = [...NPS_KINDS];
  try {
    const raw = JSON.parse(await getSetting("nps_moments", "null"));
    if (Array.isArray(raw)) moments = raw.filter((m: any) => (NPS_KINDS as readonly string[]).includes(m));
  } catch (e) {
    /* all of them */
  }
  return {
    enabled: (await getSetting("nps_enabled", "false")) === "true",
    moments,
    question: (await getSetting("nps_question", defaultQuestion())) || defaultQuestion(),
    buttons: (await getSetting("nps_buttons", "true")) !== "false",
    templateName: await getSetting("nps_template", ""),
    templateLanguage: (await getSetting("nps_template_language", "pt_BR")) || "pt_BR"
  };
};

const render = (text: string, name: string): string => renderRetentionText(text, name);

// sends the survey to a student now
export const sendSurvey = async (lead: Lead, kind: string, userId: number | null): Promise<NpsSurvey> => {
  const { question, buttons, templateName, templateLanguage } = await readNpsConfig();
  const { contact, whatsapp } = await resolveRelationshipTarget(lead, userId || lead.onboardingTutorId || lead.ownerId || 0);
  const text = render(question, lead.name);
  // buttons exist only inside the 24 hours of the official API; outside it the approved template opens the survey
  let withButtons = false;
  try {
    const { outsideWindow } = await assertCanSend(contact, whatsapp, { allowTemplate: !!templateName });
    withButtons = buttons && whatsapp.channel === "whatsapp_cloud" && !outsideWindow;
    await SendToContact({
      contact,
      whatsapp,
      body: text,
      template: outsideWindow ? { name: templateName, language: templateLanguage, params: [(lead.name || "").trim().split(/\s+/)[0] || ""] } : null,
      choices: withButtons ? { question: text, options: GROUP_OPTIONS.map(o => ({ id: o.id, label: o.label })) } : null
    });
  } catch (err) {
    await logRetention({ lead, contactId: contact.id, kind: "nps", body: text, userId, error: (err as Error).message, withButtons, whatsappId: whatsapp.id });
    throw err;
  }
  const survey = await NpsSurvey.create({ leadId: lead.id, contactId: contact.id, kind, status: "sent", sentAt: new Date(), whatsappId: whatsapp.id } as any);
  await logRetention({ lead, contactId: contact.id, kind: "nps", body: text, userId, surveyId: survey.id, withButtons, whatsappId: whatsapp.id });
  await addActivity(lead.id, userId, "whatsapp", `Pesquisa de satisfação enviada (${kind === "onboarding" ? "após a ambientação" : kind === "d30" ? "30 dias de matrícula" : kind === "d90" ? "90 dias de matrícula" : "manual"})`);
  return survey;
};

// the moments that came: after the onboarding is done, and 30 and 90 days after the enrollment. One survey per student per
// moment, and never two within 20 days.
export const runNpsSurveys = async (): Promise<number> => {
  const cfg = await readNpsConfig();
  if (!cfg.enabled) return 0;
  const due: Array<{ kind: string; sql: string }> = [
    { kind: "onboarding", sql: `l."onboardingDoneAt" IS NOT NULL AND l."onboardingDoneAt" < now() - interval '1 day'` },
    { kind: "d30", sql: `l."enrolledAt" < now() - interval '30 days'` },
    { kind: "d90", sql: `l."enrolledAt" < now() - interval '90 days'` }
  ].filter(d => cfg.moments.includes(d.kind));
  let sent = 0;
  for (const d of due) {
    // eslint-disable-next-line no-await-in-loop
    const rows: Array<{ id: number }> = (await sequelize.query(
      `SELECT l.id FROM "Leads" l JOIN "LeadStages" s ON s.id = l."stageId"
        WHERE l."enrolledAt" IS NOT NULL AND l."isHistorical" = false AND s.type <> 'lost' AND ${d.sql}
          AND NOT EXISTS (SELECT 1 FROM "NpsSurveys" n WHERE n."leadId" = l.id AND (n.kind = :kind OR n."sentAt" > now() - interval '20 days'))
        ORDER BY l.id LIMIT 30`,
      { replacements: { kind: d.kind }, type: QueryTypes.SELECT }
    )) as any;
    for (const r of rows) {
      try {
        // eslint-disable-next-line no-await-in-loop
        const lead = await Lead.findByPk(r.id);
        // eslint-disable-next-line no-await-in-loop
        if (lead) { await sendSurvey(lead, d.kind, null); sent += 1; }
      } catch (err) {
        logger.warn(`NPS not sent to lead ${r.id}: ${(err as Error).message}`);
        // a lead that cannot be written to does not block the queue forever: it is marked as answered-less
        // eslint-disable-next-line no-await-in-loop
        await NpsSurvey.create({ leadId: r.id, kind: d.kind, status: "expired", sentAt: new Date() } as any);
      }
    }
  }
  return sent;
};

// K10: a person finalized a conversation of a number with the survey on. It goes to the contact of the conversation, by the same number,
// only inside the 24 hours of the official API (no template here: the person has just talked), never to a group, the team or a personal
// contact, never twice in 20 days to the same person, and only to somebody of the CRM (the answer is written in the lead). Answers false
// when it did not go (the reason goes to the log); it never fails the closing.
export const sendCloseSurvey = async (ticketId: number): Promise<boolean> => {
  try {
    const ticket = await Ticket.findByPk(ticketId, { include: [{ model: Contact, as: "contact" }, { model: Whatsapp, as: "whatsapp" }] });
    const contact = (ticket as any)?.contact as Contact | undefined;
    const whatsapp = (ticket as any)?.whatsapp as Whatsapp | undefined;
    if (!ticket || !contact || !whatsapp || !whatsapp.npsOnClose || ticket.isGroup || ticket.isHistorical) return false;
    if ((contact as any).isGroup || (contact as any).isStaff || (contact as any).isPersonal) return false;
    const lead = await Lead.findOne({ where: { contactId: contact.id }, order: [["id", "DESC"]] });
    if (!lead) return false;
    const recent = await NpsSurvey.count({ where: { leadId: lead.id, sentAt: { [Op.gt]: new Date(Date.now() - 20 * 86400000) } } as any });
    if (recent) return false;
    const { question, buttons } = await readNpsConfig();
    const text = render(question, lead.name);
    await assertCanSend(contact, whatsapp, { allowTemplate: false });
    const withButtons = buttons && whatsapp.channel === "whatsapp_cloud";
    await SendToContact({ contact, whatsapp, body: text, choices: withButtons ? { question: text, options: GROUP_OPTIONS.map(o => ({ id: o.id, label: o.label })) } : null });
    const survey = await NpsSurvey.create({ leadId: lead.id, contactId: contact.id, kind: CLOSE_KIND, status: "sent", sentAt: new Date(), whatsappId: whatsapp.id } as any);
    await logRetention({ lead, contactId: contact.id, kind: "nps", body: text, userId: null, surveyId: survey.id, withButtons, whatsappId: whatsapp.id });
    await addActivity(lead.id, null, "whatsapp", "Pesquisa de satisfação enviada (ao finalizar a conversa)");
    return true;
  } catch (err) {
    logger.info(`NPS on close not sent for ticket ${ticketId}: ${(err as Error).message}`);
    return false;
  }
};

// The answer to the survey sent at the closing (a score, a tapped group, or the reason right after the score) reopens the conversation
// only to be read: no flow, chatbot or AI agent answers it (RunInboundAutomation asks here first). Anything else the person writes is an
// ordinary conversation.
export const answeringCloseSurvey = async (contactId: number, whatsappId: number | null | undefined, body: string): Promise<boolean> => {
  const text = String(body || "").trim();
  if (!text || !whatsappId) return false;
  const day = new Date(Date.now() - 86400000);
  const scoreLike = /^(10|[0-9])\s*[.!]?$/.test(text) || !!groupOfLabel(text);
  const where: any = { contactId, kind: CLOSE_KIND, whatsappId, sentAt: { [Op.gt]: day } };
  if (scoreLike) return (await NpsSurvey.count({ where: { ...where, [Op.or]: [{ status: "sent" }, { awaitingComment: true }] } as any })) > 0;
  return (await NpsSurvey.count({ where: { ...where, awaitingComment: true, answeredAt: { [Op.gt]: day } } as any })) > 0;
};

// The survey is answered from the number it was sent from: the thanks and the second step go out there too
const surveyTarget = async (lead: Lead, survey: NpsSurvey): Promise<{ contact: Contact; whatsapp: Whatsapp }> => {
  const whatsapp = survey.whatsappId ? await Whatsapp.findByPk(survey.whatsappId) : null;
  const contact = survey.contactId ? await Contact.findByPk(survey.contactId) : null;
  if (whatsapp && contact) return { contact, whatsapp };
  return resolveRelationshipTarget(lead, lead.onboardingTutorId || lead.ownerId || 0);
};

// the survey of this person that is waiting for an answer: only an answer that comes back on the connection it went out from
// counts (surveys from before the connection was recorded accept any)
const openSurvey = (contactId: number, whatsappId?: number | null) =>
  NpsSurvey.findOne({
    where: {
      contactId,
      status: "sent",
      sentAt: { [Op.gt]: new Date(Date.now() - 5 * 86400000) },
      ...(whatsappId ? { [Op.or]: [{ whatsappId: null }, { whatsappId }] } : {})
    } as any,
    order: [["sentAt", "DESC"]]
  });

// the conversation of the relationship department is done once the answer is in: the queue only keeps what needs a person. The same for
// the survey that went when a conversation was finalized: the answer reopened it only to be read, and it goes back to closed.
const closeRelationshipTicket = async (contactId: number, whatsappId?: number | null, afterClose = false): Promise<void> => {
  try {
    if (!whatsappId || (!afterClose && !(await isRelationshipConnection(whatsappId)))) return;
    const ticket = await Ticket.findOne({ where: { contactId, whatsappId, status: { [Op.in]: ["open", "pending"] } }, order: [["updatedAt", "DESC"]] });
    if (ticket) await UpdateTicketService({ ticketData: { status: "closed" }, ticketId: ticket.id });
  } catch (err) {
    logger.warn(`NPS conversation not closed: ${(err as Error).message}`);
  }
};

// Called for every message a person sends us. A bare number from 0 to 10 answers the open survey of that person (sent in the
// last five days, on the same connection); the message after it, within a day, is the reason. Anything else is just a conversation.
export const captureNpsAnswer = async (contactId: number, body: string, whatsappId?: number | null): Promise<void> => {
  const text = String(body || "").trim();
  if (!text) return;
  const bare = text.match(/^(10|[0-9])\s*[.!]?$/);

  // the student tapped a group: the exact score is asked next (buttons or a list)
  const group = groupOfLabel(text);
  if (group) {
    const open = await openSurvey(contactId, whatsappId);
    if (!open) return;
    await open.update({ scoreGroup: group });
    const lead = await Lead.findByPk(open.leadId);
    if (!lead) return;
    const step = SECOND_STEP[group];
    try {
      const { contact, whatsapp } = await surveyTarget(lead, open);
      await SendToContact({ contact, whatsapp, body: step.text, choices: { question: step.text, options: step.options.map(o => ({ id: `n-${o}`, label: o })) } });
      await logRetention({ lead, contactId: contact.id, kind: "nps", body: step.text, surveyId: open.id, withButtons: whatsapp.channel === "whatsapp_cloud", whatsappId: whatsapp.id });
    } catch (err) {
      logger.warn(`NPS second step not sent: ${(err as Error).message}`);
    }
    return;
  }

  if (bare) {
    const survey = await openSurvey(contactId, whatsappId);
    if (!survey) return;
    const score = Number(bare[1]);
    await survey.update({ score, status: "answered", answeredAt: new Date(), awaitingComment: true });
    const lead = await Lead.findByPk(survey.leadId);
    if (!lead) return;
    const category = categoryOf(score);
    await addActivity(lead.id, null, "system", `Nota na pesquisa de satisfação: ${score} (${category === "promoter" ? "promotor" : category === "neutral" ? "neutro" : "detrator"})`);
    try {
      const { contact, whatsapp } = await surveyTarget(lead, survey);
      await SendToContact({ contact, whatsapp, body: THANKS });
    } catch (err) {
      logger.warn(`NPS thanks not sent: ${(err as Error).message}`);
    }
    if (category === "detractor") {
      await setLabel(lead, DETRACTOR_LABEL, true);
      // the team is told at once (the Retenção screen shows it and the tutor gets a task); the conversation stays open in the queue
      getIO().emit("npsAlert", { leadId: lead.id, leadName: lead.name, score, tutorId: lead.onboardingTutorId || null, ownerId: lead.ownerId || null });
      const owner = lead.onboardingTutorId || lead.ownerId;
      if (owner) {
        await LeadTask.create({ leadId: lead.id, userId: owner, type: "whatsapp", title: `Falar com o aluno que deu nota ${score} na pesquisa de satisfação`, dueAt: new Date(Date.now() + 86400000) } as any);
      }
      // the coordination of the polo is warned in the bell and the open conversation with nobody attending goes to the team (NpsDetractor)
      await detractorAction(lead, { contactId, whatsappId, score, surveyId: survey.id }).catch(err => logger.warn(`NPS detractor action failed: ${(err as Error).message}`));
    } else {
      await setLabel(lead, DETRACTOR_LABEL, false);
      await closeRelationshipTicket(contactId, whatsappId, survey.kind === CLOSE_KIND);
    }
    await emitEvent("nps.answered", { leadId: lead.id, contactId, score, category });
    return;
  }

  // the reason, in the next message
  const waiting = await NpsSurvey.findOne({ where: { contactId, awaitingComment: true, answeredAt: { [Op.gt]: new Date(Date.now() - 86400000) }, ...(whatsappId ? { [Op.or]: [{ whatsappId: null }, { whatsappId }] } : {}) } as any, order: [["answeredAt", "DESC"]] });
  if (waiting && text.length >= 3) {
    await waiting.update({ comment: text.slice(0, 1000), awaitingComment: false });
    await addActivity(waiting.leadId, null, "system", `Motivo da nota na pesquisa de satisfação: ${text.slice(0, 200)}`);
    if (categoryOf(Number(waiting.score)) !== "detractor") await closeRelationshipTicket(contactId, whatsappId, waiting.kind === CLOSE_KIND);
  }
};

// ------------------------------------------------------------------ the numbers
// every answer of the period, one per line (for the spreadsheet)
export const npsAnswers = async (from: Date, to: Date, tutorId?: number | null, poloIds?: number[] | null) => {
  const where: any = { sentAt: { [Op.between]: [from, to] }, status: "answered" };
  if (tutorId || poloIds) where.leadId = { [Op.in]: sequelize.literal(`(SELECT l.id FROM "Leads" l WHERE true ${tutorId ? `AND l."onboardingTutorId" = ${Number(tutorId)}` : ""} ${poloSql(poloIds, 'l."poloId"')})`) };
  const rows = await NpsSurvey.findAll({ where, order: [["answeredAt", "DESC"]], limit: 5000 });
  const leads = await Lead.findAll({ where: { id: { [Op.in]: [...new Set(rows.map(r => r.leadId))] } }, attributes: ["id", "name"] });
  return rows.map(r => ({ at: r.answeredAt, lead: leads.find(l => l.id === r.leadId)?.name || "—", kind: r.kind, score: r.score, category: categoryOf(Number(r.score)), comment: r.comment || "" }));
};

// `tutorId`: a tutor sees only the surveys of the students they follow; `poloIds`: the coordination, the students of its polos
export const npsSummary = async (from: Date, to: Date, tutorId?: number | null, poloIds?: number[] | null) => {
  const where: any = { sentAt: { [Op.between]: [from, to] } };
  if (tutorId || poloIds) where.leadId = { [Op.in]: sequelize.literal(`(SELECT l.id FROM "Leads" l WHERE true ${tutorId ? `AND l."onboardingTutorId" = ${Number(tutorId)}` : ""} ${poloSql(poloIds, 'l."poloId"')})`) };
  const rows = await NpsSurvey.findAll({ where, order: [["sentAt", "DESC"]] });
  const answered = rows.filter(r => r.status === "answered" && r.score !== null);
  const count = (c: string) => answered.filter(r => categoryOf(Number(r.score)) === c).length;
  const promoters = count("promoter");
  const neutrals = count("neutral");
  const detractors = count("detractor");
  const sent = rows.filter(r => r.status !== "expired").length;
  const byKind = SUMMARY_KINDS.map(kind => {
    const a = answered.filter(r => r.kind === kind);
    return { kind, answered: a.length, avg: a.length ? Math.round((a.reduce((t, r) => t + Number(r.score), 0) / a.length) * 10) / 10 : null, nps: npsOf(a) };
  });
  // by week (Monday of the week, in the company timezone): the trend of the score
  const tz = getAppTz();
  const dayFmt = new Intl.DateTimeFormat("en-CA", { timeZone: tz });
  const weekOf = (d: Date): string => {
    const day = dayFmt.format(d);
    const t = new Date(`${day}T12:00:00Z`);
    t.setUTCDate(t.getUTCDate() - ((t.getUTCDay() + 6) % 7));
    return t.toISOString().slice(0, 10);
  };
  const weeks = new Map<string, NpsSurvey[]>();
  answered.forEach(r => {
    const w = weekOf(new Date(r.answeredAt || r.sentAt));
    weeks.set(w, [...(weeks.get(w) || []), r]);
  });
  const series = [...weeks.entries()].sort((a, b) => a[0].localeCompare(b[0])).map(([week, list]) => ({ week, answered: list.length, nps: npsOf(list) }));
  const comments = answered.filter(r => r.comment).slice(0, 20);
  const leads = await Lead.findAll({ where: { id: { [Op.in]: [...new Set(comments.map(c => c.leadId))] } }, attributes: ["id", "name"] });
  return {
    sent,
    answered: answered.length,
    responseRate: sent > 0 ? Math.round((answered.length / sent) * 100) : null,
    promoters,
    neutrals,
    detractors,
    // NPS = % of promoters - % of detractors
    nps: npsOf(answered),
    byKind,
    series,
    commentsTotal: answered.filter(r => r.comment).length,
    comments: comments.map(c => ({ id: c.id, lead: leads.find(l => l.id === c.leadId)?.name || "—", leadId: c.leadId, score: c.score, comment: c.comment, at: c.answeredAt }))
  };
};
