import { Op, QueryTypes } from "sequelize";

import sequelize from "../../database";
import AppError from "../../errors/AppError";
import { getAppTz, todayInAppTz } from "../../helpers/AppTime";
import { getSetting } from "../../helpers/AppSettings";
import { poloSql } from "../../helpers/PoloScope";
import Lead from "../../models/Lead";
import LeadTask from "../../models/LeadTask";
import { logger } from "../../utils/logger";
import { ensureTask } from "../CrmServices/Tasks";
import type { Scope } from "../CrmServices/Retention";

// PREDICTION OF DROPOUT. Every enrolled student gets a score from 0 to 100, by transparent rules: each signal that is on adds its points
// (the weights are all here, in one place), and the sum stops at 100. Each signal says, in plain Portuguese, why it counted.
// The team sees the list in Retenção ("Alunos em risco"), with a ready message (fixed texts by the main reason, no AI, no promise) and a
// task for the tutor; once a day the worker creates that task by itself when the score reaches the setting (risk_auto_task_threshold).
//
// The signals (only what the system really records):
//   portal      days since the student last entered the student portal (Students.lastLoginAt; the activation counts as the first entry)
//   unanswered  the student wrote last (Messages, any conversation of the contact) and nobody answered for some hours
//   payment     a charge of the student (Payments) still open after its due date
//   nps         a low score in the satisfaction survey (NpsSurveys), recent
//   onboarding  the onboarding (ambientação) not finished some days after the enrollment
//   tutor       days without a contact of the tutor (a message the tutor wrote to the student, or a contact registered in Retenção)
export const RISK_RULES = {
  portal: { points: 20, days: 15 },
  unanswered: { points: 25, hours: 24 },
  payment: { points: 25, days: 1 },
  nps: { points: 20, maxScore: 6, withinDays: 120 },
  onboarding: { points: 15, days: 14 },
  tutor: { points: 15, days: 30 }
} as const;

export type RiskKey = keyof typeof RISK_RULES;
export const RISK_KEYS = Object.keys(RISK_RULES) as RiskKey[];

// the default score from which the daily worker gives the tutor a task (0 turns it off)
export const DEFAULT_AUTO_TASK_THRESHOLD = 70;

export interface RiskSignals {
  // days since the last entry in the portal; null = the student has no active access to the portal (nothing to read)
  portalDays: number | null;
  // hours since the student's last message that nobody answered; null = the last word was the team's (or there is none)
  unansweredHours: number | null;
  // days since the oldest due date of an open charge; null = none overdue
  overdueDays: number | null;
  // the last score of the satisfaction survey in the window; null = none
  npsScore: number | null;
  // days since the enrollment while the onboarding is not done; null = done
  onboardingDays: number | null;
  // days since the last contact of the tutor (or since the enrollment, if never); null = the student has no tutor
  tutorDays: number | null;
}

export interface RiskReason {
  key: RiskKey;
  points: number;
  text: string;
}

export interface RiskResult {
  score: number;
  level: "high" | "attention" | "low";
  reasons: RiskReason[];
  main: RiskKey | null;
}

const plural = (n: number, one: string, many: string): string => `${n} ${n === 1 ? one : many}`;
const waited = (hours: number): string => (hours >= 48 ? plural(Math.floor(hours / 24), "dia", "dias") : plural(Math.floor(hours), "hora", "horas"));

// The score of one student, from the signals. Pure: the same signals always give the same score and the same reasons.
export const scoreRisk = (s: RiskSignals): RiskResult => {
  const R = RISK_RULES;
  const reasons: RiskReason[] = [];
  if (s.portalDays !== null && s.portalDays >= R.portal.days) reasons.push({ key: "portal", points: R.portal.points, text: `Não entra no portal do aluno há ${plural(s.portalDays, "dia", "dias")}.` });
  if (s.unansweredHours !== null && s.unansweredHours >= R.unanswered.hours) reasons.push({ key: "unanswered", points: R.unanswered.points, text: `Escreveu há ${waited(s.unansweredHours)} e ainda não teve resposta.` });
  if (s.overdueDays !== null && s.overdueDays >= R.payment.days) reasons.push({ key: "payment", points: R.payment.points, text: `Tem cobrança vencida há ${plural(s.overdueDays, "dia", "dias")}.` });
  if (s.npsScore !== null && s.npsScore <= R.nps.maxScore) reasons.push({ key: "nps", points: R.nps.points, text: `Deu nota ${s.npsScore} na pesquisa de satisfação.` });
  if (s.onboardingDays !== null && s.onboardingDays >= R.onboarding.days) reasons.push({ key: "onboarding", points: R.onboarding.points, text: `A ambientação não foi concluída depois de ${plural(s.onboardingDays, "dia", "dias")} de matrícula.` });
  if (s.tutorDays !== null && s.tutorDays >= R.tutor.days) reasons.push({ key: "tutor", points: R.tutor.points, text: `Sem contato do tutor há ${plural(s.tutorDays, "dia", "dias")}.` });
  // the heaviest reason first; a tie keeps the order of the rules
  reasons.sort((a, b) => b.points - a.points || RISK_KEYS.indexOf(a.key) - RISK_KEYS.indexOf(b.key));
  const score = Math.min(100, reasons.reduce((t, r) => t + r.points, 0));
  return { score, level: score >= 70 ? "high" : score >= 40 ? "attention" : "low", reasons, main: reasons.length ? reasons[0].key : null };
};

// The ready message, by the main reason: fixed texts, one question, no emoji, never a value, a deadline or a promise.
const SUGGESTIONS: Record<RiskKey, string> = {
  portal: "Olá, {{nome}}! Vi que faz alguns dias que você não acessa o portal do aluno. Está conseguindo entrar normalmente?",
  unanswered: "Olá, {{nome}}! Vi a sua mensagem e peço desculpas pela demora em responder. Ainda precisa de ajuda com esse assunto?",
  payment: "Olá, {{nome}}! Consta uma cobrança em aberto no seu cadastro. Ficou alguma dúvida sobre ela?",
  nps: "Olá, {{nome}}! Obrigado por responder a nossa pesquisa. Queremos entender o que não foi bom para você. Pode me contar o que aconteceu?",
  onboarding: "Olá, {{nome}}! A sua ambientação ainda não foi concluída. Ela ajuda você a conhecer a plataforma e começar os estudos com tranquilidade. Qual o melhor horário para conversarmos?",
  tutor: "Olá, {{nome}}! Sou da tutoria e quero saber como estão os seus estudos. Está tudo bem com as disciplinas?"
};

export const suggestionFor = (main: RiskKey | null, name: string): string => {
  const first = String(name || "").trim().split(/\s+/)[0] || "";
  const text = SUGGESTIONS[main || "tutor"];
  return first ? text.replace(/\{\{\s*nome\s*\}\}/g, first) : text.replace(/,?\s*\{\{\s*nome\s*\}\}/g, "");
};

// ------------------------------------------------------------------ reading the signals
const DAY = 86400000;
const daysSince = (at: Date | string | null, now: number): number | null => (at ? Math.max(0, Math.floor((now - new Date(at).getTime()) / DAY)) : null);

// a due date has no time of day: count calendar days from it to today in the company timezone (counting hours from noon UTC lost a day
// between 00:00 and 08:00 in Porto Velho)
const calendarDaysSince = (ymd: string, now: number): number => {
  const today = new Date(now).toLocaleDateString("en-CA", { timeZone: getAppTz() });
  return Math.max(0, Math.round((Date.parse(`${today}T00:00:00Z`) - Date.parse(`${ymd}T00:00:00Z`)) / DAY));
};

interface Row {
  id: number;
  name: string;
  tutorId: number | null;
  tutor: string | null;
  poloId: number | null;
  polo: string | null;
  ticketId: number | null;
  enrolledAt: Date;
  onboardingStatus: string | null;
  portalAt: Date | null;
  lastInAt: Date | null;
  lastOutAt: Date | null;
  tutorAt: Date | null;
  overdueSince: string | null;
  npsScore: number | null;
}

// the signals of one row of the query below (exported for the tests)
export const signalsOf = (r: Pick<Row, "tutorId" | "enrolledAt" | "onboardingStatus" | "portalAt" | "lastInAt" | "lastOutAt" | "tutorAt" | "overdueSince" | "npsScore">, now = Date.now()): RiskSignals => {
  const lastIn = r.lastInAt ? new Date(r.lastInAt).getTime() : 0;
  const lastOut = r.lastOutAt ? new Date(r.lastOutAt).getTime() : 0;
  return {
    portalDays: daysSince(r.portalAt, now),
    unansweredHours: lastIn && lastIn > lastOut ? Math.floor((now - lastIn) / 3600000) : null,
    overdueDays: r.overdueSince ? calendarDaysSince(String(r.overdueSince).slice(0, 10), now) : null,
    npsScore: r.npsScore === null || r.npsScore === undefined ? null : Number(r.npsScore),
    onboardingDays: ["pending", "started"].includes(String(r.onboardingStatus || "")) ? daysSince(r.enrolledAt, now) : null,
    tutorDays: r.tutorId ? daysSince(r.tutorAt || r.enrolledAt, now) : null
  };
};

export interface RiskFilter {
  poloId?: number | null;
  tutorId?: number | null;
  // only who has at least this score
  min?: number;
  limit?: number;
}

const TASK_KEY = "risk-score";

// The students of the scope with their score, the highest first. The same scope of the other lists of Retenção (Scope).
export const riskScores = async (scope: Scope = {}, f: RiskFilter = {}) => {
  const rows = (await sequelize.query(
    `SELECT l.id, l.name, l."onboardingTutorId" AS "tutorId", u.name AS tutor, l."poloId" AS "poloId", p.name AS polo,
            l."enrolledAt" AS "enrolledAt", l."onboardingStatus" AS "onboardingStatus",
            (SELECT t.id FROM "Tickets" t WHERE t."contactId" = l."contactId" ORDER BY t."updatedAt" DESC LIMIT 1) AS "ticketId",
            (SELECT MAX(COALESCE(st."lastLoginAt", st."activatedAt")) FROM "Students" st
              WHERE st."leadId" = l.id AND st."activatedAt" IS NOT NULL AND st."blockedAt" IS NULL) AS "portalAt",
            (SELECT MAX(m."createdAt") FROM "Messages" m JOIN "Tickets" t ON t.id = m."ticketId"
              WHERE t."contactId" = l."contactId" AND m."fromMe" = false AND COALESCE(m."isDeleted", false) = false) AS "lastInAt",
            (SELECT MAX(m."createdAt") FROM "Messages" m JOIN "Tickets" t ON t.id = m."ticketId"
              WHERE t."contactId" = l."contactId" AND m."fromMe" = true) AS "lastOutAt",
            GREATEST(
              (SELECT MAX(m."createdAt") FROM "Messages" m JOIN "Tickets" t ON t.id = m."ticketId"
                WHERE t."contactId" = l."contactId" AND m."fromMe" = true AND m."authorUserId" = l."onboardingTutorId"),
              (SELECT MAX(rc."createdAt") FROM "RetentionContacts" rc WHERE rc."leadId" = l.id AND rc."userId" = l."onboardingTutorId")
            ) AS "tutorAt",
            (SELECT MIN(pay."dueDate") FROM "Payments" pay
              WHERE pay."leadId" = l.id AND pay.status IN ('pending', 'expired') AND pay."dueDate" IS NOT NULL AND pay."dueDate" < :today
                AND NOT EXISTS (SELECT 1 FROM "Payments" q WHERE q."leadId" = l.id AND q.status = 'paid' AND q."createdAt" >= pay."createdAt")) AS "overdueSince",
            (SELECT s2.score FROM "NpsSurveys" s2
              WHERE s2."leadId" = l.id AND s2.status = 'answered' AND s2.score IS NOT NULL AND s2."answeredAt" > now() - make_interval(days => :npsDays)
              ORDER BY s2."answeredAt" DESC LIMIT 1) AS "npsScore"
       FROM "Leads" l JOIN "LeadStages" s ON s.id = l."stageId"
       LEFT JOIN "Users" u ON u.id = l."onboardingTutorId" LEFT JOIN "Polos" p ON p.id = l."poloId"
      WHERE l."enrolledAt" IS NOT NULL AND l."isHistorical" = false AND s.type <> 'lost' AND COALESCE(l."onboardingStatus", 'none') <> 'none'
        ${scope.tutorId ? `AND l."onboardingTutorId" = :tutor` : ""} ${poloSql(scope.poloIds ?? null, 'l."poloId"')}
        ${f.poloId ? `AND l."poloId" = :poloId` : ""} ${f.tutorId ? `AND l."onboardingTutorId" = :tutorFilter` : ""}
      ORDER BY l.id LIMIT 5000`,
    {
      replacements: { today: todayInAppTz(), npsDays: RISK_RULES.nps.withinDays, tutor: scope.tutorId || 0, poloId: Number(f.poloId) || 0, tutorFilter: Number(f.tutorId) || 0 },
      type: QueryTypes.SELECT
    }
  )) as Row[];
  const now = Date.now();
  const min = Math.max(1, Number(f.min) || 1);
  const scored = rows
    .map(r => ({ r, risk: scoreRisk(signalsOf(r, now)) }))
    .filter(x => x.risk.score >= min)
    .sort((a, b) => b.risk.score - a.risk.score || a.r.name.localeCompare(b.r.name, "pt-BR"));
  const list = scored.slice(0, Math.min(1000, Math.max(1, Number(f.limit) || 300)));
  // who already has an open task of this kind (the button says so, and the worker does not repeat it)
  const open = list.length
    ? await LeadTask.findAll({ where: { leadId: list.map(x => x.r.id), doneAt: null, automationKey: { [Op.like]: `${TASK_KEY}:%` } } as any, attributes: ["leadId"] })
    : [];
  const withTask = new Set(open.map(t => t.leadId));
  return {
    rules: RISK_RULES,
    total: scored.length,
    students: list.map(({ r, risk }) => ({
      id: r.id, name: r.name, tutorId: r.tutorId, tutor: r.tutor, poloId: r.poloId, polo: r.polo, ticketId: r.ticketId,
      score: risk.score, level: risk.level, main: risk.main, reasons: risk.reasons.map(x => ({ key: x.key, points: x.points, text: x.text })),
      suggestion: suggestionFor(risk.main, r.name), taskOpen: withTask.has(r.id)
    }))
  };
};

// One task for the tutor of the student, never two open at the same time: an open one is kept; otherwise one a day at most (stable key).
export const createRiskTask = async (lead: Lead, score: number, reason: string | null): Promise<{ created: boolean; taskId: number }> => {
  const open = await LeadTask.findOne({ where: { leadId: lead.id, doneAt: null, automationKey: { [Op.like]: `${TASK_KEY}:${lead.id}:%` } } as any, attributes: ["id"] });
  if (open) return { created: false, taskId: open.id };
  if (!lead.onboardingTutorId) throw new AppError("ERR_RISK_NO_TUTOR", 400);
  const task = await ensureTask({
    key: `${TASK_KEY}:${lead.id}:${todayInAppTz()}`,
    leadId: lead.id,
    userId: lead.onboardingTutorId,
    title: `Retenção: aluno com risco ${score} de 100. ${reason || "Falar com o aluno"}`.slice(0, 250),
    dueAt: new Date(Date.now() + DAY),
    type: "whatsapp"
  });
  const fresh = !task.doneAt && task.kind !== "retention";
  if (fresh) {
    task.set({ kind: "retention", priority: score >= 85 ? "high" : "normal" } as any);
    await task.save();
  }
  return { created: fresh, taskId: task.id };
};

export const readAutoTaskThreshold = async (): Promise<number> => {
  const v = Number(await getSetting("risk_auto_task_threshold", String(DEFAULT_AUTO_TASK_THRESHOLD)));
  return Number.isFinite(v) ? Math.min(100, Math.max(0, Math.round(v))) : DEFAULT_AUTO_TASK_THRESHOLD;
};

// The daily round: a task for the tutor of every student whose score reached the setting (0 = off). Returns how many were created.
export const runRiskTasks = async (): Promise<{ threshold: number; created: number }> => {
  const threshold = await readAutoTaskThreshold();
  if (!threshold) return { threshold, created: 0 };
  const { students } = await riskScores({}, { min: threshold, limit: 1000 });
  let created = 0;
  for (const s of students) {
    if (s.taskOpen || !s.tutorId) continue;
    try {
      // eslint-disable-next-line no-await-in-loop
      const lead = await Lead.findByPk(s.id);
      // eslint-disable-next-line no-await-in-loop
      if (lead && (await createRiskTask(lead, s.score, s.reasons[0] ? s.reasons[0].text : null)).created) created += 1;
    } catch (err) {
      logger.warn(`Tarefa de risco do lead #${s.id} não criada: ${(err as Error).message}`);
    }
  }
  return { threshold, created };
};
