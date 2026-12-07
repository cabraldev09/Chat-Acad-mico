import { Op } from "sequelize";

import AppError from "../../errors/AppError";
import ChatFlow from "../../models/ChatFlow";
import Lead from "../../models/Lead";
import LeadStage from "../../models/LeadStage";
import LeadTag from "../../models/LeadTag";
import LeadTask from "../../models/LeadTask";
import StageAutomation from "../../models/StageAutomation";
import StageAutomationRun from "../../models/StageAutomationRun";
import Tag from "../../models/Tag";
import PoloMember from "../../models/PoloMember";
import Ticket from "../../models/Ticket";
import User from "../../models/User";
import { fire } from "../../helpers/Fire";
import { roleOf } from "../../helpers/Roles";
import { logger } from "../../utils/logger";
import { addActivity, changeStage, pickOwner } from "./LeadCore";
import { cleanTaskNote, cleanTaskPriority } from "./TaskRules";
import { isWonOrEnrolled } from "../FlowServices/FlowStage";

// Automations by column of the funnel ("funil digital"). Each trigger belongs to one column: when a lead enters it (or is created in
// it), right away or after some time still in it, the trigger does one thing. Every run is kept (StageAutomationRuns): the ones that
// wait for their time survive a restart, and the lead's history says what was done. A trigger never sends a message by itself: to talk
// to the lead it starts a published flow, which already follows the 24 h window of the official API and the approved templates.

export const ACTIONS = ["create_task", "set_owner", "add_tag", "remove_tag", "move_stage", "run_flow", "add_note"] as const;
export type StageAction = typeof ACTIONS[number];
export const WHEN = ["enter", "created"] as const;
const TASK_TYPES = ["ligar", "whatsapp", "email", "visita", "proposta", "documentos", "matricula", "outro"];
// at most this long a wait (90 days) and this many leads at once when the trigger is applied to who is already in the column
const MAX_DELAY = 90 * 24 * 60;
export const MAX_APPLY = 2000;
// a chain of triggers (a trigger that moves the lead to a column whose trigger moves it back...) stops here
const MAX_PER_LEAD_MINUTE = 6;

const num = (v: any): number | null => (Number.isInteger(Number(v)) && Number(v) > 0 ? Number(v) : null);

// Polo isolation (G-03): the coordination works only inside its polos. polos = the polos of whoever saves or created the trigger;
// null = the administration (no limit, the behaviour of the triggers is unchanged).
// - saving: the condition "polo" is required and is one of those polos; "passar para" only to someone of the team of that polo;
// - running: a trigger created by the coordination never touches a lead outside the polos of who created it, and its round of
//   owners is the team of the lead's polo.
export const teamOfPolo = async (poloId: number): Promise<number[]> =>
  (await PoloMember.findAll({ where: { poloId }, attributes: ["userId"] })).map(m => m.userId);

// the polos that limit a trigger when it runs. null = no limit, ONLY when the trigger was made by an administrator. A trigger of the coordination is
// limited to its polos. Fail safe: if the creator is gone (no id, an account deleted) or is no longer the coordination or an administrator, the trigger
// reaches only the polo of its own condition, and with no polo condition it reaches nobody (it does not run).
export const polosOfAutomation = async (a: StageAutomation): Promise<number[] | null> => {
  const u = a.createdBy ? await User.findByPk(a.createdBy, { attributes: ["id", "profile", "role"] }) : null;
  const role = u ? roleOf(u) : null;
  if (role === "admin") return null;
  if (role === "coordenacao") return (await PoloMember.findAll({ where: { userId: u!.id }, attributes: ["poloId"] })).map(m => m.poloId);
  const own = Number((a.conditions || {}).poloId);
  return Number.isInteger(own) && own > 0 ? [own] : [];
};

export const insidePolos = (polos: number[] | null, lead: Pick<Lead, "poloId">): boolean => polos === null || (!!lead.poloId && polos.includes(Number(lead.poloId)));

// what the person sent, cleaned; throws when something required is missing
export const cleanAutomation = async (body: any, stage: LeadStage, polos: number[] | null = null): Promise<Partial<StageAutomation>> => {
  const action = String(body?.action || "") as StageAction;
  if (!ACTIONS.includes(action)) throw new AppError("ERR_AUTOMATION_ACTION");
  const when = WHEN.includes(body?.when) ? body.when : "enter";
  const delayMinutes = Math.max(0, Math.min(MAX_DELAY, Math.round(Number(body?.delayMinutes) || 0)));
  const c = body?.conditions || {};
  const conditions: Record<string, any> = {};
  if (num(c.courseId)) conditions.courseId = num(c.courseId);
  if (num(c.poloId)) conditions.poloId = num(c.poloId);
  if (c.source && String(c.source).trim()) conditions.source = String(c.source).trim().slice(0, 60);
  if (polos) {
    if (!conditions.poloId) throw new AppError("ERR_AUTOMATION_POLO");
    if (!polos.includes(conditions.poloId)) throw new AppError("ERR_NO_PERMISSION", 403);
  }
  const p = body?.params || {};
  const params: Record<string, any> = {};
  if (action === "create_task") {
    params.title = String(p.title || "").trim().slice(0, 160);
    if (!params.title) throw new AppError("ERR_AUTOMATION_PARAMS");
    params.type = TASK_TYPES.includes(p.type) ? p.type : "outro";
    params.dueMinutes = Math.max(0, Math.min(MAX_DELAY, Math.round(Number(p.dueMinutes) || 60)));
    // what the consultant should not forget, and how urgent it is (shown on the card and in the conversation)
    const note = cleanTaskNote(p.note);
    if (note) params.note = note;
    params.priority = cleanTaskPriority(p.priority, "normal");
  } else if (action === "set_owner") {
    // none = the round of the consultants
    if (num(p.userId)) {
      if (!(await User.findByPk(num(p.userId) as number, { attributes: ["id"] }))) throw new AppError("ERR_AUTOMATION_PARAMS");
      if (polos && !(await teamOfPolo(conditions.poloId)).includes(num(p.userId) as number)) throw new AppError("ERR_NO_PERMISSION", 403);
      params.userId = num(p.userId);
    }
  } else if (action === "add_tag" || action === "remove_tag") {
    if (!num(p.tagId) || !(await Tag.findByPk(num(p.tagId) as number, { attributes: ["id"] }))) throw new AppError("ERR_AUTOMATION_PARAMS");
    params.tagId = num(p.tagId);
  } else if (action === "move_stage") {
    const to = num(p.stageId) ? await LeadStage.findByPk(num(p.stageId) as number, { attributes: ["id", "type", "pipelineId"] }) : null;
    // never to the column itself, never to "Matriculado" (only the confirmed enrollment gets there)
    if (!to || to.id === stage.id || to.type === "won") throw new AppError("ERR_AUTOMATION_PARAMS");
    params.stageId = to.id;
    params.onlyIfNoReply = !!p.onlyIfNoReply;
    if (to.type === "lost") params.lostReason = String(p.lostReason || "Sem resposta").slice(0, 60);
  } else if (action === "run_flow") {
    const flow = num(p.flowId) ? await ChatFlow.findByPk(num(p.flowId) as number, { attributes: ["id"] }) : null;
    if (!flow) throw new AppError("ERR_AUTOMATION_PARAMS");
    params.flowId = flow.id;
  } else if (action === "add_note") {
    params.text = String(p.text || "").trim().slice(0, 1000);
    if (!params.text) throw new AppError("ERR_AUTOMATION_PARAMS");
  }
  return { action, when, delayMinutes, conditions, params };
};

export const conditionsMatch = (conditions: Record<string, any> | null | undefined, lead: Lead): boolean => {
  const c = conditions || {};
  if (c.courseId && Number(lead.courseId) !== Number(c.courseId)) return false;
  if (c.poloId && Number(lead.poloId) !== Number(c.poloId)) return false;
  if (c.source && String(lead.source || "").toLowerCase() !== String(c.source).toLowerCase()) return false;
  return true;
};

// the open conversation where a flow talks to the lead (never a copied history nor a group)
const ticketOf = async (lead: Lead): Promise<number | null> => {
  if (!lead.contactId) return null;
  const t = await Ticket.findOne({ where: { contactId: lead.contactId, status: { [Op.in]: ["open", "pending"] }, isGroup: false, isHistorical: false } as any, order: [["updatedAt", "DESC"]], attributes: ["id"] });
  return t ? t.id : null;
};

const recent = new Map<number, number[]>();
const tooMany = (leadId: number): boolean => {
  const now = Date.now();
  const list = (recent.get(leadId) || []).filter(t => now - t < 60000);
  if (list.length >= MAX_PER_LEAD_MINUTE) return true;
  list.push(now);
  recent.set(leadId, list);
  if (recent.size > 5000) recent.clear();
  return false;
};

// does the thing; returns what to write in the history, or throws a short reason to skip
const perform = async (a: StageAutomation, lead: Lead, run: StageAutomationRun, polos: number[] | null): Promise<string> => {
  const p = a.params || {};
  switch (a.action as StageAction) {
    case "create_task": {
      const userId = lead.ownerId || null;
      if (!userId) throw new Error("lead sem responsável para a tarefa");
      await LeadTask.findOrCreate({
        where: { automationKey: `stage-auto:${a.id}:${run.id}` },
        defaults: { automationKey: `stage-auto:${a.id}:${run.id}`, leadId: lead.id, userId, type: p.type || "outro", title: p.title, note: p.note || null, priority: p.priority || "normal", dueAt: new Date(Date.now() + (Number(p.dueMinutes) || 0) * 60000) } as any
      });
      return `criou a tarefa “${p.title}”`;
    }
    case "set_owner": {
      // the coordination's trigger: the owner is of the team of the lead's polo (the round too)
      const team = polos ? await teamOfPolo(Number(lead.poloId)) : null;
      if (team && p.userId && !team.includes(Number(p.userId))) throw new Error("responsável fora da equipe do polo do lead");
      const ownerId = p.userId ? Number(p.userId) : await pickOwner(team || undefined);
      if (!ownerId) throw new Error("ninguém disponível no rodízio");
      if (ownerId === lead.ownerId) return "manteve o responsável";
      const before = lead.ownerId;
      lead.set({ ownerId });
      await lead.update({ ownerId });
      const { syncHandoffTasks } = await import("./HandoffTasks");
      await syncHandoffTasks(lead.contactId, before).catch(() => undefined);
      const u = await User.findByPk(ownerId, { attributes: ["name"] });
      return `passou o lead para ${u ? u.name : "outra pessoa"}`;
    }
    case "add_tag": {
      const [, added] = await LeadTag.findOrCreate({ where: { leadId: lead.id, tagId: Number(p.tagId) }, defaults: { leadId: lead.id, tagId: Number(p.tagId) } as any });
      if (added) fire("field.changed", { leadId: lead.id, contactId: lead.contactId, field: "tag", tagId: Number(p.tagId) });
      const t = await Tag.findByPk(Number(p.tagId), { attributes: ["name"] });
      return `pôs a etiqueta “${t ? t.name : p.tagId}”`;
    }
    case "remove_tag": {
      await LeadTag.destroy({ where: { leadId: lead.id, tagId: Number(p.tagId) } });
      const t = await Tag.findByPk(Number(p.tagId), { attributes: ["name"] });
      return `tirou a etiqueta “${t ? t.name : p.tagId}”`;
    }
    case "move_stage": {
      // "se não responder": the lead wrote since the run was planned, so it stays
      if (p.onlyIfNoReply && lead.lastInboundAt && new Date(lead.lastInboundAt) > new Date(run.createdAt)) throw new Error("o lead respondeu");
      const to = await LeadStage.findByPk(Number(p.stageId), { attributes: ["id", "name", "type"] });
      if (!to) throw new Error("etapa de destino não existe mais");
      // the skip goes to the history of the automation (X-1)
      if (await isWonOrEnrolled(lead.id)) throw new Error("pulado por “matriculado”");
      await changeStage(lead.id, to.id, null, to.type === "lost" ? { lostReason: p.lostReason || "Sem resposta", lostNote: "Movido pela automação da etapa." } : {});
      return `moveu para “${to.name}”`;
    }
    case "run_flow": {
      const flow = await ChatFlow.findByPk(Number(p.flowId), { attributes: ["id", "name", "status"] });
      if (!flow || flow.status !== "published") throw new Error("fluxo não publicado");
      const ticketId = await ticketOf(lead);
      if (!ticketId) throw new Error("sem conversa aberta");
      const { startFlowForTicket } = await import("../FlowServices/Runner");
      if (!(await startFlowForTicket(flow.id, ticketId))) throw new Error("o fluxo não começou");
      return `iniciou o fluxo “${flow.name}”`;
    }
    case "add_note":
      return `anotou: ${String(p.text).slice(0, 300)}`;
    default:
      throw new Error("ação desconhecida");
  }
};

// runs one planned run, if the lead is still where the trigger expects it
export const processRun = async (run: StageAutomationRun): Promise<string> => {
  // taken by one process only (the worker and the immediate run never do the same run twice)
  const [taken] = await StageAutomationRun.update({ status: "running" }, { where: { id: run.id, status: "pending" } });
  if (!taken) return "taken";
  const finish = (status: string, note: string | null) => StageAutomationRun.update({ status, note: note ? note.slice(0, 200) : null }, { where: { id: run.id } });
  try {
    const a = await StageAutomation.findByPk(run.automationId);
    const lead = await Lead.findByPk(run.leadId);
    if (!a || !a.active) { await finish("skipped", "automação desligada"); return "skipped"; }
    if (!lead) { await finish("skipped", "lead não existe mais"); return "skipped"; }
    if (Number(lead.stageId) !== Number(a.stageId)) { await finish("skipped", "o lead saiu da etapa"); return "skipped"; }
    if (lead.isHistorical) { await finish("skipped", "lead do histórico"); return "skipped"; }
    if (!conditionsMatch(a.conditions, lead)) { await finish("skipped", "fora das condições"); return "skipped"; }
    const polos = await polosOfAutomation(a);
    if (!insidePolos(polos, lead)) { await finish("skipped", "lead fora dos polos de quem criou a automação"); return "skipped"; }
    if (tooMany(lead.id)) { await finish("skipped", "muitas automações seguidas neste lead"); return "skipped"; }
    let did: string;
    try {
      did = await perform(a, lead, run, polos);
    } catch (err) {
      await finish("skipped", String((err as Error)?.message || err));
      return "skipped";
    }
    await a.update({ runCount: a.runCount + 1, lastRunAt: new Date() });
    const stage = await LeadStage.findByPk(a.stageId, { attributes: ["name"] });
    await addActivity(lead.id, null, "system", `Automação da etapa “${stage ? stage.name : ""}”: ${did}.`, { stageAutomationId: a.id, runId: run.id });
    await finish("done", did);
    return "done";
  } catch (err) {
    logger.warn(`stage automation run ${run.id}: ${err}`);
    await finish("failed", String(err)).catch(() => undefined);
    return "failed";
  }
};

// plans one run for a lead (one waiting run per trigger and lead: the unique index) and, when it is due now, does it at once
const plan = async (a: StageAutomation, leadId: number, dueAt: Date): Promise<StageAutomationRun | null> => {
  try {
    // entering the column again starts the wait again (the time counts from the last entry)
    await StageAutomationRun.destroy({ where: { automationId: a.id, leadId, status: "pending" } });
    return await StageAutomationRun.create({ automationId: a.id, leadId, status: "pending", dueAt } as any);
  } catch (err) {
    // the same run planned at the same moment by another entry: one is enough
    return null;
  }
};

// a lead entered a column (created = it was created in it): the triggers of the column are planned. The caller runs it after its
// transaction is committed (helpers/TransactionContext afterCommit), so the lead read here is the one saved
export const onStageEntered = (leadId: number, stageId: number, created = false): void => {
  (async () => {
    const list = await StageAutomation.findAll({ where: { stageId, active: true, when: created ? { [Op.in]: ["enter", "created"] } : "enter" } as any, order: [["position", "ASC"], ["id", "ASC"]] });
    if (!list.length) return;
    const lead = await Lead.findByPk(leadId);
    if (!lead || lead.isHistorical) return;
    for (const a of list) {
      if (!conditionsMatch(a.conditions, lead)) continue;
      // eslint-disable-next-line no-await-in-loop
      if (!insidePolos(await polosOfAutomation(a), lead)) continue;
      // eslint-disable-next-line no-await-in-loop
      const run = await plan(a, leadId, new Date(Date.now() + a.delayMinutes * 60000));
      // eslint-disable-next-line no-await-in-loop
      if (run && !a.delayMinutes) await processRun(run);
    }
  })().catch(err => logger.warn(`stage automations ${stageId}: ${err}`));
};

// the leads now in the column that the trigger would take (for "Aplicar também aos que já estão nesta etapa")
const leadsIn = async (a: StageAutomation): Promise<Lead[]> => {
  const polos = await polosOfAutomation(a);
  const leads = await Lead.findAll({ where: { stageId: a.stageId, isHistorical: false, ...(polos ? { poloId: { [Op.in]: polos.length ? polos : [0] } } : {}) } as any, attributes: ["id", "courseId", "poloId", "source"], order: [["id", "ASC"]], limit: MAX_APPLY + 1 });
  return leads.filter(l => conditionsMatch(a.conditions, l));
};

export const previewApply = async (a: StageAutomation): Promise<{ count: number; over: boolean }> => {
  const leads = await leadsIn(a);
  return { count: Math.min(leads.length, MAX_APPLY), over: leads.length > MAX_APPLY };
};

// plans the trigger for the leads already in the column, due now (the worker does them a few at a time)
export const applyToExisting = async (a: StageAutomation): Promise<number> => {
  const leads = (await leadsIn(a)).slice(0, MAX_APPLY);
  let n = 0;
  for (const l of leads) {
    // eslint-disable-next-line no-await-in-loop
    if (await plan(a, l.id, new Date())) n += 1;
  }
  return n;
};

// the worker: the runs whose time came
export const runDue = async (limit = 100): Promise<number> => {
  const due = await StageAutomationRun.findAll({ where: { status: "pending", dueAt: { [Op.lte]: new Date() } } as any, order: [["dueAt", "ASC"]], limit });
  for (const run of due) {
    // eslint-disable-next-line no-await-in-loop
    await processRun(run);
  }
  // a run left "running" by a restart in the middle is not repeated (it may have done its part): it is marked as such
  await StageAutomationRun.update({ status: "failed", note: "interrompida por um reinício" }, { where: { status: "running", updatedAt: { [Op.lt]: new Date(Date.now() - 15 * 60000) } } as any });
  return due.length;
};
