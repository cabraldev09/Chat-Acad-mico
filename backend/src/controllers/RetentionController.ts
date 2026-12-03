import { Request, Response } from "express";

import AppError from "../errors/AppError";
import { dayBounds, shiftDays, todayInAppTz, getAppTz } from "../helpers/AppTime";
import { setSetting } from "../helpers/AppSettings";
import { canOperateRetention } from "../helpers/Roles";
import { seesEveryPolo } from "../middleware/scope";
import Lead from "../models/Lead";
import { runCadences } from "../services/CrmServices/Cadences";
import { GROUP_OPTIONS, NPS_KINDS, npsAnswers, npsSummary, readNpsConfig, sendSurvey } from "../services/CrmServices/Nps";
import { renderRetentionText, sendErrorText } from "../services/CrmServices/RetentionLog";
import Whatsapp from "../models/Whatsapp";
import { logger } from "../utils/logger";
import { retentionAudience, retentionLog, retentionOperations, searchStudents } from "../services/CrmServices/RetentionOps";
import Contact from "../models/Contact";
import GetDefaultWhatsApp from "../helpers/GetDefaultWhatsApp";
import { assertConnectionUse } from "../middleware/outboundScope";
import { resolveOutboundContact } from "../services/ChannelServices/ResolveOutboundContact";
import SendToContact from "../services/ChannelServices/SendToContact";
import { assertCanSend, logRetention } from "../services/CrmServices/RetentionLog";
import { Scope, markReenrolled, readRetentionConfig, rematriculaList, riskStudents, sendRetentionMessage } from "../services/CrmServices/Retention";
import { csvAsText, csvDay, sendCsv } from "../helpers/Csv";
import { OUTCOMES, registerContact, todayList } from "../services/CrmServices/RetentionToday";
import { relationshipConnection, relationshipWhatsappId, setRelationshipWhatsappId } from "../services/RelationshipServices/Relationship";
import { withButtons } from "../helpers/QuickButtons";
import { createRiskTask, readAutoTaskThreshold, riskScores } from "../services/RetentionServices/Risk";
import { addActivity } from "../services/CrmServices/LeadCore";

const uid = (req: Request): number => Number(req.user.id);

// The maintainer (administrator) and the academic coordinator operate the retention area; nobody else comes in here.
// The maintainer sees every student; the academic coordinator, the students of its polos (middleware/scope: loadCrmPolos fills
// req.crmPolos before these routes; without it the coordinator sees nobody).
const scopeOf = (req: Request): Scope => {
  if (!canOperateRetention(req.user)) throw new AppError("ERR_NO_PERMISSION", 403);
  if (seesEveryPolo(req)) return {};
  return { poloIds: Array.isArray((req as any).crmPolos) ? (req as any).crmPolos : [] };
};

const leadOf = async (req: Request): Promise<Lead> => {
  const scope = scopeOf(req);
  const lead = await Lead.findByPk(req.params.leadId);
  if (!lead) throw new AppError("ERR_LEAD_NOT_FOUND", 404);
  if (scope.tutorId && lead.onboardingTutorId !== scope.tutorId) throw new AppError("ERR_NO_PERMISSION", 403);
  if (scope.poloIds && !scope.poloIds.includes(Number(lead.poloId))) throw new AppError("ERR_NO_PERMISSION", 403);
  return lead;
};

// the academic term of today (first semester until June, second from July) when the team has not typed one
const currentTerm = (): string => {
  const d = new Date();
  return `${d.getFullYear()}/${d.getMonth() < 6 ? 1 : 2}`;
};

const period = (q: any) => {
  const today = todayInAppTz();
  const from = /^\d{4}-\d{2}-\d{2}$/.test(String(q.from || "")) ? String(q.from) : shiftDays(dayBounds(today).start, -89).toLocaleDateString("en-CA", { timeZone: getAppTz() });
  const to = /^\d{4}-\d{2}-\d{2}$/.test(String(q.to || "")) ? String(q.to) : today;
  return { from, to, start: dayBounds(from).start, end: dayBounds(to).end };
};

// ------------------------------------------------------------------ satisfaction
export const nps = async (req: Request, res: Response): Promise<Response> => {
  scopeOf(req);
  const p = period(req.query);
  return res.json({ from: p.from, to: p.to, ...(await npsSummary(p.start, p.end, scopeOf(req).tutorId, scopeOf(req).poloIds)) });
};

const KIND_LABEL: Record<string, string> = { onboarding: "Após a ambientação", d30: "30 dias de matrícula", d90: "90 dias de matrícula", manual: "Manual" };
const CATEGORY_LABEL: Record<string, string> = { promoter: "Promotor", neutral: "Neutro", detractor: "Detrator" };

export const npsCsv = async (req: Request, res: Response): Promise<Response> => {
  const scope = scopeOf(req);
  const p = period(req.query);
  const rows = await npsAnswers(p.start, p.end, scope.tutorId, scope.poloIds);
  return sendCsv(res, `satisfacao-${p.from}-a-${p.to}.csv`, ["Data", "Aluno", "Momento", "Nota", "Classificação", "Motivo"],
    rows.map(r => [csvDay(r.at), r.lead, KIND_LABEL[r.kind] || r.kind, r.score, CATEGORY_LABEL[r.category], r.comment]));
};

// the three numbers on top of the screen (and the badge of each tab)
export const summary = async (req: Request, res: Response): Promise<Response> => {
  const scope = scopeOf(req);
  const today = todayInAppTz();
  const from = dayBounds(shiftDays(dayBounds(today).start, -29)).start;
  const [risk, remat, n, ops] = await Promise.all([riskStudents(scope, 1000), rematriculaList(scope), npsSummary(from, dayBounds(today).end, scope.tutorId, scope.poloIds), retentionOperations(scope, from, dayBounds(today).end)]);
  return res.json({
    risk: { days: risk.riskDays, total: risk.total, high: risk.students.filter(s => s.level === "high").length, attention: risk.students.filter(s => s.level === "attention").length },
    rematricula: { term: remat.config.term, window: remat.window, daysLeft: remat.daysLeft, pending: remat.pending, done: remat.done, rate: remat.rate },
    nps: { days: 30, value: n.nps, answered: n.answered, detractors: n.detractors, detractorsOpen: ops.survey.pending }
  });
};

export const sendNps = async (req: Request, res: Response): Promise<Response> => {
  const lead = await leadOf(req);
  if (!lead.enrolledAt) throw new AppError("ERR_LEAD_NOT_ENROLLED", 400);
  const survey = await sendSurvey(lead, "manual", uid(req));
  return res.status(201).json({ id: survey.id });
};

// ------------------------------------------------------------------ risk of dropping out
export const risk = async (req: Request, res: Response): Promise<Response> => res.json(await riskStudents(scopeOf(req)));

export const riskCsv = async (req: Request, res: Response): Promise<Response> => {
  const { students } = await riskStudents(scopeOf(req), 1000);
  return sendCsv(res, `alunos-em-risco-${todayInAppTz()}.csv`, ["Aluno", "Polo", "Tutor", "Dias sem notícias", "Nível", "Última notícia", "Mensagem de retenção enviada em"],
    students.map(s => [s.name, s.polo || "", s.tutor || "", s.days, s.level === "high" ? "Alto" : "Atenção", csvDay(s.last), csvDay(s.messagedAt)]));
};

export const riskMessage = async (req: Request, res: Response): Promise<Response> => {
  const lead = await leadOf(req);
  // the message may be edited before sending; without text the retention message of the settings goes
  await sendRetentionMessage(lead, uid(req), req.body && typeof req.body.message === "string" ? req.body.message : undefined);
  return res.json({ ok: true });
};

// ------------------------------------------------------------------ the dropout risk score (RetentionServices/Risk)
export const riskScore = async (req: Request, res: Response): Promise<Response> => {
  const scope = scopeOf(req);
  const q = req.query as any;
  const out = await riskScores(scope, { poloId: Number(q.poloId) || null, tutorId: Number(q.tutorId) || null, min: Number(q.min) || 1, limit: Number(q.limit) || 300 });
  return res.json({ ...out, autoTaskThreshold: await readAutoTaskThreshold() });
};

// "Criar tarefa para o tutor": one open task at a time for the tutor of the student (an open one is kept, never duplicated)
export const riskTask = async (req: Request, res: Response): Promise<Response> => {
  const lead = await leadOf(req);
  if (!lead.enrolledAt) throw new AppError("ERR_LEAD_NOT_ENROLLED", 400);
  const { students } = await riskScores(scopeOf(req), { min: 0, limit: 1000, poloId: lead.poloId || null, tutorId: lead.onboardingTutorId || null });
  const me = students.find(s => s.id === lead.id);
  const out = await createRiskTask(lead, me ? me.score : 0, me && me.reasons[0] ? me.reasons[0].text : null);
  if (out.created) await addActivity(lead.id, uid(req), "system", "Tarefa de retenção criada para o tutor pela lista de alunos em risco.");
  return res.status(out.created ? 201 : 200).json(out);
};

// ------------------------------------------------------------------ who to contact today
export const today = async (req: Request, res: Response): Promise<Response> => res.json({ ...(await todayList(scopeOf(req))), outcomes: OUTCOMES });

export const contact = async (req: Request, res: Response): Promise<Response> => {
  const lead = await leadOf(req);
  const row = await registerContact(lead, uid(req), { outcome: String(req.body.outcome || ""), note: req.body.note, snoozeDays: req.body.snoozeDays === undefined || req.body.snoozeDays === "" ? undefined : Number(req.body.snoozeDays) });
  return res.status(201).json({ id: row.id });
};

// ------------------------------------------------------------------ re-enrollment
export const rematricula = async (req: Request, res: Response): Promise<Response> => res.json(await rematriculaList(scopeOf(req)));

export const rematriculaCsv = async (req: Request, res: Response): Promise<Response> => {
  const d = await rematriculaList(scopeOf(req), true);
  const rows = [
    ...d.pendingStudents.map(s => [s.name, s.polo || "", s.tutor || "", "Falta renovar", ""]),
    ...d.doneStudents.map(s => [s.name, s.polo || "", s.tutor || "", "Renovou", csvDay((s as any).at)])
  ];
  return sendCsv(res, `rematricula-${(d.config.term || "sem-periodo").replace("/", "-")}.csv`, ["Aluno", "Polo", "Tutor", "Situação", "Renovou em"], rows);
};

export const setRematricula = async (req: Request, res: Response): Promise<Response> => {
  const lead = await leadOf(req);
  await markReenrolled(lead, uid(req), !!req.body.undo);
  return res.json({ ok: true });
};

// ------------------------------------------------------------------ choosing who gets a message
// the enrolled students a person may write to (a tutor: only the ones they follow)
export const students = async (req: Request, res: Response): Promise<Response> => {
  const list = await searchStudents(scopeOf(req), String(req.query.search || ""), 30);
  return res.json(list);
};

// who can be chosen: the students, leads of the CRM (with filters), the people of a contact list or contacts of the system.
// The tutor only reaches their own students.
export const audience = async (req: Request, res: Response): Promise<Response> => {
  const scope = scopeOf(req);
  const q = req.query as any;
  const source = ["students", "crm", "list", "contacts"].includes(String(q.source)) ? String(q.source) : "students";
  if (scope.tutorId && source !== "students" && source !== "crm") throw new AppError("ERR_NO_PERMISSION", 403);
  const n = (v: any) => (Number(v) > 0 ? Number(v) : undefined);
  return res.json(await retentionAudience(scope, {
    source: source as any, search: String(q.search || ""), stageId: n(q.stageId), courseId: n(q.courseId), poloId: n(q.poloId),
    leadSource: q.leadSource ? String(q.leadSource) : undefined, tagId: n(q.tagId), enrolled: q.enrolled === "yes" ? "yes" : q.enrolled === "no" ? "no" : "",
    listId: n(q.listId), limit: Number(q.limit) || (q.all === "1" ? 500 : 50)
  }));
};

const KINDS = ["nps", "risk", "remat", "custom"];
const KIND_NAME: Record<string, string> = { nps: "Pesquisa de satisfação", risk: "Mensagem de retenção", remat: "Aviso de rematrícula", custom: "Mensagem escrita na hora" };

// What a message looks like before it goes: the text with the first name of each chosen student, and the buttons when the
// connection is the official API. Nothing is sent.
export const preview = async (req: Request, res: Response): Promise<Response> => {
  const scope = scopeOf(req);
  const kind = String(req.body?.kind);
  if (!KINDS.includes(kind)) throw new AppError("ERR_INVALID_PARAMETER", 400);
  const [n, r] = await Promise.all([readNpsConfig(), readRetentionConfig()]);
  const extra: Record<string, string> = { periodo: r.rematricula.term || currentTerm() };
  const template = kind === "nps" ? n.question : kind === "risk" ? r.riskMessage : kind === "remat" ? r.rematricula.message : String(req.body?.text || "").trim();
  const ids: number[] = (Array.isArray(req.body?.leadIds) ? req.body.leadIds : []).map(Number).filter(Boolean).slice(0, 5);
  const leads = ids.length ? await Lead.findAll({ where: { id: ids }, attributes: ["id", "name", "onboardingTutorId", "poloId"] }) : [];
  const allowed = leads.filter(l => (!scope.tutorId || l.onboardingTutorId === scope.tutorId) && (!scope.poloIds || scope.poloIds.includes(Number(l.poloId))));
  const names: string[] = (Array.isArray(req.body?.names) ? req.body.names : []).map((x: any) => String(x).slice(0, 80)).filter(Boolean).slice(0, 3);
  const found = [...allowed.map(l => ({ leadId: l.id as number | null, name: l.name })), ...names.map(name => ({ leadId: null as number | null, name }))].slice(0, 5);
  const people = found.length ? found : [{ leadId: null as number | null, name: "Maria Souza" }];
  return res.json({
    kind,
    title: KIND_NAME[kind],
    template,
    // the buttons only exist on the official API; on the other connections the student types the number
    buttons: kind === "nps" && n.buttons ? GROUP_OPTIONS.map(o => o.label) : [],
    samples: people.map(p => ({ leadId: p.leadId, name: p.name, text: renderRetentionText(template, p.name, extra) }))
  });
};

// Sends the chosen message to the chosen students, one by one, and says how each one went.
export const sendBulk = async (req: Request, res: Response): Promise<Response> => {
  const scope = scopeOf(req);
  const kind = String(req.body?.kind);
  if (!["nps", "risk", "custom"].includes(kind)) throw new AppError("ERR_INVALID_PARAMETER", 400);
  const text = String(req.body?.text || "").trim().slice(0, 1000);
  if (kind === "custom" && !text) throw new AppError("ERR_FIELD_REQUIRED_text", 400);
  // who receives: leads (by id), contacts of the system or plain numbers (a list). Only the management writes to people outside the CRM.
  type Target = { leadId?: number; contactId?: number; number?: string; name?: string };
  const targets: Target[] = [
    ...(Array.isArray(req.body?.leadIds) ? req.body.leadIds : []).map((x: any) => ({ leadId: Number(x) })),
    ...(Array.isArray(req.body?.recipients) ? req.body.recipients : [])
  ].filter((t: Target) => t && (t.leadId || t.contactId || t.number));
  const seen = new Set<string>();
  const unique = targets.filter(t => {
    const k = t.leadId ? `l${t.leadId}` : t.contactId ? `c${t.contactId}` : `n${String(t.number).replace(/\D/g, "")}`;
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
  if (!unique.length) throw new AppError("ERR_FIELD_REQUIRED_leadIds", 400);
  if (unique.length > 200) throw new AppError("ERR_RETENTION_TOO_MANY", 400);
  const outside = unique.some(t => !t.leadId);
  if (outside && (scope.tutorId || kind !== "custom")) throw new AppError("ERR_NO_PERMISSION", 403);
  const ids: number[] = unique.map(t => t.leadId).filter(Boolean) as number[];
  const whatsappId = Number(req.body?.whatsappId) || 0;
  if (whatsappId) await assertConnectionUse(req, whatsappId);

  const leads = await Lead.findAll({ where: { id: ids } });
  const results: Array<{ leadId: number; name: string | null; ok: boolean; error?: string }> = [];
  const loop = async (): Promise<void> => {
  // people outside the CRM: the connection chosen (or the default), the same guards, and the log keeps their name and number
  for (const t of unique.filter(x => !x.leadId)) {
    const label = t.name || t.number || "Contato";
    try {
      // eslint-disable-next-line no-await-in-loop
      // the chosen connection, else the institution's number of the relationship department, else the default
      let whatsapp = whatsappId ? await Whatsapp.findByPk(whatsappId) : await relationshipConnection();
      if (!whatsappId && whatsapp && whatsapp.status !== "CONNECTED") throw new AppError("ERR_RELATIONSHIP_WAPP_OFFLINE");
      if (!whatsapp && !whatsappId) whatsapp = await GetDefaultWhatsApp(uid(req));
      // the default may be a Telegram or Instagram connection: the message of retention goes by WhatsApp
      if (!whatsapp || !["whatsapp", "whatsapp_cloud"].includes(whatsapp.channel || "whatsapp")) {
        if (whatsappId) throw new AppError("ERR_NO_DEF_WAPP_FOUND");
        // eslint-disable-next-line no-await-in-loop
        whatsapp = await Whatsapp.findOne({ where: { channel: ["whatsapp", "whatsapp_cloud"], status: "CONNECTED" }, order: [["isDefault", "DESC"], ["id", "ASC"]] });
      }
      if (!whatsapp) throw new AppError("ERR_NO_DEF_WAPP_FOUND");
      // eslint-disable-next-line no-await-in-loop
      const contact = t.contactId ? await Contact.findByPk(t.contactId) : await resolveOutboundContact(whatsapp, String(t.number), t.name || "");
      if (!contact) throw new AppError("ERR_NO_CONTACT_FOUND");
      const body = renderRetentionText(text, contact.name || t.name || "");
      try {
        // eslint-disable-next-line no-await-in-loop
        await assertCanSend(contact, whatsapp);
        const tapped = withButtons(whatsapp.channel, body, req.body?.buttons);
        // eslint-disable-next-line no-await-in-loop
        await SendToContact({ contact, whatsapp, body: tapped.body, choices: tapped.choices });
      } catch (err) {
        // eslint-disable-next-line no-await-in-loop
        await logRetention({ lead: null, name: label, number: contact.number, contactId: contact.id, kind: "custom", body, userId: uid(req), error: (err as Error).message, whatsappId: whatsapp.id });
        throw err;
      }
      // eslint-disable-next-line no-await-in-loop
      await logRetention({ lead: null, name: label, number: contact.number, contactId: contact.id, kind: "custom", body, userId: uid(req), whatsappId: whatsapp.id });
      results.push({ leadId: 0, name: label, ok: true });
    } catch (err) {
      results.push({ leadId: 0, name: label, ok: false, error: sendErrorText((err as Error).message) });
    }
  }
  for (const id of ids) {
    const lead = leads.find(l => l.id === id);
    if (!lead) { results.push({ leadId: id, name: null, ok: false, error: "Aluno não encontrado." }); continue; }
    if (scope.tutorId && lead.onboardingTutorId !== scope.tutorId) { results.push({ leadId: id, name: lead.name, ok: false, error: "Este aluno não é seu." }); continue; }
    if (scope.poloIds && !scope.poloIds.includes(Number(lead.poloId))) { results.push({ leadId: id, name: null, ok: false, error: "Este aluno não é dos seus polos." }); continue; }
    // the survey and the retention message are for students; a message written by hand may go to a lead that has not enrolled yet
    if (!lead.enrolledAt && kind !== "custom") { results.push({ leadId: id, name: lead.name, ok: false, error: "A pessoa ainda não está matriculada." }); continue; }
    try {
      // eslint-disable-next-line no-await-in-loop
      if (kind === "nps") await sendSurvey(lead, "manual", uid(req));
      // eslint-disable-next-line no-await-in-loop
      else await sendRetentionMessage(lead, uid(req), kind === "custom" ? text : undefined, req.body?.buttons);
      results.push({ leadId: id, name: lead.name, ok: true });
    } catch (err) {
      results.push({ leadId: id, name: lead.name, ok: false, error: sendErrorText((err as Error).message) });
    }
  }
  };
  // a connection by QR Code sends one message every few seconds (see RetentionLog): a long list goes on in the background, and
  // every message appears in "Envios" as it leaves
  const slow = unique.length > 3 && (await Whatsapp.count({ where: { channel: "whatsapp" } })) > 0;
  if (slow) {
    loop().catch(err => logger.warn(`Retention send in the background stopped: ${(err as Error).message}`));
    return res.status(202).json({ background: true, queued: unique.length, sent: 0, failed: 0, results: [] });
  }
  await loop();
  return res.json({ background: false, sent: results.filter(r => r.ok).length, failed: results.filter(r => !r.ok).length, results });
};

// ------------------------------------------------------------------ the log and the numbers of the operation
export const log = async (req: Request, res: Response): Promise<Response> => {
  const p = period(req.query);
  const page = Math.max(1, Number(req.query.page) || 1);
  const out = await retentionLog(scopeOf(req), { from: p.start, to: p.end, kind: String(req.query.kind || ""), search: String(req.query.search || ""), limit: 25, offset: (page - 1) * 25 });
  return res.json({ from: p.from, to: p.to, page, ...out });
};

export const logCsv = async (req: Request, res: Response): Promise<Response> => {
  const p = period(req.query);
  const out = await retentionLog(scopeOf(req), { from: p.start, to: p.end, kind: String(req.query.kind || ""), search: String(req.query.search || ""), limit: 20000, offset: 0 });
  return sendCsv(res, `envios-retencao-${p.from}-a-${p.to}.csv`, ["Data", "Tipo", "Aluno", "WhatsApp", "Polo", "Tutor", "Enviado por", "Situação", "Resposta", "Mensagem"],
    out.rows.map(r => [
      csvDay(r.createdAt), KIND_NAME[r.kind] || r.kind, r.lead, csvAsText(String(r.phone || "")), r.polo || "", r.tutor || "", r.sentBy || "Automático",
      r.status === "sent" ? "Enviada" : "Falhou",
      r.kind === "nps" ? (r.surveyStatus === "answered" ? `Nota ${r.score}${r.comment ? `: ${r.comment}` : ""}` : r.surveyStatus ? "Sem resposta" : "") : "",
      r.body
    ]));
};

export const operations = async (req: Request, res: Response): Promise<Response> => {
  const p = period(req.query);
  return res.json({ from: p.from, to: p.to, ...(await retentionOperations(scopeOf(req), p.start, p.end)) });
};

// ------------------------------------------------------------------ settings (management)
const configView = async () => {
  const [n, r, relId, rel, threshold] = await Promise.all([readNpsConfig(), readRetentionConfig(), relationshipWhatsappId(), relationshipConnection(), readAutoTaskThreshold()]);
  return {
    nps: n,
    npsKinds: NPS_KINDS,
    // autoTaskThreshold: from this score the daily round gives the tutor a task (0 = off)
    risk: { days: r.riskDays, message: r.riskMessage, autoTaskThreshold: threshold },
    rematricula: r.rematricula,
    // the institution's number for after-sales (null: none chosen, the messages follow the student's last conversation)
    relationship: {
      whatsappId: rel ? rel.id : relId || 0,
      name: rel ? rel.name : null,
      channel: rel ? rel.channel : null,
      status: rel ? rel.status : relId ? "MISSING" : null,
      riskMode: rel ? rel.riskMode : null
    }
  };
};

export const getConfig = async (req: Request, res: Response): Promise<Response> => {
  scopeOf(req);
  return res.json(await configView());
};

export const putConfig = async (req: Request, res: Response): Promise<Response> => {
  const b = req.body || {};
  if (b.relationshipWhatsappId !== undefined) {
    const id = Number(b.relationshipWhatsappId) || 0;
    if (id) {
      const w = await Whatsapp.findByPk(id);
      if (!w || !["whatsapp", "whatsapp_cloud"].includes(w.channel || "whatsapp")) throw new AppError("ERR_INVALID_PARAMETER", 400);
    }
    await setRelationshipWhatsappId(id);
  }
  if (b.nps) {
    if (b.nps.enabled !== undefined) await setSetting("nps_enabled", b.nps.enabled ? "true" : "false");
    if (Array.isArray(b.nps.moments)) await setSetting("nps_moments", JSON.stringify(b.nps.moments.filter((m: any) => (NPS_KINDS as readonly string[]).includes(m))));
    if (typeof b.nps.question === "string") await setSetting("nps_question", b.nps.question.trim().slice(0, 500));
    if (b.nps.buttons !== undefined) await setSetting("nps_buttons", b.nps.buttons ? "true" : "false");
    if (typeof b.nps.templateName === "string") await setSetting("nps_template", b.nps.templateName.trim().replace(/[^a-z0-9_]/gi, "").slice(0, 80));
    if (typeof b.nps.templateLanguage === "string") await setSetting("nps_template_language", /^[a-z]{2}(_[A-Z]{2})?$/.test(b.nps.templateLanguage.trim()) ? b.nps.templateLanguage.trim() : "pt_BR");
  }
  if (b.risk) {
    if (b.risk.days !== undefined) await setSetting("retention_risk_days", String(Math.min(365, Math.max(7, Math.round(Number(b.risk.days) || 30)))));
    if (typeof b.risk.message === "string") await setSetting("retention_risk_message", b.risk.message.trim().slice(0, 500));
    if (b.risk.autoTaskThreshold !== undefined) {
      const t = Number(b.risk.autoTaskThreshold);
      if (!Number.isFinite(t) || t < 0 || t > 100) throw new AppError("ERR_INVALID_PARAMETER", 400);
      await setSetting("risk_auto_task_threshold", String(Math.round(t)));
    }
  }
  if (b.rematricula) {
    const cur = (await readRetentionConfig()).rematricula;
    const date = (v: any, fallback: string) => (v === undefined ? fallback : /^\d{4}-\d{2}-\d{2}$/.test(String(v)) ? String(v) : "");
    const term = b.rematricula.term === undefined ? cur.term : /^20\d{2}\/[12]$/.test(String(b.rematricula.term)) ? String(b.rematricula.term) : "";
    const startsAt = date(b.rematricula.startsAt, cur.startsAt);
    const endsAt = date(b.rematricula.endsAt, cur.endsAt);
    if (startsAt && endsAt && startsAt > endsAt) throw new AppError("ERR_INVALID_PARAMETER", 400);
    await setSetting("retention_rematricula", JSON.stringify({
      term,
      startsAt,
      endsAt,
      auto: b.rematricula.auto === undefined ? cur.auto : !!b.rematricula.auto,
      message: typeof b.rematricula.message === "string" ? b.rematricula.message.trim().slice(0, 500) : cur.message
    }));
  }
  return res.json(await configView());
};

// runs every follow-up now (the worker does it every ten minutes)
export const runNow = async (_req: Request, res: Response): Promise<Response> => res.json(await runCadences());
