import { IMPROVE, NOTE_KEYS, NoteKey, lostReasonFor } from "./Kinds";

// HOW EACH CONSULTANT ATTENDS, from the readings of the conversations copied from their phone (kind "importacao"): the evaluation the
// reading writes with the rest of its answer (Kinds.parseEvaluation), added up per consultant. No model here: only counts of what is kept
// in ConversationReadings.result. The pure part (coachingOf) is tested alone; the query is below it.

export interface ReadRow {
  userId: number;
  leadId: number | null;
  // the enrollment confirmed in the CRM (the reading never enrolls: what it says is only "to confirm")
  enrolled: boolean;
  // the reading says the person enrolled and nobody confirmed it yet
  toConfirm: boolean;
  situation: string;
  objection: string | null;
  evaluation: any | null;
  // the column of the funnel where the lead was decided, from the CRM (never from the AI): the one it left to be lost or enrolled, else
  // the one it is in now; null when unknown
  stage?: string | null;
}

export interface NoteSummary { avg: number | null; n: number }
export interface Rate { pct: number | null; yes: number; n: number }
export interface ImproveItem { code: string; label: string; how: string; n: number; leadIds: number[] }
export interface WhyItem { reason: string; n: number; leadIds: number[]; examples: string[] }
export interface ReadingCoaching {
  userId: number;
  name: string;
  read: number;
  evaluated: number;
  enrolled: number;
  toConfirm: number;
  conversion: number | null;
  notes: Record<NoteKey, NoteSummary>;
  sentGrade: Rate;
  sentProposal: Rate;
  followUp: Rate;
  transfers: number;
  showedCompletion: Rate;
  showedSubjects: Rate;
  improve: ImproveItem[];
  whyNot: WhyItem[];
  byStage: StageCoaching;
}

// where the consultant loses (the columns with the most losses, with the reasons) and where he enrolls, and what he did in the conversations
// that became an enrollment (how often he sent the grade, the proposal, made the follow-up)
export interface StageCoaching {
  lost: Array<{ stage: string; n: number; reasons: Array<{ reason: string; n: number }> }>;
  won: Array<{ stage: string; n: number }>;
  wonPattern: Array<{ key: string; label: string; pct: number; n: number }>;
}
export const NO_STAGE = "Sem etapa";
const WON_HABITS: Array<{ key: "sentProposal" | "sentGrade" | "followUp"; label: string }> = [
  { key: "sentProposal", label: "Enviou a proposta" },
  { key: "sentGrade", label: "Enviou a grade" },
  { key: "followUp", label: "Fez o retorno" }
];

export const stageCoachingOf = (rows: ReadRow[]): StageCoaching => {
  const lost = new Map<string, { stage: string; n: number; reasons: Map<string, number> }>();
  rows.filter(r => !r.enrolled && !r.toConfirm && r.situation !== "em_andamento").forEach(r => {
    const stage = r.stage || NO_STAGE;
    const item = lost.get(stage) || { stage, n: 0, reasons: new Map<string, number>() };
    item.n += 1;
    const reason = whyGroupOf(r);
    item.reasons.set(reason, (item.reasons.get(reason) || 0) + 1);
    lost.set(stage, item);
  });
  const won = new Map<string, number>();
  const enrolled = rows.filter(r => r.enrolled);
  enrolled.forEach(r => { const stage = r.stage || NO_STAGE; won.set(stage, (won.get(stage) || 0) + 1); });
  const evaluated = enrolled.filter(r => r.evaluation && typeof r.evaluation === "object");
  const wonPattern = WON_HABITS.map(h => ({ ...h, ...rate(evaluated.map(r => r.evaluation[h.key])) }))
    .filter(h => h.n > 0 && h.pct !== null)
    .map(h => ({ key: h.key, label: h.label, pct: h.pct as number, n: h.n }))
    .sort((a, b) => b.pct - a.pct || b.n - a.n);
  const byN = (a: { n: number; stage?: string; reason?: string }, b: { n: number; stage?: string; reason?: string }) =>
    b.n - a.n || String(a.stage || a.reason).localeCompare(String(b.stage || b.reason));
  return {
    lost: [...lost.values()].map(x => ({ stage: x.stage, n: x.n, reasons: [...x.reasons].map(([reason, n]) => ({ reason, n })).sort(byN).slice(0, 3) })).sort(byN).slice(0, 3),
    won: [...won].map(([stage, n]) => ({ stage, n })).sort(byN).slice(0, 3),
    wonPattern
  };
};

const EXAMPLES = 3;
const pctOf = (a: number, b: number): number | null => (b > 0 ? Math.round((a / b) * 1000) / 10 : null);
const rate = (values: Array<boolean | null | undefined>): Rate => {
  const known = values.filter(v => v === true || v === false) as boolean[];
  const yes = known.filter(Boolean).length;
  return { pct: pctOf(yes, known.length), yes, n: known.length };
};
const pushId = (list: number[], id: number | null) => { if (id && list.length < EXAMPLES && !list.includes(id)) list.push(id); };

// the reason a sale did not happen, in the words of the lost reasons of the CRM (the grouping of the lost reasons); still deciding is its own group
export const whyGroupOf = (r: { situation: string; objection: string | null }): string =>
  r.situation === "em_andamento" ? (r.objection ? lostReasonFor(r.objection, "desistiu") : "Ainda em negociação") : lostReasonFor(r.objection, r.situation);

export const coachingOf = (userId: number, name: string, rows: ReadRow[]): ReadingCoaching => {
  const evaluated = rows.filter(r => r.evaluation && typeof r.evaluation === "object");
  const enrolled = rows.filter(r => r.enrolled).length;
  const toConfirm = rows.filter(r => r.toConfirm).length;
  const notes = Object.fromEntries(NOTE_KEYS.map(k => {
    const values = evaluated.map(r => r.evaluation.notes?.[k]).filter(v => typeof v === "number" && Number.isFinite(v)) as number[];
    return [k, { avg: values.length ? Math.round((values.reduce((a, b) => a + b, 0) / values.length) * 10) / 10 : null, n: values.length }];
  })) as Record<NoteKey, NoteSummary>;
  const transfers = evaluated.filter(r => r.evaluation.transfer === true);
  // the points to improve: how many conversations had each one, and some of their leads (to open and see)
  const improve = new Map<string, ImproveItem>();
  evaluated.forEach(r => (Array.isArray(r.evaluation.improve) ? r.evaluation.improve : []).forEach((code: string) => {
    if (!IMPROVE[code]) return;
    const item = improve.get(code) || { code, label: IMPROVE[code].label, how: IMPROVE[code].how, n: 0, leadIds: [] };
    item.n += 1;
    pushId(item.leadIds, r.leadId);
    improve.set(code, item);
  }));
  // why it did not convert: every lead that did not enroll, grouped by the reason; the sentences of the evaluation as examples
  const why = new Map<string, WhyItem>();
  rows.filter(r => !r.enrolled && !r.toConfirm).forEach(r => {
    const reason = whyGroupOf(r);
    const item = why.get(reason) || { reason, n: 0, leadIds: [], examples: [] };
    item.n += 1;
    pushId(item.leadIds, r.leadId);
    const text = r.evaluation && typeof r.evaluation.whyNot === "string" ? r.evaluation.whyNot.trim() : "";
    if (text && item.examples.length < 2 && !item.examples.includes(text)) item.examples.push(text);
    why.set(reason, item);
  });
  const byCount = <T extends { n: number }>(a: T, b: T) => b.n - a.n;
  return {
    userId,
    name,
    read: rows.length,
    evaluated: evaluated.length,
    enrolled,
    toConfirm,
    conversion: pctOf(enrolled, rows.length),
    notes,
    sentGrade: rate(evaluated.map(r => r.evaluation.sentGrade)),
    sentProposal: rate(evaluated.map(r => r.evaluation.sentProposal)),
    followUp: rate(evaluated.map(r => r.evaluation.followUp)),
    transfers: transfers.length,
    showedCompletion: rate(transfers.map(r => r.evaluation.showedCompletion)),
    showedSubjects: rate(transfers.map(r => r.evaluation.showedSubjects)),
    improve: [...improve.values()].sort((a, b) => byCount(a, b) || a.code.localeCompare(b.code)).slice(0, 5),
    whyNot: [...why.values()].sort((a, b) => byCount(a, b) || a.reason.localeCompare(b.reason)).slice(0, 5),
    byStage: stageCoachingOf(rows)
  };
};

// one reading as kept in ConversationReadings.result: only the leads (colleagues, friends and short conversations stay out)
export const readRowOf = (userId: number, leadId: number | null, resultText: string | null, leadEnrolled: boolean, stage: string | null = null): ReadRow | null => {
  let r: any;
  try { r = JSON.parse(resultText || "null"); } catch { return null; }
  if (!r || typeof r !== "object" || r.isLead !== true) return null;
  return {
    userId,
    leadId: leadId ? Number(leadId) : null,
    enrolled: leadEnrolled,
    toConfirm: !leadEnrolled && r.situation === "matriculado",
    situation: String(r.situation || "em_andamento"),
    objection: typeof r.objection === "string" ? r.objection : null,
    evaluation: r.evaluation && typeof r.evaluation === "object" ? r.evaluation : null,
    stage: stage ? String(stage) : null
  };
};

// the readings of the conversations of these consultants (the owner of the number the copy came from) whose last message is in the period;
// "team" is everyone of the list together (what the management compares each one with)
export const readingCoaching = async (users: Array<{ id: number; name: string }>, from: Date, to: Date): Promise<{ consultants: ReadingCoaching[]; team: ReadingCoaching }> => {
  const byUser = new Map<number, ReadRow[]>();
  if (users.length) {
    const { rows, LEAD_IN_INSTITUTION } = await import("../AnalyticsServices/AnalyticsService");
    // the column where the lead was decided: the one it left to a lost or won column (its last such move), else the one it is in now
    const decided = `(SELECT CAST(CAST(a.meta AS json)->>'from' AS INTEGER) FROM LeadActivities a JOIN LeadStages ts ON ts.id = CAST(CAST(a.meta AS json)->>'to' AS INTEGER)
        WHERE a.leadId = l.id AND a.type = 'stage' AND a.meta IS NOT NULL AND a.meta LIKE '{%' AND ts.type IN ('lost', 'won') ORDER BY a.createdAt DESC, a.id DESC LIMIT 1)`;
    const found = await rows(`SELECT r.userId, r.leadId, r.result, CASE WHEN l.enrolledAt IS NULL THEN 0 ELSE 1 END AS enrolled,
          (SELECT st.name FROM LeadStages st WHERE st.id = COALESCE(${decided}, l.stageId)) AS stage
        FROM ConversationReadings r JOIN Tickets t ON t.id = r.ticketId JOIN Leads l ON l.id = r.leadId
      WHERE r.kind = 'importacao' AND r.status = 'feita' AND r.userId IN (:ids) AND ${LEAD_IN_INSTITUTION}
        AND COALESCE(t.lastMessageAt, r.doneAt) >= :from AND COALESCE(t.lastMessageAt, r.doneAt) <= :to
      ORDER BY r.id DESC LIMIT 20000`, { ids: users.map(u => u.id), from, to });
    // one lead with two conversations (two tickets) counts once, by its latest reading (the newest come first)
    const seen = new Set<string>();
    found.forEach(f => {
      const row = readRowOf(Number(f.userId), f.leadId, f.result, Number(f.enrolled) === 1, f.stage || null);
      if (!row || seen.has(`${row.userId}:${row.leadId}`)) return;
      seen.add(`${row.userId}:${row.leadId}`);
      byUser.set(row.userId, [...(byUser.get(row.userId) || []), row]);
    });
  }
  return {
    consultants: users.map(u => coachingOf(u.id, u.name, byUser.get(u.id) || [])),
    team: coachingOf(0, "Equipe", [...byUser.values()].flat())
  };
};

