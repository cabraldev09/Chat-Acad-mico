import { Request, Response } from "express";
import { Op, QueryTypes } from "sequelize";

import sequelize from "../database";
import AppError from "../errors/AppError";
import Lead from "../models/Lead";
import LeadStage from "../models/LeadStage";
import LeadTask from "../models/LeadTask";
import LeadActivity from "../models/LeadActivity";
import PoloMember from "../models/PoloMember";
import User from "../models/User";
import Course from "../models/Course";
import { apiCaller } from "../middleware/apiScope";
import { hasScope, queryInt } from "../helpers/ApiTokens";
import { createLeadCore } from "./ApiV1Controller";
import { TASK_TYPES } from "../helpers/LeadTaskTypes";

// The API v1 for the CRM work of an integration (docs/API-V1.md): change a lead, move it in the funnel, its tasks and its notes, many
// leads at once, and the record of what changed. A token limited to some polos reaches only the leads of those polos; a lead of another
// polo answers exactly as a lead that does not exist (404), so nothing is revealed. Only what an integration needs (never CPF or the
// conversations).

const polosOf = (req: Request): number[] | null => apiCaller(req).poloIds;

// the lead of the route, if the token may reach it
export const scopedLead = async (req: Request, id: any = req.params.id): Promise<Lead> => {
  const n = Number(id);
  if (!Number.isSafeInteger(n) || n < 1) throw new AppError("ERR_LEAD_NOT_FOUND", 404);
  const lead = await Lead.findByPk(n);
  const polos = polosOf(req);
  if (!lead || lead.isHistorical || (polos && !polos.includes(Number(lead.poloId)))) throw new AppError("ERR_LEAD_NOT_FOUND", 404);
  return lead;
};

// a person a token may give a lead or a task to: an active user; for a token of some polos, a member of one of them
const assertPerson = async (req: Request, userId: any): Promise<number> => {
  const id = Number(userId);
  const user = Number.isSafeInteger(id) && id > 0 ? await User.findByPk(id, { attributes: ["id"] }) : null;
  if (!user) throw new AppError("ERR_API_OWNER_NOT_ALLOWED", 422);
  const polos = polosOf(req);
  if (polos && !(await PoloMember.count({ where: { userId: id, poloId: { [Op.in]: polos.length ? polos : [0] } } as any }))) throw new AppError("ERR_API_OWNER_NOT_ALLOWED", 422);
  return id;
};

const publicLead = (l: Lead) => ({
  id: l.id, name: l.name, email: l.email ?? null, source: l.source ?? null, stageId: l.stageId, pipelineId: (l as any).pipelineId ?? null,
  poloId: l.poloId ?? null, courseId: l.courseId ?? null, ownerId: l.ownerId ?? null, city: l.city ?? null, state: l.state ?? null,
  customFields: (l as any).customFields || {}, updatedAt: l.updatedAt
});

// ------------------------------------------------------------------ PATCH /leads/:id
const EDITABLE = ["name", "email", "source", "courseId", "ownerId", "city", "state", "utmSource", "utmMedium", "utmCampaign"];

export const updateLead = async (req: Request, res: Response): Promise<Response> => {
  const lead = await scopedLead(req);
  const b = req.body || {};
  const patch: Record<string, any> = {};
  EDITABLE.forEach(f => { if (b[f] !== undefined) patch[f] = b[f] === "" ? null : b[f]; });
  if (patch.name !== undefined && !String(patch.name || "").trim()) throw new AppError("ERR_FIELD_REQUIRED_name");
  if (patch.name) patch.name = String(patch.name).trim().slice(0, 200);
  if (patch.email !== undefined) {
    const { normalizeEmail } = await import("../helpers/Phone");
    patch.email = patch.email ? normalizeEmail(patch.email) : null;
  }
  if (patch.courseId !== undefined && patch.courseId !== null && !(await Course.findByPk(Number(patch.courseId), { attributes: ["id"] }))) throw new AppError("ERR_API_COURSE_NOT_FOUND", 422);
  if (patch.ownerId !== undefined && patch.ownerId !== null) patch.ownerId = await assertPerson(req, patch.ownerId);
  // the custom fields of the management, by their code (CRM > Configurações > Campos e listas): checked as on the screen
  if (b.customFields !== undefined) {
    if (!b.customFields || typeof b.customFields !== "object" || Array.isArray(b.customFields)) throw new AppError("ERR_INVALID_PARAMETER");
    const { activeDefs, mergeCustomFields } = await import("../services/CrmServices/CustomFields");
    patch.customFields = mergeCustomFields((lead as any).customFields, b.customFields, await activeDefs());
  }
  if (!Object.keys(patch).length) throw new AppError("ERR_API_NOTHING_TO_CHANGE", 400);

  const { diffLead, logChanges } = await import("../services/CrmServices/ChangeLog");
  const changes = diffLead(lead.get({ plain: true }) as any, patch);
  const previousOwner = lead.ownerId;
  const courseChanged = patch.courseId !== undefined && Number(patch.courseId || 0) !== Number(lead.courseId || 0);
  lead.set(patch);
  await lead.save();
  if (courseChanged && patch.courseId) {
    const { followCourseFunnel } = await import("../services/CrmServices/FunnelFollow");
    if (await followCourseFunnel(lead.id, null)) await lead.reload();
  }
  if (changes.ownerId) {
    const { syncHandoffTasks } = await import("../services/CrmServices/HandoffTasks");
    await syncHandoffTasks(lead.contactId, previousOwner).catch(() => undefined);
  }
  await logChanges(lead.id, null, changes, "api");
  const { getIO } = await import("../libs/socket");
  const { loadLead } = await import("../services/CrmServices/LeadCore");
  const fresh = await loadLead(lead.id);
  try { getIO().emit("lead", { action: "update", lead: fresh }); } catch (e) { /* no socket in scripts */ }
  const { default: dispatchWebhook } = await import("../services/WebhookServices/DispatchWebhook");
  await dispatchWebhook("lead.updated", { id: lead.id, name: lead.name, stage: (fresh as any)?.stage?.name, changed: Object.keys(changes) });
  return res.json({ lead: publicLead(lead) });
};

// ------------------------------------------------------------------ POST /leads/:id/etapa
// (also the MCP's mover_etapa: the same rules, services/McpServices)
// the rules of a move that does not come from the screen (the API and the MCP, also with a person's account): resolves the stage and
// refuses the enrollment, a student back to an open or lost column, a loss without a reason and the required fields still empty
export const checkStageMove = async (lead: Lead, body: any): Promise<number> => {
  const b = body || {};
  let stageId: number | null = null;
  if (b.stageId !== undefined && b.stageId !== null && b.stageId !== "") stageId = Number(b.stageId);
  else if (b.chave) {
    // the key of the stage (new_lead, in_service, proposal…) inside the funnel of the lead
    const { resolveStage } = await import("../services/CommercialServices/Pipeline");
    stageId = await resolveStage(String(b.chave), (lead as any).pipelineId ?? null);
  }
  if (!stageId) throw new AppError("ERR_API_STAGE_REQUIRED", 422);
  const [stage, current] = await Promise.all([
    LeadStage.findByPk(stageId, { attributes: ["id", "type"] }),
    lead.stageId ? LeadStage.findByPk(lead.stageId, { attributes: ["id", "type"] }) : null
  ]);
  // an enrollment is confirmed only in the system (polo, tutor, fee): the API never moves a lead to "Matriculado", nor takes a student
  // back to an open column, nor to a column of loss (it would zero the win, close the tasks and cancel the bonus of the affiliate: N-1b).
  // The same for a lead won WITHOUT an enrollment (skipEnroll of the management), as the screen does since #403 (LeadController.setStage)
  const won = !!lead.enrolledAt || current?.type === "won";
  if (!stage || stage.type === "won" || (won && (stage.type === "open" || stage.type === "lost"))) throw new AppError("ERR_API_STAGE_NOT_ALLOWED", 422);
  if (stage.type === "lost" && !String(b.lostReason || "").trim()) throw new AppError("ERR_LOST_REASON_REQUIRED", 422);
  if (Number(lead.stageId) !== stageId) {
    // a field the management made required for this column is asked for, as on the screen
    const { activeDefs, missingForStage } = await import("../services/CrmServices/CustomFields");
    const missing = missingForStage((lead as any).customFields, stageId, await activeDefs());
    if (missing.length) throw new AppError("ERR_LEAD_FIELD_REQUIRED", 422, { fields: missing, stageId });
  }
  return stageId;
};

export const moveLeadStage = async (req: Request, id: any, body: any): Promise<{ id: number; stageId: number; pipelineId: number | null }> => {
  const lead = await scopedLead(req, id);
  const b = body || {};
  const stageId = await checkStageMove(lead, b);
  if (Number(lead.stageId) !== stageId) {
    const { changeStage } = await import("../services/CrmServices/LeadCore");
    await changeStage(lead.id, stageId, null, { lostReason: b.lostReason, lostNote: b.lostNote, byHand: true, status: 422 });
    await lead.reload();
  }
  return { id: lead.id, stageId: lead.stageId, pipelineId: (lead as any).pipelineId ?? null };
};

export const moveStage = async (req: Request, res: Response): Promise<Response> =>
  res.json({ lead: await moveLeadStage(req, req.params.id, req.body) });

// ------------------------------------------------------------------ tasks
const publicTask = (t: LeadTask) => ({ id: t.id, leadId: t.leadId, title: t.title, type: t.type, dueAt: t.dueAt, doneAt: t.doneAt || null, userId: t.userId || null, kind: t.kind });

export const tasks = async (req: Request, res: Response): Promise<Response> => {
  const lead = await scopedLead(req);
  const where: any = { leadId: lead.id };
  if (req.query.abertas === "1" || req.query.open === "1") where.doneAt = null;
  const rows = await LeadTask.findAll({ where, order: [["dueAt", "ASC"], ["id", "ASC"]], limit: 200 });
  return res.json(rows.map(publicTask));
};

// (also the MCP's criar_tarefa: the same rules, services/McpServices)
export const createLeadTask = async (req: Request, id: any, body: any): Promise<ReturnType<typeof publicTask>> => {
  const lead = await scopedLead(req, id);
  const b = body || {};
  const title = String(b.title || "").trim().slice(0, 160);
  const due = new Date(b.dueAt);
  if (!title || !b.dueAt) throw new AppError("ERR_FIELD_REQUIRED_title_dueAt");
  if (Number.isNaN(due.getTime())) throw new AppError("ERR_INVALID_DATE");
  const userId = b.userId !== undefined && b.userId !== null && b.userId !== "" ? await assertPerson(req, b.userId) : lead.ownerId || null;
  const task = await LeadTask.create({ leadId: lead.id, title, type: (TASK_TYPES as readonly string[]).includes(b.type) ? b.type : "outro", dueAt: due, userId, kind: "manual", priority: b.priority === "high" ? "high" : "normal" } as any);
  const { addActivity } = await import("../services/CrmServices/LeadCore");
  await addActivity(lead.id, null, "task", `Tarefa criada pela API: ${title}`);
  const { notifyTaskAssigned } = await import("../services/CrmServices/TaskNotify");
  void notifyTaskAssigned(task, null);
  return publicTask(task);
};

export const addTask = async (req: Request, res: Response): Promise<Response> =>
  res.status(201).json(await createLeadTask(req, req.params.id, req.body));

export const doneTask = async (req: Request, res: Response): Promise<Response> => {
  const lead = await scopedLead(req);
  const task = await LeadTask.findOne({ where: { id: Number(req.params.taskId) || 0, leadId: lead.id } });
  if (!task) throw new AppError("ERR_NOT_FOUND", 404);
  if (!task.doneAt) {
    task.set({ doneAt: new Date(), closedReason: "done" } as any);
    await task.save();
    const { addActivity } = await import("../services/CrmServices/LeadCore");
    await addActivity(lead.id, null, "task", `Tarefa concluída pela API: ${task.title}`);
  }
  return res.json(publicTask(task));
};

// ------------------------------------------------------------------ notes (annotations of the lead written by a person or by the API; never the
// notes the system writes: handoff summaries, the AI's summary, tutoring protocols, internal notes of a conversation; X-1)
export const notes = async (req: Request, res: Response): Promise<Response> => {
  const lead = await scopedLead(req);
  const rows = await LeadActivity.findAll({
    where: { leadId: lead.id, type: "note", [Op.or]: [{ meta: { [Op.like]: '%"author":"person"%' } }, { meta: { [Op.like]: '%"via":"api"%' } }] } as any,
    order: [["id", "DESC"]],
    limit: 100
  });
  return res.json(rows.map(a => ({ id: a.id, text: a.body, userId: a.userId || null, createdAt: a.createdAt })));
};

export const addNote = async (req: Request, res: Response): Promise<Response> => {
  const lead = await scopedLead(req);
  const text = String((req.body || {}).text || "").trim();
  if (!text) throw new AppError("ERR_FIELD_REQUIRED_text");
  if (text.length > 2000) throw new AppError("ERR_NOTE_TOO_LONG");
  const { addActivity } = await import("../services/CrmServices/LeadCore");
  const a = await addActivity(lead.id, null, "note", text, { via: "api" });
  return res.status(201).json({ id: a.id, text: a.body, createdAt: a.createdAt });
};

// ------------------------------------------------------------------ POST /leads/lote
export const MAX_BATCH = 100;

export const batch = async (req: Request, res: Response): Promise<Response> => {
  const items = (req.body || {}).leads;
  if (!Array.isArray(items) || !items.length) throw new AppError("ERR_API_BATCH_EMPTY", 400);
  if (items.length > MAX_BATCH) throw new AppError("ERR_API_BATCH_TOO_LARGE", 400);
  const results: any[] = [];
  // one by one, in the order sent: each item has its own answer (a bad item does not stop the others)
  for (const item of items) {
    const requestId = item && item.request_id !== undefined ? String(item.request_id).slice(0, 80) : null;
    const { request_id: _rid, ...body } = item || {};
    try {
      // eslint-disable-next-line no-await-in-loop
      const out = await createLeadCore(req, body);
      results.push({ request_id: requestId, status: out.status, ...out.body });
    } catch (err) {
      const e = err instanceof AppError ? err : null;
      results.push({ request_id: requestId, status: e ? e.statusCode : 500, error: e ? e.message : "ERR_INTERNAL_SERVER_ERROR" });
    }
  }
  return res.json({ results });
};

// ------------------------------------------------------------------ GET /eventos
// The record of what changed in the leads the token reaches, oldest first: stage moves and the changes of the responsible person and of
// the fields. Read it from where you stopped with ?desde_id= (the "proximo_desde_id" of the last answer).
export const events = async (req: Request, res: Response): Promise<Response> => {
  const after = queryInt(req.query.desde_id, 0, 0);
  const lim = queryInt(req.query.limite ?? req.query.limit, 100, 1, 500);
  // X-3: the values before and after of the fields (name, e-mail, city, custom fields) only for a token that also reads leads;
  // otherwise only which field changed, and when
  const values = hasScope(apiCaller(req).scopes, "leads:read");
  const since = req.query.desde ? new Date(String(req.query.desde)) : null;
  if (since && Number.isNaN(since.getTime())) throw new AppError("ERR_INVALID_DATE");
  const polos = polosOf(req);
  const rep: any = { after, lim, since, polos: polos && polos.length ? polos : [0] };
  const rows = (await sequelize.query(
    `SELECT a.id, a."leadId", a.type, a.meta, a."userId", a."createdAt" FROM "LeadActivities" a JOIN "Leads" l ON l.id = a."leadId"
     WHERE a.id > :after AND l."isHistorical" = false
       AND (a.type = 'stage' OR (a.type = 'system' AND a.meta LIKE '%"changes"%'))
       ${since ? `AND a."createdAt" >= :since` : ""} ${polos ? `AND l."poloId" IN (:polos)` : ""}
     ORDER BY a.id ASC LIMIT :lim`,
    { replacements: rep, type: QueryTypes.SELECT }
  )) as any[];
  const out: any[] = [];
  for (const r of rows) {
    let meta: any = {};
    try { meta = JSON.parse(r.meta || "{}") || {}; } catch (e) { /* an old note with free text */ }
    const by = r.userId ? "pessoa" : meta.via === "api" ? "api" : "sistema";
    const base = { id: Number(r.id), leadId: Number(r.leadId), at: r.createdAt, by };
    if (r.type === "stage") {
      if (meta.from === undefined && meta.to === undefined) continue;
      out.push({ ...base, kind: "stage", field: "stageId", from: meta.from ?? null, to: meta.to ?? null });
    } else {
      Object.entries(meta.changes || {}).forEach(([field, ch]: [string, any]) => {
        const kind = field === "ownerId" ? "owner" : "field";
        out.push(kind === "field" && !values ? { ...base, kind, field } : { ...base, kind, field, from: ch?.from ?? null, to: ch?.to ?? null });
      });
    }
  }
  const last = rows.length ? Number(rows[rows.length - 1].id) : after;
  return res.json({ events: out, next_desde_id: last, more: rows.length === lim });
};
