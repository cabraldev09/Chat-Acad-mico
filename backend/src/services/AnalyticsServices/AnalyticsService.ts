import { QueryTypes } from "sequelize";

import { isOnline } from "./LivePresence";
import sequelize from "../../database";
import { closingSql } from "../../helpers/ClosingMessage";
import { dayBounds, getAppTz, shiftDays, todayInAppTz } from "../../helpers/AppTime";
import { getSetting, setSetting } from "../../helpers/AppSettings";
import { portable } from "../../helpers/sqlDialect";
import { isManagerRole, roleOf } from "../../helpers/Roles";
import AppError from "../../errors/AppError";
import User from "../../models/User";
import PoloMember from "../../models/PoloMember";
import Polo from "../../models/Polo";
import { progressForUsers } from "../../controllers/GoalController";
import { KPI_KEYS } from "./definitions";
import { businessMinutes, getBusinessConfig } from "../../helpers/BusinessTime";
import { analyticsInstitutionId, analyticsInstitutionScope, currentAnalyticsInstitution, withAnalyticsInstitution } from "./InstitutionScope";
import { arrivedSql, liveSql } from "../../helpers/LeadOrigin";

export { analyticsInstitutionId, analyticsInstitutionScope, withAnalyticsInstitution };

// ONE place computes every indicator of a consultant. The management center and the consultant's own screen both call
// computeMetrics(), with the same period, so the same person, period and rules always give the same numbers.
// Nothing here is computed by the screens.

export type RangeKey = "today" | "week" | "month" | "custom";

export interface Period {
  range: RangeKey;
  start: Date;
  end: Date;
  from: string; // YYYY-MM-DD in the company timezone
  to: string;
}

const iso = (d: Date): string =>
  new Intl.DateTimeFormat("en-CA", { timeZone: getAppTz(), year: "numeric", month: "2-digit", day: "2-digit" }).format(d);

// the same filters for every consumer: today, the last 7 days (today included), the month so far, or a chosen range
export const resolvePeriod = (query: { range?: any; from?: any; to?: any }): Period => {
  const range: RangeKey = ["today", "week", "month", "custom"].includes(String(query.range)) ? (String(query.range) as RangeKey) : "today";
  const today = todayInAppTz();
  const todayStart = dayBounds(today).start;
  let startDay = today;
  let endDay = today;
  if (range === "week") startDay = iso(shiftDays(todayStart, -6));
  else if (range === "month") startDay = `${today.slice(0, 8)}01`;
  else if (range === "custom") {
    const f = /^\d{4}-\d{2}-\d{2}$/.test(String(query.from || "")) ? String(query.from) : today;
    const t = /^\d{4}-\d{2}-\d{2}$/.test(String(query.to || "")) ? String(query.to) : f;
    startDay = f <= t ? f : t;
    endDay = f <= t ? t : f;
    if ((dayBounds(endDay).start.getTime() - dayBounds(startDay).start.getTime()) / 86400000 > 366) throw new AppError("ERR_PERIOD_TOO_LONG", 400);
  }
  return { range, start: dayBounds(startDay).start, end: dayBounds(endDay).end, from: startDay, to: endDay };
};

// The university an analytics screen is filtered by (Estatísticas → "Universidade"): every query of the screen runs inside it and reads
// it as :inst_id / :inst_default. A conversation or a lead with no university of its own (NULL) is of the default one.
const instOf = (alias: string): string =>
  `(CAST(:inst_id AS INTEGER) IS NULL OR ${alias}.institutionId = :inst_id OR (${alias}.institutionId IS NULL AND :inst_legacy))`;
// a lead of the university of the screen (use in every query on "Leads l")
export const LEAD_IN_INSTITUTION = instOf("l");

export const rows = async (sql: string, replacements: Record<string, any>): Promise<any[]> => {
  const inst = currentAnalyticsInstitution();
  return (await sequelize.query(portable(sql), {
    replacements: { inst_id: inst ? inst.id : null, inst_default: inst ? inst.isDefault : false, inst_legacy: inst ? !!inst.isLegacy : false, ...replacements },
    type: QueryTypes.SELECT
  })) as any[];
};

// Customers only: no groups, copied history, team members' chats or personal contacts; and of the university of the screen, when one is chosen
export const VALID_TICKET = `t.isHistorical = false AND t.isGroup = false AND NOT EXISTS (SELECT 1 FROM Contacts sc WHERE sc.id = t.contactId AND (sc.isStaff = true OR sc.isPersonal = true OR sc.kind <> 'person')) AND ${instOf("t")}`;
// A conversation with a customer, copied from a phone or not: the work done in it counts on the day it was done (a conversation copied
// from the phone and continued only on the phone stays "historical", but what the consultant writes there is still their work)
export const CUSTOMER_TICKET = `t.isGroup = false AND NOT EXISTS (SELECT 1 FROM Contacts sc WHERE sc.id = t.contactId AND (sc.isStaff = true OR sc.isPersonal = true OR sc.kind <> 'person')) AND ${instOf("t")}`;
// THE WORK OF A PERSON: the messages they wrote, from the system or, on a WhatsApp by QR Code, from their phone (Messages.authorUserId, see
// helpers/MessageAuthor); what the system sends by itself (AI, robots, campaigns) has the author 0 and never counts. One definition for
// Estatísticas, Meu desempenho, Consultores and the panels.
export const humanSent = (alias = "hm", from = ":from", to = ":to"): string =>
  `FROM Messages ${alias} JOIN Tickets t ON t.id = ${alias}.ticketId WHERE ${alias}.fromMe = true AND ${alias}.isDeleted = false AND ${alias}.authorUserId IN (:ids) AND ${alias}.createdAt BETWEEN ${from} AND ${to} AND ${CUSTOMER_TICKET}`;
// the client wrote last and nobody marked that message "Já resolvido" (an "ok" that needs no answer)
export const REPLY_PENDING = "(t.replyDismissedMessageId IS NULL OR t.replyDismissedMessageId <> t.lastMessageId)";

// "ESPERANDO RESPOSTA": one rule for every screen (Estatísticas, Alertas, Responder agora, Insights), so the numbers match. A conversation
// waits for an answer when the client wrote last and that message needs one:
//  - written in the last REPLY_WINDOW_DAYS days (older ones are "esquecidas": FORGOTTEN_REPLY, a separate notice);
//  - of a lead still in negotiation: a contact with a lead in a won or lost stage, or enrolled, does not count (a sale already made);
//  - not a student's conversation (segment onboarding: the tutoring has its own panel);
//  - not a message that closes the subject ("ok", "obrigada", a reaction, a sticker; helpers/ClosingMessage);
//  - not marked "Já resolvido" by the person.
export const REPLY_WINDOW_DAYS = 7;
// what the client's last message must be to need an answer (also used by Atendimento, DashboardController)
//  - the sale is decided (a won, enrolled or lost lead) only when the contact has no lead in negotiation, and a lost lead who wrote after
//    the loss (came back, wrote again) still waits for an answer
export const REPLY_NEEDED = `COALESCE(t.segment, '') <> 'onboarding' AND COALESCE(t.lastMessageType, 'chat') NOT IN ('reaction', 'sticker')
  AND NOT ${closingSql("t.lastMessage")}
  AND NOT (
    EXISTS (SELECT 1 FROM Leads rl JOIN LeadStages rs ON rs.id = rl.stageId WHERE rl.contactId = t.contactId AND (rs.type <> 'open' OR rl.enrolledAt IS NOT NULL)
      AND NOT (rs.type = 'lost' AND rl.enrolledAt IS NULL AND rl.lostAt IS NOT NULL AND (COALESCE(t.lastMessageAt, t.updatedAt) > rl.lostAt OR COALESCE(rl.lastInboundAt, rl.lostAt) > rl.lostAt)))
    AND NOT EXISTS (SELECT 1 FROM Leads ol JOIN LeadStages os ON os.id = ol.stageId WHERE ol.contactId = t.contactId AND os.type = 'open' AND ol.enrolledAt IS NULL)
  )`;
const NEEDS_ANSWER = `t.status = 'open' AND t.lastMessageFromMe = false AND t.lastMessageId IS NOT NULL AND ${REPLY_PENDING} AND ${VALID_TICKET} AND ${REPLY_NEEDED}`;
export const AWAITING_REPLY = `(${NEEDS_ANSWER} AND COALESCE(t.lastMessageAt, t.updatedAt) >= NOW() - INTERVAL '${REPLY_WINDOW_DAYS} days')`;
// "45 min", "3 h", "2 dias"
export const waitText = (min: number): string => (min < 60 ? `${min} min` : min < 48 * 60 ? `${Math.round(min / 60)} h` : `${Math.round(min / 1440)} dias`);
// waiting for longer than the window (up to 60 days; older ones are history): "conversas esquecidas"
export const FORGOTTEN_REPLY = `(${NEEDS_ANSWER} AND COALESCE(t.lastMessageAt, t.updatedAt) < NOW() - INTERVAL '${REPLY_WINDOW_DAYS} days' AND COALESCE(t.lastMessageAt, t.updatedAt) >= NOW() - INTERVAL '60 days')`;

// ---------------------------------------------------------------- configuration (schedules, targets, rules)
export interface AnalyticsConfig {
  // minutes without any activity after which someone on schedule is shown as idle
  activeWindowMinutes: number;
  dailyMessagesTarget: number;
  dailyAttendancesTarget: number;
  // userId -> weekday ("0" Sunday … "6") -> [{ start: "08:00", end: "18:00" }]
  schedules: Record<string, Record<string, Array<{ start: string; end: string }>>>;
}

const DEFAULT_CONFIG: AnalyticsConfig = { activeWindowMinutes: 15, dailyMessagesTarget: 0, dailyAttendancesTarget: 0, schedules: {} };

export const getConfig = async (): Promise<AnalyticsConfig> => {
  try {
    const parsed = JSON.parse(await getSetting("analytics_config", "{}"));
    return { ...DEFAULT_CONFIG, ...parsed, schedules: parsed.schedules || {} };
  } catch (_) {
    return { ...DEFAULT_CONFIG };
  }
};

const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;
export const saveConfig = async (input: any): Promise<AnalyticsConfig> => {
  const cfg: AnalyticsConfig = { ...DEFAULT_CONFIG };
  cfg.activeWindowMinutes = Math.min(240, Math.max(1, Number(input?.activeWindowMinutes) || DEFAULT_CONFIG.activeWindowMinutes));
  cfg.dailyMessagesTarget = Math.min(5000, Math.max(0, Math.floor(Number(input?.dailyMessagesTarget) || 0)));
  cfg.dailyAttendancesTarget = Math.min(1000, Math.max(0, Math.floor(Number(input?.dailyAttendancesTarget) || 0)));
  const schedules: AnalyticsConfig["schedules"] = {};
  for (const [uid, days] of Object.entries(input?.schedules || {})) {
    if (!/^\d+$/.test(uid) || typeof days !== "object" || !days) continue;
    for (const [dow, slots] of Object.entries(days as Record<string, any>)) {
      if (!/^[0-6]$/.test(dow) || !Array.isArray(slots)) continue;
      const ok = slots.filter((s: any) => s && HHMM.test(String(s.start)) && HHMM.test(String(s.end)) && String(s.start) < String(s.end)).slice(0, 4).map((s: any) => ({ start: String(s.start), end: String(s.end) }));
      if (ok.length) (schedules[uid] = schedules[uid] || {})[dow] = ok;
    }
  }
  cfg.schedules = schedules;
  await setSetting("analytics_config", JSON.stringify(cfg));
  return cfg;
};

const nowInTz = (now: Date): { dow: string; hhmm: string } => {
  const parts = new Intl.DateTimeFormat("en-GB", { timeZone: getAppTz(), weekday: "short", hour: "2-digit", minute: "2-digit", hour12: false }).formatToParts(now);
  const get = (t: string) => parts.find(p => p.type === t)?.value || "";
  const dow = String({ Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 }[get("weekday") as "Sun"] ?? 0);
  return { dow, hhmm: `${get("hour") === "24" ? "00" : get("hour")}:${get("minute")}` };
};

// ---------------------------------------------------------------- who counts as a consultant, and who may see whom
// open tasks that have nobody in charge (the person they were with cannot work them): the management hands them out
export const unassignedTasks = async (): Promise<{ open: number; overdue: number }> => {
  const [r] = await rows(`SELECT COUNT(*) AS n, COALESCE(SUM(CASE WHEN dueAt < :now THEN 1 ELSE 0 END), 0) AS late FROM LeadTasks WHERE userId IS NULL AND doneAt IS NULL`, { now: new Date() });
  return { open: Number(r?.n || 0), overdue: Number(r?.late || 0) };
};

// An administrator who owns a WhatsApp number or works leads sells like any consultant, so they are on the list too.
export const consultantWhere = `((u.profile <> 'admin' AND (u.role = 'consultor' OR u.role IS NULL OR u.role = '')) OR (u.profile = 'admin' AND (EXISTS (SELECT 1 FROM Whatsapps ow WHERE ow.channel = 'whatsapp' AND ow.ownerId = u.id) OR EXISTS (SELECT 1 FROM Leads ol WHERE ol.ownerId = u.id AND ol.isHistorical = false))))`;

// Consultants the requester may see: administration sees all; coordination sees the consultants of its polos (none, when it has no polo
// yet: the same rule of the CRM, middleware/scope.ts).
// A consultant sees nobody here: their own numbers come from /analytics/me.
export const visibleConsultantIds = async (user: any): Promise<number[]> => {
  if (!isManagerRole(roleOf(user))) return [];
  const all = (await rows(`SELECT u.id FROM Users u WHERE ${consultantWhere} ORDER BY u.name`, {})).map(r => Number(r.id));
  if (user.profile === "admin" || roleOf(user) === "admin") return all;
  const mine = (await PoloMember.findAll({ where: { userId: Number(user.id) }, attributes: ["poloId"] })).map(m => m.poloId);
  if (!mine.length) return [];
  const inPolos = (await PoloMember.findAll({ where: { poloId: mine }, attributes: ["userId"] })).map(m => m.userId);
  const allowed = new Set(inPolos);
  return all.filter(id => allowed.has(id));
};

// Everybody who works with the clients and the students, for "Equipe agora": consultants, tutors, the academic team, the relationship team,
// the coordination; administrators only when they attend too (a number of their own, leads of their own or conversations in hand)
export const teamWhere = `(u.profile <> 'admin' OR EXISTS (SELECT 1 FROM Whatsapps ow WHERE ow.ownerId = u.id) OR EXISTS (SELECT 1 FROM Leads ol WHERE ol.ownerId = u.id AND ol.isHistorical = false) OR EXISTS (SELECT 1 FROM Tickets ot WHERE ot.userId = u.id AND ot.status = 'open'))`;

export type TeamArea = "comercial" | "tutoria" | "relacionamento" | "gestao";
export const areaOf = (role: string | null | undefined, profile?: string | null): TeamArea => {
  if (profile === "admin" || role === "admin" || role === "coordenacao") return "gestao";
  if (role === "tutor" || role === "academico") return "tutoria";
  if (role === "relacionamento") return "relacionamento";
  return "comercial";
};

export interface TeamMember {
  user: { id: number; name: string; role: string; area: TeamArea };
  presence: Presence;
  // a QR Code number of their own: only then the state of "their WhatsApp" says something (the official number serves everybody)
  ownNumber: boolean;
}

// "Equipe agora": who of the whole team is here, with the same reading of presence the consultants have
export const teamPresence = async (viewer: any): Promise<TeamMember[]> => {
  if (!isManagerRole(roleOf(viewer))) return [];
  let people: any[] = await rows(`SELECT u.id, u.name, u.role, u.profile FROM Users u WHERE ${teamWhere} ORDER BY u.name`, {});
  if (!(viewer.profile === "admin" || roleOf(viewer) === "admin")) {
    const mine = (await PoloMember.findAll({ where: { userId: Number(viewer.id) }, attributes: ["poloId"] })).map(m => m.poloId);
    // the team of its polos (with no polo, only the person)
    const allowed = new Set(mine.length ? (await PoloMember.findAll({ where: { poloId: mine }, attributes: ["userId"] })).map(m => m.userId) : []);
    people = people.filter(p => allowed.has(Number(p.id)) || Number(p.id) === Number(viewer.id));
  }
  const ids = people.map(p => Number(p.id));
  if (!ids.length) return [];
  const presence = await computePresence(ids, await getConfig());
  const own = new Set((await rows(`SELECT DISTINCT ownerId FROM Whatsapps WHERE channel = 'whatsapp' AND ownerId IN (:ids)`, { ids })).map(r => Number(r.ownerId)));
  return people.map(p => {
    const id = Number(p.id);
    const role = p.profile === "admin" ? "admin" : String(p.role || "consultor");
    return { user: { id, name: String(p.name), role, area: areaOf(p.role, p.profile) }, presence: presence.get(id) as Presence, ownNumber: own.has(id) };
  });
};

export const canSeeConsultant = async (user: any, targetId: number): Promise<boolean> =>
  Number(user.id) === targetId || (await visibleConsultantIds(user)).includes(targetId);

// ---------------------------------------------------------------- the metrics
export interface Metrics {
  userId: number;
  messagesSent: number;
  attendances: number;
  peopleContacted: number;
  reactivated: number;
  leadsWorked: number;
  pendingReply: number;
  // when the oldest of the conversations waiting for an answer was written (null when none)
  pendingReplySince?: string | null;
  // waiting for longer than REPLY_WINDOW_DAYS ("esquecidas")
  forgottenReply: number;
  inProgress: number;
  tasksOpen: number;
  tasksOverdue: number;
  tasksDone: number;
  followUpsDue: number;
  proposalsSent: number;
  proposalsViewed: number;
  enrollments: number;
  conversion: number | null;
  // average minutes (working hours only) from the creation of the lead to its first contact, and how many leads it is made of (for the weighted total)
  firstContactMinutes: number | null;
  firstContactSamples: number;
  // every time the client wrote (the start of each turn of the client, not only the first message), in the conversations of the person:
  // the average minutes (working hours) until a person of the team answered, and the share answered within 24 hours
  replyMinutes: number | null;
  replySamples: number;
  answeredRate: number | null;
  turns: number;
  turnsAnswered: number;
  // leads of the person that arrived in the period (helpers/LeadOrigin), and the money (Revenue.ts): the enrollment fee paid and the monthly
  // fee contracted, with how many of those enrollments had no proposal and took the monthly fee of the course (estimated)
  newLeads: number;
  feePaid: number;
  feePayments: number;
  monthlyContracted: number;
  monthlyEstimated: number;
}

const blank = (userId: number): Metrics => ({
  userId, messagesSent: 0, attendances: 0, peopleContacted: 0, reactivated: 0, leadsWorked: 0, pendingReply: 0, pendingReplySince: null, forgottenReply: 0, inProgress: 0, tasksOpen: 0, tasksOverdue: 0,
  tasksDone: 0, followUpsDue: 0, proposalsSent: 0, proposalsViewed: 0, enrollments: 0, conversion: null, firstContactMinutes: null, firstContactSamples: 0, replyMinutes: null, replySamples: 0, answeredRate: null, turns: 0, turnsAnswered: 0,
  newLeads: 0, feePaid: 0, feePayments: 0, monthlyContracted: 0, monthlyEstimated: 0
});

export const computeMetrics = async (userIds: number[], period: Period, now: Date = new Date()): Promise<Map<number, Metrics>> => {
  const out = new Map<number, Metrics>(userIds.map(id => [id, blank(id)]));
  if (!userIds.length) return out;
  const rep = { ids: userIds, from: period.start, to: period.end, now, endOfToday: dayBounds(todayInAppTz()).end };
  const set = (r: any, key: keyof Metrics) => { const m = out.get(Number(r.userId)); if (m) (m[key] as number) = Number(r.n || 0); };

  // the work of the person (humanSent): every message they wrote, each conversation once, each person once
  const sends = humanSent();
  (await rows(`SELECT hm.authorUserId AS userId, COUNT(*) AS n ${sends} GROUP BY hm.authorUserId`, rep)).forEach(r => set(r, "messagesSent"));
  (await rows(`SELECT hm.authorUserId AS userId, COUNT(DISTINCT hm.ticketId) AS n ${sends} GROUP BY hm.authorUserId`, rep)).forEach(r => set(r, "attendances"));
  (await rows(`SELECT hm.authorUserId AS userId, COUNT(DISTINCT t.contactId) AS n ${sends} GROUP BY hm.authorUserId`, rep)).forEach(r => set(r, "peopleContacted"));
  // a conversation taken up again: a message of the person after 7 days or more with nothing in it (never compared with itself)
  (await rows(
    `SELECT hm.authorUserId AS userId, COUNT(DISTINCT hm.ticketId) AS n ${sends}
       AND EXISTS (SELECT 1 FROM Messages m0 WHERE m0.ticketId = hm.ticketId AND m0.createdAt < hm.createdAt - INTERVAL '7 days')
       AND NOT EXISTS (SELECT 1 FROM Messages m1 WHERE m1.ticketId = hm.ticketId AND m1.id <> hm.id AND m1.createdAt < hm.createdAt AND m1.createdAt >= hm.createdAt - INTERVAL '7 days')
     GROUP BY hm.authorUserId`,
    rep
  )).forEach(r => set(r, "reactivated"));

  // leads worked: the leads the person wrote to, sent a proposal or a grade to, called or logged a contact with (moving a card, making a
  // task or writing a note is not working a lead)
  const worked = await rows(
    `SELECT DISTINCT hm.authorUserId AS userId, wl.id AS leadId ${sends.replace("JOIN Tickets t ON t.id = hm.ticketId", "JOIN Tickets t ON t.id = hm.ticketId JOIN Leads wl ON wl.contactId = t.contactId")}
     UNION SELECT DISTINCT p.createdBy AS userId, p.leadId FROM Proposals p WHERE p.createdBy IN (:ids) AND p.sentAt BETWEEN :from AND :to AND p.leadId IS NOT NULL
     UNION SELECT DISTINCT a.userId, a.leadId FROM LeadActivities a WHERE a.userId IN (:ids) AND a.createdAt BETWEEN :from AND :to
       AND a.type NOT IN ('system', 'reopened', 'stage', 'task', 'note', 'assumed', 'sla', 'process_at_enroll')`,
    rep
  );
  worked.forEach(r => { const m = out.get(Number(r.userId)); if (m) m.leadsWorked += 1; });

  // the situation right now
  (await rows(`SELECT t.userId, COUNT(*) AS n FROM Tickets t WHERE t.userId IN (:ids) AND t.status = 'open' AND ${VALID_TICKET} GROUP BY t.userId`, rep)).forEach(r => set(r, "inProgress"));
  (await rows(`SELECT t.userId, COUNT(*) AS n, MIN(COALESCE(t.lastMessageAt, t.updatedAt)) AS oldest FROM Tickets t WHERE t.userId IN (:ids) AND ${AWAITING_REPLY} GROUP BY t.userId`, rep)).forEach(r => {
    set(r, "pendingReply");
    const m = out.get(Number(r.userId));
    if (m && r.oldest) m.pendingReplySince = new Date(r.oldest).toISOString();
  });
  (await rows(`SELECT t.userId, COUNT(*) AS n FROM Tickets t WHERE t.userId IN (:ids) AND ${FORGOTTEN_REPLY} GROUP BY t.userId`, rep)).forEach(r => set(r, "forgottenReply"));

  // tasks and follow-ups
  (await rows(`SELECT userId, COUNT(*) AS n FROM LeadTasks WHERE userId IN (:ids) AND doneAt IS NULL GROUP BY userId`, rep)).forEach(r => set(r, "tasksOpen"));
  (await rows(`SELECT userId, COUNT(*) AS n FROM LeadTasks WHERE userId IN (:ids) AND doneAt IS NULL AND dueAt < :now GROUP BY userId`, rep)).forEach(r => set(r, "tasksOverdue"));
  (await rows(`SELECT userId, COUNT(*) AS n FROM LeadTasks WHERE userId IN (:ids) AND doneAt BETWEEN :from AND :to GROUP BY userId`, rep)).forEach(r => set(r, "tasksDone"));
  (await rows(
    `SELECT l.ownerId AS userId, COUNT(*) AS n FROM Leads l JOIN LeadStages s ON s.id = l.stageId WHERE l.ownerId IN (:ids) AND ${LEAD_IN_INSTITUTION} AND s.type = 'open' AND l.nextFollowUpAt IS NOT NULL AND l.nextFollowUpAt <= :endOfToday GROUP BY l.ownerId`,
    rep
  )).forEach(r => set(r, "followUpsDue"));

  // proposals and enrollments (the same wonAt rule as the goals)
  (await rows(`SELECT createdBy AS userId, COUNT(*) AS n FROM Proposals WHERE createdBy IN (:ids) AND sentAt BETWEEN :from AND :to GROUP BY createdBy`, rep)).forEach(r => set(r, "proposalsSent"));
  (await rows(`SELECT createdBy AS userId, COUNT(*) AS n FROM Proposals WHERE createdBy IN (:ids) AND viewedAt BETWEEN :from AND :to GROUP BY createdBy`, rep)).forEach(r => set(r, "proposalsViewed"));
  (await rows(`SELECT userId, COUNT(*) AS n FROM (SELECT l.ownerId AS userId FROM Leads l WHERE l.ownerId IN (:ids) AND l.wonAt BETWEEN :from AND :to AND l.isHistorical = false AND ${LEAD_IN_INSTITUTION} UNION ALL SELECT e.ownerId AS userId FROM LeadEnrollments e JOIN Leads l ON l.id = e.leadId WHERE e.ownerId IN (:ids) AND e.enrolledAt BETWEEN :from AND :to AND ${LEAD_IN_INSTITUTION}) w GROUP BY userId`, rep)).forEach(r => set(r, "enrollments"));

  // time to the first contact: leads created in the period, by whoever answers them (the owner of the open conversation, or of the lead while nobody has it).
  // Only a HUMAN contact counts: the first message the person sent in the conversation (or the first thing they logged on the lead), never the robot's greeting.
  const business = await getBusinessConfig();
  const contacted = await rows(
    `SELECT r.userId, r.c,
       (SELECT MIN(x.at) FROM (
          SELECT fm.createdAt AS at FROM Messages fm JOIN Tickets tt ON tt.id = fm.ticketId WHERE tt.contactId = r.contactId AND fm.fromMe = true AND fm.authorUserId = r.userId AND fm.createdAt >= r.c
       ) x) AS f
     FROM (
       SELECT l.id, l.contactId, ${arrivedSql()} AS c, COALESCE(t.userId, l.ownerId) AS userId FROM Leads l
       LEFT JOIN Tickets t ON t.id = (SELECT t2.id FROM Tickets t2 WHERE t2.contactId = l.contactId AND t2.status <> 'closed' ORDER BY t2.id DESC LIMIT 1)
       WHERE l.isHistorical = false AND ${LEAD_IN_INSTITUTION} AND ${liveSql()} AND ${arrivedSql()} BETWEEN :from AND :to
     ) r WHERE r.userId IN (:ids) LIMIT 20000`,
    rep
  );
  const acc = new Map<number, { sum: number; n: number }>();
  contacted.forEach(r => {
    if (!r.f) return;
    const id = Number(r.userId);
    const cur = acc.get(id) || { sum: 0, n: 0 };
    cur.sum += businessMinutes(business, new Date(r.c), new Date(Math.max(+new Date(r.f), +new Date(r.c))));
    cur.n += 1;
    acc.set(id, cur);
  });
  acc.forEach((v, id) => { const m = out.get(id); if (m) { m.firstContactMinutes = Math.round(v.sum / v.n); m.firstContactSamples = v.n; } });

  // the answer to the client, every time the client wrote: the start of each turn of the client in the period (a message of the client with
  // no other message of the client since the last one of the team), in the conversations of the person, and the first message a PERSON of
  // the team wrote after it (the system, the AI and the bot do not count; the phone of a number by QR Code counts)
  const turns = await rows(
    `SELECT k.userId, k.asked, (SELECT MIN(r.createdAt) FROM Messages r WHERE r.ticketId = k.ticketId AND r.fromMe = true AND r.authorUserId > 0 AND r.createdAt > k.asked) AS replied
     FROM (
       SELECT t.userId, m.ticketId, m.createdAt AS asked FROM Messages m JOIN Tickets t ON t.id = m.ticketId
       WHERE m.fromMe = false AND m.createdAt BETWEEN :from AND :to AND t.userId IN (:ids) AND ${CUSTOMER_TICKET}
         AND NOT EXISTS (SELECT 1 FROM Messages p WHERE p.ticketId = m.ticketId AND p.fromMe = false AND p.createdAt < m.createdAt
           AND p.createdAt > COALESCE((SELECT MAX(q.createdAt) FROM Messages q WHERE q.ticketId = m.ticketId AND q.fromMe = true AND q.createdAt < m.createdAt), m.createdAt - INTERVAL '30 days'))
     ) k LIMIT 50000`,
    rep
  );
  const replies = new Map<number, { sum: number; n: number; turns: number; answered: number }>();
  turns.forEach(r => {
    const id = Number(r.userId);
    const cur = replies.get(id) || { sum: 0, n: 0, turns: 0, answered: 0 };
    cur.turns += 1;
    if (r.replied) {
      const asked = new Date(r.asked);
      const replied = new Date(r.replied);
      if (+replied - +asked <= 24 * 3600 * 1000) cur.answered += 1;
      cur.sum += businessMinutes(business, asked, replied);
      cur.n += 1;
    }
    replies.set(id, cur);
  });
  replies.forEach((v, id) => {
    const m = out.get(id);
    if (!m) return;
    m.turns = v.turns;
    m.turnsAnswered = v.answered;
    m.answeredRate = v.turns ? Math.round((v.answered / v.turns) * 1000) / 10 : null;
    m.replySamples = v.n;
    m.replyMinutes = v.n ? Math.round(v.sum / v.n) : null;
  });

  // leads that arrived in the period (the imported portfolio stays out: the same rule of the CRM panel)
  (await rows(`SELECT l.ownerId AS userId, COUNT(*) AS n FROM Leads l WHERE l.ownerId IN (:ids) AND l.isHistorical = false AND ${LEAD_IN_INSTITUTION} AND ${liveSql()} AND ${arrivedSql()} BETWEEN :from AND :to GROUP BY l.ownerId`, rep)).forEach(r => set(r, "newLeads"));
  // the money: the fee paid and the monthly fee contracted (Revenue.ts)
  const { revenueByConsultant } = await import("./Revenue");
  (await revenueByConsultant(period, userIds)).forEach(r => {
    const m = out.get(r.userId);
    if (m) Object.assign(m, { feePaid: r.feePaid, feePayments: r.feePayments, monthlyContracted: r.monthlyContracted, monthlyEstimated: r.monthlyEstimated });
  });

  out.forEach(m => { m.conversion = m.leadsWorked > 0 ? Math.round((m.enrollments / m.leadsWorked) * 1000) / 10 : null; });
  return out;
};

// ---------------------------------------------------------------- history (per day, same rules)
export interface SeriesDay { day: string; messagesSent: number; attendances: number; peopleContacted: number; enrollments: number; feePaid: number }
export const computeSeries = async (userIds: number[], period: Period): Promise<Map<number, SeriesDay[]>> => {
  const out = new Map<number, SeriesDay[]>();
  if (!userIds.length) return out;
  const tz = getAppTz();
  const rep = { ids: userIds, from: period.start, to: period.end, tz };
  const dayOf = (col: string) => `to_char(${col} AT TIME ZONE :tz, 'YYYY-MM-DD')`;
  const sent = await rows(
    `SELECT hm.authorUserId AS userId, ${dayOf("hm.createdAt")} AS day, COUNT(*) AS m, COUNT(DISTINCT hm.ticketId) AS a, COUNT(DISTINCT t.contactId) AS p ${humanSent()} GROUP BY hm.authorUserId, day`,
    rep
  );
  const won = await rows(`SELECT userId, day, COUNT(*) AS n FROM (SELECT l.ownerId AS userId, ${dayOf("l.wonAt")} AS day FROM Leads l WHERE l.ownerId IN (:ids) AND l.wonAt BETWEEN :from AND :to AND l.isHistorical = false AND ${LEAD_IN_INSTITUTION} UNION ALL SELECT e.ownerId AS userId, ${dayOf("e.enrolledAt")} AS day FROM LeadEnrollments e JOIN Leads l ON l.id = e.leadId WHERE e.ownerId IN (:ids) AND e.enrolledAt BETWEEN :from AND :to AND ${LEAD_IN_INSTITUTION}) w GROUP BY userId, day`, rep);
  const { feePaidByDay } = await import("./Revenue");
  const fee = await feePaidByDay(period, userIds);
  const days: string[] = [];
  for (let d = dayBounds(period.from).start; d.getTime() <= period.end.getTime(); d = shiftDays(d, 1)) days.push(iso(d));
  for (const id of userIds) {
    out.set(id, days.map(day => ({
      day,
      messagesSent: Number(sent.find(r => Number(r.userId) === id && r.day === day)?.m || 0),
      attendances: Number(sent.find(r => Number(r.userId) === id && r.day === day)?.a || 0),
      peopleContacted: Number(sent.find(r => Number(r.userId) === id && r.day === day)?.p || 0),
      enrollments: Number(won.find(r => Number(r.userId) === id && r.day === day)?.n || 0),
      feePaid: fee.get(id)?.get(day) || 0
    })));
  }
  return out;
};

// ---------------------------------------------------------------- presence and schedule (what the person did, not only what was planned)
export interface Presence {
  state: "active" | "idle" | "off";
  onSchedule: boolean;
  lastActivityAt: string | null;
  scheduleToday: Array<{ start: string; end: string }>;
  // the number of the person: without it nothing they type or receive goes through, so "no activity" has a real reason
  whatsapp: { state: "connected" | "offline" | "none"; name: string | null; since: string | null };
  // using the system right now (a request in the last 5 minutes) and the last time it was used
  online: boolean;
  lastSeenAt: string | null;
}

// Who of these people is inside their working hours right now (the schedules the manager set). null when nobody has a schedule at all: then the hours say nothing.
export const onScheduleNow = async (userIds: number[], now: Date = new Date()): Promise<Set<number> | null> => {
  const cfg = await getConfig();
  const anyone = userIds.some(id => Object.values(cfg.schedules[String(id)] || {}).some(day => day.length));
  if (!anyone) return null;
  const { dow, hhmm } = nowInTz(now);
  return new Set(userIds.filter(id => (cfg.schedules[String(id)]?.[dow] || []).some(s => s.start <= hhmm && hhmm < s.end)));
};

export const computePresence = async (userIds: number[], config: AnalyticsConfig, now: Date = new Date()): Promise<Map<number, Presence>> => {
  const out = new Map<number, Presence>();
  if (!userIds.length) return out;
  const last = await rows(
    `SELECT userId, MAX(at) AS at FROM (
       SELECT authorUserId AS userId, createdAt AS at FROM Messages WHERE fromMe = true AND authorUserId IN (:ids) AND createdAt > :since
       UNION ALL SELECT userId, createdAt FROM LeadActivities WHERE userId IN (:ids) AND createdAt > :since AND type NOT IN ('system', 'reopened')
       UNION ALL SELECT userId, doneAt FROM LeadTasks WHERE userId IN (:ids) AND doneAt > :since
     ) x GROUP BY userId`,
    { ids: userIds, since: new Date(now.getTime() - 3 * 86400000) }
  );
  const numbers = await rows(`SELECT ownerId, name, status, statusSince FROM Whatsapps WHERE channel = 'whatsapp' AND ownerId IN (:ids)`, { ids: userIds });
  // the official number of the team (API of the Meta) serves everybody: who has no number of their own works through it
  const official = (await rows(`SELECT name FROM Whatsapps WHERE channel = 'whatsapp_cloud' AND status = 'CONNECTED' ORDER BY id LIMIT 1`, {}))[0];
  const whatsappOf = (id: number): Presence["whatsapp"] => {
    const mine = numbers.filter(n => Number(n.ownerId) === id);
    if (!mine.length) return official ? { state: "connected", name: String(official.name || "Número oficial"), since: null } : { state: "none", name: null, since: null };
    const up = mine.find(n => n.status === "CONNECTED");
    const n = up || mine[0];
    return { state: up ? "connected" : "offline", name: n.name, since: n.statusSince ? new Date(n.statusSince).toISOString() : null };
  };
  const seenRows = await rows(`SELECT id, lastSeenAt FROM Users WHERE id IN (:ids)`, { ids: userIds });
  const { dow, hhmm } = nowInTz(now);
  for (const id of userIds) {
    const seenRaw = seenRows.find(r => Number(r.id) === id)?.lastSeenAt;
    const seenAt = seenRaw ? new Date(seenRaw) : null;
    const slots = config.schedules[String(id)]?.[dow] || [];
    const onSchedule = slots.some(s => s.start <= hhmm && hhmm < s.end);
    const at = last.find(r => Number(r.userId) === id)?.at;
    const lastAt = at ? new Date(at) : null;
    const recent = !!lastAt && now.getTime() - lastAt.getTime() <= config.activeWindowMinutes * 60000;
    out.set(id, { state: recent ? "active" : onSchedule ? "idle" : "off", onSchedule, lastActivityAt: lastAt ? lastAt.toISOString() : null, scheduleToday: slots, whatsapp: whatsappOf(id), online: isOnline(id, seenAt, now.getTime()), lastSeenAt: seenAt ? seenAt.toISOString() : null });
  }
  return out;
};

// ---------------------------------------------------------------- one bundle per person (identical for the manager and for the person)
export interface ConsultantBundle {
  user: { id: number; name: string; poloIds: number[] };
  metrics: Metrics;
  presence: Presence;
  goals: any[];
  series: SeriesDay[];
}

export const bundlesFor = async (userIds: number[], period: Period, opts: { goals?: boolean } = {}): Promise<ConsultantBundle[]> => {
  if (!userIds.length) return [];
  const now = new Date();
  const config = await getConfig();
  const [metrics, series, presence, users, members] = await Promise.all([
    computeMetrics(userIds, period, now),
    computeSeries(userIds, period),
    computePresence(userIds, config, now),
    User.findAll({ where: { id: userIds }, attributes: ["id", "name"] }),
    PoloMember.findAll({ where: { userId: userIds }, attributes: ["poloId", "userId"] })
  ]);
  const goals = opts.goals === false ? new Map<number, any[]>() : await progressForUsers(userIds).catch(() => new Map<number, any[]>());
  return userIds.map(id => ({
    user: { id, name: users.find(u => u.id === id)?.name || `#${id}`, poloIds: [...new Set(members.filter(m => m.userId === id).map(m => m.poloId))] },
    metrics: metrics.get(id) as Metrics,
    presence: presence.get(id) as Presence,
    goals: goals.get(id) || [],
    series: series.get(id) || []
  }));
};

// ---------------------------------------------------------------- manager views: totals, polos and alerts, all derived from the bundles
const SUM_KEYS = KPI_KEYS.filter(k => !["conversion", "firstContactMinutes", "replyMinutes", "answeredRate"].includes(k));

export const totalsOf = (bundles: ConsultantBundle[]): Record<string, number | null> => {
  const total: Record<string, number | null> = {};
  SUM_KEYS.forEach(k => { total[k] = bundles.reduce((s, b) => s + Number((b.metrics as any)[k] || 0), 0); });
  // the average of the team is weighted by the number of leads of each person
  const samples = bundles.reduce((s, b) => s + (b.metrics.firstContactMinutes === null ? 0 : b.metrics.firstContactSamples), 0);
  total.firstContactMinutes = samples > 0 ? Math.round(bundles.reduce((s, b) => s + (b.metrics.firstContactMinutes === null ? 0 : b.metrics.firstContactMinutes * b.metrics.firstContactSamples), 0) / samples) : null;
  // the time of answer weighted by the answers of each one; the share answered over every turn of the client of the team
  const replySamples = bundles.reduce((s, b) => s + (b.metrics.replyMinutes === null ? 0 : b.metrics.replySamples), 0);
  total.replyMinutes = replySamples > 0 ? Math.round(bundles.reduce((s, b) => s + (b.metrics.replyMinutes === null ? 0 : b.metrics.replyMinutes * b.metrics.replySamples), 0) / replySamples) : null;
  const turns = bundles.reduce((s, b) => s + Number(b.metrics.turns || 0), 0);
  total.answeredRate = turns > 0 ? Math.round((bundles.reduce((s, b) => s + Number(b.metrics.turnsAnswered || 0), 0) / turns) * 1000) / 10 : null;
  total.conversion = (total.leadsWorked as number) > 0 ? Math.round(((total.enrollments as number) / (total.leadsWorked as number)) * 1000) / 10 : null;
  // money is added cent by cent; how many enrollments took the monthly fee of the course
  (["feePaid", "monthlyContracted"] as const).forEach(k => { total[k] = bundles.reduce((s, b) => s + Math.round(Number(b.metrics[k] || 0) * 100), 0) / 100; });
  total.monthlyEstimated = bundles.reduce((s, b) => s + Number(b.metrics.monthlyEstimated || 0), 0);
  return total;
};

// THE TEAM COUNTED AS ONE: a conversation, a person or a lead worked by two consultants is one for the team (the sum of each one's counts
// counted it twice). The same rules of computeMetrics, without the split by person.
export const teamDistinct = async (userIds: number[], period: Period): Promise<Record<string, number>> => {
  if (!userIds.length) return {};
  const rep = { ids: userIds, from: period.start, to: period.end };
  const sends = humanSent();
  const [a] = await rows(`SELECT COUNT(DISTINCT hm.ticketId) AS attendances, COUNT(DISTINCT t.contactId) AS people ${sends}`, rep);
  const [r] = await rows(
    `SELECT COUNT(DISTINCT hm.ticketId) AS n ${sends}
       AND EXISTS (SELECT 1 FROM Messages m0 WHERE m0.ticketId = hm.ticketId AND m0.createdAt < hm.createdAt - INTERVAL '7 days')
       AND NOT EXISTS (SELECT 1 FROM Messages m1 WHERE m1.ticketId = hm.ticketId AND m1.id <> hm.id AND m1.createdAt < hm.createdAt AND m1.createdAt >= hm.createdAt - INTERVAL '7 days')`,
    rep
  );
  const [w] = await rows(
    `SELECT COUNT(*) AS n FROM (SELECT wl.id AS leadId ${sends.replace("JOIN Tickets t ON t.id = hm.ticketId", "JOIN Tickets t ON t.id = hm.ticketId JOIN Leads wl ON wl.contactId = t.contactId")}
     UNION SELECT p.leadId FROM Proposals p WHERE p.createdBy IN (:ids) AND p.sentAt BETWEEN :from AND :to AND p.leadId IS NOT NULL
     UNION SELECT a.leadId FROM LeadActivities a WHERE a.userId IN (:ids) AND a.createdAt BETWEEN :from AND :to
       AND a.type NOT IN ('system', 'reopened', 'stage', 'task', 'note', 'assumed', 'sla', 'process_at_enroll')) x`,
    rep
  );
  return { attendances: Number(a?.attendances || 0), peopleContacted: Number(a?.people || 0), reactivated: Number(r?.n || 0), leadsWorked: Number(w?.n || 0) };
};

// the totals of a group: the sums of each one, with what two people may share counted once (teamDistinct)
export const groupTotals = async (bundles: ConsultantBundle[], period: Period): Promise<Record<string, number | null>> => {
  const total = { ...totalsOf(bundles), ...(await teamDistinct(bundles.map(b => b.user.id), period)) };
  total.conversion = (total.leadsWorked as number) > 0 ? Math.round(((total.enrollments as number) / (total.leadsWorked as number)) * 1000) / 10 : null;
  return total;
};

export const byPolo = async (bundles: ConsultantBundle[], period?: Period): Promise<Array<{ poloId: number; name: string; consultants: number; totals: Record<string, number | null> }>> => {
  if (!bundles.length) return [];
  const members = await PoloMember.findAll({ where: { userId: bundles.map(b => b.user.id) }, attributes: ["poloId", "userId"] });
  const polos = await Polo.findAll({ where: { id: [...new Set(members.map(m => m.poloId))] }, attributes: ["id", "name"] });
  return Promise.all(polos.map(async p => {
    const ids = new Set(members.filter(m => m.poloId === p.id).map(m => m.userId));
    const list = bundles.filter(b => ids.has(b.user.id));
    return { poloId: p.id, name: p.name, consultants: list.length, totals: period ? await groupTotals(list, period) : totalsOf(list) };
  }));
};

export interface Alert { level: "high" | "medium" | "low"; userId: number; name: string; code: string; text: string; link: string }

export const alertsOf = (bundles: ConsultantBundle[], config: AnalyticsConfig): Alert[] => {
  const alerts: Alert[] = [];
  for (const b of bundles) {
    const { metrics: m, presence: p, user } = b;
    // the real cause first: no connected number means nothing reaches the person, whatever the other numbers say
    const noNumber = p.whatsapp.state !== "connected";
    if (p.whatsapp.state === "none") {
      // one honest line (the late tasks and waiting conversations of someone who cannot work are a consequence, not their activity)
      const stuck = m.tasksOverdue > 0 ? ` · ${m.tasksOverdue} tarefa(s) atrasada(s) com ele (a distribuição automática passa para quem atende)` : "";
      alerts.push({ level: "high", userId: user.id, name: user.name, code: "whatsapp_none", text: `ainda não conectou o WhatsApp: não recebe nem envia mensagens${stuck}`, link: "/connections" });
      continue;
    }
    if (p.whatsapp.state === "offline") alerts.push({ level: "high", userId: user.id, name: user.name, code: "whatsapp_offline", text: `WhatsApp desconectado${p.whatsapp.since ? ` desde ${new Date(p.whatsapp.since).toLocaleString("pt-BR", { timeZone: getAppTz(), day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })}` : ""}: as mensagens não chegam`, link: "/connections" });
    if (m.tasksOverdue > 0) alerts.push({ level: m.tasksOverdue >= 5 ? "high" : "medium", userId: user.id, name: user.name, code: "tasks_overdue", text: `${m.tasksOverdue} tarefa(s) atrasada(s)`, link: `/crm/tarefas?scope=all` });
    if (m.pendingReply > 0) {
      // how long the oldest waits: an hour or more, or five or more conversations, is a problem; less is a heads-up
      const waitedMin = m.pendingReplySince ? Math.max(0, Math.round((Date.now() - new Date(m.pendingReplySince).getTime()) / 60000)) : 0;
      if (m.pendingReply >= 5 || waitedMin >= 60) {
        const one = m.pendingReply === 1;
        alerts.push({ level: "high", userId: user.id, name: user.name, code: "pending_reply", text: `${m.pendingReply} ${one ? "cliente esperando" : "clientes esperando"} resposta${waitedMin ? `, ${one ? "há" : "o mais antigo há"} ${waitText(waitedMin)}` : ""}`, link: `/tickets` });
      }
    }
    if (m.forgottenReply > 0) alerts.push({ level: "medium", userId: user.id, name: user.name, code: "forgotten_reply", text: `${m.forgottenReply} ${m.forgottenReply === 1 ? "conversa parada" : "conversas paradas"} há mais de ${REPLY_WINDOW_DAYS} dias com o cliente por último`, link: `/tickets` });
    if (!noNumber && p.onSchedule && p.state === "idle") alerts.push({ level: "medium", userId: user.id, name: user.name, code: "idle_on_schedule", text: `No horário de trabalho, sem atividade há mais de ${config.activeWindowMinutes} min`, link: `/estatisticas` });
    if (!noNumber && config.dailyAttendancesTarget > 0 && m.attendances < config.dailyAttendancesTarget && p.onSchedule) alerts.push({ level: "low", userId: user.id, name: user.name, code: "below_attendances_target", text: `${m.attendances} de ${config.dailyAttendancesTarget} conversas da meta diária`, link: `/estatisticas` });
    if (!noNumber && config.dailyMessagesTarget > 0 && m.messagesSent < config.dailyMessagesTarget && p.onSchedule) alerts.push({ level: "low", userId: user.id, name: user.name, code: "below_messages_target", text: `${m.messagesSent} de ${config.dailyMessagesTarget} mensagens da meta diária`, link: `/estatisticas` });
    if (m.followUpsDue >= 5) alerts.push({ level: "medium", userId: user.id, name: user.name, code: "followups_due", text: `${m.followUpsDue} follow-ups para hoje`, link: `/crm/painel` });
    if (m.leadsWorked >= 10 && m.enrollments === 0) alerts.push({ level: "low", userId: user.id, name: user.name, code: "no_conversion", text: `${m.leadsWorked} leads trabalhados e nenhuma matrícula no período`, link: `/crm/painel` });
  }
  const order = { high: 0, medium: 1, low: 2 } as const;
  return alerts.sort((a, b) => order[a.level] - order[b.level]);
};
