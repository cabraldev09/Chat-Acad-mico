import { Op, QueryTypes } from "sequelize";

import sequelize from "../../database";
import AppError from "../../errors/AppError";
import { getSetting, setSetting } from "../../helpers/AppSettings";
import { dayBounds, todayInAppTz } from "../../helpers/AppTime";
import { portable } from "../../helpers/sqlDialect";
import ConversationReading from "../../models/ConversationReading";
import { logger } from "../../utils/logger";
import { MAX_MESSAGES, reviewTranscript } from "../AnalyticsServices/ConsultantReview";
import { conversationFacts, factsHeader, mediaLine, reconcileAnswer, stageFloor } from "./Evidence";
import { CATEGORIES, IMPORT_SYSTEM, OUTCOME_SYSTEM, ReadingKind, categoryCount, categoryOf, hasSalesSignal, importHints, maskLabelledNames, maskLongNumbers, parseImportAnswer, parseOutcomeAnswer } from "./Kinds";

// THE QUEUE OF READINGS. Each conversation to be read waits here. Who reads it is a setting:
//  - "sistema": the system's own AI, with the cheapest model of the key it has (up to 900 tokens of answer: the reading and the evaluation), within the daily spending caps;
//  - "openbot": an outside worker takes the readings through the API v1 (GET /api/v1/leituras), answers them (POST /api/v1/leituras/:id) and
//    the system's AI reads only what is left waiting for more than N hours. The text leaves masked: no name, phone, CPF, e-mail or number.
// The conversation text is built when the reading is taken; only the codes of the answer are kept (in `result`).
const rows = async (sql: string, replacements: Record<string, any>): Promise<any[]> =>
  (await sequelize.query(portable(sql), { replacements, type: QueryTypes.SELECT })) as any[];

const CLAIM_MINUTES = 30;
// 3 attempts in a row, then the reading waits; once a day a failed one gets 3 more (an outage of the AI, a bad answer of the model), up to
// 9 in all. Before, 3 failures were final and the conversation never reached the CRM (the progress stopped short of 100%).
const MAX_ATTEMPTS = 3;
const MAX_TOTAL_ATTEMPTS = 9;
export const retryFailedReadings = async (): Promise<number> => {
  const [, count] = await sequelize.query(
    portable(`UPDATE ConversationReadings SET status = 'pendente', claimedBy = NULL, claimedUntil = NULL, updatedAt = NOW()
      WHERE status = 'falhou' AND attempts < :max AND updatedAt < :before`),
    { replacements: { max: MAX_TOTAL_ATTEMPTS, before: new Date(Date.now() - 6 * 3600000) } }
  ) as any;
  return Number(count?.rowCount ?? count ?? 0) || 0;
};

// "enabled": the administrator's switch (on by default, decided by the owner on 26/11); off, nothing is put in the queue nor read
export interface ReadingSettings { enabled: boolean; provider: "sistema" | "openbot"; waitHours: number; maxPerDay: number }
export const readingSettings = async (): Promise<ReadingSettings> => ({
  enabled: (await getSetting("readings_enabled", "true")) !== "false",
  provider: (await getSetting("readings_provider", "sistema")) === "openbot" ? "openbot" : "sistema",
  waitHours: Math.min(72, Math.max(1, Number(await getSetting("readings_openbot_wait_hours", "6")) || 6)),
  maxPerDay: Math.min(2000, Math.max(0, Number(await getSetting("readings_max_per_day", "300")) || 0))
});
export const saveReadingSettings = async (input: Partial<ReadingSettings>): Promise<ReadingSettings> => {
  if (input.enabled !== undefined) await setSetting("readings_enabled", input.enabled ? "true" : "false");
  if (input.provider !== undefined) await setSetting("readings_provider", input.provider === "openbot" ? "openbot" : "sistema");
  if (input.waitHours !== undefined) await setSetting("readings_openbot_wait_hours", String(Math.min(72, Math.max(1, Math.round(Number(input.waitHours) || 6)))));
  if (input.maxPerDay !== undefined) await setSetting("readings_max_per_day", String(Math.min(2000, Math.max(0, Math.round(Number(input.maxPerDay) || 0)))));
  return readingSettings();
};

// the steps of the sales process (for the daily review of the consultants)
const reviewSteps = async (): Promise<Array<{ key: string; label: string }>> => {
  const { configOf } = await import("../CopilotServices/Settings");
  return (await configOf()).steps.map((s: any) => ({ key: s.key, label: s.label }));
};

export interface ReadingInput { system: string; text: string }
// a reading closed by a rule, with no model: too short ("curta") or a copied conversation with no word of a sale ("sem_sinal")
export interface RuleResult { rule: { action: "nada" | "sem_sinal"; curta?: boolean }; messages?: number }

// a long conversation with no word of a sale (friends, family, a supplier) whose lead the system made by itself: that lead leaves the funnel
// (it was in "Novos para conferir" as if it were someone interested). A short one ("oi", "tudo bem?") may still be a lead: it stays.
const NO_SALE_MIN_MESSAGES = 6;
const applyRule = async (reading: ConversationReading, input: RuleResult): Promise<void> => {
  if (reading.kind !== "importacao" || input.rule.action !== "sem_sinal" || (input.messages || 0) < NO_SALE_MIN_MESSAGES) return;
  const { leaveFunnelIfUntouched } = await import("./ImportedLeads");
  await leaveFunnelIfUntouched(reading.ticketId, "A leitura do WhatsApp indicou que esta conversa é pessoal (nenhuma palavra sobre estudar): saiu do funil.")
    .catch(err => logger.warn(`Leitura #${reading.id}: lead da conversa pessoal: ${err}`));
};

// the names of the courses of the catalog (a lead often says only "quero Pedagogia"), kept for 10 minutes
let courseNamesCache: { at: number; names: string[] } | null = null;
const courseNames = async (): Promise<string[]> => {
  if (courseNamesCache && Date.now() - courseNamesCache.at < 600000) return courseNamesCache.names;
  const names = (await rows(`SELECT DISTINCT name FROM Courses WHERE name IS NOT NULL`, {}).catch(() => [])).map(r => String(r.name || "")).filter(Boolean);
  courseNamesCache = { at: Date.now(), names };
  return names;
};

// the messages of a copied conversation as the model reads them: the first ones (what the person asked for, the course) and the last ones
// (where it stopped), with the files sent ("[enviou um PDF: proposta]": their kind, never their name)
const IMPORT_HEAD = 8;
export const importMessages = async (ticketId: number): Promise<any[]> => {
  const where = `m.ticketId = :ticketId AND m.isDeleted = false
      AND ((m.body IS NOT NULL AND m.body <> '' AND (m.mediaType IS NULL OR m.mediaType IN ('chat', 'text', 'conversation', 'extendedTextMessage')))
        OR m.mediaType IN ('audio', 'ptt', 'document', 'image', 'video') OR m.transcript IS NOT NULL)`;
  const cols = "m.id, m.body, m.fromMe, m.mediaType, m.mediaUrl, m.transcript, m.createdAt, m.authorUserId";
  const last = (await rows(`SELECT ${cols} FROM Messages m WHERE ${where} ORDER BY m.createdAt DESC, m.id DESC LIMIT ${MAX_MESSAGES}`, { ticketId })).reverse();
  const head = await rows(`SELECT ${cols} FROM Messages m WHERE ${where} ORDER BY m.createdAt ASC, m.id ASC LIMIT ${IMPORT_HEAD}`, { ticketId });
  const seen = new Set(last.map(m => String(m.id)));
  return [...head.filter(m => !seen.has(String(m.id))), ...last];
};

// the person of a copied conversation is already a student (the register of the students, by the last 8 digits of the phone)
export const isStudentContact = async (ticketId: number): Promise<boolean> => {
  const [hit] = await rows(`SELECT 1 AS ok FROM Tickets t JOIN Contacts c ON c.id = t.contactId JOIN Students s ON s.phone IS NOT NULL AND LENGTH(REGEXP_REPLACE(s.phone, '[^0-9]', '', 'g')) >= 8
      AND RIGHT(REGEXP_REPLACE(s.phone, '[^0-9]', '', 'g'), 8) = RIGHT(REGEXP_REPLACE(c.number, '[^0-9]', '', 'g'), 8) WHERE t.id = :ticketId LIMIT 1`, { ticketId }).catch(() => []);
  return !!hit;
};

// the facts of a copied conversation are taken from all of it (up to 300 messages), not only from what the model reads: a proposal sent in
// the middle of a long conversation still counts
export const factsOf = async (ticketId: number) => conversationFacts((await rows(`SELECT m.body, m.fromMe, m.mediaType, m.createdAt, m.authorUserId FROM Messages m
    WHERE m.ticketId = :ticketId AND m.isDeleted = false ORDER BY m.createdAt DESC, m.id DESC LIMIT 300`, { ticketId })).reverse());

// the voice notes of a copied or settled conversation are turned into text before it is read (services/ReadingServices/Audio). With a cap
// of minutes reached, the reading waits for the next round; after a day it is read with what there is (the marks of the voice notes).
const AUDIO_WAIT_MS = 24 * 3600000;
const waitsForAudio = async (r: ConversationReading): Promise<boolean> => {
  if (r.kind !== "importacao") return false;
  const { prepareAudios } = await import("./Audio");
  const state = await prepareAudios(r.ticketId).catch(err => {
    logger.warn(`Leitura #${r.id}: áudios: ${(err as Error).message}`);
    return "ready" as const;
  });
  return state === "wait" && Date.now() - new Date(r.createdAt).getTime() < AUDIO_WAIT_MS;
};

// the text messages and the voice notes of a conversation up to `end` (the last ones, oldest first): what a reading and the MCP see
export const conversationMessages = async (ticketId: number, end: Date): Promise<any[]> =>
  (await rows(`SELECT m.body, m.fromMe, m.mediaType, m.mediaUrl, m.transcript FROM Messages m WHERE m.ticketId = :ticketId AND m.isDeleted = false AND m.createdAt <= :end
      AND ((m.body IS NOT NULL AND m.body <> '' AND (m.mediaType IS NULL OR m.mediaType IN ('chat', 'text', 'conversation', 'extendedTextMessage')))
        OR m.mediaType IN ('audio', 'ptt') OR m.transcript IS NOT NULL)
      ORDER BY m.createdAt DESC LIMIT ${MAX_MESSAGES}`, { ticketId, end })).reverse();

// the people of a conversation whose names never leave: the contact, the consultant and the lead
export const peopleOf = async (ticketId: number, userId: number | null): Promise<{ who: any; names: string[] }> => {
  const [who] = await rows(`SELECT ct.name AS contact, u.name AS consultant, l.name AS lead FROM Tickets t JOIN Contacts ct ON ct.id = t.contactId
      LEFT JOIN Users u ON u.id = COALESCE(:userId, t.userId) LEFT JOIN Leads l ON l.contactId = t.contactId WHERE t.id = :ticketId LIMIT 1`, { ticketId, userId });
  return { who, names: [who?.contact, who?.consultant, who?.lead].filter(Boolean) };
};

// the conversation as it leaves the server (GET /api/v1/leituras and the MCP's ler_conversa): besides what the review masks (CPF, phones,
// e-mails, runs of 8 digits, the names), any number of 6 digits or more (an RGM, a protocol)
export const maskedConversation = (msgs: any[], names: string[]): string => maskLongNumbers(reviewTranscript(msgs, names));

// what the reader receives for one reading: the instructions and the masked conversation, or the rule that closes it with no model
export const inputOf = async (reading: ConversationReading): Promise<ReadingInput | RuleResult> => {
  const end = reading.kind === "revisao" ? dayBounds(reading.ref).end : new Date();
  const msgs = reading.kind === "importacao" ? await importMessages(reading.ticketId) : await conversationMessages(reading.ticketId, end);
  if (msgs.length < 2 || !msgs.some(m => !m.fromMe)) return { rule: { action: "nada", curta: true } };
  // the local filter of the copied conversations: no word of a sale (a course, the enrollment, the price...), no model. Friends, family and
  // suppliers of a consultant's phone cost nothing and touch nothing in the CRM.
  if (reading.kind === "importacao" && !hasSalesSignal(msgs.map(m => `${m.body || ""} ${m.transcript || ""}`), await courseNames())) return { rule: { action: "sem_sinal" }, messages: msgs.length };
  const { who, names } = await peopleOf(reading.ticketId, reading.userId || null);
  if (reading.kind === "importacao") {
    // the copy of a consultant's phone has colleagues too: what the code sees and the model cannot (the job in the saved name, a record of
    // someone else's data) goes as a hint; the name written after "Nome:" is of another person and never leaves
    const bodies = msgs.map(m => String(m.body || ""));
    const own = [who?.contact, who?.lead].filter(Boolean) as string[];
    const hints = importHints(who?.contact, bodies, own)
      + (await isStudentContact(reading.ticketId) ? "Pista do sistema: este contato já é aluno matriculado (está no cadastro de alunos).\n\n" : "");
    // a file is a line of its kind (the name of a file is often the person's); the dates and what was sent go on top
    const masked = msgs.map(m => {
      const media = mediaLine(m);
      if (media && !m.transcript) return { ...m, mediaType: "chat", body: media };
      return { ...m, body: maskLabelledNames(String(m.body || ""), own), transcript: m.transcript ? maskLabelledNames(String(m.transcript), own) : m.transcript };
    });
    const text = factsHeader(await factsOf(reading.ticketId)) + hints + maskLongNumbers(reviewTranscript(masked, names)).replace(/^Interessado:/gm, "Contato:");
    return { system: IMPORT_SYSTEM, text };
  }
  const text = maskedConversation(msgs, names);
  if (reading.kind === "resultado") return { system: OUTCOME_SYSTEM, text };
  const { reviewSystem } = await import("../AnalyticsServices/ConsultantReview");
  return { system: reviewSystem(await reviewSteps()), text };
};

// the owner of a number hears once, when the copy of their phone is all read, what came out of it (no notice per lead)
const tellOwner = async (userId: number | null): Promise<void> => {
  if (!userId) return;
  // the notices of the reading in the bell are off (the owner decided, 01/12): the leads go to the funnel and to Tarefas quietly.
  // A setting brings them back (readings_notices = true).
  if ((await getSetting("readings_notices", "false")) !== "true") return;
  const left = await ConversationReading.count({ where: { kind: "importacao", userId, status: { [Op.in]: ["pendente", "reservada"] } } as any });
  if (left) return;
  const since = new Date(Number(await getSetting(`readings_notice_${userId}`, "0")) || 0);
  const done = await ConversationReading.findAll({ where: { kind: "importacao", userId, status: "feita", doneAt: { [Op.gt]: since } } as any, attributes: ["result"] });
  if (!done.length) return;
  await setSetting(`readings_notice_${userId}`, String(Date.now()));
  const results = done.map(r => { try { return JSON.parse(r.result || "{}"); } catch { return {}; } });
  const leads = results.filter(r => ["andamento", "confirmar", "recuperar"].includes(r.action)).length;
  // only conversations with no sale in them (friends, family): nothing to tell
  if (!leads) return;
  const confirm = results.filter(r => r.action === "confirmar").length;
  const by = (c: string) => results.filter(r => r.categoria === c).length;
  const parts = CATEGORIES.map(c => ({ c, n: by(c) })).filter(x => x.n).map(x => categoryCount(x.c, x.n));
  if (confirm) parts.push(`${confirm} ${confirm === 1 ? "matrícula" : "matrículas"} a confirmar`);
  const urgent = by("esquecido") + by("perdido");
  const { notify, managerIdsOfUser } = await import("../NotificationServices/Notify");
  await notify([userId, ...(await managerIdsOfUser(userId))], {
    kind: "reading",
    level: urgent ? "warning" : "info",
    title: `Leitura do WhatsApp: ${leads} ${leads === 1 ? "lead" : "leads"}${parts.length ? ` (${parts.join(", ")})` : ""}`,
    body: by("esquecido")
      ? "Comece pelos esquecidos: o cliente falou por último e ninguém respondeu."
      : "Cada lead está no funil com o resumo da conversa.",
    link: "/crm",
    dedupeKey: `reading:${userId}:${Date.now()}`
  });
};

// the answer of the model checked against what the system knows (services/ReadingServices/Evidence): who spoke last and when, what was sent
// in the conversation, a proposal recorded or an enrollment form filled in the system. A student of the register is never "an enrollment
// to confirm" (the enrollment exists already): the lead the system made for the conversation leaves the funnel instead.
const checkedImport = async (reading: ConversationReading, answer: ReturnType<typeof parseImportAnswer>): Promise<ReturnType<typeof parseImportAnswer>> => {
  if (!answer.isLead) return answer;
  if (answer.situation === "matriculado" && await isStudentContact(reading.ticketId)) return { ...answer, isLead: false, contactType: "outro", evaluation: null, isStudent: true };
  const facts = await factsOf(reading.ticketId);
  const [recorded] = await rows(`SELECT
      EXISTS (SELECT 1 FROM Proposals p WHERE p.leadId = l.id AND p.sentAt IS NOT NULL) AS proposal,
      EXISTS (SELECT 1 FROM EnrollmentForms f WHERE f.leadId = l.id AND f.submittedAt IS NOT NULL) AS form
    FROM Tickets t JOIN Leads l ON l.contactId = t.contactId WHERE t.id = :ticketId LIMIT 1`, { ticketId: reading.ticketId }).catch(() => []);
  const yes = (v: any) => v === true || v === 1 || v === "1" || v === "t";
  const checked = reconcileAnswer(answer, facts, stageFloor(facts, { proposalSent: yes(recorded?.proposal), formSubmitted: yes(recorded?.form) }));
  // what the facts prove, for the one rule of the funnel (StageJudge): the AI moves the lead only up to here, the rest is a suggestion
  const { provenFloor } = await import("../CrmServices/StageJudge");
  return { ...checked, floor: provenFloor({ ...facts, proposalSent: facts.proposalSent || yes(recorded?.proposal), formSubmitted: yes(recorded?.form) }) };
};

// the answer of a reading (from the system's AI or from the outside worker): checked, applied, kept as codes
export const completeReading = async (id: number, answerText: string, by: { who: "sistema" | "openbot"; claimKey?: string; model?: string | null; tokens?: number | null }): Promise<any> => {
  const reading = await ConversationReading.findByPk(id);
  if (!reading) throw new AppError("ERR_READING_NOT_FOUND", 404);
  if (reading.status === "feita" || reading.status === "falhou") throw new AppError("ERR_READING_DONE", 409);
  if (by.who === "openbot" && (reading.claimedBy !== by.claimKey || !reading.claimedUntil || reading.claimedUntil < new Date())) throw new AppError("ERR_READING_NOT_CLAIMED", 409);
  let result: any;
  try {
    if (reading.kind === "importacao") {
      const answer = await checkedImport(reading, parseImportAnswer(answerText));
      const { applyImport } = await import("./ImportedLeads");
      const done = await applyImport(reading, answer);
      // who wrote last (the client waiting = forgotten): the situations of the notice
      const [last] = await rows(`SELECT m.fromMe FROM Messages m WHERE m.ticketId = :ticketId AND m.isDeleted = false ORDER BY m.createdAt DESC LIMIT 1`, { ticketId: reading.ticketId });
      const lastFromMe = last ? !!last.fromMe : null;
      // still deciding but quiet for days with the consultant's last word: applyImport put it in "Parados" (a follow-up), not "qualificado"
      const categoria = done.action === "recuperar" && answer.situation === "em_andamento" && lastFromMe ? "follow_up"
        : ["andamento", "recuperar"].includes(done.action) ? categoryOf(answer, lastFromMe) : null;
      // what of the sales process this conversation did and skipped, from its facts (no AI): Estatísticas, Meu desempenho, the lead's history
      const processo = answer.isLead && done.leadId && done.action !== "nao_lead"
        ? await (await import("./Process")).recordProcess(reading).catch(err => { logger.warn(`Leitura #${reading.id}: processo: ${(err as Error).message}`); return null; })
        : null;
      result = { ...answer, action: done.action, ...(categoria ? { categoria } : {}), ...(processo ? { processo } : {}) };
      if (done.leadId && !reading.leadId) reading.set({ leadId: done.leadId });
    } else if (reading.kind === "resultado") {
      const { knownOutcome } = await import("./Outcome");
      result = parseOutcomeAnswer(answerText, await knownOutcome(reading.leadId));
    } else {
      const { parseReviewAnswer } = await import("../AnalyticsServices/ConsultantReview");
      const steps = await reviewSteps();
      result = parseReviewAnswer(answerText, steps.map(s => s.key));
      const ConsultantReview = (await import("../../models/ConsultantReview")).default;
      await ConsultantReview.create({ userId: reading.userId, ticketId: reading.ticketId, leadId: reading.leadId, day: reading.ref, ...result, model: by.model || by.who, tokens: by.tokens || null } as any);
    }
  } catch (err) {
    const code = String((err as Error)?.message || "ERR_AI_BAD_ANSWER").slice(0, 200);
    const attempts = reading.attempts + 1;
    reading.set({ attempts, error: code, status: attempts % MAX_ATTEMPTS === 0 ? "falhou" : "pendente", claimedBy: null, claimedUntil: null } as any);
    await reading.save();
    if (code === "ERR_AI_BAD_ANSWER") throw new AppError("ERR_READING_BAD_ANSWER", 422);
    throw err;
  }
  reading.set({ status: "feita", doneBy: by.who, doneAt: new Date(), result: JSON.stringify(result), model: by.model || null, tokens: by.tokens || null, claimedBy: null, claimedUntil: null, error: null } as any);
  await reading.save();
  if (reading.kind === "importacao") await tellOwner(reading.userId).catch(err => logger.warn(`Aviso da leitura: ${err}`));
  return result;
};

// what an outside worker takes: pending readings (or ones whose reservation expired), only of its polos when the token is of some polos
export const claimReadings = async (claimKey: string, limit: number, polos: number[] | null): Promise<Array<{ id: number; tipo: ReadingKind; instrucoes: string; conversa: string; reservadaAte: Date }>> => {
  if (!(await readingSettings()).enabled) return [];
  const now = new Date();
  const until = new Date(now.getTime() + CLAIM_MINUTES * 60000);
  const where: any = {
    [Op.or]: [{ status: "pendente" }, { status: "reservada", claimedUntil: { [Op.lt]: now } }],
    ...(polos ? { poloId: { [Op.in]: polos.length ? polos : [0] } } : {})
  };
  const list = await ConversationReading.findAll({ where, order: [["createdAt", "ASC"]], limit: Math.min(50, Math.max(1, limit)) });
  const out: Array<{ id: number; tipo: ReadingKind; instrucoes: string; conversa: string; reservadaAte: Date }> = [];
  for (const r of list) {
    // reserved only if nobody took it meanwhile
    // eslint-disable-next-line no-await-in-loop
    const [taken] = await ConversationReading.update({ status: "reservada", claimedBy: claimKey, claimedUntil: until } as any, { where: { id: r.id, updatedAt: r.updatedAt } as any });
    if (!taken) continue;
    // eslint-disable-next-line no-await-in-loop
    if (await waitsForAudio(r)) {
      // eslint-disable-next-line no-await-in-loop
      await ConversationReading.update({ status: "pendente", claimedBy: null, claimedUntil: null } as any, { where: { id: r.id } });
      continue;
    }
    // eslint-disable-next-line no-await-in-loop
    const input = await inputOf(r);
    if ("rule" in input) {
      // eslint-disable-next-line no-await-in-loop
      await ConversationReading.update({ status: "feita", doneBy: "regra", doneAt: new Date(), result: JSON.stringify(input.rule), claimedBy: null, claimedUntil: null } as any, { where: { id: r.id } });
      // eslint-disable-next-line no-await-in-loop
      await applyRule(r, input);
      // eslint-disable-next-line no-await-in-loop
      if (r.kind === "importacao") await tellOwner(r.userId).catch(err => logger.warn(`Aviso da leitura: ${err}`));
      continue;
    }
    out.push({ id: r.id, tipo: r.kind as ReadingKind, instrucoes: input.system, conversa: input.text, reservadaAte: until });
  }
  return out;
};

export interface LocalRun { read: number; skipped: number; failed: number; stoppedByBudget: boolean; reason?: string }

// The system's own reading: what is pending (with "openbot", only what waited longer than the setting), up to the daily limit, with the
// cheapest model of the key it has; stops at the first spending-cap refusal (the rest waits for the next round)
// ignoreDailyLimit: "Ler tudo agora" of the administrator: the whole queue now, past the daily limit (the spending caps
// of the AI still stop it); the readings still count in the day
// a round of the system's own reading is going on 
let readingNow = 0;
export const isReadingNow = (): boolean => readingNow > 0;
export const runLocalReadings = async (opts: { limit?: number; only?: ReadingKind; ignoreDailyLimit?: boolean } = {}): Promise<LocalRun> => {
  readingNow += 1;
  try {
    return await runLocalReadingsOnce(opts);
  } finally {
    readingNow -= 1;
  }
};
const runLocalReadingsOnce = async (opts: { limit?: number; only?: ReadingKind; ignoreDailyLimit?: boolean }): Promise<LocalRun> => {
  const run: LocalRun = { read: 0, skipped: 0, failed: 0, stoppedByBudget: false };
  const cfg = await readingSettings();
  if (!cfg.enabled) return { ...run, reason: "disabled" };
  const today = todayInAppTz();
  const used = (await getSetting("readings_day", "")) === today ? Number(await getSetting("readings_count", "0")) || 0 : 0;
  const left = opts.ignoreDailyLimit ? Math.max(0, Math.min(opts.limit ?? 2000, 2000)) : Math.max(0, Math.min(opts.limit ?? cfg.maxPerDay, cfg.maxPerDay - used));
  // the conversations copied from a phone just connected are read all at once, past the daily count (only the spending caps stop them):
  // the consultant connects the WhatsApp and the CRM is ready, without anyone pressing "Ler tudo agora". The daily count is for the rest.
  const importLeft = opts.only && opts.only !== "importacao" ? 0 : Math.max(0, Math.min(opts.limit ?? 2000, 2000));
  const waited = cfg.provider === "openbot" ? new Date(Date.now() - cfg.waitHours * 3600000) : new Date();
  const now = new Date();
  const open = { [Op.or]: [{ status: "pendente" }, { status: "reservada", claimedUntil: { [Op.lt]: now } }], createdAt: { [Op.lte]: waited } };
  const imports = importLeft ? await ConversationReading.findAll({ where: { ...open, kind: "importacao" } as any, order: [["createdAt", "ASC"]], limit: importLeft }) : [];
  const others = left && opts.only !== "importacao"
    ? await ConversationReading.findAll({ where: { ...open, kind: opts.only ? opts.only : { [Op.ne]: "importacao" } } as any, order: [["createdAt", "ASC"]], limit: left })
    : [];
  if (!left && !imports.length && opts.only !== "importacao") {
    const waiting = await ConversationReading.count({ where: { ...open, kind: { [Op.ne]: "importacao" } } as any });
    if (waiting) {
      await setSetting("readings_last_stop", `daily_limit:${today}`);
      return { ...run, reason: "daily_limit" };
    }
  }
  const list = [...imports, ...others];
  if (!list.length) return run;
  const { auditorAccess } = await import("../TutoriaServices/Issues");
  const access = await auditorAccess();
  if (!access) return { ...run, reason: "no_api_key" };
  const { askOnce } = await import("../AiServices/RunAiAgent");
  let spent = 0;
  for (const r of list) {
    try {
      // eslint-disable-next-line no-await-in-loop
      if (await waitsForAudio(r)) { run.skipped += 1; continue; }
      // taken before it is read: two servers (or the system and the outside worker) never read and apply the same conversation twice
      // eslint-disable-next-line no-await-in-loop
      const [taken] = await ConversationReading.update({ status: "reservada", claimedBy: `sistema:${process.pid}`, claimedUntil: new Date(Date.now() + 30 * 60000) } as any, {
        where: { id: r.id, [Op.or]: [{ status: "pendente" }, { status: "reservada", claimedUntil: { [Op.lt]: new Date() } }] } as any
      });
      if (!taken) { run.skipped += 1; continue; }
      r.set({ status: "reservada" } as any);
      // eslint-disable-next-line no-await-in-loop
      const input = await inputOf(r);
      if ("rule" in input) {
        r.set({ status: "feita", doneBy: "regra", doneAt: new Date(), result: JSON.stringify(input.rule) } as any);
        // eslint-disable-next-line no-await-in-loop
        await r.save();
        // eslint-disable-next-line no-await-in-loop
        await applyRule(r, input);
        // eslint-disable-next-line no-await-in-loop
        if (r.kind === "importacao") await tellOwner(r.userId).catch(err => logger.warn(`Aviso da leitura: ${err}`));
        run.skipped += 1;
        continue;
      }
      // eslint-disable-next-line no-await-in-loop
      const answer = await askOnce(access.agent, access.apiKey, input.system, input.text, 900, { kind: "reading", ticketId: r.ticketId });
      const tokens = Number(answer.usage?.total_tokens || (answer.usage?.input_tokens || 0) + (answer.usage?.output_tokens || 0) || 0);
      if (r.kind !== "importacao") spent += 1;
      // eslint-disable-next-line no-await-in-loop
      await completeReading(r.id, answer.text, { who: "sistema", model: access.agent.model, tokens });
      run.read += 1;
    } catch (err) {
      const code = String((err as Error)?.message || "");
      if (/ERR_AI_TOKEN_CAP|ERR_AI_USD_CAP|ERR_AI_BUDGET|ERR_AI_RATE_REQUIRED/.test(code)) { run.stoppedByBudget = true; run.reason = "budget"; break; }
      run.failed += 1;
      logger.warn(`Leitura #${r.id} (${r.kind}): ${code}`);
      // an error of the call itself (before any answer) also counts: after 3, the reading fails instead of blocking the queue forever
      if (r.status !== "feita" && r.status !== "falhou") {
        const attempts = (r.attempts || 0) + 1;
        // eslint-disable-next-line no-await-in-loop
        await ConversationReading.update({ attempts, error: code.slice(0, 200), status: attempts % MAX_ATTEMPTS === 0 ? "falhou" : "pendente", claimedBy: null, claimedUntil: null } as any, { where: { id: r.id, status: { [Op.notIn]: ["feita", "falhou"] } } as any }).catch(() => undefined);
      }
    }
  }
  await setSetting("readings_day", today);
  await setSetting("readings_count", String(used + spent));
  // why the queue stopped this round : the spending cap of the readings, or nothing
  await setSetting("readings_last_stop", run.stoppedByBudget ? `budget:${today}` : "");
  return run;
};

// what the screen of the integrations shows: how many readings each one did, and the tokens the outside worker saved (the average of the
// system's own readings times what the worker read)
export const readingsSummary = async (): Promise<{ pending: number; byWho: Record<string, number>; avgTokens: number; tokensSaved: number }> => {
  const [counts] = await rows(`SELECT ${["sistema", "openbot", "regra"].map(w => `SUM(CASE WHEN doneBy = '${w}' THEN 1 ELSE 0 END) AS ${w}`).join(", ")},
      SUM(CASE WHEN status IN ('pendente', 'reservada') THEN 1 ELSE 0 END) AS pending, AVG(CASE WHEN doneBy = 'sistema' THEN tokens END) AS avgTokens FROM ConversationReadings`, {});
  const avgTokens = Math.round(Number(counts?.avgTokens) || 0);
  const openbot = Number(counts?.openbot) || 0;
  return {
    pending: Number(counts?.pending) || 0,
    byWho: { sistema: Number(counts?.sistema) || 0, openbot, regra: Number(counts?.regra) || 0 },
    avgTokens,
    tokensSaved: avgTokens * openbot
  };
};
