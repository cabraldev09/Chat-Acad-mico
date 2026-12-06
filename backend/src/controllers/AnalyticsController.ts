import { analyticsInstitutionId, analyticsInstitutionScope } from "../services/AnalyticsServices/AnalyticsService";
import { Request, Response } from "express";

import AppError from "../errors/AppError";
import { isManagerRole, roleOf } from "../helpers/Roles";
import { KPI_DEFINITIONS } from "../services/AnalyticsServices/definitions";
import { focusFor } from "../services/AnalyticsServices/Focus";
import { remember } from "../helpers/TtlCache";
import {
  alertsOf, bundlesFor, byPolo, canSeeConsultant, getConfig, resolvePeriod, saveConfig, teamPresence, groupTotals, unassignedTasks, visibleConsultantIds
} from "../services/AnalyticsServices/AnalyticsService";

const period = (req: Request) => {
  const p = resolvePeriod(req.query);
  return { range: p.range, from: p.from, to: p.to, start: p.start.toISOString(), end: p.end.toISOString() };
};

export const definitions = async (_req: Request, res: Response): Promise<Response> => res.json({ kpis: KPI_DEFINITIONS });

// "My numbers": ALWAYS the requester's own. Nothing in the URL or the query chooses whose numbers are read.
export const me = async (req: Request, res: Response): Promise<Response> => {
  const p = resolvePeriod(req.query);
  const id = Number(req.user.id);
  const [bundle] = await bundlesFor([id], p);
  const config = await getConfig();
  return res.json({ period: period(req), ...bundle, targets: { dailyMessages: config.dailyMessagesTarget, dailyAttendances: config.dailyAttendancesTarget }, focus: await focusFor(id, analyticsInstitutionScope()) });
};

// The detail of one consultant (Estatísticas and Meu desempenho): his funnel against the team, how he works the sales process and what to
// train, by column of the funnel. "teamIds" is who he is compared with: the consultants the manager sees, or, on his own screen, every
// consultant (only averages leave here, never a colleague's number).
export const consultantDetail = async (userId: number, teamIds: number[], p: ReturnType<typeof resolvePeriod>) => {
  const { consultantFunnel } = await import("../services/AnalyticsServices/ConsultantFunnel");
  const { processMetrics } = await import("../services/AnalyticsServices/ProcessMetrics");
  const { summarizeProcess } = await import("../services/AnalyticsServices/ProcessSummary");
  const { readingCoaching: summarize } = await import("../services/ReadingServices/Coaching");
  const { configOf } = await import("../services/CopilotServices/Settings");
  const { rows: query } = await import("../services/AnalyticsServices/AnalyticsService");
  const labels = await stepLabelOf();
  const [funnel, [proc], snaps, reading, config] = await Promise.all([
    consultantFunnel(userId, teamIds, p),
    processMetrics([{ id: userId, name: "" }], p, labels),
    query(`SELECT doneKeys FROM CopilotSnapshots WHERE userId = :id AND updatedAt BETWEEN :from AND :to LIMIT 5000`, { id: userId, from: p.start, to: p.end }).catch(() => [] as any[]),
    summarize([{ id: userId, name: "" }], p.start, p.end),
    configOf()
  ]);
  const c = reading.consultants[0];
  return {
    funnel,
    process: {
      replyMedianMin: proc ? proc.replyMedianMin : null,
      replyWithinSlaPct: proc ? proc.replyWithinSlaPct : null,
      processAvg: proc ? proc.processAvg : null,
      ...summarizeProcess(snaps, config.steps)
    },
    coaching: c
      ? { read: c.read, evaluated: c.evaluated, notes: c.notes, followUp: c.followUp, improve: c.improve.slice(0, 3).map(i => ({ code: i.code, label: i.label, how: i.how, n: i.n })), byStage: c.byStage }
      : null
  };
};

// One consultant seen by the management: the very same bundle the person reads in /analytics/me, plus the detail (funnel, process, training)
export const consultant = async (req: Request, res: Response): Promise<Response> => {
  const target = Number(req.params.userId);
  if (!Number.isInteger(target) || !(await canSeeConsultant(req.user, target))) throw new AppError("ERR_NO_PERMISSION", 403);
  const p = resolvePeriod(req.query);
  const [bundle] = await bundlesFor([target], p);
  const config = await getConfig();
  const own = Number(req.user.id) === target && !isManagerRole(roleOf(req.user));
  const team = own ? await (await import("../services/AnalyticsServices/Performance")).allConsultantIds() : await visibleConsultantIds(req.user);
  return res.json({
    period: period(req), ...bundle, targets: { dailyMessages: config.dailyMessagesTarget, dailyAttendances: config.dailyAttendancesTarget }, focus: await focusFor(target, analyticsInstitutionScope()),
    detail: await consultantDetail(target, team, p)
  });
};

// The management center: only the consultants the requester is allowed to see
export const team = async (req: Request, res: Response): Promise<Response> => {
  if (!isManagerRole(roleOf(req.user))) throw new AppError("ERR_NO_PERMISSION", 403);
  const p = resolvePeriod(req.query);
  // the screen asks again on every tab change and on every reconnection: a few seconds of memory spares the database the whole count
  // compare=1: also the totals of the period of the same length right before (the arrows of the overview)
  const compare = String(req.query.compare || "") === "1";
  const key = `analytics-team:${req.user.id}:${p.from}:${p.to}:${analyticsInstitutionId() || 0}:${compare ? 1 : 0}`;
  // a short memory: the screen follows the team in real time (each arrival, departure or action asks again)
  return res.json(await remember(key, Number(process.env.DASHBOARD_CACHE_MS ?? 3000), async () => {
    const ids = await visibleConsultantIds(req.user);
    const bundles = await bundlesFor(ids, p);
    const config = await getConfig();
    return {
      period: period(req),
      consultants: bundles,
      // the whole team (tutors, academic, relationship, coordination) for "Equipe agora"
      team: await teamPresence(req.user),
      totals: await groupTotals(bundles, p),
      polos: await byPolo(bundles, p),
      alerts: await withCoaching(alertsOf(bundles, config), bundles.map(b => ({ id: b.user.id, name: b.user.name }))),
      // what the OpenBot recommends to the management (no personal data): the administrators only; the coordination gets an empty list
      openbotInsights: roleOf(req.user) === "admin" ? await (await import("../services/InsightServices/OpenbotInsights")).activeInsights() : [],
      unassigned: await unassignedTasks(),
      previous: compare ? await previousTotals(ids, p) : null,
      config
    };
  }));
};

// the period of the same length right before this one: only the numbers (no presence, goals or alerts), for the team and each polo
const previousTotals = async (ids: number[], p: ReturnType<typeof resolvePeriod>) => {
  const { computeMetrics } = await import("../services/AnalyticsServices/AnalyticsService");
  const length = p.end.getTime() - p.start.getTime();
  const before = { ...p, range: "custom" as const, start: new Date(p.start.getTime() - length - 1), end: new Date(p.start.getTime() - 1) };
  const metrics = await computeMetrics(ids, before);
  const bundles = ids.map(id => ({ user: { id, name: "", poloIds: [] }, metrics: metrics.get(id) })) as any[];
  return { start: before.start.toISOString(), end: before.end.toISOString(), totals: await groupTotals(bundles, before), polos: (await byPolo(bundles, before)).map(x => ({ poloId: x.poloId, totals: x.totals })) };
};

// what the daily review of the AI found repeating goes into the same list, ordered by how urgent it is
const withCoaching = async (alerts: any[], users: Array<{ id: number; name: string }>): Promise<any[]> => {
  try {
    const { recentCoaching, coachingAlerts } = await import("../services/AnalyticsServices/ConsultantReview");
    const order: Record<string, number> = { high: 0, medium: 1, low: 2 };
    return [...alerts, ...coachingAlerts(await recentCoaching(users, await stepLabelOf()))].sort((a, b) => order[a.level] - order[b.level]);
  } catch (_) {
    return alerts;
  }
};

export const getAnalyticsConfig = async (_req: Request, res: Response): Promise<Response> => res.json(await getConfig());
export const putAnalyticsConfig = async (req: Request, res: Response): Promise<Response> => res.json(await saveConfig(req.body));

const csvCell = (v: any): string => {
  let s = v === null || v === undefined ? "" : String(v);
  // a cell that starts like a formula is text, never a formula
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return `"${s.replace(/"/g, '""')}"`;
};

export const exportTeam = async (req: Request, res: Response): Promise<void> => {
  if (!isManagerRole(roleOf(req.user))) throw new AppError("ERR_NO_PERMISSION", 403);
  const p = resolvePeriod(req.query);
  const bundles = await bundlesFor(await visibleConsultantIds(req.user), p, { goals: false });
  const keys = KPI_DEFINITIONS.map(k => k.key);
  const lines = [["Consultor", ...KPI_DEFINITIONS.map(k => k.label)].map(csvCell).join(";")];
  bundles.forEach(b => lines.push([b.user.name, ...keys.map(k => (b.metrics as any)[k])].map(csvCell).join(";")));
  res.setHeader("Content-Type", "text/csv; charset=utf-8");
  res.setHeader("Content-Disposition", `attachment; filename="gestao-comercial-${p.from}-${p.to}.csv"`);
  res.send(`﻿${lines.join("\r\n")}`);
};


// "Atendimento e processo": per consultant, conversations, messages, audios, grades, process followed and where the leads stopped
const stepLabelOf = async (): Promise<(key: string) => string> => {
  const { configOf } = await import("../services/CopilotServices/Settings");
  const { STEP_LABEL } = await import("../services/CommercialServices/Process");
  const config = await configOf();
  const labels = new Map(config.steps.map(s => [s.key, s.label]));
  return (key: string) => labels.get(key) || (STEP_LABEL as any)[key] || key;
};
export const processTeam = async (req: Request, res: Response): Promise<Response> => {
  if (!isManagerRole(roleOf(req.user))) throw new AppError("ERR_NO_PERMISSION", 403);
  const p = resolvePeriod(req.query);
  const ids = await visibleConsultantIds(req.user);
  const User = (await import("../models/User")).default;
  const users = ids.length ? (await User.findAll({ where: { id: ids }, attributes: ["id", "name"], order: [["name", "ASC"]] })).map(u => ({ id: u.id, name: u.name })) : [];
  const { processMetrics } = await import("../services/AnalyticsServices/ProcessMetrics");
  return res.json({ period: period(req), consultants: await processMetrics(users, p, await stepLabelOf()) });
};
export const processConsultant = async (req: Request, res: Response): Promise<Response> => {
  const target = Number(req.params.userId);
  if (!Number.isInteger(target) || !(await canSeeConsultant(req.user, target))) throw new AppError("ERR_NO_PERMISSION", 403);
  const { consultantLeads } = await import("../services/AnalyticsServices/ProcessMetrics");
  return res.json({ period: period(req), leads: await consultantLeads(target, resolvePeriod(req.query), await stepLabelOf()) });
};

// whose numbers a commercial view reads: the management, the consultants it may see (a polo or one person narrows it);
// anybody else, only their own, whatever the query says
const commercialUsers = async (req: Request): Promise<Array<{ id: number; name: string }>> => {
  const User = (await import("../models/User")).default;
  let ids: number[];
  if (isManagerRole(roleOf(req.user))) {
    ids = await visibleConsultantIds(req.user);
    const poloId = Number(req.query.poloId);
    if (Number.isInteger(poloId) && poloId > 0) {
      const PoloMember = (await import("../models/PoloMember")).default;
      const inPolo = new Set((await PoloMember.findAll({ where: { poloId }, attributes: ["userId"] })).map(m => m.userId));
      ids = ids.filter(id => inPolo.has(id));
    }
    const one = Number(req.query.userId);
    if (Number.isInteger(one) && one > 0) {
      if (!(await canSeeConsultant(req.user, one))) throw new AppError("ERR_NO_PERMISSION", 403);
      ids = [one];
    }
  } else ids = [Number(req.user.id)];
  return ids.length ? (await User.findAll({ where: { id: ids }, attributes: ["id", "name"], order: [["name", "ASC"]] })).map(u => ({ id: u.id, name: u.name })) : [];
};

// Behind one skipped step: who skipped it, with which lead and when. Management only (it shows the names of the leads), and only
// the consultants the requester may see, of the university of the screen.
export const processSkipped = async (req: Request, res: Response): Promise<Response> => {
  if (!isManagerRole(roleOf(req.user))) throw new AppError("ERR_NO_PERMISSION", 403);
  const step = String(req.query.step || "").slice(0, 80);
  const users = await commercialUsers(req);
  const { configOf } = await import("../services/CopilotServices/Settings");
  const { skippedDetail } = await import("../services/AnalyticsServices/SalesInsights");
  const steps = (await configOf()).steps.map((s: any) => ({ key: s.key, label: s.label, optional: !!s.optional }));
  const found = steps.find((s: any) => s.key === step);
  return res.json({ period: period(req), step, label: found ? found.label : step, rows: await skippedDetail(users, resolvePeriod(req.query), steps, step) });
};

// "Estatísticas → Comercial": where the leads stop, objections, sales by city and course, grades, audio and the process followed
export const commercial = async (req: Request, res: Response): Promise<Response> => {
  const p = resolvePeriod(req.query);
  const users = await commercialUsers(req);
  const key = `analytics-commercial:${req.user.id}:${p.from}:${p.to}:${users.map(u => u.id).join(",")}:${analyticsInstitutionId() || 0}`;
  return res.json(await remember(key, Number(process.env.DASHBOARD_CACHE_MS ?? 10000), async () => {
    const { configOf } = await import("../services/CopilotServices/Settings");
    const { salesInsights } = await import("../services/AnalyticsServices/SalesInsights");
    const steps = (await configOf()).steps.map((s: any) => ({ key: s.key, label: s.label, optional: !!s.optional }));
    return { period: period(req), ...(await salesInsights(users, p, steps)) };
  }));
};

// ---------------------------------------------------------------- training: what the daily review of the AI found repeating per consultant
const COACHING_TEXT_TTL = 24 * 60 * 60 * 1000;

export const coaching = async (req: Request, res: Response): Promise<Response> => {
  if (!isManagerRole(roleOf(req.user))) throw new AppError("ERR_NO_PERMISSION", 403);
  const p = resolvePeriod({ range: req.query.range || "custom", from: req.query.from, to: req.query.to });
  const users = await commercialUsers(req);
  const { coachingFor, COACHING_MIN_REVIEWS } = await import("../services/AnalyticsServices/ConsultantReview");
  const list = await coachingFor(users, p.start, p.end, await stepLabelOf());
  const { getSetting } = await import("../helpers/AppSettings");
  return res.json({
    period: period(req),
    minReviews: COACHING_MIN_REVIEWS,
    enabled: (await getSetting("consultant_review_enabled", "true")) !== "false",
    lastRun: (await getSetting("consultant_review_last", "")) || null,
    consultants: list
  });
};

// one short training suggestion per consultant, written by the AI from the codes found (no names, no conversation text leave here)
export const coachingText = async (req: Request, res: Response): Promise<Response> => {
  if (!isManagerRole(roleOf(req.user))) throw new AppError("ERR_NO_PERMISSION", 403);
  const p = resolvePeriod({ range: req.body?.range || "custom", from: req.body?.from, to: req.body?.to });
  const users = await commercialUsers(req);
  const { coachingFor } = await import("../services/AnalyticsServices/ConsultantReview");
  const list = (await coachingFor(users, p.start, p.end, await stepLabelOf())).filter(c => c.items.length);
  if (!list.length) return res.json({ tips: [] });
  const key = `coaching-text:${p.from}:${p.to}:${list.map(c => `${c.userId}-${c.items.map(i => `${i.kind}${i.key}${i.hits}`).join("")}`).join(",")}`;
  return res.json(await remember(key, COACHING_TEXT_TTL, async () => {
    const AiAgent = (await import("../models/AiAgent")).default;
    const { askOnce, resolveKey } = await import("../services/AiServices/RunAiAgent");
    const agent = await AiAgent.findOne({ where: { provider: "openai", active: true } as any, order: [["id", "ASC"]] });
    if (!agent) throw new AppError("ERR_AI_SUPERVISOR_UNAVAILABLE", 503);
    const apiKey = await resolveKey(agent);
    if (!apiKey) throw new AppError("ERR_AI_NO_API_KEY", 400);
    const input = list.map((c, i) => ({ i, reviewed: c.reviewed, problems: c.items.map(it => it.text) }));
    let parsed: any;
    try {
      const answer = await askOnce(agent, apiKey,
        "Você orienta a gestão comercial de uma faculdade. Para cada pessoa (identificada só por um número), escreva UMA sugestão de treinamento prática, em português, com no máximo 160 caracteres, baseada apenas nos problemas listados. Responda só com JSON válido no formato {\"tips\":[{\"i\":numero,\"text\":string}]}.",
        JSON.stringify(input), 400, { kind: "copilot" });
      parsed = JSON.parse(String(answer.text || "").replace(/^```(?:json)?\s*/i, "").replace(/```$/, "").trim());
    } catch (err) {
      const code = String((err as Error)?.message || "");
      if (/ERR_AI_TOKEN_CAP|ERR_AI_RATE_REQUIRED/.test(code)) throw new AppError("ERR_COPILOT_TOKEN_LIMIT", 429);
      throw new AppError("ERR_AI_BAD_ANSWER", 502);
    }
    const tips = (Array.isArray(parsed?.tips) ? parsed.tips : [])
      .filter((t: any) => Number.isInteger(t?.i) && list[t.i] && typeof t.text === "string" && t.text.trim())
      .map((t: any) => ({ userId: list[t.i].userId, text: String(t.text).trim().slice(0, 200) }));
    return { tips, generatedAt: new Date().toISOString() };
  }));
};

// "Como você atende": the evaluation the reading of the conversations copied from the consultant's phone wrote (notes, grade, proposal,
// follow-up, transfers, what to improve, why it did not convert). A consultant only ever reads their own (userId is ignored); the
// management reads the consultants it may see (the coordination, those of its polos), or one of them. The last 90 days by default.
export const READING_COACHING_DAYS = 90;
export const readingCoaching = async (req: Request, res: Response): Promise<Response> => {
  const { todayInAppTz, dayBounds, shiftDays, getAppTz } = await import("../helpers/AppTime");
  const today = todayInAppTz();
  const day = (v: any) => (/^\d{4}-\d{2}-\d{2}$/.test(String(v || "")) ? String(v) : "");
  const to = day(req.query.to) || today;
  const from = day(req.query.from) || shiftDays(dayBounds(to).start, -(READING_COACHING_DAYS - 1)).toLocaleDateString("en-CA", { timeZone: getAppTz() });
  const p = resolvePeriod({ range: "custom", from, to });
  const manager = isManagerRole(roleOf(req.user));
  const users = await commercialUsers(req);
  const { readingCoaching: summarize } = await import("../services/ReadingServices/Coaching");
  const out = await summarize(users, p.start, p.end);
  return res.json({
    period: { from: p.from, to: p.to },
    scope: manager ? "team" : "mine",
    consultants: out.consultants,
    team: manager ? out.team : null
  });
};

// an administrator reads the conversations of a day now (the same reading the night does), e.g. to see the result right after turning it on
export const coachingRun = async (req: Request, res: Response): Promise<Response> => {
  const { todayInAppTz } = await import("../helpers/AppTime");
  const day = /^\d{4}-\d{2}-\d{2}$/.test(String(req.body?.day || "")) ? String(req.body.day) : todayInAppTz();
  const { runConsultantReview } = await import("../workers/ConsultantReview");
  return res.json({ day, ...(await runConsultantReview(day)) });
};

// "Estatísticas → Tutoria": the management sees every tutor; a tutor or the academic team sees only their own students
export const tutoria = async (req: Request, res: Response): Promise<Response> => {
  const role = roleOf(req.user);
  const manager = isManagerRole(role);
  if (!manager && !["tutor", "academico"].includes(role)) throw new AppError("ERR_NO_PERMISSION", 403);
  const p = resolvePeriod(req.query);
  // Coordination sees tutoring aggregates only for polos explicitly assigned to that coordinator.
  // Administrators retain the group-wide view defined by the current management policy.
  let poloIds: number[] | null = null;
  if (role === "coordenacao") {
    const PoloMember = (await import("../models/PoloMember")).default;
    poloIds = (await PoloMember.findAll({ where: { userId: Number(req.user.id), role: "coordenacao" }, attributes: ["poloId"] })).map(m => Number(m.poloId));
  }
  const { tutoriaInsights } = await import("../services/AnalyticsServices/TutoriaInsights");
  const insights = await tutoriaInsights(manager ? null : [Number(req.user.id)], p.start, p.end, poloIds);
  let panel: any = null;
  if (manager) {
    const { tutorPanel } = await import("../services/TutoriaServices/Students");
    panel = await tutorPanel(p.start, p.end, poloIds);
  }
  return res.json({ period: period(req), scope: role === "coordenacao" ? "authorized-polos" : manager ? "all" : "mine", ...insights, panel });
};

// ---------------------------------------------------------------- insights and who is online (Painel do CRM and Estatísticas)
// short sentences from real data, each with where to act: the management reads its team, a consultant reads their own leads
export const insights = async (req: Request, res: Response): Promise<Response> => {
  const { insightsFor } = await import("../services/AnalyticsServices/Insights");
  const key = `analytics-insights:${req.user.id}:${analyticsInstitutionId() || 0}`;
  return res.json({ items: await remember(key, Number(process.env.DASHBOARD_CACHE_MS ?? 10000), () => insightsFor(req.user)) });
};

// who is using the system now (a request in the last 5 minutes) and the last access of each person; management only
export const online = async (req: Request, res: Response): Promise<Response> => {
  if (!isManagerRole(roleOf(req.user))) throw new AppError("ERR_NO_PERMISSION", 403);
  const { teamOnline } = await import("../services/AnalyticsServices/Insights");
  return res.json({ users: await teamOnline(req.user) });
};

// "Meu desempenho": everything about the person who asks, and only them (nothing in the query chooses whose numbers are read):
// production and goals (the same bundle as /analytics/me), the leads now, what to do (insights of their own leads and conversations),
// the commercial results against the period before, the training the daily review found for them and tips against the team average
export const meOverview = async (req: Request, res: Response): Promise<Response> => {
  const id = Number(req.user.id);
  const p = resolvePeriod(req.query);
  const { computeMetrics } = await import("../services/AnalyticsServices/AnalyticsService");
  const { myLeads, teamAverages, gradesSentBy, tipsFor } = await import("../services/AnalyticsServices/Performance");
  const { insightsFor } = await import("../services/AnalyticsServices/Insights");
  const { focusFor } = await import("../services/AnalyticsServices/Focus");
  const length = p.end.getTime() - p.start.getTime();
  const before = { ...p, start: new Date(p.start.getTime() - length), end: new Date(p.start.getTime() - 1) };
  const [[bundle], config, leads, insights, focus, team, grades, previous] = await Promise.all([
    bundlesFor([id], p), getConfig(), myLeads(id), insightsFor(req.user, new Date(), { selfOnly: true }), focusFor(id, analyticsInstitutionScope()),
    teamAverages(p, id), gradesSentBy(id, p), computeMetrics([id], before as any)
  ]);
  const { coachingFor } = await import("../services/AnalyticsServices/ConsultantReview");
  const [coaching] = await coachingFor([{ id, name: "" }], p.start, p.end, await stepLabelOf()).catch(() => [] as any[]);
  // what of the sales process the person's conversations skipped in the period, from the facts of each conversation (no AI)
  const { configOf } = await import("../services/CopilotServices/Settings");
  const { summarizeProcess } = await import("../services/AnalyticsServices/ProcessSummary");
  const { rows: query } = await import("../services/AnalyticsServices/AnalyticsService");
  const snaps = await query(`SELECT doneKeys FROM CopilotSnapshots WHERE userId = :id AND updatedAt BETWEEN :from AND :to LIMIT 5000`, { id, from: p.start, to: p.end }).catch(() => [] as any[]);
  const processSummary = summarizeProcess(snaps, (await configOf()).steps);
  return res.json({
    period: period(req),
    ...bundle,
    targets: { dailyMessages: config.dailyMessagesTarget, dailyAttendances: config.dailyAttendancesTarget },
    focus,
    leads,
    insights,
    results: { now: { ...bundle.metrics, gradesSent: grades }, before: previous.get(id) || null },
    team,
    tips: tipsFor({ metrics: bundle.metrics, grades }, team),
    coaching: coaching ? { reviewed: coaching.reviewed, items: coaching.items || [], strengths: coaching.strengths || [] } : null,
    process: processSummary,
    // the same detail the management opens (funnel against the average of the consultants, how the person works, what to train)
    detail: await consultantDetail(id, await (await import("../services/AnalyticsServices/Performance")).allConsultantIds(), p)
  });
};

// "Dispensar até amanhã": the priority (by its key) leaves this person's list until the day changes. Only the person's own preferences change.
export const dismissInsight = async (req: Request, res: Response): Promise<Response> => {
  const key = String(req.body?.key || "").trim();
  if (!/^[a-z0-9_:-]{1,60}$/i.test(key)) throw new AppError("ERR_INVALID_PARAMETER", 400);
  const { default: User } = await import("../models/User");
  const { todayInAppTz } = await import("../helpers/AppTime");
  const user = await User.findByPk(Number(req.user.id), { attributes: ["id", "preferences"] });
  if (!user) throw new AppError("ERR_NO_USER_FOUND", 404);
  let prefs: Record<string, any> = {};
  try { prefs = user.preferences ? JSON.parse(user.preferences) || {} : {}; } catch (e) { prefs = {}; }
  const today = todayInAppTz();
  // only today's dismissals are kept (yesterday's are gone by themselves)
  const kept = Object.fromEntries(Object.entries(prefs.dismissedInsights || {}).filter(([, day]) => day === today));
  kept[key] = today;
  prefs.dismissedInsights = req.body?.undo === true ? Object.fromEntries(Object.entries(kept).filter(([k]) => k !== key)) : kept;
  user.set({ preferences: JSON.stringify(prefs) } as any);
  await user.save();
  return res.json({ key, dismissed: req.body?.undo !== true });
};

// ---------------------------------------------------------------- Win-Loss by column of the funnel (Estatísticas > Funil)
const winLossScope = async (req: Request) => {
  if (!isManagerRole(roleOf(req.user))) throw new AppError("ERR_NO_PERMISSION", 403);
  const users = await commercialUsers(req);
  // the leads nobody took yet are the administration's, and only with no filter of consultant or polo
  const unowned = roleOf(req.user) === "admin" && !Number(req.query.userId) && !Number(req.query.poloId);
  return { ids: users.map(u => u.id), unowned };
};

export const winLoss = async (req: Request, res: Response): Promise<Response> => {
  const scope = await winLossScope(req);
  const p = resolvePeriod(req.query);
  const pipelineId = Number(req.query.pipelineId) || null;
  const key = `analytics-winloss:${req.user.id}:${p.from}:${p.to}:${pipelineId || 0}:${scope.ids.join(",")}:${scope.unowned ? 1 : 0}:${analyticsInstitutionId() || 0}`;
  return res.json(await remember(key, Number(process.env.DASHBOARD_CACHE_MS ?? 10000), async () => {
    const { winLoss: build } = await import("../services/AnalyticsServices/WinLoss");
    return { period: period(req), ...(await build(scope, p, pipelineId)) };
  }));
};

export const winLossLeads = async (req: Request, res: Response): Promise<Response> => {
  const scope = await winLossScope(req);
  const kind = String(req.query.kind || "");
  if (!["now", "entered", "advanced", "lost"].includes(kind)) throw new AppError("ERR_INVALID_PARAMETER");
  const stageId = Number(req.query.stageId);
  if (!Number.isInteger(stageId) || stageId <= 0) throw new AppError("ERR_INVALID_PARAMETER");
  const { winLossLeads: list } = await import("../services/AnalyticsServices/WinLoss");
  const rows = await list(scope, resolvePeriod(req.query), stageId, kind as any);
  return res.json(rows.map((r: any) => ({ id: Number(r.id), name: r.name, owner: r.owner || null, stage: r.stage || null, at: r.at || null })));
};
