import { Request, Response } from "express";
import { Op, QueryTypes } from "sequelize";

import AppError from "../errors/AppError";
import sequelize from "../database";
import Pipeline from "../models/Pipeline";
import LeadStage from "../models/LeadStage";
import Lead from "../models/Lead";
import { getIO } from "../libs/socket";
import { allPipelines, forgetPipelines, leadsOf, stagesOf } from "../services/CrmServices/Pipelines";
import { STAGE_SPECS, StageKey } from "../services/CommercialServices/Pipeline";
import { cleanCard, cleanQueues } from "../services/CrmServices/Stale";
import { getSetting, setSetting } from "../helpers/AppSettings";

// The funnels of the CRM (CRM > Configurações > Funis). Everyone reads them (the board picks one); only the management changes them.
// The default funnel holds everything that existed before; it can be renamed, never removed or turned off.

const MAX = 12;
// the columns a new funnel starts with (named as the agent's funnel knows them, so the AI moves leads in it from the start)
const STARTER: StageKey[] = ["new_lead", "in_service", "proposal", "enrollment_in_progress", "enrolled", "no_interest"];

const cleanLevels = (raw: any): string[] =>
  [...new Set((Array.isArray(raw) ? raw : []).map((x: any) => String(x).trim().slice(0, 60)).filter(Boolean))].slice(0, 20) as string[];

const emit = (action: string) => {
  forgetPipelines();
  try { getIO().emit("pipeline", { action }); } catch (e) { /* no socket in scripts */ }
};

export const index = async (_req: Request, res: Response): Promise<Response> => {
  const list = await Pipeline.findAll({ order: [["position", "ASC"], ["id", "ASC"]] });
  const counts = (await sequelize.query(`SELECT "pipelineId" AS id, COUNT(*)::int AS n FROM "Leads" WHERE "isHistorical" = false GROUP BY "pipelineId"`, { type: QueryTypes.SELECT })) as any[];
  const def = list.find(p => p.isDefault) || list[0];
  const leads = (id: number) => counts.filter(c => Number(c.id) === id || (def && id === def.id && c.id === null)).reduce((a, c) => a + Number(c.n), 0);
  return res.json(list.map(p => ({ ...p.toJSON(), leads: leads(p.id) })));
};

export const store = async (req: Request, res: Response): Promise<Response> => {
  const name = String(req.body?.name || "").trim().slice(0, 60);
  if (!name) throw new AppError("ERR_FIELD_REQUIRED_name");
  if ((await Pipeline.count()) >= MAX) throw new AppError("ERR_PIPELINE_TOO_MANY");
  if (await Pipeline.findOne({ where: { name } })) throw new AppError("ERR_PIPELINE_EXISTS");
  const pipeline = await sequelize.transaction(async transaction => {
    const p = await Pipeline.create({ name, courseLevels: cleanLevels(req.body?.courseLevels), position: await Pipeline.count({ transaction }), active: true, isDefault: false } as any, { transaction });
    for (const [i, key] of STARTER.entries()) {
      const spec = STAGE_SPECS[key];
      // eslint-disable-next-line no-await-in-loop
      await LeadStage.create({ name: spec.name, color: spec.color, type: spec.type, position: i + 1, pipelineId: p.id } as any, { transaction });
    }
    return p;
  });
  emit("create");
  return res.status(201).json(pipeline);
};

export const update = async (req: Request, res: Response): Promise<Response> => {
  const p = await Pipeline.findByPk(req.params.id);
  if (!p) throw new AppError("ERR_PIPELINE_NOT_FOUND", 404);
  const b = req.body || {};
  const patch: any = {};
  if (b.name !== undefined) {
    patch.name = String(b.name || "").trim().slice(0, 60);
    if (!patch.name) throw new AppError("ERR_FIELD_REQUIRED_name");
    if (await Pipeline.findOne({ where: { name: patch.name, id: { [Op.ne]: p.id } } })) throw new AppError("ERR_PIPELINE_EXISTS");
  }
  if (b.courseLevels !== undefined) patch.courseLevels = cleanLevels(b.courseLevels);
  if (b.position !== undefined && Number.isInteger(Number(b.position))) patch.position = Number(b.position);
  // what the cards of this funnel show (null = the card of before)
  if (b.card !== undefined) patch.card = cleanCard(b.card);
  if (b.active !== undefined) {
    if (p.isDefault && !b.active) throw new AppError("ERR_PIPELINE_DEFAULT");
    patch.active = !!b.active;
  }
  await p.update(patch);
  emit("update");
  return res.json(p);
};

// only a funnel with no leads; its columns go with it
export const remove = async (req: Request, res: Response): Promise<Response> => {
  const p = await Pipeline.findByPk(req.params.id);
  if (!p) throw new AppError("ERR_PIPELINE_NOT_FOUND", 404);
  if (p.isDefault) throw new AppError("ERR_PIPELINE_DEFAULT");
  if (await Lead.count({ where: await leadsOf(p.id) })) throw new AppError("ERR_PIPELINE_HAS_LEADS");
  await sequelize.transaction(async transaction => {
    await LeadStage.destroy({ where: await stagesOf(p.id), transaction });
    await p.destroy({ transaction });
  });
  emit("delete");
  return res.json({ ok: true });
};

// ------------------------------------------------------------------ the queues of the team ("Filas" shared by the management)
// Everyone reads them and uses them on the board; each person still sees only the leads they may see. Only the management changes them.
const TEAM_VIEWS = "crm_team_views";

const readViews = async () => {
  try { return cleanQueues(JSON.parse((await getSetting(TEAM_VIEWS, "[]")) || "[]"), 15); } catch (e) { return []; }
};

export const views = async (_req: Request, res: Response): Promise<Response> => res.json(await readViews());

export const saveViews = async (req: Request, res: Response): Promise<Response> => {
  const list = cleanQueues(req.body?.views, 15);
  await setSetting(TEAM_VIEWS, JSON.stringify(list));
  try { getIO().emit("crmViews", { action: "update" }); } catch (e) { /* no socket in scripts */ }
  return res.json(list);
};

export { allPipelines };
