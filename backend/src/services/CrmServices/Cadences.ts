import { QueryTypes } from "sequelize";

import sequelize from "../../database";
import { startOfTodayApp, todayInAppTz } from "../../helpers/AppTime";
import { getSetting } from "../../helpers/AppSettings";
import AutomationTrigger from "../../models/AutomationTrigger";
import LeadReminderLog from "../../models/LeadReminderLog";
import { logger } from "../../utils/logger";
import { emitEvent } from "../FlowServices/Events";
import { runDocumentReminders } from "./Documents";
import { runNpsSurveys } from "./Nps";
import { runPilot } from "./Pilot";
import { runRematricula, runRiskScan } from "./Retention";

// Automatic follow-ups on top of the triggers: "a lead stopped for N days" and "the enrollment deadline is N days away".
// The trigger decides which flow talks to the person (and with which words); this only says WHEN. Each lead gets each
// reminder once; a lead that answers can be reminded again in a later silence.

const triggersOf = async (event: string): Promise<AutomationTrigger[]> =>
  AutomationTrigger.findAll({ where: { event, active: true } as any });

const numberOf = (raw: string, key: string): number => {
  try {
    const n = Number(JSON.parse(raw || "{}")[key]);
    return Number.isFinite(n) && n > 0 ? Math.floor(n) : 0;
  } catch (e) {
    return 0;
  }
};

const addDays = (ymd: string, days: number): string => {
  const d = new Date(`${ymd}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
};

// leads in an open column, with a conversation, who have not written for `days` days (counted from their last message, or from
// their creation) and were not yet reminded in this silence (nor tried in the last day: a lead the flow could not reach is not tried
// again at every round, and does not hold the place of the others)
const idleLeads = async (days: number): Promise<Array<{ id: number; contactId: number | null }>> =>
  sequelize.query(
    `SELECT l.id, l."contactId" FROM "Leads" l
       JOIN "LeadStages" s ON s.id = l."stageId"
      WHERE s.type = 'open' AND l."isHistorical" = false AND l."enrolledAt" IS NULL AND l."lastContactAt" IS NOT NULL
        AND GREATEST(COALESCE(l."lastInboundAt", l."createdAt"), l."createdAt") < now() - make_interval(days => :days)
        AND NOT EXISTS (SELECT 1 FROM "LeadReminderLogs" r WHERE r."leadId" = l.id AND r.key = :key
                         AND r."createdAt" > GREATEST(COALESCE(l."lastInboundAt", l."createdAt"), l."createdAt"))
        AND NOT EXISTS (SELECT 1 FROM "LeadReminderLogs" r WHERE r."leadId" = l.id AND r.key = :tried AND r."createdAt" > now() - interval '1 day')
      ORDER BY l.id LIMIT 50`,
    { replacements: { days, key: `idle:${days}`, tried: `tried:idle:${days}` }, type: QueryTypes.SELECT }
  ) as any;

// The reminder is written only after the flow really started on the lead's conversation (opened or reopened for it): a lead the flow
// could not reach (opted out, window closed with a flow that does not open with a template, no number) is marked as tried for a day.
const fireOnce = async (event: string, l: { id: number; contactId: number | null }, key: string, ctx: Record<string, any>): Promise<boolean> => {
  const started = await emitEvent(event, { leadId: l.id, contactId: l.contactId, ...ctx });
  await LeadReminderLog.create({ leadId: l.id, key: started ? key : `tried:${key.split(":").slice(0, 2).join(":")}` } as any);
  return started > 0;
};

export const runIdleCadences = async (): Promise<number> => {
  let fired = 0;
  const days = [...new Set((await triggersOf("lead.idle")).map(t => numberOf(t.config, "days")).filter(Boolean))];
  for (const d of days) {
    // eslint-disable-next-line no-await-in-loop
    const leads = await idleLeads(d);
    for (const l of leads) {
      // eslint-disable-next-line no-await-in-loop
      if (await fireOnce("lead.idle", l, `idle:${d}`, { days: d })) fired += 1;
    }
  }
  return fired;
};

// ---------------------------------------------------------------- reactivation

// how many leads the reactivation triggers may reach in a day, together (Configurações, Limites e orçamento)
const reactivationLeft = async (): Promise<number> => {
  const max = Math.max(0, Math.min(2000, Number(await getSetting("flow_reactivation_daily_max", "100")) || 100));
  const [row] = (await sequelize.query(
    `SELECT count(*)::int AS n FROM "LeadReminderLogs" WHERE (key LIKE 'lost:%' OR key LIKE 'stagesilent:%') AND "createdAt" >= :since`,
    { replacements: { since: startOfTodayApp() }, type: QueryTypes.SELECT }
  )) as any[];
  return Math.max(0, max - Number(row?.n || 0));
};

// lost `days` days ago (up to 7 days later, for a server that was off), not enrolled, once per loss
const lostLeads = async (days: number, limit: number): Promise<Array<{ id: number; contactId: number | null; lostAt: Date }>> =>
  sequelize.query(
    `SELECT l.id, l."contactId", l."lostAt" FROM "Leads" l
       JOIN "LeadStages" s ON s.id = l."stageId" AND s.type = 'lost'
      WHERE l."isHistorical" = false AND l."enrolledAt" IS NULL AND l."lostAt" IS NOT NULL
        AND l."lostAt" < now() - make_interval(days => :days) AND l."lostAt" > now() - make_interval(days => :days + 7)
        AND NOT EXISTS (SELECT 1 FROM "LeadReminderLogs" r WHERE r."leadId" = l.id AND r.key = :key AND r."createdAt" > l."lostAt")
        AND NOT EXISTS (SELECT 1 FROM "LeadReminderLogs" r WHERE r."leadId" = l.id AND r.key = :tried AND r."createdAt" > now() - interval '1 day')
      ORDER BY l."lostAt" LIMIT :limit`,
    { replacements: { days, key: `lost:${days}`, tried: `tried:lost:${days}`, limit }, type: QueryTypes.SELECT }
  ) as any;

// in the stage, without writing for `days` days, counted from the entry in the stage or from the last message (whichever is later), once
// per silence in that stage
const silentLeads = async (stageId: number, days: number, limit: number): Promise<Array<{ id: number; contactId: number | null }>> =>
  sequelize.query(
    `SELECT x.id, x."contactId" FROM (
       SELECT l.id, l."contactId", GREATEST(COALESCE(l."lastInboundAt", l."createdAt"), l."createdAt",
              COALESCE((SELECT max(a."createdAt") FROM "LeadActivities" a WHERE a."leadId" = l.id AND a.type = 'stage'), l."createdAt")) AS since
         FROM "Leads" l JOIN "LeadStages" s ON s.id = l."stageId"
        WHERE l."stageId" = :stageId AND s.type = 'open' AND l."isHistorical" = false AND l."enrolledAt" IS NULL
     ) x
      WHERE x.since < now() - make_interval(days => :days)
        AND NOT EXISTS (SELECT 1 FROM "LeadReminderLogs" r WHERE r."leadId" = x.id AND r.key = :key AND r."createdAt" > x.since)
        AND NOT EXISTS (SELECT 1 FROM "LeadReminderLogs" r WHERE r."leadId" = x.id AND r.key = :tried AND r."createdAt" > now() - interval '1 day')
      ORDER BY x.id LIMIT :limit`,
    { replacements: { stageId, days, key: `stagesilent:${stageId}:${days}`, tried: `tried:stagesilent:${stageId}`, limit }, type: QueryTypes.SELECT }
  ) as any;

export const runReactivationCadences = async (): Promise<number> => {
  let left = await reactivationLeft();
  let fired = 0;
  if (left <= 0) return 0;
  const lostDays = [...new Set((await triggersOf("lead.lost_days")).map(t => numberOf(t.config, "days")).filter(Boolean))];
  for (const d of lostDays) {
    if (left <= 0) break;
    // eslint-disable-next-line no-await-in-loop
    for (const l of await lostLeads(d, Math.min(50, left))) {
      // eslint-disable-next-line no-await-in-loop
      if (await fireOnce("lead.lost_days", l, `lost:${d}`, { days: d })) { fired += 1; left -= 1; }
    }
  }
  const silent = (await triggersOf("lead.stage_silent"))
    .map(t => ({ stageId: numberOf(t.config, "stageId"), days: numberOf(t.config, "days") }))
    .filter(x => x.stageId && x.days);
  const pairs = [...new Map(silent.map(x => [`${x.stageId}:${x.days}`, x])).values()];
  for (const p of pairs) {
    if (left <= 0) break;
    // eslint-disable-next-line no-await-in-loop
    for (const l of await silentLeads(p.stageId, p.days, Math.min(50, left))) {
      // eslint-disable-next-line no-await-in-loop
      if (await fireOnce("lead.stage_silent", l, `stagesilent:${p.stageId}:${p.days}`, { days: p.days, stageId: p.stageId })) { fired += 1; left -= 1; }
    }
  }
  return fired;
};

// the deadlines of each entry period, set by the administration: {"2026/2": "2026-12-15"}
export const readDeadlines = async (): Promise<Record<string, string>> => {
  try {
    const raw = JSON.parse(await getSetting("crm_entry_deadlines", "{}"));
    const out: Record<string, string> = {};
    Object.entries(raw || {}).forEach(([term, date]) => { if (/^\d{4}-\d{2}-\d{2}$/.test(String(date))) out[String(term)] = String(date); });
    return out;
  } catch (e) {
    return {};
  }
};

// leads of the period, still in an open column and not enrolled, reminded once when the deadline is `before` days away
export const runDeadlineCadences = async (): Promise<number> => {
  let fired = 0;
  const deadlines = await readDeadlines();
  const befores = [...new Set((await triggersOf("deadline.near")).map(t => numberOf(t.config, "daysBefore")).filter(Boolean))];
  const today = todayInAppTz();
  for (const [term, date] of Object.entries(deadlines)) {
    for (const before of befores) {
      // the day of the reminder, or any later day until the deadline (a server that was off on that day still sends it)
      if (today < addDays(date, -before) || today > date) continue;
      // eslint-disable-next-line no-await-in-loop
      const leads: Array<{ id: number; contactId: number | null }> = (await sequelize.query(
        `SELECT l.id, l."contactId" FROM "Leads" l JOIN "LeadStages" s ON s.id = l."stageId"
          WHERE s.type = 'open' AND l."isHistorical" = false AND l."enrolledAt" IS NULL AND l."entryTerm" = :term
            AND NOT EXISTS (SELECT 1 FROM "LeadReminderLogs" r WHERE r."leadId" = l.id AND r.key = :key)
          ORDER BY l.id LIMIT 100`,
        { replacements: { term, key: `deadline:${term}:${before}` }, type: QueryTypes.SELECT }
      )) as any;
      for (const l of leads) {
        // eslint-disable-next-line no-await-in-loop
        await LeadReminderLog.create({ leadId: l.id, key: `deadline:${term}:${before}` } as any);
        // eslint-disable-next-line no-await-in-loop
        await emitEvent("deadline.near", { leadId: l.id, contactId: l.contactId, daysBefore: before, term });
        fired += 1;
      }
    }
  }
  return fired;
};

export const runCadences = async (): Promise<{ idle: number; reactivation: number; deadline: number; documents: number; nps: number; risk: number; rematricula: number; pilot: number }> => {
  const out = { idle: 0, reactivation: 0, deadline: 0, documents: 0, nps: 0, risk: 0, rematricula: 0, pilot: 0 };
  try {
    out.idle = await runIdleCadences();
    out.reactivation = await runReactivationCadences();
    out.deadline = await runDeadlineCadences();
    out.documents = await runDocumentReminders();
    out.nps = await runNpsSurveys();
    out.risk = await runRiskScan();
    out.rematricula = await runRematricula();
    out.pilot = (await runPilot()).sent;
  } catch (err) {
    logger.warn(`cadences failed: ${(err as Error).message}`);
  }
  return out;
};
