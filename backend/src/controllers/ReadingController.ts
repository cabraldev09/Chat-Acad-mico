import { Request, Response } from "express";
import { Op } from "sequelize";

import AppError from "../errors/AppError";
import { dayBounds } from "../helpers/AppTime";
import Lead from "../models/Lead";
import LeadStage from "../models/LeadStage";
import { crmPolosOf } from "../middleware/scope";
import { readingSettings, readingsSummary, saveReadingSettings } from "../services/ReadingServices/Queue";
import { outcomeSummary } from "../services/ReadingServices/Outcome";
import { assertEnrollRole } from "../middleware/scope";

// who reads the conversations (the system's AI or OpenBot through the API) and how much each one did
export const settings = async (_req: Request, res: Response): Promise<Response> =>
  res.json({ ...(await readingSettings()), summary: await readingsSummary() });

export const saveSettings = async (req: Request, res: Response): Promise<Response> => {
  const { enabled, provider, waitHours, maxPerDay } = req.body || {};
  if (provider !== undefined && !["sistema", "openbot"].includes(provider)) throw new AppError("ERR_INVALID_PARAMETER", 400);
  if (enabled !== undefined && typeof enabled !== "boolean") throw new AppError("ERR_INVALID_PARAMETER", 400);
  return res.json({ ...(await saveReadingSettings({ enabled, provider, waitHours, maxPerDay })), summary: await readingsSummary() });
};

// "Por que vendemos e por que perdemos" of a period: the codes of the readings of the leads the person may see (the coordination: its polos)
export const outcomes = async (req: Request, res: Response): Promise<Response> => {
  const isDay = (v: any) => /^\d{4}-\d{2}-\d{2}$/.test(String(v || ""));
  const today = req.query.range === "today" ? dayBounds() : null;
  const to = today ? today.end : isDay(req.query.to) ? dayBounds(String(req.query.to)).end : new Date();
  const from = today ? today.start : isDay(req.query.from) ? dayBounds(String(req.query.from)).start : new Date(to.getTime() - 30 * 864e5);
  const polos = await crmPolosOf(req);
  const leadIds = polos ? (await Lead.findAll({ where: { poloId: { [Op.in]: polos.length ? polos : [0] } } as any, attributes: ["id"] })).map(l => l.id) : null;
  return res.json(await outcomeSummary(from, to, leadIds));
};

// "Ler agora": the conversations waiting are put in the queue and the system's AI reads what it should (the same round of the worker)
export const runNow = async (_req: Request, res: Response): Promise<Response> => {
  if (!(await readingSettings()).enabled) throw new AppError("ERR_READINGS_DISABLED", 409);
  const { enqueueImported } = await import("../services/ReadingServices/ImportedLeads");
  const { enqueueOutcomes } = await import("../services/ReadingServices/Outcome");
  const { runLocalReadings } = await import("../services/ReadingServices/Queue");
  const imported = await enqueueImported();
  const outcomes = await enqueueOutcomes();
  const run = await runLocalReadings();
  return res.json({ queued: { imported, outcomes }, ...run, summary: await readingsSummary() });
};

// "Não é matrícula" (Tarefas): the enrollment the reading of a conversation suggested did not happen. The lead goes back to the funnel
// (follow-up, else the first open column), what the reading left on it is undone and the task to confirm closes with it.
const CONFIRM_STAGE = "Matrícula a confirmar";
export const notEnrollment = async (req: Request, res: Response): Promise<Response> => {
  const lead = await Lead.findByPk(Number(req.params.id));
  if (!lead) throw new AppError("ERR_LEAD_NOT_FOUND", 404);
  const { addActivity, changeStage } = await import("../services/CrmServices/LeadCore");
  const me = Number(req.user.id);
  const stage = await LeadStage.findByPk(lead.stageId);
  // N-1c: this also takes the lead out of "Matriculado" (back to the funnel: it zeroes the win and cancels the bonus of the affiliate): for who
  // enrolls only (administration, coordination, consultant); the tutor, the academic and the relationship roles get 403 before anything changes
  if (lead.enrolledAt || stage?.type === "won") assertEnrollRole(req);
  if (!stage || stage.type !== "open" || stage.name === CONFIRM_STAGE) {
    const { resolveStage } = await import("../services/CommercialServices/Pipeline");
    const target = (await resolveStage("follow_up", lead.pipelineId)) || (await resolveStage("in_service", lead.pipelineId));
    const { openStagesOf } = await import("../services/CrmServices/Pipelines");
    const first = target ? await LeadStage.findByPk(target) : (await openStagesOf(lead.pipelineId))[0];
    if (first) await changeStage(lead.id, first.id, me);
  }
  const { undoReadingTraces } = await import("../services/ReadingServices/ImportedLeads");
  await undoReadingTraces(lead);
  await addActivity(lead.id, me, "system", "A matrícula que a leitura da conversa sugeriu não se confirmou: o lead voltou ao funil.");
  return res.json({ ok: true });
};
