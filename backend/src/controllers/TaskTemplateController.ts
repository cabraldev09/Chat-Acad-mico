import { Request, Response } from "express";

import AppError from "../errors/AppError";
import TaskTemplate from "../models/TaskTemplate";
import { ROLES } from "../helpers/Roles";
import { poloIdsOf, poloTeamIds, reqRole } from "../middleware/scope";
import { cleanTaskNote, cleanTaskPriority } from "../services/CrmServices/TaskRules";

// The daily routine of the team (Configurações > Rotina e tarefas padrão): what each person must do every day. Only the management
// (isManager on the routes); the coordination writes routines only for the people and polos of its own polos. The tasks come out once a
// day (workers/DailyRoutine).

const TASK_TYPES = ["ligar", "whatsapp", "email", "visita", "proposta", "documentos", "matricula", "outro"];
const ids = (v: any): number[] => [...new Set((Array.isArray(v) ? v : []).map(Number).filter(n => Number.isInteger(n) && n > 0))].slice(0, 200) as number[];

type Clean = Pick<TaskTemplate, "title" | "note" | "type" | "priority" | "dueTime" | "roles" | "userIds" | "poloIds" | "active" | "position">;

export const cleanTemplate = (b: any): Clean => {
  const title = String(b?.title || "").trim().slice(0, 160);
  if (!title) throw new AppError("ERR_TASK_TEMPLATE_TITLE");
  const dueTime = b?.dueTime === undefined || b?.dueTime === "" ? "09:00" : String(b.dueTime);
  const m = dueTime.match(/^(\d{2}):(\d{2})$/);
  if (!m || Number(m[1]) > 23 || Number(m[2]) > 59) throw new AppError("ERR_TASK_TEMPLATE_TIME");
  const roles = [...new Set((Array.isArray(b?.roles) ? b.roles : []).map(String).filter((r: string) => (ROLES as readonly string[]).includes(r)))] as string[];
  const userIds = ids(b?.userIds);
  const poloIds = ids(b?.poloIds);
  if (!roles.length && !userIds.length && !poloIds.length) throw new AppError("ERR_TASK_TEMPLATE_TARGET");
  return {
    title,
    note: cleanTaskNote(b?.note ?? null) ?? null,
    type: TASK_TYPES.includes(b?.type) ? b.type : "outro",
    priority: cleanTaskPriority(b?.priority, "normal") as string,
    dueTime,
    roles,
    userIds,
    poloIds,
    active: b?.active !== false,
    position: Math.max(0, Math.min(9999, Math.round(Number(b?.position) || 0)))
  };
};

// the coordination: only its polos and the people of its polos; a role is always narrowed to polos (never the whole company)
export const assertTemplateScope = async (req: Request, t: Pick<TaskTemplate, "roles" | "userIds" | "poloIds">): Promise<void> => {
  if (reqRole(req) !== "coordenacao") return;
  const mine = new Set(await poloIdsOf(Number(req.user.id)));
  const team = new Set(await poloTeamIds(req));
  const polos = (t.poloIds || []).map(Number);
  const ok = polos.every(p => mine.has(p)) && (t.userIds || []).map(Number).every(u => team.has(u)) && (!(t.roles || []).length || polos.length > 0);
  if (!ok) throw new AppError("ERR_NO_PERMISSION", 403);
};

const load = async (req: Request): Promise<TaskTemplate> => {
  const t = await TaskTemplate.findByPk(req.params.id);
  if (!t) throw new AppError("ERR_NOT_FOUND", 404);
  await assertTemplateScope(req, t);
  return t;
};

export const index = async (req: Request, res: Response): Promise<Response> => {
  const all = await TaskTemplate.findAll({ order: [["position", "ASC"], ["id", "ASC"]], limit: 200 });
  const out: TaskTemplate[] = [];
  for (const t of all) {
    // eslint-disable-next-line no-await-in-loop
    if (await assertTemplateScope(req, t).then(() => true, () => false)) out.push(t);
  }
  return res.json(out);
};

export const store = async (req: Request, res: Response): Promise<Response> => {
  const data = cleanTemplate(req.body);
  await assertTemplateScope(req, data);
  return res.status(201).json(await TaskTemplate.create(data as any));
};

export const update = async (req: Request, res: Response): Promise<Response> => {
  const t = await load(req);
  const data = cleanTemplate({ ...t.toJSON(), ...req.body });
  await assertTemplateScope(req, data);
  t.set(data as any);
  await t.save();
  return res.json(t);
};

export const remove = async (req: Request, res: Response): Promise<Response> => {
  const t = await load(req);
  await t.destroy();
  return res.json({ message: "deleted" });
};
