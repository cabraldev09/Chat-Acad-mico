import { Request, Response } from "express";

import AppError from "../errors/AppError";
import AutomationTrigger from "../models/AutomationTrigger";
import ChatFlow from "../models/ChatFlow";
import { EVENTS, FilterDef } from "../services/FlowServices/Events";
import { datetimeProblem, isDate, isTime } from "../services/FlowServices/TriggerSchedule";
import { COMMENT_EVENT, commentActionsOf, commentTriggerProblem } from "../services/ChannelServices/InstagramComments";
import { FB_COMMENT_EVENT } from "../services/ChannelServices/FacebookComments";
import Whatsapp from "../models/Whatsapp";
import { cleanLinkButtons } from "../helpers/LinkButtons";
import { HOOK_EVENT, hashHookToken, hookUrl, newHookToken } from "../services/FlowServices/FlowHook";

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
    lastRunAt: t.lastRunAt,
    // "Webhook recebido": whether it has an address and when it was made (the address itself is shown only when it is made)
    ...(t.event === HOOK_EVENT ? { hook: { ready: !!t.hookTokenHash, createdAt: t.hookTokenAt || null } } : {})
  };
};

// a new secret address for the trigger: only its hash is kept; the old address stops working at once
const makeHook = async (t: AutomationTrigger): Promise<string> => {
  const token = newHookToken();
  await t.update({ hookTokenHash: hashHookToken(token), hookTokenAt: new Date() } as any);
  return hookUrl(token);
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
    else if (f.kind === "keywords") out[f.key] = clip(v, 300);
    else if (f.kind === "textarea") out[f.key] = String(v).replace(/\r/g, "").trim().slice(0, 1000);
    else if (f.kind === "links") {
      const buttons = cleanLinkButtons(v && v.buttons);
      const text = String((v && v.text) || "").replace(/\r/g, "").trim().slice(0, 1000);
      if (buttons === null || (buttons.length && !text)) throw new AppError("ERR_LINK_BUTTONS_INVALID", 400);
      if (buttons.length) out[f.key] = { text, buttons };
    }
    else if (f.kind === "post") { if (/^[0-9_]{1,40}$/.test(String(v))) out[f.key] = String(v); }
    else if (f.kind === "pagepost") { const id = String(v).trim(); if (/^[0-9_]{1,60}$/.test(id)) out[f.key] = id; }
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
const checkConfig = async (eventKey: string, config: Record<string, any>): Promise<void> => {
  // the connection of a trigger: a Facebook Page (Messenger) for the comments of the Page, an Instagram account for the others; "Conexão caiu" (A2) any connection
  const channel = eventKey === FB_COMMENT_EVENT ? "messenger" : "instagram";
  if (config.whatsappId && !(await Whatsapp.findOne({ where: { id: config.whatsappId, ...(eventKey === "connection.down" ? {} : { channel }) } as any, attributes: ["id"] }))) throw new AppError("ERR_NOT_FOUND", 404);
  if (eventKey === "connection.down") {
    const minutes = Number(config.minutes);
    if (!Number.isInteger(minutes) || minutes < 2 || minutes > 120) throw new AppError("ERR_TRIGGER_DOWN_MINUTES", 400);
    return;
  }
  if (eventKey === COMMENT_EVENT || eventKey === FB_COMMENT_EVENT) {
    const problem = commentTriggerProblem(config);
    if (problem) throw new AppError(problem, 400);
    return;
  }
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
  // the flow is required, except where the trigger acts by itself (an Instagram comment is answered even without a flow); "Conexão caiu"
  // never runs a flow (Segurança C-1)
  if (event.noFlow && b.flowId) throw new AppError("ERR_TRIGGER_NO_FLOW", 400);
  if (b.flowId ? !(await ChatFlow.findByPk(Number(b.flowId))) : !event.flowOptional) throw new AppError("ERR_NOT_FOUND", 404);
  const config = configFor(event.key, b.config);
  await checkConfig(event.key, config);
  const t = await AutomationTrigger.create({ name, event: event.key, config: JSON.stringify(config), flowId: b.flowId ? Number(b.flowId) : null, active: b.active !== false, createdBy: Number(req.user.id) } as any);
  // "Webhook recebido" is born with its address (shown this once)
  const url = event.key === HOOK_EVENT ? await makeHook(t) : null;
  return res.status(201).json({ ...(await present(t)), ...(url ? { hookUrl: url } : {}) });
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
    if (b.flowId && EVENTS.find(e => e.key === (patch.event || t.event))?.noFlow) throw new AppError("ERR_TRIGGER_NO_FLOW", 400);
    const optional = !!EVENTS.find(e => e.key === (patch.event || t.event))?.flowOptional;
    if (b.flowId ? !(await ChatFlow.findByPk(Number(b.flowId))) : !optional) throw new AppError("ERR_NOT_FOUND", 404);
    patch.flowId = b.flowId ? Number(b.flowId) : null;
  }
  if (b.config !== undefined || b.event !== undefined) {
    const config = configFor(patch.event || t.event, b.config !== undefined ? b.config : parse(t.config));
    await checkConfig(patch.event || t.event, config);
    patch.config = JSON.stringify(config);
  }
  const finalEvent = EVENTS.find(e => e.key === (patch.event || t.event));
  if (finalEvent?.noFlow && (patch.flowId !== undefined ? patch.flowId : t.flowId)) throw new AppError("ERR_TRIGGER_NO_FLOW", 400);
  if (!(patch.flowId !== undefined ? patch.flowId : t.flowId) && !finalEvent?.flowOptional) throw new AppError("ERR_NOT_FOUND", 404);
  await t.update(patch);
  // turned into "Webhook recebido" now: it gets its address (shown this once); turned into another event: the address is dropped
  let url: string | null = null;
  if (t.event === HOOK_EVENT && !t.hookTokenHash) url = await makeHook(t);
  if (t.event !== HOOK_EVENT && t.hookTokenHash) await t.update({ hookTokenHash: null, hookTokenAt: null } as any);
  return res.json({ ...(await present(t)), ...(url ? { hookUrl: url } : {}) });
};

// "Gerar novo endereço" (POST /automation-triggers/:id/hook-token): the management makes a new secret address for the webhook trigger
export const rotateHook = async (req: Request, res: Response): Promise<Response> => {
  const t = await AutomationTrigger.findByPk(req.params.id);
  if (!t || t.event !== HOOK_EVENT) throw new AppError("ERR_NOT_FOUND", 404);
  const url = await makeHook(t);
  return res.json({ ...(await present(t)), hookUrl: url });
};

export const remove = async (req: Request, res: Response): Promise<Response> => {
  const t = await AutomationTrigger.findByPk(req.params.id);
  if (!t) throw new AppError("ERR_NOT_FOUND", 404);
  await t.destroy();
  return res.json({ ok: true });
};

// the last comments an Instagram trigger answered (who, what, and how each step went)
export const commentRuns = async (req: Request, res: Response): Promise<Response> => {
  const t = await AutomationTrigger.findByPk(req.params.id, { attributes: ["id", "event"] });
  if (!t || (t.event !== COMMENT_EVENT && t.event !== FB_COMMENT_EVENT)) throw new AppError("ERR_NOT_FOUND", 404);
  return res.json(await commentActionsOf(t.id));
};
