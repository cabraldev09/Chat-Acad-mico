import { Request, Response } from "express";
import { normTerm, termOfTitle, goalTerm, countsInGoal } from "../helpers/EntryTerm";
import { countWorkDays as countDays, holidaysBetween, parseExtraDays } from "../helpers/WorkCalendar";
import { Op, QueryTypes } from "sequelize";

import AppError from "../errors/AppError";
import Goal from "../models/Goal";
import GoalMember from "../models/GoalMember";
import GoalPolo from "../models/GoalPolo";
import Polo from "../models/Polo";
import User from "../models/User";
import Lead from "../models/Lead";
import LeadEnrollment from "../models/LeadEnrollment";
import { dayBounds, getAppTz, todayInAppTz } from "../helpers/AppTime";
import PoloMember from "../models/PoloMember";
import { crmPolosOf } from "../middleware/scope";

// Team enrollment goals (administration and coordination). Each line counts, by itself, the enrollments (Leads.wonAt) of
// its CRM users inside the period, plus a manual adjustment for people without a login or shared lines.
const isDate = (v: any): boolean => /^\d{4}-\d{2}-\d{2}$/.test(String(v || ""));
const ids = (raw: any): number[] => {
  try {
    const list = typeof raw === "string" ? JSON.parse(raw) : raw;
    return Array.isArray(list) ? list.map(Number).filter(n => Number.isInteger(n) && n > 0) : [];
  } catch (e) {
    return [];
  }
};
const int = (v: any, min = 0): number | null => {
  if (v === null || v === undefined || v === "") return null;
  const n = Math.round(Number(v));
  return Number.isFinite(n) ? Math.max(min, n) : null;
};

const present = async (goal: Goal) => {
  const start = dayBounds(goal.startsOn).start;
  const end = dayBounds(goal.endsOn).end;
  const members = [...(goal.members || [])].sort((a, b) => a.position - b.position || a.id - b.id);
  const allUserIds: number[] = Array.from(new Set(members.reduce((all: number[], m) => all.concat(ids(m.userIds)), [])));
  const rows = allUserIds.length
    ? ((await Lead.findAll({
        where: { ownerId: allUserIds, isHistorical: false, wonAt: { [Op.gte]: start, [Op.lte]: end } as any },
        attributes: ["ownerId"],
        raw: true
      })) as any[]).concat((await LeadEnrollment.findAll({ where: { ownerId: allUserIds, enrolledAt: { [Op.gte]: start, [Op.lte]: end } as any }, attributes: ["ownerId"], raw: true })) as any[])
    : [];
  const perUser = new Map<number, number>();
  rows.forEach(r => perUser.set(r.ownerId, (perUser.get(r.ownerId) || 0) + 1));

  const now = Date.now();
  const totalDays = Math.max(1, Math.round((end.getTime() - start.getTime()) / 86400000));
  const daysLeft = now > end.getTime() ? 0 : Math.max(0, Math.ceil((end.getTime() - Math.max(now, start.getTime())) / 86400000));

  const lines = members.map(m => {
    const userIds = ids(m.userIds);
    const auto = userIds.reduce((t, id) => t + (perUser.get(id) || 0), 0);
    const done = auto + (m.manualCount || 0);
    const target = m.target === null || m.target === undefined ? null : m.target;
    const missing = target === null ? null : Math.max(0, target - done);
    return {
      id: m.id,
      label: m.label,
      userIds,
      target,
      auto,
      manual: m.manualCount || 0,
      done,
      pct: target ? Math.min(100, Math.round((done / target) * 100)) : null,
      missing,
      reached: target !== null && target > 0 && done >= target,
      // enrollments per remaining day needed to get there
      pace: missing && daysLeft ? Math.round((missing / daysLeft) * 10) / 10 : null,
      note: m.note
    };
  });
  const target = lines.reduce((t, l) => t + (l.target || 0), 0);
  const done = lines.reduce((t, l) => t + l.done, 0);
  return {
    id: goal.id,
    title: goal.title,
    startsOn: goal.startsOn,
    endsOn: goal.endsOn,
    status: goal.status,
    daysLeft,
    totalDays,
    elapsedPct: Math.min(100, Math.max(0, Math.round(((now - start.getTime()) / (end.getTime() - start.getTime())) * 100))),
    total: { target, done, pct: target ? Math.min(100, Math.round((done / target) * 100)) : null },
    members: lines
  };
};

// the goals running now, computed once (each one costs two aggregate queries)
const activeGoals = async () => {
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: getAppTz(), year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
  const goals = await Goal.findAll({ where: { status: "active", kind: "team", endsOn: { [Op.gte]: today } as any }, include: [GoalMember], order: [["endsOn", "ASC"]], limit: 6 });
  const out: any[] = [];
  for (const g of goals) {
    // eslint-disable-next-line no-await-in-loop
    out.push(await present(g));
  }
  return out;
};
const lineOf = (presented: any[], userId: number) => presented
  .map(p => ({ p, mine: p.members.find((m: any) => m.userIds.includes(userId)) }))
  .filter(x => x.mine)
  .map(({ p, mine }) => ({ id: p.id, title: p.title, startsOn: p.startsOn, endsOn: p.endsOn, daysLeft: p.daysLeft, elapsedPct: p.elapsedPct, mine, total: p.total }));

// the goals a person is part of (for their own home screen): their line and the team total
export const progressForUser = async (userId: number) => lineOf(await activeGoals(), userId);

// the same for many people at once (the management center): the goals are computed once, not once per consultant
export const progressForUsers = async (userIds: number[]): Promise<Map<number, any[]>> => {
  const presented = await activeGoals();
  return new Map(userIds.map(id => [id, lineOf(presented, id)]));
};

const load = async (id: number | string): Promise<Goal> => {
  const goal = await Goal.findByPk(id, { include: [GoalMember] });
  if (!goal) throw new AppError("ERR_NOT_FOUND", 404);
  return goal;
};

const writeMembers = async (goalId: number, list: any[]): Promise<void> => {
  if (!Array.isArray(list)) return;
  await GoalMember.destroy({ where: { goalId } });
  const rows = list
    .map((m, i) => ({
      goalId,
      label: String(m.label || "").trim().slice(0, 80),
      userIds: JSON.stringify([...new Set(ids(m.userIds))]),
      target: int(m.target),
      // the screen sends it as `manual` (what the list answers with); `manualCount` is the column name
      manualCount: int(m.manual ?? m.manualCount) || 0,
      note: m.note ? String(m.note).slice(0, 120) : null,
      position: i
    }))
    .filter(m => m.label);
  if (rows.length) await GoalMember.bulkCreate(rows as any);
};

// WHO CHANGES WHICH GOAL. Everybody reads every goal (decisão do dono registrada em 2026-11-25: the whole team follows all the polos and consultants).
// The administration changes any goal. The coordination changes only what belongs to its polos:
//   - the line of a polo (target, manual, canceled): only its polos;
//   - a team goal: only when every person in it works in one of its polos;
//   - a polo goal cycle as a whole (create, dates, remove, repeat, postpone, working days): it covers every polo, so only the administration.
const editablePolosOf = (req: Request): Promise<number[] | null> => crmPolosOf(req);
export const assertGoalEditable = async (req: Request, goal: { kind?: string; members?: GoalMember[] } | null, newMembers?: any[]): Promise<void> => {
  const polos = await editablePolosOf(req);
  if (!polos) return;
  if (goal?.kind === "polo") throw new AppError("ERR_NO_PERMISSION", 403);
  const people = new Set<number>([
    ...((goal?.members || []).reduce((all: number[], m) => all.concat(ids(m.userIds)), [])),
    ...((newMembers || []).reduce((all: number[], m: any) => all.concat(ids(m.userIds)), []))
  ]);
  if (!people.size) return;
  const inMine = new Set(
    (await PoloMember.findAll({ where: { userId: { [Op.in]: [...people] }, poloId: { [Op.in]: polos.length ? polos : [0] } } as any, attributes: ["userId"] })).map(m => m.userId)
  );
  if ([...people].some(id => !inMine.has(id))) throw new AppError("ERR_NO_PERMISSION", 403);
};

export const index = async (req: Request, res: Response): Promise<Response> => {
  const status = req.query.status === "archived" ? "archived" : "active";
  const goals = await Goal.findAll({ where: { status, kind: "team" }, include: [GoalMember], order: [["endsOn", "DESC"], ["id", "DESC"]], limit: 24 });
  return res.json(await Promise.all(goals.map(present)));
};

export const store = async (req: Request, res: Response): Promise<Response> => {
  const b = req.body || {};
  if (!isDate(b.startsOn) || !isDate(b.endsOn) || b.startsOn > b.endsOn) throw new AppError("ERR_GOAL_PERIOD", 400);
  const kind = b.kind === "polo" ? "polo" : "team";
  const title = b.title ? String(b.title).slice(0, 80) : null;
  // a polo goal counts the enrollments of its entry term: the one chosen, else the one in its name ("2º semestre de 2026" -> "2026/2")
  const entryTerm = kind === "polo" ? normTerm(b.entryTerm) || termOfTitle(title) : null;
  await assertGoalEditable(req, { kind, members: [] }, b.members || []);
  const goal = await Goal.create({ title, startsOn: b.startsOn, endsOn: b.endsOn, kind, entryTerm, createdBy: Number(req.user.id) } as any);
  await writeMembers(goal.id, b.members || []);
  return res.status(201).json(await present(await load(goal.id)));
};

export const update = async (req: Request, res: Response): Promise<Response> => {
  const goal = await load(req.params.id);
  const b = req.body || {};
  await assertGoalEditable(req, goal, Array.isArray(b.members) ? b.members : []);
  const data: any = {};
  if (b.title !== undefined) data.title = b.title ? String(b.title).slice(0, 80) : null;
  if (b.startsOn !== undefined) data.startsOn = b.startsOn;
  if (b.endsOn !== undefined) data.endsOn = b.endsOn;
  if (b.status !== undefined) data.status = b.status === "archived" ? "archived" : "active";
  if (goal.kind === "polo" && (b.entryTerm !== undefined || b.title !== undefined)) {
    data.entryTerm = normTerm(b.entryTerm) || (b.entryTerm === undefined ? normTerm(goal.entryTerm) : null) || termOfTitle(data.title ?? goal.title);
  }
  const startsOn = data.startsOn || goal.startsOn;
  const endsOn = data.endsOn || goal.endsOn;
  if (!isDate(startsOn) || !isDate(endsOn) || startsOn > endsOn) throw new AppError("ERR_GOAL_PERIOD", 400);
  await goal.update(data);
  await writeMembers(goal.id, b.members);
  return res.json(await present(await load(goal.id)));
};

export const remove = async (req: Request, res: Response): Promise<Response> => {
  const goal = await load(req.params.id);
  await assertGoalEditable(req, goal);
  await GoalMember.destroy({ where: { goalId: goal.id } });
  await goal.destroy();
  return res.json({ ok: true });
};

// "repeat the previous period": same people and targets, dates moved to the next period of the same length
export const repeat = async (req: Request, res: Response): Promise<Response> => {
  const goal = await load(req.params.id);
  await assertGoalEditable(req, goal);
  const addDays = (d: string, n: number) => {
    const t = new Date(`${d}T12:00:00Z`);
    t.setUTCDate(t.getUTCDate() + n);
    return t.toISOString().slice(0, 10);
  };
  const addMonth = (d: string) => {
    const [y, m, day] = d.split("-").map(Number);
    const t = new Date(Date.UTC(y, m, 1, 12));
    const last = new Date(Date.UTC(t.getUTCFullYear(), t.getUTCMonth() + 1, 0)).getUTCDate();
    return `${t.getUTCFullYear()}-${String(t.getUTCMonth() + 1).padStart(2, "0")}-${String(Math.min(day, last)).padStart(2, "0")}`;
  };
  // a period that spans a month (26/09 to 26/10) moves one month ahead; any other length moves by its own length
  const monthly = goal.startsOn.slice(8) === addDays(goal.endsOn, 0).slice(8) && goal.startsOn.slice(0, 7) !== goal.endsOn.slice(0, 7);
  const length = Math.round((new Date(`${goal.endsOn}T12:00:00Z`).getTime() - new Date(`${goal.startsOn}T12:00:00Z`).getTime()) / 86400000) + 1;
  const startsOn = monthly ? addMonth(goal.startsOn) : addDays(goal.endsOn, 1);
  const endsOn = monthly ? addMonth(goal.endsOn) : addDays(startsOn, length - 1);
  const copy = await Goal.create({ title: null, startsOn, endsOn, kind: goal.kind, createdBy: Number(req.user.id) } as any);
  await writeMembers(
    copy.id,
    (goal.members || []).map(m => ({ label: m.label, userIds: ids(m.userIds), target: m.target, manualCount: 0, note: m.note }))
  );
  return res.status(201).json(await present(await load(copy.id)));
};

// ---------------------------------------------------------------- goals per polo (the whole team follows them)
// A polo has a target for the whole period (a semester) and a target for each month of it. Done = enrollments counted from
// the CRM (Leads.wonAt of the polo) + what the administration typed (a total for the period and/or adjustments of a month).

// working days from `from` to `to`, both included: weekends, the national and Rondônia holidays and the days the company added do not count
// (see helpers/WorkCalendar)
const extraOf = (goal: { extraHolidays?: string | null }): string[] => parseExtraDays(parseJson(goal.extraHolidays, []));

// "2026-07" ... "2026-12" between the two dates
export const monthsOf = (startsOn: string, endsOn: string): string[] => {
  const out: string[] = [];
  let [y, m] = startsOn.split("-").map(Number);
  const [ey, em] = endsOn.split("-").map(Number);
  while ((y < ey || (y === ey && m <= em)) && out.length < 36) {
    out.push(`${y}-${String(m).padStart(2, "0")}`);
    m += 1;
    if (m > 12) { m = 1; y += 1; }
  }
  return out;
};

// even split of a total over n months; the remainder goes to the first months
export const distribute = (total: number, n: number): number[] => {
  const base = Math.floor(total / n);
  const extra = total - base * n;
  return Array.from({ length: n }, (_, i) => base + (i < extra ? 1 : 0));
};

// THE TARGET OF EACH MONTH, the only place that decides it (the cards, the month view, the table and the image all read it):
//  - months typed by hand in the editor are kept as typed;
//  - otherwise a month that already passed keeps its even share (what was asked of it then), and what is still missing of the semester
//    is spread over the current month and the ones ahead, so nothing left undone in a past month is lost and the months ahead always
//    add up to "target minus what was done before them".
// `done` is the total of the polo (it includes what was typed as already done); `doneByMonth` what each month has; `now` is "YYYY-MM".
export const rollMonthly = (o: { target: number | null; months: string[]; monthly: number[]; custom: boolean; doneByMonth: number[]; done: number; now: string }): number[] => {
  if (o.target === null || o.custom) return o.monthly;
  const ahead = o.months.map((m, i) => (m >= o.now ? i : -1)).filter(i => i >= 0);
  if (!ahead.length) return o.monthly;
  const aheadDone = ahead.reduce((t, i) => t + (o.doneByMonth[i] || 0), 0);
  const pastDone = o.doneByMonth.reduce((t, n, i) => t + (ahead.includes(i) ? 0 : n || 0), 0);
  const before = Math.max(o.done - aheadDone, pastDone);
  const split = distribute(Math.max(0, o.target - before), ahead.length);
  return o.monthly.map((v, i) => (ahead.includes(i) ? split[ahead.indexOf(i)] : v));
};

const parseJson = (raw: any, fallback: any) => {
  try {
    const v = typeof raw === "string" ? JSON.parse(raw) : raw;
    return v === null || v === undefined ? fallback : v;
  } catch (e) {
    return fallback;
  }
};

const monthlyOf = (g: GoalPolo | undefined, n: number, target: number | null): number[] => {
  const saved = parseJson(g?.monthly, null);
  if (Array.isArray(saved) && saved.length === n && saved.every(v => Number.isFinite(Number(v)))) return saved.map(v => Math.max(0, Math.round(Number(v))));
  return target === null ? new Array(n).fill(0) : distribute(target, n);
};

const statusOf = (pct: number | null): "great" | "good" | "warn" | "low" | "none" =>
  pct === null ? "none" : pct >= 100 ? "great" : pct >= 60 ? "good" : pct >= 30 ? "warn" : "low";

const pctOf = (done: number, target: number | null): number | null => (target ? Math.round((done / target) * 10000) / 100 : null);
// the same as the spreadsheet of the administration: missing / working days left, negative when the polo is above the target
const perDayOf = (missing: number | null, daysLeft: number): number | null =>
  missing === null ? null : daysLeft ? Math.round((missing / daysLeft) * 100) / 100 : missing <= 0 ? 0 : null;

// The board of the polos: target, done and pace of each one in the current period. Used by the Metas screen and by the
// manager's overview (Estatísticas), so both always show the same numbers.
// The semester in force: among the polo goals that contain today, the longest one (a short goal of one month that also contains
// today does not take the place of the semester)
const spanOf = (g: { startsOn: any; endsOn: any }) => new Date(String(g.endsOn)).getTime() - new Date(String(g.startsOn)).getTime();
const SHORT_GOAL_MS = 60 * 86400000;
// The semester in force: among the goals that contain today, the one that started last (when a new semester opens while the previous one
// is still running, the new one is the one being worked on). Short goals (up to 60 days, a goal of one month) only count when no longer
// one contains today; on the same start, the longer wins.
export const currentSemester = <T extends { startsOn: any; endsOn: any }>(periods: T[], today: string): T | undefined => {
  const live = periods.filter(g => String(g.startsOn) <= today && String(g.endsOn) >= today);
  const long = live.filter(g => spanOf(g) > SHORT_GOAL_MS);
  return (long.length ? long : live).sort((a, b) => String(b.startsOn).localeCompare(String(a.startsOn)) || spanOf(b) - spanOf(a))[0];
};

// The semesters (the polo goals, in force and archived), the newest first, for the "Semestre" of the period filters: any person signed
// in may read them (only titles and dates)
export const semesters = async (_req: Request, res: Response): Promise<Response> => {
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: getAppTz() }).format(new Date());
  const list = await Goal.findAll({ where: { kind: "polo", status: { [Op.in]: ["active", "archived"] } } as any, attributes: ["id", "title", "startsOn", "endsOn", "status"], order: [["startsOn", "DESC"], ["id", "DESC"]], limit: 24 });
  const current = currentSemester(list.filter(g => g.status === "active"), today);
  return res.json(list.map(g => ({ id: g.id, title: g.title || "", startsOn: String(g.startsOn).slice(0, 10), endsOn: String(g.endsOn).slice(0, 10), current: !!current && current.id === g.id })));
};

export const buildPoloBoard = async (goalIdWanted = 0, monthWanted = ""): Promise<any> => {
  const periods = await Goal.findAll({ where: { status: "active", kind: "polo" }, order: [["startsOn", "DESC"], ["id", "DESC"]], limit: 24 });
  // no semester yet: the same shape, empty, so the screen can show the way to create one
  if (!periods.length) return { periods: [], goal: null, months: [], month: null, rows: [], totals: null, monthTotals: [], available: [] };
  const tz = getAppTz();
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: tz }).format(new Date());
  const wanted = goalIdWanted;
  const goal =
    periods.find(g => g.id === wanted) ||
    currentSemester(periods, today) ||
    periods[0];
  const wd = goal.workDays || 5;
  const extra = extraOf(goal);
  const countWorkDays = (a: string, b: string, w: number): number => countDays(a, b, w, extra);
  const months = monthsOf(goal.startsOn, goal.endsOn);
  const monthKey = months.includes(monthWanted) ? monthWanted : null;

  const start = dayBounds(goal.startsOn).start;
  const end = dayBounds(goal.endsOn).end;
  const term = goalTerm(goal);
  // the entry terms that have a polo goal: a lead of one of them counts in that goal, whatever the day (helpers/EntryTerm)
  const allGoals = await Goal.findAll({ where: { kind: "polo" }, attributes: ["entryTerm", "title"] });
  const knownTerms = new Set(allGoals.map(g => goalTerm(g)).filter(Boolean) as string[]);
  // the leads of this term may have enrolled before or after the period: a year around it is read, then filtered by the rule
  const wide = { [Op.gte]: new Date(start.getTime() - 365 * 86400000), [Op.lte]: new Date(end.getTime() + 365 * 86400000) };
  const [polos, saved, wonLeads, wonExtra] = await Promise.all([
    Polo.findAll({ where: { active: true }, order: [["name", "ASC"]] }),
    GoalPolo.findAll({ where: { goalId: goal.id } }),
    Lead.findAll({
      where: {
        isHistorical: false,
        poloId: { [Op.ne]: null } as any,
        [Op.or]: [{ wonAt: { [Op.gte]: start, [Op.lte]: end } }, ...(term ? [{ wonAt: wide, entryTerm: { [Op.ne]: null } }] : [])]
      } as any,
      attributes: ["poloId", "wonAt", "entryTerm"],
      raw: true
    }) as unknown as Promise<any[]>,
    LeadEnrollment.findAll({ where: { poloId: { [Op.ne]: null } as any, enrolledAt: { [Op.gte]: start, [Op.lte]: end } as any }, attributes: ["poloId", "enrolledAt"], raw: true }) as unknown as Promise<any[]>
  ]);
  // Onda 4: the open leads of each polo weighted by their chance of enrollment (CrmServices/WinModel): the enrollments they are expected
  // to bring and how many of them have a high chance (60% or more). Empty while there is no valid model.
  const chanceRows = (await Lead.sequelize!.query(
    `SELECT l."poloId" AS "poloId", SUM(l."winChance") / 100.0 AS expected, COUNT(*) FILTER (WHERE l."winChance" >= 60) AS hot
       FROM "Leads" l JOIN "LeadStages" s ON s.id = l."stageId"
      WHERE l."winChance" IS NOT NULL AND l."poloId" IS NOT NULL AND s.type = 'open' AND l."wonAt" IS NULL AND l."isHistorical" = false
      GROUP BY l."poloId"`,
    { type: QueryTypes.SELECT }
  )) as Array<{ poloId: number; expected: string; hot: string }>;
  const chanceBy = new Map(chanceRows.map(r => [Number(r.poloId), { expected: Number(r.expected) || 0, hot: Number(r.hot) || 0 }]));
  const fmt = new Intl.DateTimeFormat("en-CA", { timeZone: tz });
  const span = { term, start: String(goal.startsOn).slice(0, 10), end: String(goal.endsOn).slice(0, 10) };
  const wonRows = wonLeads
    .filter(r => countsInGoal({ entryTerm: r.entryTerm, day: fmt.format(new Date(r.wonAt)) }, span, knownTerms))
    // the extra courses have no entry term: the day decides
    .concat(wonExtra.map(r => ({ poloId: r.poloId, wonAt: r.enrolledAt })));
  // enrollments of each polo by month (in the company timezone); one made before or after the period (its entry term is this one)
  // goes to the first or the last month, so the months add up to the total
  const wonBy = new Map<number, Record<string, number>>();
  wonRows.forEach(r => {
    const raw = fmt.format(new Date(r.wonAt)).slice(0, 7);
    const key = months.length ? (raw < months[0] ? months[0] : raw > months[months.length - 1] ? months[months.length - 1] : raw) : raw;
    const bucket = wonBy.get(r.poloId) || {};
    bucket[key] = (bucket[key] || 0) + 1;
    wonBy.set(r.poloId, bucket);
  });
  const line = new Map(saved.map(g => [g.poloId, g]));
  const editorIds = [...new Set(saved.map(g => g.updatedById).filter(Boolean))];
  const editors = new Map((editorIds.length ? await User.findAll({ where: { id: editorIds }, attributes: ["id", "name"] }) : []).map(u => [u.id, u.name]));

  const from = today > goal.startsOn ? today : goal.startsOn;
  const daysLeft = goal.endsOn < today ? 0 : countWorkDays(from, goal.endsOn, wd);
  // how much of the period has already gone by (in working days): the pace a polo should have by now
  const daysTotal = countWorkDays(goal.startsOn, goal.endsOn, wd);
  const daysDone = today < goal.startsOn ? 0 : countWorkDays(goal.startsOn, goal.endsOn < today ? goal.endsOn : today, wd);
  const elapsed = daysTotal ? Math.min(1, daysDone / daysTotal) : 0;
  // working days still ahead inside each month
  const monthDaysLeft = (key: string): number => {
    const first = `${key}-01`;
    const last = new Date(Date.UTC(Number(key.slice(0, 4)), Number(key.slice(5, 7)), 0)).toISOString().slice(0, 10);
    const a = [first, goal.startsOn, today].sort()[2];
    const b = [last, goal.endsOn].sort()[0];
    return a > b ? 0 : countWorkDays(a, b, wd);
  };

  const rows = polos
    .map(p => {
      const g = line.get(p.id);
      const target = g && g.target !== null && g.target !== undefined ? g.target : null;
      const monthly = monthlyOf(g, months.length, target);
      // set by hand in the editor (the screen respects them) or just the even split (the screen re-distributes what is left)
      const savedMonthly = parseJson(g?.monthly, null);
      const monthlyCustom = Array.isArray(savedMonthly) && savedMonthly.length === months.length;
      const manualMonthly: Record<string, number> = parseJson(g?.manualMonthly, {});
      const crm = wonBy.get(p.id) || {};
      const auto = Object.values(crm).reduce((t, n) => t + n, 0);
      const carry = g?.manualCount || 0;
      const adjust = carry + months.reduce((t, m) => t + (Number(manualMonthly[m]) || 0), 0);
      const done = auto + adjust;
      const canceled = g?.canceled || 0;
      const missing = target === null ? null : target - done; // negative = above the target
      const pct = pctOf(done, target);
      const doneByMonth = doneByMonthOf(months, crm, manualMonthly, carry);
      const plan = rollMonthly({ target, months, monthly, custom: monthlyCustom, doneByMonth, done, now: today.slice(0, 7) });
      const byMonth = months.map((m, i) => {
        const mDone = doneByMonth[i];
        const mTarget = target === null ? null : plan[i];
        const mMissing = mTarget === null ? null : mTarget - mDone;
        return { month: m, target: mTarget, done: mDone, missing: mMissing, pct: pctOf(mDone, mTarget), status: statusOf(pctOf(mDone, mTarget)), perDay: perDayOf(mMissing, monthDaysLeft(m)), adjust: Number(manualMonthly[m]) || 0 };
      });
      // where the polo ends up if it keeps the pace so far (only with a target and enough of the period behind us)
      const forecast = target !== null && elapsed >= 0.1 ? Math.round(done / elapsed) : null;
      // what was done plus what the open leads are expected to bring (only while the period is running)
      const chance = chanceBy.get(p.id);
      const forecastWeighted = chance && goal.endsOn >= today ? Math.round(done + chance.expected) : null;
      const focus = chance ? chance.hot : 0;
      return {
        poloId: p.id,
        code: p.code,
        name: p.name,
        target,
        auto,
        manual: carry,
        adjust,
        done,
        missing,
        pct,
        status: statusOf(pct),
        perDay: perDayOf(missing, daysLeft),
        expectedPct: target !== null ? Math.round(elapsed * 10000) / 100 : null,
        forecast,
        forecastWeighted,
        focus,
        canceled,
        inCourse: Math.max(0, done - canceled),
        canceledPct: done ? Math.round((canceled / done) * 10000) / 100 : 0,
        monthly,
        monthlyCustom,
        manualMonthly,
        updatedAt: g ? g.updatedAt : null,
        updatedBy: g && g.updatedById ? editors.get(g.updatedById) || null : null,
        months: byMonth,
        month: monthKey ? byMonth[months.indexOf(monthKey)] : null
      };
    })
    .filter(r => r.target !== null || r.done > 0 || r.canceled > 0)
    .sort((a, b) => {
      const pa = monthKey ? a.month?.pct ?? -1 : a.pct ?? -1;
      const pb = monthKey ? b.month?.pct ?? -1 : b.pct ?? -1;
      return pb - pa || b.done - a.done;
    });

  // the totals add up only the polos that have a target, so "done", "target" and "missing" always agree
  const scoped = rows.filter(r => r.target !== null);
  const sum = (f: (r: typeof rows[number]) => number) => scoped.reduce((t, r) => t + f(r), 0);
  const target = sum(r => r.target || 0);
  const done = sum(r => r.done);
  const missing = target - done;
  const canceled = sum(r => r.canceled);
  const totals = {
    target,
    done,
    missing,
    pct: pctOf(done, target),
    perDay: perDayOf(missing, daysLeft),
    canceled,
    inCourse: Math.max(0, done - canceled),
    canceledPct: done ? Math.round((canceled / done) * 10000) / 100 : 0,
    // Onda 4: the forecast with the open leads (only when every polo with a target has one) and how many leads to focus on
    forecastWeighted: scoped.length && scoped.every(r => r.forecastWeighted !== null) ? sum(r => r.forecastWeighted || 0) : null,
    focus: sum(r => r.focus || 0)
  };
  const monthTotals = months.map((m, i) => {
    const t = sum(r => r.months[i].target || 0);
    const d = sum(r => r.months[i].done);
    return { month: m, target: t, done: d, missing: t - d, pct: pctOf(d, t), status: statusOf(pctOf(d, t)), perDay: perDayOf(t - d, monthDaysLeft(m)), daysLeft: monthDaysLeft(m) };
  });
  return {
    periods: periods.map(g => ({ id: g.id, title: g.title, startsOn: g.startsOn, endsOn: g.endsOn })),
    goal: { id: goal.id, title: goal.title, entryTerm: term, startsOn: goal.startsOn, endsOn: goal.endsOn, workDays: wd, daysLeft, daysTotal, elapsed, extraHolidays: extra, holidays: wd >= 7 ? [] : holidaysBetween(goal.startsOn, goal.endsOn, extra) },
    months,
    month: monthKey,
    rows,
    totals,
    monthTotals,
    // polos without a line yet, so the administration can add them
    available: polos.filter(p => !rows.some(r => r.poloId === p.id)).map(p => ({ id: p.id, code: p.code, name: p.name }))
  };
};

export const poloBoard = async (req: Request, res: Response): Promise<Response> =>
  res.json(await buildPoloBoard(Number(req.query.goalId) || 0, String(req.query.month || "")));

// THE "REALIZADO" TYPED WITHOUT A MONTH (the spreadsheet, the editor of the totals): it has to show in a month, or the semester says 25 done
// and every month says 0. What was typed the first time is the base, from before the CRM counted: it goes to the first month of the
// semester. A later change of the typed total goes to the month in which it was made (before the start: the first month; after the end:
// the last), so the months always add up to the total of the semester.
export const doneByMonthOf = (months: string[], crm: Record<string, number>, manualMonthly: Record<string, number>, base: number): number[] =>
  months.map((m, i) => (crm[m] || 0) + (Number(manualMonthly[m]) || 0) + (i === 0 ? base : 0));

const monthIn = (months: string[], now: string): string => (now < months[0] ? months[0] : now > months[months.length - 1] ? months[months.length - 1] : now);
export const manualSplit = (o: { months: string[]; prevManual: number; prevMonthly: Record<string, number>; newManual: number; isNew: boolean; now: string }): { manual: number; monthly: Record<string, number> } => {
  const monthly = { ...o.prevMonthly };
  if (o.isNew || !o.months.length) return { manual: o.newManual, monthly };
  // newManual is the typed total minus what the CRM counts (the base and every month together)
  const delta = o.newManual - o.prevManual - Object.values(o.prevMonthly).reduce((t, n) => t + (Number(n) || 0), 0);
  if (!delta) return { manual: o.prevManual, monthly };
  const key = monthIn(o.months, o.now);
  monthly[key] = (Number(monthly[key]) || 0) + delta;
  if (!monthly[key]) delete monthly[key];
  return { manual: o.prevManual, monthly };
};

const poloLine = (goalId: number, months: string[], r: any) => {
  const target = int(r.target);
  let monthly: number[] | null = null;
  if (Array.isArray(r.monthly) && r.monthly.length === months.length) monthly = r.monthly.map((v: any) => int(v) || 0);
  else if (target !== null) monthly = distribute(target, months.length);
  const manualMonthly: Record<string, number> = {};
  Object.entries(r.manualMonthly || {}).forEach(([k, v]) => {
    if (months.includes(k) && int(v)) manualMonthly[k] = int(v) as number;
  });
  return {
    goalId,
    poloId: Number(r.poloId),
    target,
    // what the administration typed minus what the CRM counts: negative when the CRM counts more than the real total (an enrollment
    // counted twice, a lead won in the wrong polo), so the total of the polo is always exactly what was typed
    manualCount: int(r.manual, -1000000) || 0,
    canceled: int(r.canceled) || 0,
    monthly: monthly ? JSON.stringify(monthly) : null,
    manualMonthly: Object.keys(manualMonthly).length ? JSON.stringify(manualMonthly) : null
  };
};

// what the calendar of a period looks like before it is saved: how many working days and which days are taken out
export const calendar = async (req: Request, res: Response): Promise<Response> => {
  const from = String(req.query.from || "");
  const to = String(req.query.to || "");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(from) || !/^\d{4}-\d{2}-\d{2}$/.test(to) || from > to) return res.json({ workDays: 0, total: 0, holidays: [] });
  const wd = Number(req.query.workDays) === 6 || Number(req.query.workDays) === 7 ? Number(req.query.workDays) : 5;
  const extra = parseExtraDays(String(req.query.extra || ""));
  return res.json({ workDays: wd, total: countDays(from, to, wd, extra), holidays: wd >= 7 ? [] : holidaysBetween(from, to, extra) });
};

// administration: the working-day rule and the lines of the polos (all of them at once)
export const updatePolos = async (req: Request, res: Response): Promise<Response> => {
  const goal = await load(req.params.id);
  const b = req.body || {};
  // the coordination: only the lines of its polos; the working days are the whole cycle's (administration)
  const mine = await editablePolosOf(req);
  if (mine && (b.workDays !== undefined || b.extraHolidays !== undefined)) throw new AppError("ERR_NO_PERMISSION", 403);
  if (b.workDays !== undefined) {
    const wd = Number(b.workDays);
    await goal.update({ workDays: wd === 6 || wd === 7 ? wd : 5 });
  }
  if (b.extraHolidays !== undefined) {
    const days = parseExtraDays(b.extraHolidays);
    await goal.update({ extraHolidays: days.length ? JSON.stringify(days) : null });
  }
  if (Array.isArray(b.rows)) {
    const months = monthsOf(goal.startsOn, goal.endsOn);
    const valid = new Set((await Polo.findAll({ attributes: ["id"] })).map(p => p.id));
    // each line keeps what was typed; only the lines that changed are written (with who did it), the ones taken out are removed
    const allowed = (poloId: number) => valid.has(poloId) && (!mine || mine.includes(poloId));
    if (mine && b.rows.some((r: any) => !allowed(Number(r.poloId)))) throw new AppError("ERR_NO_PERMISSION", 403);
    const rows = b.rows.map((r: any) => poloLine(goal.id, months, r)).filter((r: any) => allowed(r.poloId));
    const previous = await GoalPolo.findAll({ where: { goalId: goal.id, ...(mine ? { poloId: { [Op.in]: mine.length ? mine : [0] } } : {}) } as any });
    const byPolo = new Map(previous.map(g => [g.poloId, g]));
    const keep = new Set(rows.map((r: any) => r.poloId));
    // a line taken out is removed; the coordination removes only lines of its polos
    await GoalPolo.destroy({ where: { goalId: goal.id, poloId: { [Op.notIn]: keep.size ? [...keep] : [0], ...(mine ? { [Op.in]: mine.length ? mine : [0] } : {}) } } as any });
    for (const row of rows) {
      const old = byPolo.get(row.poloId);
      const same = old && ["target", "manualCount", "canceled", "monthly", "manualMonthly"].every(k => String((old as any)[k] ?? "") === String((row as any)[k] ?? ""));
      // eslint-disable-next-line no-await-in-loop
      if (old && !same) await old.update({ ...row, updatedById: Number(req.user.id) } as any);
      // eslint-disable-next-line no-await-in-loop
      else if (!old) await GoalPolo.create({ ...row, updatedById: Number(req.user.id) } as any);
    }
  }
  req.query.goalId = String(goal.id);
  return poloBoard(req, res);
};

// administration: one polo (the quick edit on its card)
export const updatePolo = async (req: Request, res: Response): Promise<Response> => {
  const goal = await load(req.params.id);
  const poloId = Number(req.params.poloId);
  if (!(await Polo.findByPk(poloId))) throw new AppError("ERR_NO_POLO_FOUND", 404);
  const mine = await editablePolosOf(req);
  if (mine && !mine.includes(poloId)) throw new AppError("ERR_NO_PERMISSION", 403);
  const months = monthsOf(goal.startsOn, goal.endsOn);
  const previous = await GoalPolo.findOne({ where: { goalId: goal.id, poloId } });
  // a field that is not sent keeps what was saved
  const body = { ...req.body, poloId };
  const merged = {
    target: body.target !== undefined ? body.target : previous?.target ?? null,
    manual: body.manual !== undefined ? body.manual : previous?.manualCount ?? 0,
    canceled: body.canceled !== undefined ? body.canceled : previous?.canceled ?? 0,
    monthly: body.monthly !== undefined ? body.monthly : body.target !== undefined ? null : parseJson(previous?.monthly, null),
    manualMonthly: body.manualMonthly !== undefined ? body.manualMonthly : parseJson(previous?.manualMonthly, {}),
    poloId
  };
  const row = { ...poloLine(goal.id, months, merged), updatedById: Number(req.user.id) };
  if (previous) await previous.update(row as any);
  else await GoalPolo.create(row as any);
  req.query.goalId = String(goal.id);
  return poloBoard(req, res);
};

const norm = (s: string): string =>
  String(s || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/\s*-\s*ro$/, "").replace(/[^a-z0-9]+/g, " ").trim();

// body: { items: [{ code, name, target, done, canceled }] } — a table pasted from the spreadsheet. A polo is found by its
// code or name and created when it does not exist yet. "done" is the TOTAL the polo has in the period: what the CRM already
// counted is discounted, so the same enrollment is never counted twice.
export const applyPoloImport = async (goal: Goal, items: any[], dryRun: boolean, allowedPolos: number[] | null = null) => {
  const months = monthsOf(goal.startsOn, goal.endsOn);
  const polos = await Polo.findAll();
  const startAt = dayBounds(goal.startsOn).start;
  const endAt = dayBounds(goal.endsOn).end;
  const out: any[] = [];
  for (const [i, it] of items.entries()) {
    const name = String(it.name || "").trim().slice(0, 120);
    const code = String(it.code || "").trim().slice(0, 20) || null;
    const target = int(it.target);
    if (!name || target === null) { out.push({ line: i + 1, status: "error", name }); continue; }
    let polo = polos.find(p => code && p.code === code) || polos.find(p => norm(p.name) === norm(name));
    // the coordination imports only the lines of its polos and never creates a polo
    if (allowedPolos && (!polo || !allowedPolos.includes(polo.id))) { out.push({ line: i + 1, status: "error", name, error: "Polo fora dos seus polos" }); continue; }
    const status = polo ? "update" : "new";
    if (!dryRun) {
      if (!polo) {
        polo = await Polo.create({ name, code, state: "RO", active: true } as any);
        polos.push(polo);
        // eslint-disable-next-line no-await-in-loop
        await (await import("../services/PoloServices/SyncPoloQueues")).default(polo);
      } else if (code && !polo.code) {
        await polo.update({ code });
      }
      // eslint-disable-next-line no-await-in-loop
      const previous = await GoalPolo.findOne({ where: { goalId: goal.id, poloId: polo.id } });
      const inCrm = (await Lead.count({ where: { isHistorical: false, poloId: polo.id, wonAt: { [Op.gte]: startAt, [Op.lte]: endAt } as any } })) + (await LeadEnrollment.count({ where: { poloId: polo.id, enrolledAt: { [Op.gte]: startAt, [Op.lte]: endAt } as any } }));
      // the total typed minus what the CRM counts; a change of it after the first sheet goes to the month of this sheet
      const split = manualSplit({ months, prevManual: previous?.manualCount || 0, prevMonthly: parseJson(previous?.manualMonthly, {}), newManual: (int(it.done) || 0) - inCrm, isNew: !previous || (!previous.manualCount && !Object.keys(parseJson(previous.manualMonthly, {})).length), now: todayInAppTz().slice(0, 7) });
      const row = poloLine(goal.id, months, { poloId: polo.id, target, manual: split.manual, canceled: int(it.canceled) || 0, manualMonthly: split.monthly });
      if (previous) await previous.update(row as any);
      else await GoalPolo.create(row as any);
    }
    out.push({ line: i + 1, status, name: polo ? polo.name : name, code: code || polo?.code || null, target, done: int(it.done) || 0, canceled: int(it.canceled) || 0 });
  }
  return { rows: out, created: out.filter(r => r.status === "new").length, updated: out.filter(r => r.status === "update").length, errors: out.filter(r => r.status === "error").length, dryRun };
};

export const importPoloGoals = async (req: Request, res: Response): Promise<Response> => {
  const goal = await load(req.params.id);
  const items: any[] = Array.isArray(req.body.items) ? req.body.items.slice(0, 300) : [];
  return res.json(await applyPoloImport(goal, items, Boolean(req.body.dryRun), await editablePolosOf(req)));
};
