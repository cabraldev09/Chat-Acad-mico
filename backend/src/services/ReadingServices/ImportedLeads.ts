import { Op, QueryTypes } from "sequelize";

import sequelize from "../../database";
import { portable } from "../../helpers/sqlDialect";
import Lead from "../../models/Lead";
import LeadStage from "../../models/LeadStage";
import LeadCommercial from "../../models/LeadCommercial";
import Proposal from "../../models/Proposal";
import Contact from "../../models/Contact";
import ConversationReading from "../../models/ConversationReading";
import { logger } from "../../utils/logger";
import { ImportAnswer, findRgm, lostReasonFor, teamByName } from "./Kinds";
import { nearestStageKey } from "./Evidence";

// THE CONVERSATIONS COPIED FROM A CONSULTANT'S PHONE (WhatsApp by QR Code), read once each: who is a lead, who already enrolled, who stopped
// and why. What it becomes in the CRM (see applyImport) is silent: one notice at the end for the owner of the number and the management.
export const IMPORT_SOURCE = "WhatsApp do consultor";
// the last 30 days of conversations of the consultants: older sales are not worth a reading
const LOOKBACK_DAYS = Number(process.env.READING_IMPORT_LOOKBACK_DAYS || 30);
// a conversation that goes on (not a copy of the phone) is read once, after this time with no new message: it has settled
const SETTLED_HOURS = Number(process.env.READING_SETTLED_HOURS || 24);
// a lead still deciding whose last message was the consultant's, with no answer for these days, is counted as one to follow up
const STALLED_DAYS = Number(process.env.READING_STALLED_DAYS || 7);
const CONFIRM_STAGE = "Matrícula a confirmar";

const rows = async (sql: string, replacements: Record<string, any>): Promise<any[]> =>
  (await sequelize.query(portable(sql), { replacements, type: QueryTypes.SELECT })) as any[];

// (built when used: the analytics module is loaded late, it imports much of the app)
// the consultant of a conversation: who of the team wrote the most in it (by hand or from the phone); with nobody, the owner of the WhatsApp
// number by QR Code, when that owner is a consultant. Tutors, the academic team and the relationship team are not the sales.
const consultantWhere = (): string => require("../AnalyticsServices/AnalyticsService").consultantWhere;
const WRITER = (): string => `(SELECT hm.authorUserId FROM Messages hm JOIN Users u ON u.id = hm.authorUserId
    WHERE hm.ticketId = t.id AND hm.fromMe = true AND hm.authorUserId > 0 AND ${consultantWhere()}
    GROUP BY hm.authorUserId ORDER BY COUNT(*) DESC, hm.authorUserId ASC LIMIT 1)`;
const NUMBER_OWNER = (): string => `(SELECT u.id FROM Users u WHERE u.id = w.ownerId AND w.channel = 'whatsapp' AND ${consultantWhere()})`;
// a copy of the phone: a copied ticket, or messages older than the moment the number was connected here
export const COPIED = `(t.isHistorical = true OR (w.channel = 'whatsapp' AND EXISTS (SELECT 1 FROM Messages m2 WHERE m2.ticketId = t.id AND m2.createdAt < COALESCE(w.historyImportedAt, w.createdAt))))`;

// (ESP-016: a conversation copied from a phone is read only when the choice of that number says the AI reads its history; the conversations
// that go on follow the rule below)
// The private conversations of the consultants of the last 30 days: the WhatsApp of each consultant (QR Code, copied or going on) and the
// official number when a consultant answered there. A copy is read at once; a conversation going on, when it has been quiet for a day. A
// conversation already read is read AGAIN when the lead wrote after its last reading (the funnel follows the conversation, not only its
// beginning); never while a reading of it is waiting.
export const importCandidates = async (whatsappId?: number | null, limit = 500): Promise<any[]> =>
  rows(`SELECT x.* FROM (SELECT t.id AS ticketId, t.contactId, COALESCE(${WRITER()}, ${NUMBER_OWNER()}) AS userId, l.id AS leadId, l.poloId, t.lastMessageAt,
      EXISTS (SELECT 1 FROM ConversationReadings r0 WHERE r0.kind = 'importacao' AND r0.ticketId = t.id) AS hasReading FROM Tickets t
      JOIN Whatsapps w ON w.id = t.whatsappId JOIN Contacts c ON c.id = t.contactId LEFT JOIN Leads l ON l.contactId = t.contactId
    WHERE w.channel IN ('whatsapp', 'whatsapp_cloud') ${whatsappId ? "AND w.id = :whatsappId" : ""}
      AND t.isGroup = false AND c.isGroup = false AND COALESCE(c.isStaff, false) = false AND COALESCE(c.isPersonal, false) = false
      AND COALESCE(c.kind, 'person') = 'person' AND COALESCE(t.segment, '') NOT IN ('onboarding', 'support', 'relationship')
      AND NOT EXISTS (SELECT 1 FROM Users u2 WHERE u2.phone IS NOT NULL AND LENGTH(u2.phone) >= 8 AND RIGHT(REGEXP_REPLACE(u2.phone, '[^0-9]', '', 'g'), 8) = RIGHT(REGEXP_REPLACE(c.number, '[^0-9]', '', 'g'), 8))
      AND NOT EXISTS (SELECT 1 FROM Affiliates a2 WHERE a2.phone IS NOT NULL AND LENGTH(a2.phone) >= 8 AND RIGHT(REGEXP_REPLACE(a2.phone, '[^0-9]', '', 'g'), 8) = RIGHT(REGEXP_REPLACE(c.number, '[^0-9]', '', 'g'), 8))
      AND t.lastMessageAt > :since
      AND EXISTS (SELECT 1 FROM Messages m WHERE m.ticketId = t.id AND m.fromMe = false)
      AND (${COPIED} OR t.lastMessageAt < :settled)
      AND (NOT ${COPIED} OR w.historyAiReading = true)
      AND NOT EXISTS (SELECT 1 FROM ConversationReadings r WHERE r.kind = 'importacao' AND r.ticketId = t.id
        AND (r.status IN ('pendente', 'reservada')
          OR NOT EXISTS (SELECT 1 FROM Messages m2 WHERE m2.ticketId = t.id AND m2.fromMe = false AND m2.createdAt > r.createdAt)))) x
    WHERE x.userId IS NOT NULL ORDER BY x.lastMessageAt ASC LIMIT :limit`,
  { whatsappId: whatsappId || 0, since: new Date(Date.now() - LOOKBACK_DAYS * 864e5), settled: new Date(Date.now() - SETTLED_HOURS * 3600000), limit });

// whether the conversation of a reading is a copy of the phone (its lead is part of the portfolio of that WhatsApp, never a new lead)
const isCopy = async (ticketId: number): Promise<boolean> =>
  !!(await rows(`SELECT 1 AS ok FROM Tickets t JOIN Whatsapps w ON w.id = t.whatsappId WHERE t.id = :ticketId AND ${COPIED}`, { ticketId }))[0];

// every candidate goes to the queue, not only the first 500 (a phone with 1,200 conversations was read in parts, one more part each half
// hour, and the progress stayed short of 100% meanwhile)
const ENQUEUE_PAGE = 500;
export const enqueueImported = async (whatsappId?: number | null): Promise<number> => {
  let added = 0;
  for (let page = 0; page < 40; page += 1) {
    // eslint-disable-next-line no-await-in-loop
    const list = await importCandidates(whatsappId, ENQUEUE_PAGE);
    for (const c of list) {
      // the first reading of a conversation is "copia"; a new one (the lead wrote after the last reading) is named by its last message
      const again = c.hasReading === true || c.hasReading === 1 || c.hasReading === "1" || c.hasReading === "t";
      const ref = again ? `reler:${new Date(c.lastMessageAt).getTime()}` : "copia";
      // eslint-disable-next-line no-await-in-loop
      const [, created] = await ConversationReading.findOrCreate({
        where: { kind: "importacao", ticketId: Number(c.ticketId), ref },
        defaults: { kind: "importacao", ticketId: Number(c.ticketId), ref, leadId: c.leadId ? Number(c.leadId) : null, userId: Number(c.userId) || null, poloId: c.poloId ? Number(c.poloId) : null } as any
      });
      if (created) added += 1;
    }
    if (list.length < ENQUEUE_PAGE) break;
  }
  return added;
};

// The workflow "Reler as conversas de um número": the readings of the copied conversations of a number
// are reset and put back in the queue, to be read with the current rules (the worker reads them in its next round). What a new reading
// finds replaces what the old one left. Returns how many went to the queue.
export const rereadNumber = async (whatsappId: number): Promise<number> => {
  await sequelize.query(portable(`DELETE FROM ConversationReadings WHERE kind = 'importacao' AND status IN ('feita', 'falhou', 'pendente')
      AND ticketId IN (SELECT id FROM Tickets WHERE whatsappId = :whatsappId)`), { replacements: { whatsappId }, type: QueryTypes.DELETE });
  return enqueueImported(whatsappId);
};

// the column of the enrollments the reading found (always to be confirmed by a person): right after "Matrícula em andamento"
// (in the lead's funnel)
const confirmStage = async (pipelineId?: number | null): Promise<LeadStage> => {
  const { stagesOf, defaultPipelineId } = await import("../CrmServices/Pipelines");
  const scope = await stagesOf(pipelineId);
  const found = await LeadStage.findOne({ where: { [Op.and]: [scope, { name: CONFIRM_STAGE }] } as any });
  if (found) return found;
  const stages = await LeadStage.findAll({ where: scope, order: [["position", "ASC"]] });
  const after = stages.find(s => /matr[ií]cula em andamento/i.test(s.name)) || stages.filter(s => s.type === "open").pop();
  const position = after ? after.position + 1 : stages.length + 1;
  await LeadStage.increment("position", { by: 1, where: { [Op.and]: [scope, { position: { [Op.gte]: position } }] } as any });
  return LeadStage.create({ name: CONFIRM_STAGE, type: "open", color: "#0f766e", position, pipelineId: Number(pipelineId) || (await defaultPipelineId()) } as any);
};

export interface ImportOutcome { action: "nao_lead" | "andamento" | "confirmar" | "recuperar" | "nada"; leadId: number | null }

// a lead the system made by itself (in an open column, no proposal, no enrollment) leaves the funnel, with the reason in its history
// (reversible: "Voltar ao funil"). A lead someone worked on is never touched.
// The person may be a lead on another number (the official one, another consultant's): a conversation on that other number keeps the lead.
const dropUntouched = async (lead: Lead, note: string, ticketId: number): Promise<boolean> => {
  if (lead.enrolledAt || lead.isHistorical) return false;
  const [other] = await rows(`SELECT 1 AS ok FROM Tickets o JOIN Tickets t ON t.id = :ticketId WHERE o.contactId = t.contactId AND o.whatsappId <> t.whatsappId
      AND EXISTS (SELECT 1 FROM Messages m WHERE m.ticketId = o.id AND m.fromMe = false) LIMIT 1`, { ticketId });
  if (other) return false;
  const stage = await LeadStage.findByPk(lead.stageId);
  const proposals = await Proposal.count({ where: { leadId: lead.id } as any });
  if (!stage || stage.type !== "open" || proposals) return false;
  await lead.update({ isHistorical: true });
  const { addActivity } = await import("../CrmServices/LeadCore");
  await addActivity(lead.id, null, "system", note);
  return true;
};

export const leaveFunnelIfUntouched = async (ticketId: number, note: string): Promise<boolean> => {
  const [t] = await rows(`SELECT t.contactId FROM Tickets t WHERE t.id = :ticketId`, { ticketId });
  const lead = t ? await Lead.findOne({ where: { contactId: t.contactId }, order: [["isHistorical", "ASC"], ["updatedAt", "DESC"]] }) : null;
  return lead ? dropUntouched(lead, note, ticketId) : false;
};

// what a reading of a copied conversation does in the CRM
export const applyImport = async (reading: ConversationReading, answer: ImportAnswer): Promise<ImportOutcome> => {
  const { addActivity, upsertLead } = await import("../CrmServices/LeadCore");
  const ticketId = reading.ticketId;
  const [t] = await rows(`SELECT t.id, t.contactId, w.ownerId FROM Tickets t JOIN Whatsapps w ON w.id = t.whatsappId WHERE t.id = :ticketId`, { ticketId });
  if (!t) return { action: "nada", leadId: null };
  const contact = await Contact.findByPk(t.contactId);
  if (!contact) return { action: "nada", leadId: null };
  // the first contact is the first message a person of the team wrote AFTER the client's first message (the bot and a message the team
  // sent before the person ever wrote do not count)
  const [times] = await rows(`SELECT MAX(m.createdAt) AS lastAt, MIN(m.createdAt) FILTER (WHERE m.fromMe = false) AS firstTheirs FROM Messages m WHERE m.ticketId = :ticketId`, { ticketId });
  const firstTheirs = times?.firstTheirs ? new Date(times.firstTheirs) : null;
  const [mine] = firstTheirs ? await rows(`SELECT MIN(m.createdAt) AS firstMine FROM Messages m WHERE m.ticketId = :ticketId AND m.fromMe = true
      AND COALESCE(m.authorUserId, -1) <> 0 AND left(COALESCE(m.body, ''), 1) <> chr(8206) AND m.createdAt >= :from`, { ticketId, from: firstTheirs }) : [null];
  const lastAt = times?.lastAt ? new Date(times.lastAt) : new Date();
  const firstMine = mine?.firstMine ? new Date(mine.firstMine) : null;
  // a contact with more than one lead: the one in the funnel, the most recent (never an arbitrary one)
  let lead = await Lead.findOne({ where: { contactId: contact.id }, order: [["isHistorical", "ASC"], ["updatedAt", "DESC"]] });

  if (!answer.isLead) {
    // a colleague saved with a job of the team, and the model also says "equipe": the contact becomes "Equipe" (reversible in Contatos), so
    // their conversations leave the funnel, the statistics and the next readings
    if (answer.contactType === "equipe" && teamByName(contact.name) && !contact.isStaff) {
      const { applyRelation } = await import("../CrmServices/Relation");
      await applyRelation(contact, "staff").catch(err => logger.warn(`Leitura: equipe do contato ${contact.id}: ${err}`));
    }
    // StageJudge: leaving the funnel is a person's decision, except when the system itself proves it (the contact is in the register of
    // the students, or saved with a job of the team and the model says "equipe"). Otherwise the owner gets a suggestion to confirm.
    const proven = !!answer.isStudent || (answer.contactType === "equipe" && teamByName(contact.name));
    if (lead && !lead.enrolledAt && !lead.isHistorical && !proven && answer.certainty !== "baixa") {
      const { suggest } = await import("../CrmServices/StageSuggestions");
      await suggest(lead, {
        kind: "not_lead", source: "leitura", certainty: answer.certainty, evidence: answer.evidence,
        reason: answer.contactType === "equipe" || answer.contactType === "parceiro"
          ? "A conversa parece ser com alguém da equipe ou parceiro (fala de outra pessoa)."
          : "A conversa não parece ser de alguém interessado em estudar."
      }).catch(err => logger.warn(`Leitura: sugestão do lead ${lead!.id}: ${err}`));
      return { action: "nao_lead", leadId: lead.id };
    }
    // a lead the system made by itself for this conversation (still in the funnel, untouched: no proposal, no enrollment) leaves the CRM
    if (lead && !lead.enrolledAt && proven) {
      await dropUntouched(lead, answer.isStudent
          ? "A leitura do WhatsApp indicou que esta pessoa já é aluna (está no cadastro de alunos): saiu do funil."
          : answer.contactType === "equipe" || answer.contactType === "parceiro"
          ? "A leitura do WhatsApp indicou que esta conversa é com alguém da equipe ou parceiro (fala de outra pessoa): saiu do funil."
          : "A leitura do WhatsApp indicou que esta conversa não é de alguém interessado em estudar: saiu do funil.", ticketId);
      // what an earlier reading made for it goes away: the enrollment to confirm and its task
      await undoReadingTraces(lead);
    }
    return { action: "nao_lead", leadId: lead ? lead.id : null };
  }

  // the consultant of the conversation (who wrote the most in it), else the owner of the number
  const consultant = Number(reading.userId || t.ownerId) || null;
  const copy = await isCopy(ticketId);
  if (!lead) {
    ({ lead } = await upsertLead({ name: contact.name, phone: contact.number, source: copy ? IMPORT_SOURCE : "WhatsApp", channel: "whatsapp", contactId: contact.id, ownerId: consultant }) as { lead: Lead });
  } else if (lead.isHistorical && !lead.enrolledAt) {
    await lead.update({ isHistorical: false });
  }
  // a lead found by the reading of a copied conversation is part of the portfolio of that WhatsApp: never a new lead of the period. A
  // conversation going on keeps the arrival the CRM already gave it.
  if (copy) {
    const { stampArrival } = await import("../CrmServices/LeadCore");
    await stampArrival(lead, { imported: true }).catch(err => logger.warn(`Leitura: chegada do lead ${lead!.id}: ${err}`));
  }
  // the reading never rewrites the dates the lead already has (createdAt, the enrollment, the loss): it only fills what is empty. The lead
  // was answered when the consultant first wrote, so it is not a "new lead to check".
  const patch: any = { lastContactAt: lastAt };
  if (!lead.firstContactAt && firstMine) patch.firstContactAt = firstMine;
  if (!lead.ownerId && consultant) patch.ownerId = consultant;
  if (!lead.courseId && answer.course) {
    const { findCourse } = await import("../CommercialServices/Academic");
    const course = await findCourse({ courseName: answer.course }).catch(() => null);
    if (course) patch.courseId = course.id;
  }
  await lead.update(patch);
  const [commercial] = await LeadCommercial.findOrCreate({ where: { leadId: lead.id }, defaults: { leadId: lead.id } as any });
  // the summary of the sale; the next step the reading suggests is free text (LeadCommercials.nextAction is a code of 40 characters: a long
  // "next step" there made every reading of a lead fail), so it goes, with what was left pending, into the lead
  await commercial.update({ summary: answer.summary || commercial.summary });
  const pending = [answer.pending, answer.next && answer.next !== answer.pending ? `Próximo passo: ${answer.next}` : ""].filter(Boolean).join(" ").slice(0, 400);
  await lead.update({
    recoveryStage: answer.stalledAt || lead.recoveryStage || null,
    recoveryPending: pending || lead.recoveryPending || null,
    serviceTip: answer.improve || lead.serviceTip || null
  } as any);
  await addActivity(lead.id, null, "system", `Leitura do WhatsApp: ${answer.summary || "conversa lida"}${answer.next ? ` Próximo passo: ${answer.next}` : ""}`.slice(0, 600));

  const current = await LeadStage.findByPk(lead.stageId);
  if (lead.enrolledAt || (current && current.type === "won")) return { action: "nada", leadId: lead.id };
  const { effectiveMap } = await import("../CommercialServices/Pipeline");
  const { applyJudgement, suggest } = await import("../CrmServices/StageSuggestions");
  // the one rule of the funnel (StageJudge): forward and as far as the facts prove; the rest is a suggestion the owner confirms
  const judged = { source: "leitura" as const, certainty: answer.certainty, evidence: answer.evidence, floor: answer.floor ?? null };

  if (answer.situation === "em_andamento") {
    // the column of the stage; a funnel with no column for it uses the nearest one before it (never a later one)
    const map = await effectiveMap(lead.pipelineId);
    const has = (k: string) => !!map[k as keyof typeof map];
    const key = answer.stage ? nearestStageKey(answer.stage, has) : null;
    const res = await applyJudgement(lead, { ...judged, target: key, reason: answer.stalledAt ? `A conversa parou em: ${answer.stalledAt}.` : null })
      .catch(err => { logger.warn(`Leitura: etapa do lead ${lead!.id}: ${err}`); return { moved: null, suggested: null, why: "" }; });
    // the model was not sure: what the facts alone prove still organizes the funnel (a rule, not the model)
    const floorKey = answer.floor ? nearestStageKey(answer.floor, has) : null;
    if (!res.moved && answer.certainty === "baixa" && floorKey) {
      await applyJudgement(lead, { ...judged, certainty: null, target: floorKey, reason: "Pelos fatos da conversa." }).catch(() => undefined);
    }
    // still deciding, but the last word was the consultant's and nobody answered for days: counted as one to follow up (the result of the
    // reading; nothing else is written on the lead)
    const [last] = await rows(`SELECT m.fromMe, m.createdAt FROM Messages m WHERE m.ticketId = :ticketId ORDER BY m.createdAt DESC, m.id DESC LIMIT 1`, { ticketId });
    const quietDays = last ? (Date.now() - new Date(last.createdAt).getTime()) / 864e5 : 0;
    if (last && (last.fromMe === true || last.fromMe === 1 || last.fromMe === "1" || last.fromMe === "t") && quietDays >= STALLED_DAYS) {
      return { action: "recuperar", leadId: lead.id };
    }
    return { action: "andamento", leadId: lead.id };
  }

  if (answer.situation === "matriculado") {
    // The reading NEVER enrolls anyone: a conversation (where anyone can write "RGM 123") is not proof. The RGM it found is kept as a
    // suggestion, the owner gets a task to confirm it on the enrollment screen with the proof, and the move to "Matrícula a confirmar" is a
    // suggestion too (StageJudge). No wonAt, no enrolledAt, no RGM saved, nothing counted in Matrículas or Metas until then.
    const messages = await rows(`SELECT m.body, m.createdAt FROM Messages m WHERE m.ticketId = :ticketId AND m.body IS NOT NULL ORDER BY m.createdAt DESC LIMIT 200`, { ticketId });
    const texts = messages.map(m => String(m.body || ""));
    const rgm = findRgm(texts);
    if (answer.certainty === "baixa" && !rgm) return { action: "nada", leadId: lead.id };
    // the day of the enrollment: the message that shows the RGM, else the last one that talks about the enrollment
    const said = messages.find(m => (rgm && findRgm([String(m.body || "")]) === rgm)) || messages.find(m => /matr[ií]cula (feita|realizada|confirmada|efetuada)|matriculad[oa]|fiz (a|minha) matr[ií]cula/i.test(String(m.body || "")));
    const suggested: any = { rgmSuggested: rgm || lead.rgmSuggested || null, enrolledAtSuggested: said ? new Date(said.createdAt) : lead.enrolledAtSuggested || null };
    // the polo the conversation names, when the lead has none: compared with the polos registered (name or city)
    if (!lead.poloId && answer.polo) {
      const { default: Polo } = await import("../../models/Polo");
      const norm = (v: string) => String(v || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9 ]/g, " ").replace(/\s+/g, " ").trim();
      const wanted = norm(answer.polo);
      const polos = await Polo.findAll({ where: { active: true } as any, attributes: ["id", "name"] });
      const hit = wanted.length >= 3 ? polos.find(p => { const n = norm(p.name); return n === wanted || n.includes(wanted) || wanted.includes(n.replace(/ polo$| - [a-z]{2}$/g, "")); }) : null;
      if (hit) suggested.poloId = hit.id;
    }
    await lead.update(suggested);
    const stage = await confirmStage(lead.pipelineId);
    if (!current || current.id !== stage.id) {
      await suggest(lead, {
        toStageId: stage.id, toKey: "enrollment_confirm", source: "leitura", certainty: answer.certainty,
        evidence: answer.evidence || (rgm ? `RGM citado na conversa: ${rgm}` : null),
        reason: rgm ? `A conversa indica que a matrícula foi feita (RGM sugerido: ${rgm}).` : "A conversa indica que a matrícula foi feita, sem RGM."
      }).catch(err => logger.warn(`Leitura: sugestão do lead ${lead!.id}: ${err}`));
    }
    await addActivity(lead.id, null, "system", rgm
      ? `A leitura do WhatsApp indica que a matrícula foi feita. RGM sugerido pela conversa: ${rgm}. Confirme na tela de matrícula, com o comprovante.`
      : "A leitura do WhatsApp indica que a matrícula foi feita, sem RGM na conversa. Confirme na tela de matrícula, com o comprovante.");
    const owner = Number(lead.ownerId || consultant) || null;
    if (owner) {
      const { ensureTask } = await import("../CrmServices/Tasks");
      await ensureTask({ key: `confirm-enroll-${lead.id}`, leadId: lead.id, userId: owner, title: rgm ? `Confirmar a matrícula (RGM sugerido: ${rgm})` : "Confirmar a matrícula: informe o RGM", dueAt: new Date(Date.now() + 864e5), type: "documentos" });
    }
    return { action: "confirmar", leadId: lead.id };
  }

  // stopped answering, or gave up: a suggestion for the owner (StageJudge: losing a lead or "no answer" is a person's decision), with the
  // reason of the loss and what of the conversation shows it
  const reason = lostReasonFor(answer.objection, answer.situation);
  await applyJudgement(lead, {
    ...judged,
    target: answer.situation === "sem_resposta" ? "no_response" : "no_interest",
    lostReason: answer.situation === "sem_resposta" ? null : reason,
    reason: answer.situation === "sem_resposta" ? "O contato parou de responder." : `O contato desistiu${answer.reason ? `: ${answer.reason}` : "."}`
  }).catch(err => logger.warn(`Leitura: sugestão do lead ${lead!.id}: ${err}`));
  return { action: "recuperar", leadId: lead.id };
};

// what a reading left on a lead that turned out not to be one (or not enrolled): the suggested enrollment, the task to confirm it, an old
// mark of the former Recuperação screen and the column "Matrícula a confirmar" (back to the first open column)
export const undoReadingTraces = async (lead: Lead): Promise<void> => {
  // the lead may have moved already (Não é matrícula moves it first): read what it is now
  await lead.reload();
  const LeadTask = (await import("../../models/LeadTask")).default;
  await LeadTask.update({ doneAt: new Date() } as any, { where: { leadId: lead.id, automationKey: `confirm-enroll-${lead.id}`, doneAt: null } as any });
  const patch: any = {};
  if ((lead as any).rgmSuggested || (lead as any).enrolledAtSuggested) Object.assign(patch, { rgmSuggested: null, enrolledAtSuggested: null });
  if ((lead as any).recoveryState === "aberta") Object.assign(patch, { recoveryState: null, recoveryReason: null, recoveryAt: null });
  if (Object.keys(patch).length) await lead.update(patch);
  // the suggestion to put it in "Matrícula a confirmar" no longer applies either
  const StageSuggestion = (await import("../../models/StageSuggestion")).default;
  await StageSuggestion.update({ status: "obsolete", decidedAt: new Date() } as any, { where: { leadId: lead.id, status: "pending", toKey: "enrollment_confirm" } as any });
  const stage = await LeadStage.findByPk(lead.stageId);
  if (stage && stage.name === CONFIRM_STAGE) {
    const { openStagesOf } = await import("../CrmServices/Pipelines");
    const first = (await openStagesOf(lead.pipelineId, stage.id))[0];
    if (first) {
      const { changeStage } = await import("../CrmServices/LeadCore");
      await changeStage(lead.id, first.id, null).catch(err => logger.warn(`Leitura: etapa do lead ${lead.id}: ${err}`));
    }
  }
};
