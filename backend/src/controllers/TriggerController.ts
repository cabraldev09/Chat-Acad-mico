import { Request, Response } from "express";

import AppError from "../errors/AppError";
import AutomationTrigger from "../models/AutomationTrigger";
import ChatFlow from "../models/ChatFlow";
import { EVENTS, FilterDef } from "../services/FlowServices/Events";
import { datetimeProblem, isDate, isTime } from "../services/FlowServices/TriggerSchedule";

const clip = (v: any, n: number): string => String(v || "").trim().slice(0, n);

const parse = (raw: string) => {
  try {
    return JSON.parse(raw || "{}");
  } catch (e) {
    return {};
  }
};

const present = async (t: AutomationTrigger) => {
  const flow = t.flowId ? await ChatFlow.findByPk(t.flowId, { attributes: ["id", "name", "status"] }) : null;
  const event = EVENTS.find(e => e.key === t.event);
  return {
    id: t.id,
    name: t.name,
    active: t.active,
    event: t.event,
    eventLabel: event?.label || t.event,
    config: parse(t.config),
    flowId: t.flowId,
    flowName: flow?.name || null,
    flowPublished: flow?.status === "published",
    runCount: t.runCount,
    lastRunAt: t.lastRunAt
  };
};

// only the filters the event offers are kept, in the shape each one expects; a filter that depends on another one ("Dia" only when the
// trigger runs once) is dropped when it does not apply
const configFor = (eventKey: string, raw: any): Record<string, any> => {
  const def = EVENTS.find(e => e.key === eventKey);
  const filters: FilterDef[] = def?.filters || [];
  const out: Record<string, any> = {};
  filters.forEach(f => {
    let v = raw && raw[f.key];
    if ((v === undefined || v === null || v === "") && f.defaultValue !== undefined) v = f.defaultValue;
    if (v === undefined || v === null || v === "") return;
    if (f.kind === "text") out[f.key] = clip(v, 20);
    else if (f.kind === "choice") { if ((f.options || []).some(o => o.value === String(v))) out[f.key] = String(v); }
    else if (f.kind === "date") { if (isDate(v)) out[f.key] = String(v); }
    else if (f.kind === "time") { if (isTime(v)) out[f.key] = String(v); }
    else if (f.kind === "weekdays") {
      const days = [...new Set((Array.isArray(v) ? v : String(v).split(",")).map(Number).filter(n => Number.isInteger(n) && n >= 0 && n <= 6))].sort();
      if (days.length) out[f.key] = days;
    } else out[f.key] = Number(v);
  });
  filters.forEach(f => {
    if (f.showWhen && !f.showWhen.values.includes(String(out[f.showWhen.key] ?? ""))) delete out[f.key];
  });
  return out;
};

// "Data e hora" needs a time, the day (or the weekdays) and who receives it
const DATETIME_ERRORS: Record<string, string> = {
  time: "ERR_TRIGGER_DATETIME_TIME",
  date: "ERR_TRIGGER_DATETIME_DATE",
  weekdays: "ERR_TRIGGER_DATETIME_WEEKDAYS",
  audience: "ERR_TRIGGER_DATETIME_AUDIENCE"
};
const checkConfig = (eventKey: string, config: Record<string, any>): void => {
  if (eventKey !== "datetime") return;
  const problem = datetimeProblem(config);
  if (problem) throw new AppError(DATETIME_ERRORS[problem], 400);
};

export const catalog = async (_req: Request, res: Response): Promise<Response> => res.json(EVENTS);

export const index = async (_req: Request, res: Response): Promise<Response> => {
  const rows = await AutomationTrigger.findAll({ order: [["id", "DESC"]] });
  return res.json(await Promise.all(rows.map(present)));
};

export const store = async (req: Request, res: Response): Promise<Response> => {
  const b = req.body || {};
  const event = EVENTS.find(e => e.key === b.event);
  if (!event || !event.available) throw new AppError("ERR_TRIGGER_EVENT_UNAVAILABLE", 400);
  const name = clip(b.name, 80);
  if (!name) throw new AppError("ERR_FIELD_REQUIRED_name", 400);
  if (!b.flowId || !(await ChatFlow.findByPk(Number(b.flowId)))) throw new AppError("ERR_NOT_FOUND", 404);
  const config = configFor(event.key, b.config);
  checkConfig(event.key, config);
  const t = await AutomationTrigger.create({ name, event: event.key, config: JSON.stringify(config), flowId: Number(b.flowId), active: b.active !== false, createdBy: Number(req.user.id) } as any);
  return res.status(201).json(await present(t));
};

export const update = async (req: Request, res: Response): Promise<Response> => {
  const t = await AutomationTrigger.findByPk(req.params.id);
  if (!t) throw new AppError("ERR_NOT_FOUND", 404);
  const b = req.body || {};
  const patch: any = {};
  if (b.name !== undefined) {
    if (!clip(b.name, 80)) throw new AppError("ERR_FIELD_REQUIRED_name", 400);
    patch.name = clip(b.name, 80);
  }
  if (b.active !== undefined) patch.active = !!b.active;
  if (b.event !== undefined) {
    const event = EVENTS.find(e => e.key === b.event);
    if (!event || !event.available) throw new AppError("ERR_TRIGGER_EVENT_UNAVAILABLE", 400);
    patch.event = event.key;
  }
  if (b.flowId !== undefined) {
    if (!(await ChatFlow.findByPk(Number(b.flowId)))) throw new AppError("ERR_NOT_FOUND", 404);
    patch.flowId = Number(b.flowId);
  }
  if (b.config !== undefined || b.event !== undefined) {
    const config = configFor(patch.event || t.event, b.config !== undefined ? b.config : parse(t.config));
    checkConfig(patch.event || t.event, config);
    patch.config = JSON.stringify(config);
  }
  await t.update(patch);
  return res.json(await present(t));
};

export const remove = async (req: Request, res: Response): Promise<Response> => {
  const t = await AutomationTrigger.findByPk(req.params.id);
  if (!t) throw new AppError("ERR_NOT_FOUND", 404);
  await t.destroy();
  return res.json({ ok: true });
};
