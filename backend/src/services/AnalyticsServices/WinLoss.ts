import { Period, rows, LEAD_IN_INSTITUTION } from "./AnalyticsService";
import { stagesSql } from "../CrmServices/Pipelines";

// Win-Loss by column of the funnel (as the report of the big CRMs): for each column, how many leads are in it now, how many entered it
// in the period, how many moved on (to a later open column or to the enrollment) and how many were lost while in it, plus the median
// time a lead stays in it. Everything comes from the moves already written in the history of each lead (LeadActivities type "stage",
// meta { from, to }), so nothing new has to be recorded. Only leads of the people the requester may see (the same rule of the
// commercial statistics), never the leads copied from the history.

export type WinLossKind = "now" | "entered" | "advanced" | "lost";

export interface WinLossScope {
  ids: number[];
  // the administration with no filter of consultant or polo also sees the leads nobody took yet
  unowned: boolean;
}

const MOVE = `a.type = 'stage' AND a.meta IS NOT NULL AND a.meta LIKE '{%'`;
const FROM = `CAST(CAST(a.meta AS json)->>'from' AS INTEGER)`;
const TO = `CAST(CAST(a.meta AS json)->>'to' AS INTEGER)`;
const owned = (scope: WinLossScope) => `(l.ownerId IN (:ids)${scope.unowned ? " OR l.ownerId IS NULL" : ""})`;
const leadOk = (scope: WinLossScope) => `l.isHistorical = false AND ${LEAD_IN_INSTITUTION} AND ${owned(scope)}`;
const n = (v: any) => Number(v) || 0;

// the column each lead started in: where its first move left from, or the column it is in when it never moved
const FIRST_STAGE = `COALESCE((SELECT ${FROM} FROM LeadActivities a WHERE a.leadId = l.id AND ${MOVE} ORDER BY a.createdAt ASC, a.id ASC LIMIT 1), l.stageId)`;

export const winLoss = async (scope: WinLossScope, period: Period, pipelineId: number | null) => {
  const sp = await stagesSql(pipelineId, "s");
  const stages = await rows(`SELECT s.id, s.name, s.color, s.type, s.position FROM LeadStages s WHERE 1 = 1 ${sp} ORDER BY s.position, s.id`, {});
  if (!stages.length) return { stages: [], totals: { created: 0, enrolled: 0, lost: 0 } };
  const rep = { ids: scope.ids.length ? scope.ids : [0], from: period.start, to: period.end, stageIds: stages.map(s => Number(s.id)) };
  const now = await rows(`SELECT l.stageId AS id, COUNT(*) AS n FROM Leads l WHERE l.stageId IN (:stageIds) AND ${leadOk(scope)} GROUP BY l.stageId`, rep);
  // entered: moved into the column in the period, or created in the period in it
  const enteredRows = await rows(`SELECT y.id, COUNT(DISTINCT y.lead) AS n FROM (
      SELECT ${TO} AS id, a.leadId AS lead FROM LeadActivities a JOIN Leads l ON l.id = a.leadId
        WHERE ${MOVE} AND a.createdAt BETWEEN :from AND :to AND ${leadOk(scope)}
      UNION ALL
      SELECT ${FIRST_STAGE} AS id, l.id AS lead FROM Leads l WHERE l.createdAt BETWEEN :from AND :to AND ${leadOk(scope)}
    ) y GROUP BY y.id`, rep);
  const created = await rows(`SELECT x.id, COUNT(*) AS n FROM (SELECT ${FIRST_STAGE} AS id FROM Leads l WHERE l.createdAt BETWEEN :from AND :to AND ${leadOk(scope)}) x GROUP BY x.id`, rep);
  // what left the column in the period, by where it went
  const out = await rows(`SELECT ${FROM} AS id, ts.type AS toType, ts.position AS toPos, COUNT(DISTINCT a.leadId) AS n
    FROM LeadActivities a JOIN Leads l ON l.id = a.leadId JOIN LeadStages ts ON ts.id = ${TO}
    WHERE ${MOVE} AND a.createdAt BETWEEN :from AND :to AND ${leadOk(scope)} GROUP BY 1, ts.type, ts.position`, rep);
  // the median and the average days in the column, closed by the moves of the period (from the move before, or the creation)
  const time = await rows(`SELECT x.id, COUNT(*) AS n, percentile_cont(0.5) WITHIN GROUP (ORDER BY x.days) AS median, AVG(x.days) AS avg FROM (
      SELECT ${FROM} AS id, a.createdAt AS at,
        EXTRACT(EPOCH FROM (a.createdAt - COALESCE(LAG(a.createdAt) OVER (PARTITION BY a.leadId ORDER BY a.createdAt, a.id), l.createdAt))) / 86400 AS days
      FROM LeadActivities a JOIN Leads l ON l.id = a.leadId WHERE ${MOVE} AND ${leadOk(scope)}
    ) x WHERE x.id IS NOT NULL AND x.days >= 0 AND x.at BETWEEN :from AND :to GROUP BY x.id`, rep);

  const pick = (list: any[], id: number) => n((list.find(r => Number(r.id) === id) || {}).n);
  const result = stages.map(s => {
    const id = Number(s.id);
    const leaving = out.filter(r => Number(r.id) === id);
    const advanced = leaving.filter(r => r.toType === "won" || (r.toType === "open" && Number(r.toPos) > Number(s.position))).reduce((t, r) => t + n(r.n), 0);
    const lost = leaving.filter(r => r.toType === "lost").reduce((t, r) => t + n(r.n), 0);
    const entered = pick(enteredRows, id);
    const t = time.find(r => Number(r.id) === id);
    return {
      stageId: id, name: String(s.name), color: s.color || null, type: String(s.type), position: Number(s.position),
      now: pick(now, id), entered, advanced, lost,
      // of the leads that entered, how many moved on (open columns only: a closed column has nowhere to go)
      advanceRate: s.type === "open" && entered ? Math.round((advanced / entered) * 100) : null,
      medianDays: t && t.median !== null && t.median !== undefined ? Math.round(Number(t.median) * 10) / 10 : null,
      avgDays: t && t.avg !== null && t.avg !== undefined ? Math.round(Number(t.avg) * 10) / 10 : null,
      measured: t ? n(t.n) : 0
    };
  });
  // the period at a glance: leads that came in, enrollments and losses (one lead counted once)
  const totals = {
    created: created.reduce((t, r) => t + n(r.n), 0),
    enrolled: result.filter(r => r.type === "won").reduce((t, r) => t + r.entered, 0),
    lost: result.reduce((t, r) => t + r.lost, 0)
  };
  return { stages: result, totals };
};

// the leads behind one number of the report (at most 300), for the list that opens on a click
export const winLossLeads = async (scope: WinLossScope, period: Period, stageId: number, kind: WinLossKind) => {
  const rep = { ids: scope.ids.length ? scope.ids : [0], from: period.start, to: period.end, stageId };
  const pick = `l.id, l.name, l.createdAt, u.name AS owner, s.name AS stage`;
  const join = `LEFT JOIN Users u ON u.id = l.ownerId LEFT JOIN LeadStages s ON s.id = l.stageId`;
  if (kind === "now") {
    return rows(`SELECT ${pick}, l.updatedAt AS at FROM Leads l ${join} WHERE l.stageId = :stageId AND ${leadOk(scope)} ORDER BY l.updatedAt DESC LIMIT 300`, rep);
  }
  if (kind === "entered") {
    return rows(`SELECT ${pick}, x.at FROM (
        SELECT y.id, MAX(y.at) AS at FROM (
          SELECT a.leadId AS id, a.createdAt AS at FROM LeadActivities a JOIN Leads l ON l.id = a.leadId
            WHERE ${MOVE} AND ${TO} = :stageId AND a.createdAt BETWEEN :from AND :to AND ${leadOk(scope)}
          UNION ALL
          SELECT l.id, l.createdAt FROM Leads l WHERE l.createdAt BETWEEN :from AND :to AND ${leadOk(scope)} AND ${FIRST_STAGE} = :stageId
        ) y GROUP BY y.id
      ) x JOIN Leads l ON l.id = x.id ${join} ORDER BY x.at DESC LIMIT 300`, rep);
  }
  const target = kind === "lost" ? `ts.type = 'lost'` : `(ts.type = 'won' OR (ts.type = 'open' AND ts.position > (SELECT position FROM LeadStages WHERE id = :stageId)))`;
  return rows(`SELECT ${pick}, x.at FROM (
      SELECT a.leadId AS id, MAX(a.createdAt) AS at FROM LeadActivities a JOIN Leads l ON l.id = a.leadId JOIN LeadStages ts ON ts.id = ${TO}
        WHERE ${MOVE} AND ${FROM} = :stageId AND ${target} AND a.createdAt BETWEEN :from AND :to AND ${leadOk(scope)} GROUP BY a.leadId
    ) x JOIN Leads l ON l.id = x.id ${join} ORDER BY x.at DESC LIMIT 300`, rep);
};
