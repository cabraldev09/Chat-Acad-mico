import { Request, Response } from "express";
import AppError from "../errors/AppError";
import LeadFieldDef from "../models/LeadFieldDef";
import CrmListItem from "../models/CrmListItem";
import LeadStage from "../models/LeadStage";
import { FIELD_TYPES, LISTS, codeOf, listValues } from "../services/CrmServices/CustomFields";

// The fields of the lead and the lists (reasons of loss, sources) the management edits: CRM > Configurações > Campos e listas.
// Everyone reads them (the screens draw the fields); only the management changes them.

const MAX_FIELDS = 60;
const MAX_OPTIONS = 50;

const cleanOptions = (raw: any): string[] =>
  [...new Set((Array.isArray(raw) ? raw : String(raw || "").split("\n")).map((x: any) => String(x).trim().slice(0, 80)).filter(Boolean))].slice(0, MAX_OPTIONS) as string[];

const cleanStages = async (raw: any): Promise<number[]> => {
  const ids = [...new Set((Array.isArray(raw) ? raw : []).map(Number).filter((n: number) => Number.isInteger(n) && n > 0))] as number[];
  if (!ids.length) return [];
  const found = await LeadStage.findAll({ where: { id: ids }, attributes: ["id"] });
  return found.map(s => s.id);
};

export const index = async (_req: Request, res: Response): Promise<Response> =>
  res.json(await LeadFieldDef.findAll({ order: [["position", "ASC"], ["id", "ASC"]] }));

export const store = async (req: Request, res: Response): Promise<Response> => {
  const b = req.body || {};
  const name = String(b.name || "").trim().slice(0, 80);
  if (!name) throw new AppError("ERR_FIELD_REQUIRED_name");
  const type = String(b.type || "text");
  if (!(FIELD_TYPES as readonly string[]).includes(type)) throw new AppError("ERR_LEAD_FIELD_TYPE");
  if ((await LeadFieldDef.count()) >= MAX_FIELDS) throw new AppError("ERR_LEAD_FIELD_TOO_MANY");
  const options = cleanOptions(b.options);
  if ((type === "select" || type === "multi") && options.length < 2) throw new AppError("ERR_LEAD_FIELD_OPTIONS");
  const base = codeOf(b.code || name) || "campo";
  let code = base;
  for (let i = 2; await LeadFieldDef.findOne({ where: { code } }); i += 1) code = `${base.slice(0, 36)}_${i}`;
  const position = Number.isInteger(Number(b.position)) ? Number(b.position) : await LeadFieldDef.count();
  const def = await LeadFieldDef.create({
    code, name, type, options, position,
    group: String(b.group || "").trim().slice(0, 60) || null,
    requiredStageIds: await cleanStages(b.requiredStageIds),
    active: b.active !== false
  } as any);
  return res.status(201).json(def);
};

// the code and the type never change (the leads already hold values in that shape): the name, the options, the order, the group,
// the stages that require it and whether it shows
export const update = async (req: Request, res: Response): Promise<Response> => {
  const def = await LeadFieldDef.findByPk(req.params.id);
  if (!def) throw new AppError("ERR_NOT_FOUND", 404);
  const b = req.body || {};
  const patch: any = {};
  if (b.name !== undefined) {
    patch.name = String(b.name || "").trim().slice(0, 80);
    if (!patch.name) throw new AppError("ERR_FIELD_REQUIRED_name");
  }
  if (b.options !== undefined) {
    patch.options = cleanOptions(b.options);
    if ((def.type === "select" || def.type === "multi") && patch.options.length < 2) throw new AppError("ERR_LEAD_FIELD_OPTIONS");
  }
  if (b.group !== undefined) patch.group = String(b.group || "").trim().slice(0, 60) || null;
  if (b.position !== undefined && Number.isInteger(Number(b.position))) patch.position = Number(b.position);
  if (b.requiredStageIds !== undefined) patch.requiredStageIds = await cleanStages(b.requiredStageIds);
  if (b.active !== undefined) patch.active = !!b.active;
  await def.update(patch);
  return res.json(def);
};

// removing a field hides it everywhere; the values already in the leads stay (they come back if the field is made again with the same code)
export const remove = async (req: Request, res: Response): Promise<Response> => {
  const def = await LeadFieldDef.findByPk(req.params.id);
  if (!def) throw new AppError("ERR_NOT_FOUND", 404);
  await def.destroy();
  return res.json({ ok: true });
};

// ------------------------------------------------------------------ lists
const listOf = (raw: string): string => {
  if (!(LISTS as readonly string[]).includes(raw)) throw new AppError("ERR_INVALID_PARAMETER");
  return raw;
};

export const lists = async (_req: Request, res: Response): Promise<Response> => {
  const items = await CrmListItem.findAll({ order: [["list", "ASC"], ["position", "ASC"], ["id", "ASC"]] });
  const out: Record<string, any[]> = {};
  LISTS.forEach(l => { out[l] = items.filter(i => i.list === l); });
  return res.json(out);
};

export const addItem = async (req: Request, res: Response): Promise<Response> => {
  const list = listOf(req.params.list);
  const value = String(req.body?.value || "").trim().replace(/\s+/g, " ").slice(0, 80);
  if (!value) throw new AppError("ERR_FIELD_REQUIRED_value");
  const all = await listValues(list as any, true);
  if (all.some(v => v.toLowerCase() === value.toLowerCase())) throw new AppError("ERR_LIST_ITEM_EXISTS");
  if (all.length >= 60) throw new AppError("ERR_LIST_TOO_MANY");
  const item = await CrmListItem.create({ list, value, position: all.length, active: true, system: false, requireNote: list === "lostReasons" && req.body?.requireNote === true } as any);
  return res.status(201).json(item);
};

// show or hide, and the order; the text never changes (the leads record it)
export const updateItem = async (req: Request, res: Response): Promise<Response> => {
  const item = await CrmListItem.findByPk(req.params.id);
  if (!item) throw new AppError("ERR_NOT_FOUND", 404);
  const patch: any = {};
  if (req.body?.active !== undefined) patch.active = !!req.body.active;
  if (req.body?.position !== undefined && Number.isInteger(Number(req.body.position))) patch.position = Number(req.body.position);
  // a reason of loss may ask for a written note when it is chosen
  if (req.body?.requireNote !== undefined) {
    if (item.list !== "lostReasons") throw new AppError("ERR_INVALID_PARAMETER");
    patch.requireNote = !!req.body.requireNote;
  }
  if (patch.active === false) {
    const others = await CrmListItem.count({ where: { list: item.list, active: true } });
    if (others <= 1) throw new AppError("ERR_LIST_LAST_ITEM");
  }
  await item.update(patch);
  return res.json(item);
};

// only an item the management added; the system's ones are hidden instead
export const removeItem = async (req: Request, res: Response): Promise<Response> => {
  const item = await CrmListItem.findByPk(req.params.id);
  if (!item) throw new AppError("ERR_NOT_FOUND", 404);
  if (item.system) throw new AppError("ERR_LIST_ITEM_SYSTEM");
  if ((await CrmListItem.count({ where: { list: item.list, active: true } })) <= 1 && item.active) throw new AppError("ERR_LIST_LAST_ITEM");
  await item.destroy();
  return res.json({ ok: true });
};
