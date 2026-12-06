import { Period, rows, LEAD_IN_INSTITUTION } from "./AnalyticsService";
import { winLoss } from "./WinLoss";

// THE FUNNEL OF ONE CONSULTANT against the team: for each column of the funnel, how many of his leads entered it in the period, moved on and
// were lost there (the same moves of the Win-Loss report: LeadActivities type "stage"), next to the average of a consultant of the team, and
// the column where he loses the most. The reasons of the losses come from the lost reason of the CRM (Leads.lostReason), by the column the
// lead left to be lost. Numbers only from the database.

export interface FunnelStage { stageId: number; name: string; type: string; position: number; entered: number; advanced: number; lost: number }
export interface FunnelCompareStage extends FunnelStage {
  lossRate: number | null;
  teamEntered: number;
  teamLost: number;
  teamLossRate: number | null;
  worst: boolean;
  reasons?: Array<{ reason: string; n: number }>;
}

const rate = (a: number, b: number): number | null => (b > 0 ? Math.round((a / b) * 100) : null);
const avg = (v: number, n: number): number => (n > 0 ? Math.round((v / n) * 10) / 10 : 0);

// pure: his numbers next to those of the team (the team's divided by the number of consultants: the average consultant)
export const compareFunnel = (mine: FunnelStage[], team: FunnelStage[], teamSize: number): { stages: FunnelCompareStage[]; worst: FunnelCompareStage | null } => {
  const stages = mine.map(s => {
    const t = team.find(x => x.stageId === s.stageId) || { entered: 0, lost: 0 };
    const open = s.type === "open";
    return {
      ...s,
      lossRate: open ? rate(s.lost, s.entered) : null,
      teamEntered: avg(t.entered, teamSize),
      teamLost: avg(t.lost, teamSize),
      teamLossRate: open ? rate(t.lost, t.entered) : null,
      worst: false
    };
  });
  // where he loses the most leads (the bigger share breaks a tie)
  const worst = stages.filter(s => s.type === "open" && s.lost > 0).sort((a, b) => b.lost - a.lost || (b.lossRate || 0) - (a.lossRate || 0))[0] || null;
  if (worst) worst.worst = true;
  return { stages, worst };
};

const MOVE = `a.type = 'stage' AND a.meta IS NOT NULL AND a.meta LIKE '{%'`;

// the lost reason of each lead he lost in the period, by the column it left to be lost
const lostReasons = async (userId: number, period: Period): Promise<Map<number, Array<{ reason: string; n: number }>>> => {
  const found = await rows(
    `SELECT x.stageId, x.reason, COUNT(*) AS n FROM (
       SELECT (SELECT CAST(CAST(a.meta AS json)->>'from' AS INTEGER) FROM LeadActivities a JOIN LeadStages ts ON ts.id = CAST(CAST(a.meta AS json)->>'to' AS INTEGER)
                 WHERE a.leadId = l.id AND ${MOVE} AND ts.type = 'lost' ORDER BY a.createdAt DESC, a.id DESC LIMIT 1) AS stageId,
              COALESCE(NULLIF(TRIM(l.lostReason), ''), 'Sem motivo') AS reason
       FROM Leads l WHERE l.ownerId = :id AND l.lostAt BETWEEN :from AND :to AND l.isHistorical = false AND ${LEAD_IN_INSTITUTION}
     ) x WHERE x.stageId IS NOT NULL GROUP BY x.stageId, x.reason`,
    { id: userId, from: period.start, to: period.end }
  );
  const out = new Map<number, Array<{ reason: string; n: number }>>();
  found.forEach(r => {
    const list = out.get(Number(r.stageId)) || [];
    list.push({ reason: String(r.reason), n: Number(r.n) || 0 });
    out.set(Number(r.stageId), list);
  });
  out.forEach(list => list.sort((a, b) => b.n - a.n || a.reason.localeCompare(b.reason)).splice(3));
  return out;
};

export const consultantFunnel = async (userId: number, teamIds: number[], period: Period) => {
  const team = teamIds.length ? teamIds : [userId];
  const [mine, all, reasons] = await Promise.all([
    winLoss({ ids: [userId], unowned: false }, period, null),
    winLoss({ ids: team, unowned: false }, period, null),
    lostReasons(userId, period)
  ]);
  const out = compareFunnel(mine.stages as FunnelStage[], all.stages as FunnelStage[], team.length);
  out.stages.forEach(s => { s.reasons = reasons.get(s.stageId) || []; });
  return { teamSize: team.length, ...out };
};
