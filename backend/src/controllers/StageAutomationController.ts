import { Request, Response } from "express";
import { Op } from "sequelize";

import AppError from "../errors/AppError";
import LeadStage from "../models/LeadStage";
import StageAutomation from "../models/StageAutomation";
import StageAutomationRun from "../models/StageAutomationRun";
import { stagesOf } from "../services/CrmServices/Pipelines";
import { applyToExisting, cleanAutomation, previewApply } from "../services/CrmServices/StageAutomations";

// CRM > Automatizar: the triggers of each column of a funnel, in a grid (columns = stages, rows = triggers). Management only.

const MAX_PER_STAGE = 20;

const view = (a: StageAutomation) => ({
  id: a.id, stageId: a.stageId, when: a.when, delayMinutes: a.delayMinutes, conditions: a.conditions || {}, action: a.action, params: a.params || {},
  active: a.active, position: a.position, runCount: a.runCount, lastRunAt: a.lastRunAt
});

const load = async (id: any): Promise<StageAutomation> => {
  const a = await StageAutomation.findByPk(Number(id));
  if (!a) throw new AppError("ERR_AUTOMATION_NOT_FOUND", 404);
  return a;
};

// the columns of the funnel (?pipelineId=, none = the default one) with their triggers and the runs still waiting
export const index = async (req: Request, res: Response): Promise<Response> => {
  const stages = await LeadStage.findAll({ where: await stagesOf(Number(req.query.pipelineId) || null), order: [["position", "ASC"]], attributes: ["id", "name", "color", "type", "position", "guide", "pipelineId"] });
  const ids = stages.map(s => s.id);
  const list = ids.length ? await StageAutomation.findAll({ where: { stageId: { [Op.in]: ids } }, order: [["position", "ASC"], ["id", "ASC"]] }) : [];
  const waiting = list.length
    ? ((await StageAutomationRun.count({ where: { automationId: { [Op.in]: list.map(a => a.id) }, status: "pending" }, group: ["automationId"] })) as any[])
    : [];
  const waitingOf = (id: number) => Number((waiting.find(w => Number(w.automationId) === id) || {}).count || 0);
  return res.json({ stages, automations: list.map(a => ({ ...view(a), waiting: waitingOf(a.id) })) });
};

export const store = async (req: Request, res: Response): Promise<Response> => {
  const stage = await LeadStage.findByPk(Number(req.body?.stageId));
  if (!stage) throw new AppError("ERR_STAGE_NOT_FOUND", 404);
  const count = await StageAutomation.count({ where: { stageId: stage.id } });
  if (count >= MAX_PER_STAGE) throw new AppError("ERR_AUTOMATION_TOO_MANY");
  const data = await cleanAutomation(req.body, stage);
  const a = await StageAutomation.create({ ...data, stageId: stage.id, position: count, active: req.body?.active !== false, createdBy: Number(req.user.id) } as any);
  return res.status(201).json(view(a));
};

export const update = async (req: Request, res: Response): Promise<Response> => {
  const a = await load(req.params.id);
  const b = req.body || {};
  // only switching on or off (the switch on the card)
  if (Object.keys(b).length === 1 && b.active !== undefined) {
    await a.update({ active: !!b.active });
  } else {
    const stage = await LeadStage.findByPk(a.stageId);
    if (!stage) throw new AppError("ERR_STAGE_NOT_FOUND", 404);
    const data = await cleanAutomation({ ...view(a), ...b }, stage);
    await a.update({ ...data, ...(b.active !== undefined ? { active: !!b.active } : {}) });
  }
  // switched off: the runs still waiting do not happen
  if (!a.active) await StageAutomationRun.update({ status: "skipped", note: "automação desligada" }, { where: { automationId: a.id, status: "pending" } });
  return res.json(view(a));
};

export const remove = async (req: Request, res: Response): Promise<Response> => {
  const a = await load(req.params.id);
  await a.destroy();
  return res.json({ ok: true });
};

// "Aplicar também aos leads que já estão nesta etapa": without confirm it only counts; with confirm the runs are planned for now
export const apply = async (req: Request, res: Response): Promise<Response> => {
  const a = await load(req.params.id);
  if (!a.active) throw new AppError("ERR_AUTOMATION_OFF");
  if (req.body?.confirm !== true) return res.json(await previewApply(a));
  return res.json({ planned: await applyToExisting(a) });
};

// the last runs of a trigger (what it did and why it skipped)
export const runs = async (req: Request, res: Response): Promise<Response> => {
  const a = await load(req.params.id);
  const list = await StageAutomationRun.findAll({ where: { automationId: a.id }, order: [["updatedAt", "DESC"]], limit: 30, attributes: ["id", "leadId", "status", "note", "dueAt", "updatedAt"] });
  return res.json(list);
};
