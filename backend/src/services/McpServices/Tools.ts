import { Request } from "express";
import { Op } from "sequelize";

import AppError from "../../errors/AppError";
import { apiCaller } from "../../middleware/apiScope";
import Lead from "../../models/Lead";
import LeadStage from "../../models/LeadStage";
import Polo from "../../models/Polo";
import Course from "../../models/Course";
import Ticket from "../../models/Ticket";
import { McpToolDef, leadSummary } from "./Catalog";

// What each MCP tool does, with the same code as the API v1 (controllers/ApiV1CrmController, services/ReadingServices/Queue). The scope
// was checked before (Protocol); the polos of the token are checked here, by the same scopedLead of the API v1: a lead of another polo
// answers as a lead that does not exist.

const polosOf = (req: Request): number[] | null => apiCaller(req).poloIds;
const inPolos = (polos: number[] | null) => (polos ? { poloId: { [Op.in]: polos.length ? polos : [0] } } : {});

const buscarLead = async (args: any, req: Request) => {
  const text = String(args.busca || "").trim();
  const digits = text.replace(/\D/g, "");
  const or: any[] = [];
  // a name: at least 3 letters (a search of one letter would list the whole base); a phone: at least 4 digits
  if (text.replace(/[^\p{L}]/gu, "").length >= 3) or.push({ name: { [Op.iLike]: `%${text.replace(/[%_\\]/g, "")}%` } });
  if (digits.length >= 4) or.push({ phone: { [Op.like]: `%${digits}%` } });
  if (!or.length) return { leads: [], aviso: "Use pelo menos 3 letras do nome ou 4 dígitos do telefone." };
  const rows = await Lead.findAll({
    where: { isHistorical: false, ...inPolos(polosOf(req)), [Op.or]: or } as any,
    attributes: ["id", "stageId", "pipelineId", "poloId", "courseId", "ownerId", "enrolledAt", "createdAt", "updatedAt"],
    include: [
      { model: LeadStage, as: "stage", attributes: ["id", "name", "type"] },
      { model: Polo, as: "polo", attributes: ["id", "name"] },
      { model: Course, as: "course", attributes: ["id", "name"] }
    ],
    order: [["updatedAt", "DESC"]],
    limit: Math.min(Math.max(Number(args.limite) || 10, 1), 20)
  });
  return { leads: rows.map(r => leadSummary(r.get({ plain: true }))) };
};

const moverEtapa = async (args: any, req: Request) => {
  const { moveLeadStage } = await import("../../controllers/ApiV1CrmController");
  const moved = await moveLeadStage(req, args.leadId, { stageId: args.etapaId, chave: args.chave, lostReason: args.motivoPerda });
  const stage = await LeadStage.findByPk(moved.stageId, { attributes: ["id", "name", "type"] });
  return { leadId: moved.id, etapa: stage ? { id: stage.id, nome: stage.name, tipo: stage.type } : { id: moved.stageId }, funilId: moved.pipelineId };
};

const criarTarefa = async (args: any, req: Request) => {
  const { createLeadTask } = await import("../../controllers/ApiV1CrmController");
  const t = await createLeadTask(req, args.leadId, { title: args.titulo, dueAt: args.prazo, type: args.tipo, userId: args.responsavelId });
  return { tarefa: { id: t.id, leadId: t.leadId, titulo: t.title, tipo: t.type, prazo: t.dueAt, responsavelId: t.userId } };
};

const verFunil = async (args: any, req: Request) => {
  const { allPipelines, defaultPipelineId, leadsOf, stagesOf } = await import("../../services/CrmServices/Pipelines");
  const id = Number(args.funilId) || (await defaultPipelineId());
  const pipeline = (await allPipelines()).find(p => Number(p.id) === Number(id)) || null;
  if (args.funilId && !pipeline) throw new AppError("ERR_MCP_PIPELINE_NOT_FOUND", 404);
  const stages = await LeadStage.findAll({ where: await stagesOf(id), attributes: ["id", "name", "type", "position"], order: [["position", "ASC"], ["id", "ASC"]] });
  const counts = (await Lead.count({
    where: { [Op.and]: [{ isHistorical: false }, inPolos(polosOf(req)), await leadsOf(id), { stageId: { [Op.in]: stages.map(s => s.id).concat(0) } }] } as any,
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
  const polos = polosOf(req);
  const rows = ((board.rows || []) as any[]).filter(r => !polos || polos.includes(Number(r.poloId)));
  return {
    meta: { titulo: board.goal.title || null, inicio: board.goal.startsOn || null, fim: board.goal.endsOn || null },
    polos: rows.map(r => ({ poloId: r.poloId, polo: r.name, codigo: r.code || null, alvo: r.target ?? null, feito: r.done ?? 0, falta: r.missing ?? null, percentual: r.pct ?? null, previsao: r.forecast ?? null }))
  };
};

const lerConversa = async (args: any, req: Request) => {
  const { scopedLead } = await import("../../controllers/ApiV1CrmController");
  const { conversationMessages, maskedConversation, peopleOf } = await import("../ReadingServices/Queue");
  const lead = await scopedLead(req, args.leadId);
  const ticket = lead.contactId ? await Ticket.findOne({ where: { contactId: lead.contactId }, attributes: ["id", "userId", "updatedAt"], order: [["updatedAt", "DESC"], ["id", "DESC"]] }) : null;
  if (!ticket) throw new AppError("ERR_MCP_NO_CONVERSATION", 404);
  const msgs = await conversationMessages(ticket.id, new Date());
  const { names } = await peopleOf(ticket.id, ticket.userId || null);
  // the lead's own name too (the contact may be saved with another one)
  const all = [...names, lead.name].filter(Boolean) as string[];
  return { leadId: lead.id, mensagens: msgs.length, atualizadaEm: ticket.updatedAt, conversa: maskedConversation(msgs, all) };
};

const RUNNERS: Record<string, (args: any, req: Request) => Promise<any>> = {
  buscar_lead: buscarLead,
  mover_etapa: moverEtapa,
  criar_tarefa: criarTarefa,
  ver_funil: verFunil,
  ver_metas: verMetas,
  ler_conversa: lerConversa
};

export const runTool = (req: Request) => (tool: McpToolDef, args: any): Promise<any> => {
  const run = RUNNERS[tool.name];
  if (!run) throw new AppError("ERR_MCP_UNKNOWN_TOOL", 400);
  return run(args, req);
};
