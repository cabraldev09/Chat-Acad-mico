import { Request } from "express";
import { Op, Sequelize } from "sequelize";

import AppError from "../../errors/AppError";
import Lead from "../../models/Lead";
import LeadActivity from "../../models/LeadActivity";
import LeadStage from "../../models/LeadStage";
import LeadTask from "../../models/LeadTask";
import Polo from "../../models/Polo";
import Course from "../../models/Course";
import Queue from "../../models/Queue";
import Tag from "../../models/Tag";
import Ticket from "../../models/Ticket";
import User from "../../models/User";
import { apiCaller } from "../../middleware/apiScope";
import { McpCaller, McpToolDef, leadSummary, tokenCaller } from "./Catalog";
import { AGENT_RUNNERS } from "./AgentTools";
import { callRoute } from "./RouteCall";

// What each MCP tool does. Two callers (services/McpServices/Catalog):
//   - a token: the same code as the API v1 (controllers/ApiV1CrmController), limited to the token's polos; a lead of another polo answers
//     as a lead that does not exist.
//   - a person (OAuth): req.user is that person, and the action runs THROUGH THE SAME GUARD AND CONTROLLER OF THE ROUTE OF THE APP
//     (callRoute below: canAccessLead + LeadController.setStage, canWriteTicket + TicketController.update...), so the role and polo rules
//     are exactly the app's, never broader. What leaves is built here from closed lists (never the name, phone, e-mail or CPF of a lead).
// Never: an enrollment, a delete, a message to a lead.

const callerOf = (req: Request): McpCaller => (req as any).mcpCaller || tokenCaller(apiCaller(req));
const inPolos = (polos: number[] | null) => (polos ? { poloId: { [Op.in]: polos.length ? polos : [0] } } : {});

// ------------------------------------------------------------------ which leads the caller reaches
const leadWhere = async (req: Request, mode: "read" | "write"): Promise<any> => {
  const c = callerOf(req);
  if (c.kind === "token") return inPolos(c.poloIds);
  const { leadReadScopeWhere, leadScopeWhere } = await import("../../middleware/scope");
  return (mode === "read" ? await leadReadScopeWhere(req) : await leadScopeWhere(req)) || {};
};

// the lead of a tool, if the caller may reach it ("read": the leads the person reads, also the queue; "write": the ones they act on).
// Out of reach answers as a lead that does not exist (nothing revealed), except the lead of the common queue (assume it first).
export const leadFor = async (req: Request, id: any, mode: "read" | "write"): Promise<Lead> => {
  const c = callerOf(req);
  if (c.kind === "token") {
    const { scopedLead } = await import("../../controllers/ApiV1CrmController");
    return scopedLead(req, id);
  }
  const n = Number(id);
  if (!Number.isSafeInteger(n) || n < 1) throw new AppError("ERR_LEAD_NOT_FOUND", 404);
  const lead = await Lead.findOne({ where: { [Op.and]: [{ id: n, isHistorical: false }, await leadWhere(req, mode)] } as any });
  if (lead) return lead;
  if (mode === "write" && c.role === "consultor" && (await Lead.findOne({ where: { [Op.and]: [{ id: n, isHistorical: false }, await leadWhere(req, "read")] } as any, attributes: ["id"] }))) {
    throw new AppError("ERR_LEAD_CLAIM_FIRST", 403);
  }
  throw new AppError("ERR_LEAD_NOT_FOUND", 404);
};

// free text a person typed (the title of a task): the lead's name and personal data become markers, as in the readings
const maskFree = async (text: string, names: string[]): Promise<string> => {
  const { scrub } = await import("../AnalyticsServices/Scrub");
  const { maskLongNumbers } = await import("../ReadingServices/Kinds");
  return maskLongNumbers(scrub(String(text || ""), names.filter(Boolean)));
};

const STAGE = { model: LeadStage, as: "stage", attributes: ["id", "name", "type"] };
const POLO = { model: Polo, as: "polo", attributes: ["id", "name"] };
const COURSE = { model: Course, as: "course", attributes: ["id", "name"] };

// ------------------------------------------------------------------ leads
const buscarLead = async (args: any, req: Request) => {
  const text = String(args.busca || "").trim();
  const digits = text.replace(/\D/g, "");
  const or: any[] = [];
  // a name: at least 3 letters (a search of one letter would list the whole base); a phone: at least 4 digits
  if (text.replace(/[^\p{L}]/gu, "").length >= 3) or.push({ name: { [Op.iLike]: `%${text.replace(/[%_\\]/g, "")}%` } });
  if (digits.length >= 4) or.push({ phone: { [Op.like]: `%${digits}%` } });
  if (!or.length) return { leads: [], aviso: "Use pelo menos 3 letras do nome ou 4 dígitos do telefone." };
  const c = callerOf(req);
  const where: any = { isHistorical: false, [Op.or]: or };
  if (c.kind === "token") Object.assign(where, inPolos(c.poloIds));
  else where[Op.and] = [await leadWhere(req, "read")];
  const rows = await Lead.findAll({
    where,
    attributes: ["id", "stageId", "pipelineId", "poloId", "courseId", "ownerId", "enrolledAt", "createdAt", "updatedAt"],
    include: [STAGE, POLO, COURSE],
    order: [["updatedAt", "DESC"]],
    limit: Math.min(Math.max(Number(args.limite) || 10, 1), 20)
  });
  return { leads: rows.map(r => leadSummary(r.get({ plain: true }))) };
};

const verLead = async (args: any, req: Request) => {
  const lead = await leadFor(req, args.leadId, "read");
  const full: any = await Lead.findByPk(lead.id, {
    attributes: ["id", "name", "stageId", "pipelineId", "poloId", "courseId", "ownerId", "enrolledAt", "createdAt", "updatedAt"],
    include: [STAGE, POLO, COURSE, { model: Tag, as: "tags", attributes: ["id", "name"], through: { attributes: [] } }, { model: User, as: "owner", attributes: ["id", "name"] }]
  });
  const plain = full ? full.get({ plain: true }) : lead.get({ plain: true });
  const next = await LeadTask.findOne({ where: { leadId: lead.id, doneAt: null } as any, attributes: ["id", "title", "type", "dueAt", "userId"], order: [["dueAt", "ASC"], ["id", "ASC"]] });
  const last = await LeadActivity.findOne({ where: { leadId: lead.id }, attributes: ["id", "type", "createdAt"], order: [["id", "DESC"]] });
  return {
    lead: {
      ...leadSummary(plain),
      // the person of the team who answers the lead (a colleague, not the lead)
      responsavel: plain.owner ? String(plain.owner.name || "") : null,
      etiquetas: (plain.tags || []).map((t: any) => ({ id: Number(t.id), nome: String(t.name || "") })),
      proximaTarefa: next
        ? { id: next.id, titulo: await maskFree(next.title, [plain.name]), tipo: next.type, prazo: next.dueAt, responsavelId: next.userId || null, atrasada: new Date(next.dueAt).getTime() < Date.now() }
        : null,
      ultimaAtividade: last ? { tipo: last.type, em: last.createdAt } : null
    }
  };
};

const moverEtapa = async (args: any, req: Request) => {
  const c = callerOf(req);
  const body = { stageId: args.etapaId, chave: args.chave, lostReason: args.motivoPerda };
  if (c.kind === "token") {
    const { moveLeadStage } = await import("../../controllers/ApiV1CrmController");
    const moved = await moveLeadStage(req, args.leadId, body);
    const stage = await LeadStage.findByPk(moved.stageId, { attributes: ["id", "name", "type"] });
    return { leadId: moved.id, etapa: stage ? { id: stage.id, nome: stage.name, tipo: stage.type } : { id: moved.stageId }, funilId: moved.pipelineId };
  }
  // the person: the rules of a move that does not come from the screen (never the enrollment, a student never goes back), then the route
  // of the screen itself (canAccessLead + LeadController.setStage), with every rule of the role
  const lead = await leadFor(req, args.leadId, "write");
  const { checkStageMove } = await import("../../controllers/ApiV1CrmController");
  const stageId = await checkStageMove(lead, body);
  if (Number(lead.stageId) !== stageId) {
    const { canAccessLead } = await import("../../middleware/scope");
    const LeadController = await import("../../controllers/LeadController");
    await callRoute(req, [canAccessLead, LeadController.setStage], { params: { id: String(lead.id) }, body: { stageId, lostReason: args.motivoPerda } });
  }
  const after = await Lead.findByPk(lead.id, { attributes: ["id", "stageId", "pipelineId"], include: [STAGE] });
  const stage: any = after ? (after as any).stage : null;
  return { leadId: lead.id, etapa: stage ? { id: stage.id, nome: stage.name, tipo: stage.type } : { id: stageId }, funilId: (after as any)?.pipelineId ?? null };
};

const atribuirResponsavel = async (args: any, req: Request) => {
  const c = callerOf(req);
  const lead = await leadFor(req, args.leadId, "write");
  if (c.kind === "token") {
    const { updateLead } = await import("../../controllers/ApiV1CrmController");
    await callRoute(req, [updateLead], { params: { id: String(lead.id) }, body: { ownerId: args.responsavelId } });
  } else {
    const { canAccessLead } = await import("../../middleware/scope");
    const LeadController = await import("../../controllers/LeadController");
    if (!(await User.findByPk(args.responsavelId, { attributes: ["id"] }))) throw new AppError("ERR_API_OWNER_NOT_ALLOWED", 422);
    await callRoute(req, [canAccessLead, LeadController.update], { params: { id: String(lead.id) }, body: { ownerId: args.responsavelId } });
  }
  const after = await Lead.findByPk(lead.id, { attributes: ["id", "ownerId"] });
  return { leadId: lead.id, responsavelId: after?.ownerId ?? null };
};

const tagOf = async (args: any): Promise<Tag> => {
  if (!args.etiquetaId && !args.etiqueta) throw new AppError("ERR_MCP_TAG_REQUIRED", 422);
  const tag = args.etiquetaId
    ? await Tag.findByPk(args.etiquetaId, { attributes: ["id", "name"] })
    : await Tag.findOne({ where: Sequelize.where(Sequelize.fn("lower", Sequelize.col("name")), String(args.etiqueta).trim().toLowerCase()) as any, attributes: ["id", "name"] });
  if (!tag) throw new AppError("ERR_MCP_TAG_NOT_FOUND", 404);
  return tag;
};
const changeTag = (add: boolean) => async (args: any, req: Request) => {
  const lead = await leadFor(req, args.leadId, "write");
  const tag = await tagOf(args);
  const before = ((await (lead as any).$get("tags", { attributes: ["id"], joinTableAttributes: [] })) as any[]).map(t => Number(t.id));
  const next = add ? [...new Set([...before, tag.id])] : before.filter(id => id !== tag.id);
  if (next.length !== before.length) {
    // the route of the screen (PUT /leads/:id with tagIds): the same events of "tag added/removed" for the triggers
    const { canAccessLead } = await import("../../middleware/scope");
    const LeadController = await import("../../controllers/LeadController");
    await callRoute(req, [canAccessLead, LeadController.update], { params: { id: String(lead.id) }, body: { tagIds: next } });
  }
  const tags = next.length ? await Tag.findAll({ where: { id: { [Op.in]: next } }, attributes: ["id", "name"] }) : [];
  return { leadId: lead.id, etiquetas: tags.map(t => ({ id: t.id, nome: t.name })) };
};

const adicionarNota = async (args: any, req: Request) => {
  const c = callerOf(req);
  const lead = await leadFor(req, args.leadId, "write");
  const text = String(args.texto || "").trim();
  if (c.kind === "token") {
    const { addNote } = await import("../../controllers/ApiV1CrmController");
    const r = await callRoute(req, [addNote], { params: { id: String(lead.id) }, body: { text } });
    return { leadId: lead.id, notaId: r.body?.id ?? null };
  }
  const { canAccessLead } = await import("../../middleware/scope");
  const LeadController = await import("../../controllers/LeadController");
  const r = await callRoute(req, [canAccessLead, LeadController.addNote], { params: { id: String(lead.id) }, body: { type: "note", body: text } });
  return { leadId: lead.id, notaId: r.body?.id ?? null };
};

// ------------------------------------------------------------------ tasks
const taskOut = (t: any, title: string) => ({ id: t.id, leadId: t.leadId, titulo: title, tipo: t.type, prazo: t.dueAt, responsavelId: t.userId || null });

const criarTarefa = async (args: any, req: Request) => {
  const c = callerOf(req);
  if (c.kind === "token") {
    const { createLeadTask } = await import("../../controllers/ApiV1CrmController");
    const t = await createLeadTask(req, args.leadId, { title: args.titulo, dueAt: args.prazo, type: args.tipo, userId: args.responsavelId });
    return { tarefa: { id: t.id, leadId: t.leadId, titulo: t.title, tipo: t.type, prazo: t.dueAt, responsavelId: t.userId } };
  }
  const lead = await leadFor(req, args.leadId, "write");
  const { canAccessLead } = await import("../../middleware/scope");
  const LeadController = await import("../../controllers/LeadController");
  const r = await callRoute(req, [canAccessLead, LeadController.addTask], {
    params: { id: String(lead.id) },
    body: { title: args.titulo, dueAt: args.prazo, type: args.tipo || "outro", ...(args.responsavelId ? { userId: args.responsavelId } : {}) }
  });
  const t = r.body || {};
  // the title the person dictated goes back as given; nothing else of the lead
  return { tarefa: taskOut(t, String(t.title || args.titulo)) };
};

const listarTarefas = async (args: any, req: Request) => {
  const c = callerOf(req);
  const filtro = args.filtro || (c.kind === "user" ? "minhas" : "atrasadas");
  if (filtro === "minhas" && c.kind === "token") throw new AppError("ERR_MCP_ACCOUNT_ONLY", 400);
  const where: any = { doneAt: null, leadId: { [Op.ne]: null } };
  if (filtro === "minhas" && c.kind === "user") where.userId = c.userId;
  if (filtro === "atrasadas") where.dueAt = { [Op.lt]: new Date() };
  if (args.leadId) where.leadId = (await leadFor(req, args.leadId, "read")).id;
  const rows = await LeadTask.findAll({
    where,
    attributes: ["id", "leadId", "title", "type", "dueAt", "userId"],
    include: [{ model: Lead, as: "lead", attributes: ["id", "name"], required: true, where: { [Op.and]: [{ isHistorical: false }, await leadWhere(req, "read")] } as any }],
    order: [["dueAt", "ASC"], ["id", "ASC"]],
    limit: Math.min(Math.max(Number(args.limite) || 20, 1), 50)
  });
  const now = Date.now();
  const tarefas = [];
  for (const t of rows as any[]) {
    // eslint-disable-next-line no-await-in-loop
    tarefas.push({ ...taskOut(t, await maskFree(t.title, [t.lead?.name])), atrasada: new Date(t.dueAt).getTime() < now });
  }
  return { filtro, total: tarefas.length, tarefas };
};

const concluirTarefa = async (args: any, req: Request) => {
  const c = callerOf(req);
  const task = await LeadTask.findByPk(args.tarefaId, { attributes: ["id", "leadId", "doneAt"] });
  if (!task || !task.leadId) throw new AppError("ERR_MCP_TASK_NOT_FOUND", 404);
  let lead: Lead;
  try {
    lead = await leadFor(req, task.leadId, "write");
  } catch (err: any) {
    if (err?.message === "ERR_LEAD_NOT_FOUND") throw new AppError("ERR_MCP_TASK_NOT_FOUND", 404);
    throw err;
  }
  const params = { id: String(lead.id), taskId: String(task.id) };
  if (c.kind === "token") {
    const { doneTask } = await import("../../controllers/ApiV1CrmController");
    await callRoute(req, [doneTask], { params });
  } else {
    const { canAccessLead } = await import("../../middleware/scope");
    const LeadController = await import("../../controllers/LeadController");
    await callRoute(req, [canAccessLead, LeadController.setTaskDone], { params, body: { done: true } });
  }
  const after = await LeadTask.findByPk(task.id, { attributes: ["id", "doneAt"] });
  return { tarefaId: task.id, leadId: lead.id, concluida: !!after?.doneAt };
};

// ------------------------------------------------------------------ conversations
// which conversations: the token's polos; the person: the administration all, the coordination and the relationship team their polos
// (helpers/TicketPoloScope) and the ones given to them, everybody else only the ones given to them (narrower than the app's screen)
const ticketWhere = async (req: Request): Promise<any> => {
  const c = callerOf(req);
  const { ticketPoloSql, ticketPolosOf } = await import("../../helpers/TicketPoloScope");
  if (c.kind === "token") return c.poloIds ? Sequelize.literal(ticketPoloSql(c.poloIds, false)) : {};
  if (c.role === "admin") return {};
  const polos = await ticketPolosOf(c.role, c.userId);
  if (polos) return { [Op.or]: [{ userId: c.userId }, Sequelize.literal(ticketPoloSql(polos, c.role === "relacionamento"))] };
  return { userId: c.userId };
};

const listarConversas = async (args: any, req: Request) => {
  const and: any[] = [{ isHistorical: false }, await ticketWhere(req)];
  if (args.status) and.push({ status: args.status });
  if (args.filaId) and.push({ queueId: args.filaId });
  const where = { [Op.and]: and } as any;
  const byStatus = (await Ticket.count({ where, group: ["status"] })) as unknown as Array<{ status: string; count: any }>;
  const byQueue = (await Ticket.count({ where, group: ["queueId"] })) as unknown as Array<{ queueId: number | null; count: any }>;
  const queueIds = byQueue.map(q => q.queueId).filter(Boolean) as number[];
  const queues = queueIds.length ? await Queue.findAll({ where: { id: { [Op.in]: queueIds } }, attributes: ["id", "name"] }) : [];
  const rows = await Ticket.findAll({ where, attributes: ["id", "status", "queueId", "userId", "segment", "contactId", "updatedAt"], order: [["updatedAt", "DESC"], ["id", "DESC"]], limit: Math.min(Math.max(Number(args.limite) || 20, 1), 50) });
  // the lead of each conversation, only when the caller sees that lead
  const contactIds = [...new Set(rows.map(t => t.contactId).filter(Boolean))];
  const leads = contactIds.length
    ? await Lead.findAll({ where: { [Op.and]: [{ contactId: { [Op.in]: contactIds }, isHistorical: false }, await leadWhere(req, "read")] } as any, attributes: ["id", "contactId"] })
    : [];
  const leadOf = new Map(leads.map(l => [Number(l.contactId), l.id]));
  return {
    porSituacao: Object.fromEntries(byStatus.map(s => [s.status, Number(s.count)])),
    porFila: byQueue.map(q => ({ filaId: q.queueId ?? null, fila: q.queueId ? queues.find(x => x.id === q.queueId)?.name || null : "Sem fila", total: Number(q.count) })),
    conversas: rows.map(t => ({ id: t.id, situacao: t.status, filaId: t.queueId ?? null, responsavelId: t.userId ?? null, segmento: t.segment || "sales", leadId: leadOf.get(Number(t.contactId)) ?? null, atualizadaEm: t.updatedAt }))
  };
};

const lerConversa = async (args: any, req: Request) => {
  const c = callerOf(req);
  const { conversationMessages, maskedConversation, peopleOf } = await import("../ReadingServices/Queue");
  const lead = await leadFor(req, args.leadId, "read");
  const ticket = lead.contactId ? await Ticket.findOne({ where: { contactId: lead.contactId }, attributes: ["id", "userId", "updatedAt"], order: [["updatedAt", "DESC"], ["id", "DESC"]] }) : null;
  if (!ticket) throw new AppError("ERR_MCP_NO_CONVERSATION", 404);
  // the person reads only the conversation the app lets them read (the same check of the conversation screen)
  if (c.kind === "user") {
    const { assertTicketAccess } = await import("../../middleware/canAccessTicket");
    await assertTicketAccess(req, ticket.id, "read");
  }
  const msgs = await conversationMessages(ticket.id, new Date());
  const { names } = await peopleOf(ticket.id, ticket.userId || null);
  // the lead's own name too (the contact may be saved with another one)
  const all = [...names, lead.name].filter(Boolean) as string[];
  return { leadId: lead.id, mensagens: msgs.length, atualizadaEm: ticket.updatedAt, conversa: maskedConversation(msgs, all) };
};

const transferirConversa = async (args: any, req: Request) => {
  if (!args.filaId && !args.responsavelId) throw new AppError("ERR_MCP_TARGET_REQUIRED", 422);
  const ticket = await Ticket.findByPk(args.conversaId, { attributes: ["id", "status"] });
  if (!ticket) throw new AppError("ERR_NO_TICKET_FOUND", 404);
  if (ticket.status === "closed") throw new AppError("ERR_MCP_TICKET_CLOSED", 422);
  if (args.filaId) {
    const queue = await Queue.findByPk(args.filaId, { attributes: ["id", "role"] });
    if (!queue) throw new AppError("ERR_NO_QUEUE_FOUND", 404);
    // to the tutoring the app may call it on another number or move the conversation to the tutor's number: only on the screen
    if (queue.role === "tutoria") throw new AppError("ERR_MCP_TRANSFER_TUTORING", 422);
  }
  const { canWriteTicket } = await import("../../middleware/canAccessTicket");
  const TicketController = await import("../../controllers/TicketController");
  await callRoute(req, [canWriteTicket, TicketController.update], {
    params: { ticketId: String(ticket.id) },
    // the client is never told by the assistant (no message goes out)
    body: { ...(args.filaId ? { queueId: args.filaId } : {}), ...(args.responsavelId ? { userId: args.responsavelId } : {}), notifyClient: false }
  });
  const after = await Ticket.findByPk(ticket.id, { attributes: ["id", "status", "queueId", "userId"] });
  return { conversaId: ticket.id, situacao: after?.status ?? null, filaId: after?.queueId ?? null, responsavelId: after?.userId ?? null };
};

// ------------------------------------------------------------------ management
const verFunil = async (args: any, req: Request) => {
  const { allPipelines, defaultPipelineId, leadsOf, stagesOf } = await import("../CrmServices/Pipelines");
  const id = Number(args.funilId) || (await defaultPipelineId());
  const pipeline = (await allPipelines()).find(p => Number(p.id) === Number(id)) || null;
  if (args.funilId && !pipeline) throw new AppError("ERR_MCP_PIPELINE_NOT_FOUND", 404);
  const stages = await LeadStage.findAll({ where: await stagesOf(id), attributes: ["id", "name", "type", "position"], order: [["position", "ASC"], ["id", "ASC"]] });
  const counts = (await Lead.count({
    where: { [Op.and]: [{ isHistorical: false }, await leadWhere(req, "read"), await leadsOf(id), { stageId: { [Op.in]: stages.map(s => s.id).concat(0) } }] } as any,
    group: ["stageId"]
  })) as unknown as Array<{ stageId: number; count: number | string }>;
  const by = new Map(counts.map(c => [Number(c.stageId), Number(c.count)]));
  const etapas = stages.map(s => ({ etapaId: s.id, etapa: s.name, tipo: s.type, total: by.get(s.id) || 0 }));
  return { funil: pipeline ? { id: pipeline.id, nome: (pipeline as any).name } : null, total: etapas.reduce((t, e) => t + e.total, 0), etapas };
};

const verMetas = async (_args: any, req: Request) => {
  const { buildPoloBoard } = await import("../../controllers/GoalController");
  const board: any = await buildPoloBoard();
  if (!board?.goal) return { meta: null, polos: [], aviso: "Nenhuma meta de semestre ativa." };
  const c = callerOf(req);
  // a token: its polos. A person: every polo, as in the app (every person reads the goals of every polo; owner's decision of 2026-11-25)
  const polos = c.kind === "token" ? c.poloIds : null;
  const rows = ((board.rows || []) as any[]).filter(r => !polos || polos.includes(Number(r.poloId)));
  return {
    meta: { titulo: board.goal.title || null, inicio: board.goal.startsOn || null, fim: board.goal.endsOn || null },
    polos: rows.map(r => ({ poloId: r.poloId, polo: r.name, codigo: r.code || null, alvo: r.target ?? null, feito: r.done ?? 0, falta: r.missing ?? null, percentual: r.pct ?? null, previsao: r.forecast ?? null }))
  };
};

const day = (d: Date): string => d.toISOString().slice(0, 10);
const verIndicadores = async (args: any, req: Request) => {
  const { buildIndicators, cleanIndicatorQuery, assertPseudonymSecret } = await import("../IndicatorServices/Indicators");
  const { remember } = await import("../../helpers/TtlCache");
  assertPseudonymSecret();
  const c = callerOf(req);
  let polos: number[] | null;
  if (c.kind === "token") polos = c.poloIds;
  else {
    const { crmPolosOf } = await import("../../middleware/scope");
    polos = await crmPolosOf(req);
  }
  const now = new Date();
  const query = cleanIndicatorQuery({ de: args.de || day(new Date(now.getTime() - 29 * 86400000)), ate: args.ate || day(now), polo: args.poloId }, polos);
  // the consultant codes are per caller, as in the API (two callers cannot join their data by them)
  const key = c.kind === "token" ? `token:${c.tokenId ?? "legacy"}` : `user:${c.userId}`;
  const cacheKey = ["mcp-indicadores", key, (query.tokenPolos || ["all"]).join(","), query.from, query.to, query.poloId || ""].join("|");
  return remember(cacheKey, 5 * 60000, () => buildIndicators(query, now, key));
};

const verDesempenho = async (args: any, req: Request) => {
  const c = callerOf(req);
  if (c.kind !== "user") throw new AppError("ERR_MCP_ACCOUNT_ONLY", 400);
  const { leadScopeWhere } = await import("../../middleware/scope");
  const scope = (await leadScopeWhere(req)) || {};
  const days = Math.min(Math.max(Number(args.dias) || 30, 1), 90);
  const since = new Date(Date.now() - days * 86400000);
  const mine = c.role === "consultor" ? { ownerId: c.userId } : { ownerId: { [Op.ne]: null } };
  const group = async (where: any) =>
    new Map(((await Lead.count({ where: { [Op.and]: [{ isHistorical: false }, scope, mine, where] } as any, group: ["ownerId"] })) as unknown as any[]).map(r => [Number(r.ownerId), Number(r.count)]));
  const open = await group({ enrolledAt: null, wonAt: null, lostAt: null });
  const enrolled = await group({ enrolledAt: { [Op.gte]: since } });
  const lateRows = (await LeadTask.count({
    where: { doneAt: null, dueAt: { [Op.lt]: new Date() }, ...(c.role === "consultor" ? { userId: c.userId } : { userId: { [Op.ne]: null } }) } as any,
    include: [{ model: Lead, as: "lead", attributes: [], required: true, where: { [Op.and]: [{ isHistorical: false }, scope] } as any }],
    group: ["LeadTask.userId"]
  } as any)) as unknown as any[];
  const late = new Map(lateRows.map(r => [Number(r.userId), Number(r.count)]));
  const ids = [...new Set([...open.keys(), ...enrolled.keys(), ...late.keys()])].filter(id => c.role !== "consultor" || id === c.userId);
  const people = ids.length ? await User.findAll({ where: { id: { [Op.in]: ids } }, attributes: ["id", "name"] }) : [];
  const nameOf = new Map(people.map(p => [p.id, p.name]));
  const equipe = ids
    .filter(id => nameOf.has(id))
    .map(id => ({ usuarioId: id, nome: nameOf.get(id) || null, leadsAbertos: open.get(id) || 0, matriculas: enrolled.get(id) || 0, tarefasAtrasadas: late.get(id) || 0 }))
    .sort((a, b) => b.matriculas - a.matriculas || b.leadsAbertos - a.leadsAbertos);
  return { periodoDias: days, equipe };
};

// ------------------------------------------------------------------ automations, campaigns and posts (always through the route of the screen)
const listarAutomacoes = async (args: any, req: Request) => {
  const isManager = (await import("../../middleware/isManager")).default;
  const StageAutomations = await import("../../controllers/StageAutomationController");
  const r = await callRoute(req, [isManager, StageAutomations.index], { query: args.funilId ? { pipelineId: String(args.funilId) } : {} });
  const stages = new Map(((r.body?.stages || []) as any[]).map(s => [Number(s.id), s.name]));
  // what each one does, by its codes: never the text of a message nor the parameters
  return {
    automacoes: ((r.body?.automations || []) as any[]).map(a => ({
      id: a.id, etapaId: a.stageId, etapa: stages.get(Number(a.stageId)) || null, quando: a.when, esperaMinutos: a.delayMinutes ?? 0, acao: a.action, ativa: !!a.active, esperando: a.waiting ?? 0
    }))
  };
};

const ligarDesligarAutomacao = async (args: any, req: Request) => {
  if (args.confirmar !== true) throw new AppError("ERR_MCP_CONFIRM_REQUIRED", 400);
  const isManager = (await import("../../middleware/isManager")).default;
  const StageAutomations = await import("../../controllers/StageAutomationController");
  const r = await callRoute(req, [isManager, StageAutomations.update], { params: { id: String(args.automacaoId) }, body: { active: args.ligar === true } });
  return { automacaoId: args.automacaoId, ativa: !!r.body?.active };
};

const criarCampanhaRascunho = async (args: any, req: Request) => {
  const { campaignStaff } = await import("../CampaignServices/Access");
  const Campaign = await import("../../controllers/CampaignController");
  // no date and no status: the campaign stays a draft (with a date it would start by itself); a person sends it from the screen
  const r = await callRoute(req, [campaignStaff, Campaign.store], {
    body: { name: args.nome, objective: args.objetivo, message: args.mensagem, ...(args.listaId ? { contactListId: args.listaId } : {}) }
  });
  return { campanhaId: r.body?.id ?? null, situacao: r.body?.status || "draft", link: "/campaigns" };
};

const DEFAULT_KIND: Record<string, string> = { instagram: "image", facebook: "text", tiktok: "video" };
const agendarPostRascunho = async (args: any, req: Request) => {
  const isManager = (await import("../../middleware/isManager")).default;
  const Post = await import("../../controllers/PostController");
  if (args.data && Number.isNaN(new Date(args.data).getTime())) throw new AppError("ERR_INVALID_DATE", 400);
  // status "draft" always: the queue never takes it (only "scheduled" goes out)
  const r = await callRoute(req, [isManager, Post.store], {
    body: { network: args.rede, kind: args.tipo || DEFAULT_KIND[args.rede], caption: args.legenda, scheduledAt: args.data || null, status: "draft" }
  });
  return { publicacaoId: r.body?.id ?? null, situacao: r.body?.status || "draft" };
};

const RUNNERS: Record<string, (args: any, req: Request) => Promise<any>> = {
  buscar_lead: buscarLead,
  ver_lead: verLead,
  mover_etapa: moverEtapa,
  atribuir_responsavel: atribuirResponsavel,
  adicionar_etiqueta: changeTag(true),
  remover_etiqueta: changeTag(false),
  adicionar_nota: adicionarNota,
  criar_tarefa: criarTarefa,
  listar_tarefas: listarTarefas,
  concluir_tarefa: concluirTarefa,
  listar_conversas: listarConversas,
  ler_conversa: lerConversa,
  transferir_conversa: transferirConversa,
  ver_funil: verFunil,
  ver_metas: verMetas,
  ver_indicadores: verIndicadores,
  ver_desempenho: verDesempenho,
  listar_automacoes: listarAutomacoes,
  ligar_desligar_automacao: ligarDesligarAutomacao,
  criar_campanha_rascunho: criarCampanhaRascunho,
  agendar_post_rascunho: agendarPostRascunho,
  ...AGENT_RUNNERS
};

export const runTool = (req: Request) => (tool: McpToolDef, args: any): Promise<any> => {
  const run = RUNNERS[tool.name];
  if (!run) throw new AppError("ERR_MCP_UNKNOWN_TOOL", 400);
  return run(args, req);
};
