import { Op, QueryTypes, literal } from "sequelize";

import sequelize from "../../database";
import AppError from "../../errors/AppError";
import { dayBounds, todayInAppTz } from "../../helpers/AppTime";
import { poloSql } from "../../helpers/PoloScope";
import { isManagerRole, roleOf } from "../../helpers/Roles";
import { portable } from "../../helpers/sqlDialect";
import { poloIdsOf } from "../../middleware/scope";

// GESTÃO DA EQUIPE E DOS POLOS (Configurações → Usuários e Polos e equipes): the numbers of each person and of each polo in a month.
//   matrículas no mês   the same rule of Estatísticas (AnalyticsService.computeMetrics): a lead won in the month (wonAt) plus the extra
//                       courses enrolled in the month (LeadEnrollments), credited to the owner
//   taxa paga no mês    the enrollment fee (Payments kind 'matricula') paid in the month (paidAt), by the amount paid, else the amount
//                       charged (helpers/CommissionRules.grossOf), credited to the owner of the lead
//   carteira            the open leads the person owns (not enrolled, won or lost, in an open stage)
// Who sees it: the management only. The administration every polo; the coordination the people of its polos and the ones with no polo yet
// (the same rule of UserController.sharesPoloOrNone), and only the leads of its polos count in the numbers (middleware/scope.crmPolosOf).

export interface TeamScope {
  me: number;
  // null = every polo
  polos: number[] | null;
}

export const teamScopeOf = async (user: { id: number | string; profile?: string; role?: string }): Promise<TeamScope> => {
  const role = roleOf(user);
  if (!isManagerRole(role)) throw new AppError("ERR_NO_PERMISSION", 403);
  const me = Number(user.id);
  return { me, polos: role === "admin" ? null : await poloIdsOf(me) };
};

// the people the requester sees: everybody (administration); the coordination: itself, the people of its polos and the ones with no polo
export const visibleUserIds = (scope: TeamScope, members: Array<{ userId: number; poloId: number }>, allIds: number[]): number[] => {
  if (!scope.polos) return allIds;
  const mine = new Set(scope.polos);
  const byUser = new Map<number, number[]>();
  members.forEach(m => byUser.set(Number(m.userId), [...(byUser.get(Number(m.userId)) || []), Number(m.poloId)]));
  return allIds.filter(id => id === scope.me || !(byUser.get(id) || []).length || (byUser.get(id) || []).some(p => mine.has(p)));
};

export const assertPoloInScope = (scope: TeamScope, poloId: number): void => {
  if (scope.polos && !scope.polos.includes(Number(poloId))) throw new AppError("ERR_NO_PERMISSION", 403);
};

export interface MonthPeriod {
  key: string; // YYYY-MM
  from: Date;
  to: Date;
}

// the month asked (YYYY-MM), else the current one, in the company timezone
export const monthPeriod = (month?: any): MonthPeriod => {
  const key = /^\d{4}-(0[1-9]|1[0-2])$/.test(String(month || "")) ? String(month) : todayInAppTz().slice(0, 7);
  const [y, m] = key.split("-").map(Number);
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return { key, from: dayBounds(`${key}-01`).start, to: dayBounds(`${key}-${String(last).padStart(2, "0")}`).end };
};

// an open lead: still in negotiation (the "carteira" of a person, the leads without owner of a polo)
export const OPEN_LEAD = `l.isHistorical = false AND l.enrolledAt IS NULL AND l.wonAt IS NULL AND l.lostAt IS NULL AND NOT EXISTS (SELECT 1 FROM LeadStages os WHERE os.id = l.stageId AND os.type <> 'open')`;
// helpers/CommissionRules.grossOf in SQL: what was paid, else the amount charged
const FEE = "COALESCE(NULLIF(p.paidAmount, 0), p.amount, 0)";
const FEE_PAID = `p.kind = 'matricula' AND p.status = 'paid' AND p.paidAt BETWEEN :from AND :to`;

export const teamStatsSql = (polos: number[] | null): string => {
  const inPolos = poloSql(polos, "l.poloId");
  return `SELECT x.userId, x.metric, COUNT(*) AS n, COALESCE(SUM(x.v), 0) AS v FROM (
    SELECT l.ownerId AS userId, 'enrollments' AS metric, 0 AS v FROM Leads l WHERE l.ownerId IN (:ids) AND l.wonAt BETWEEN :from AND :to AND l.isHistorical = false ${inPolos}
    UNION ALL SELECT e.ownerId, 'enrollments', 0 FROM LeadEnrollments e JOIN Leads l ON l.id = e.leadId WHERE e.ownerId IN (:ids) AND e.enrolledAt BETWEEN :from AND :to ${inPolos}
    UNION ALL SELECT l.ownerId, 'fee', ${FEE} FROM Payments p JOIN Leads l ON l.id = p.leadId WHERE ${FEE_PAID} AND l.ownerId IN (:ids) ${inPolos}
    UNION ALL SELECT l.ownerId, 'portfolio', 0 FROM Leads l WHERE l.ownerId IN (:ids) AND ${OPEN_LEAD} ${inPolos}
  ) x GROUP BY x.userId, x.metric`;
};

export const poloStatsSql = (polos: number[] | null): string => {
  const inPolos = poloSql(polos, "l.poloId");
  return `SELECT x.poloId, x.metric, COUNT(*) AS n, COALESCE(SUM(x.v), 0) AS v FROM (
    SELECT l.poloId AS poloId, 'enrollments' AS metric, 0 AS v FROM Leads l WHERE l.poloId IS NOT NULL AND l.wonAt BETWEEN :from AND :to AND l.isHistorical = false ${inPolos}
    UNION ALL SELECT COALESCE(e.poloId, l.poloId), 'enrollments', 0 FROM LeadEnrollments e JOIN Leads l ON l.id = e.leadId WHERE e.enrolledAt BETWEEN :from AND :to AND COALESCE(e.poloId, l.poloId) IS NOT NULL ${poloSql(polos, "COALESCE(e.poloId, l.poloId)")}
    UNION ALL SELECT l.poloId, 'fee', ${FEE} FROM Payments p JOIN Leads l ON l.id = p.leadId WHERE ${FEE_PAID} AND l.poloId IS NOT NULL ${inPolos}
    UNION ALL SELECT l.poloId, 'unowned', 0 FROM Leads l WHERE l.ownerId IS NULL AND l.poloId IS NOT NULL AND ${OPEN_LEAD} ${inPolos}
    UNION ALL SELECT m.poloId, 'consultants', 0 FROM (SELECT DISTINCT pm.poloId, pm.userId FROM PoloMembers pm WHERE pm.role = 'comercial' ${poloSql(polos, "pm.poloId")}) m
  ) x GROUP BY x.poloId, x.metric`;
};

export interface Stats {
  enrollments: number;
  feePaid: number;
  feeCount: number;
  portfolio: number;
  unowned?: number;
  consultants?: number;
}
const empty = (): Stats => ({ enrollments: 0, feePaid: 0, feeCount: 0, portfolio: 0 });

// the rows of the grouped query, by person or by polo (the money added cent by cent)
export const foldStats = (rows: any[], key: "userId" | "poloId"): Map<number, Stats> => {
  const out = new Map<number, Stats>();
  rows.forEach(r => {
    const id = Number(r[key]);
    if (!id) return;
    const s = out.get(id) || empty();
    const n = Number(r.n) || 0;
    if (r.metric === "enrollments") s.enrollments += n;
    else if (r.metric === "fee") {
      s.feeCount += n;
      s.feePaid = Math.round((s.feePaid * 100 + Math.round(Number(r.v || 0) * 100))) / 100;
    } else if (r.metric === "portfolio") s.portfolio += n;
    else if (r.metric === "unowned") s.unowned = (s.unowned || 0) + n;
    else if (r.metric === "consultants") s.consultants = (s.consultants || 0) + n;
    out.set(id, s);
  });
  return out;
};

const select = async (sql: string, replacements: Record<string, any>): Promise<any[]> =>
  (await sequelize.query(portable(sql), { replacements, type: QueryTypes.SELECT })) as any[];

// ONE query for the whole page (no query per person)
export const teamStats = async (ids: number[], period: MonthPeriod, polos: number[] | null): Promise<Map<number, Stats>> => {
  const clean = [...new Set(ids.map(Number).filter(n => Number.isInteger(n) && n > 0))];
  if (!clean.length) return new Map();
  const rows = await select(teamStatsSql(polos), { ids: clean, from: period.from, to: period.to });
  const folded = foldStats(rows, "userId");
  clean.forEach(id => { if (!folded.has(id)) folded.set(id, empty()); });
  return folded;
};

export const poloStats = async (period: MonthPeriod, polos: number[] | null): Promise<Map<number, Stats>> =>
  foldStats(await select(poloStatsSql(polos), { from: period.from, to: period.to }), "poloId");

// the open leads of a polo, by stage of each funnel (the "funil simples" of the polo detail)
export const poloFunnel = async (poloId: number): Promise<Array<{ stageId: number; name: string; color: string | null; pipeline: string | null; count: number }>> => {
  const rows = await select(
    `SELECT s.id AS stageId, s.name AS name, s.color AS color, pp.name AS pipeline, COUNT(*) AS n
       FROM Leads l JOIN LeadStages s ON s.id = l.stageId LEFT JOIN Pipelines pp ON pp.id = s.pipelineId
      WHERE l.poloId = :polo AND ${OPEN_LEAD}
      GROUP BY s.id, s.name, s.color, s.position, pp.id, pp.name, pp.position
      ORDER BY COALESCE(pp.position, 0), pp.id, s.position, s.id`,
    { polo: Number(poloId) }
  );
  return rows.map(r => ({ stageId: Number(r.stageId), name: String(r.name), color: r.color || null, pipeline: r.pipeline || null, count: Number(r.n) || 0 }));
};

// Sequelize `where` of the open leads of a person (the ones "Transferir carteira" moves), limited to the polos of the requester
export const openPortfolioWhere = (ownerId: number, polos: number[] | null): any => ({
  [Op.and]: [
    { ownerId, isHistorical: false, enrolledAt: null, wonAt: null, lostAt: null },
    ...(polos ? [{ poloId: { [Op.in]: polos.length ? polos : [0] } }] : []),
    literal(`NOT EXISTS (SELECT 1 FROM "LeadStages" os WHERE os.id = "Lead"."stageId" AND os.type <> 'open')`)
  ]
});
