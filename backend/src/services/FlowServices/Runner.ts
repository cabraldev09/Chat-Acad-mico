import { withInstitutionOf } from "../../helpers/Institution";
import { Outcome, flowCode, httpStatus, outcomesOf } from "../../helpers/FlowErrors";
import { robotMayTalk } from "../../helpers/AgentScope";
import { Op } from "sequelize";

import AiAgent from "../../models/AiAgent";
import ChatFlow from "../../models/ChatFlow";
import Message from "../../models/Message";
import ChatFlowRun from "../../models/ChatFlowRun";
import ChatFlowStat from "../../models/ChatFlowStat";
import Ticket from "../../models/Ticket";
import { logger } from "../../utils/logger";
import ShowTicketService from "../TicketServices/ShowTicketService";
import { Effects, RunState, StepResult, advance, firstNode, resume } from "./Engine";
import { parseEntry, pickEntryFlow } from "./Entry";
import { FlowContext, ticketEffects } from "./Effects";
import { debounce } from "./Debounce";
import { claimAi, releaseAi } from "./Claim";
import { handoffToHuman } from "../AiServices/Handoff";
import { agentForTicketInstitution } from "../AiServices/RunAiAgent";
import { cleanStage } from "./StageSpec";
import { Graph, parseGraph } from "./Graph";
import emitTicketUpdate from "../TicketServices/EmitTicketUpdate";
import { noteAutomation } from "../AutomationServices/AutomationTrace";
import { isBlockedContact } from "../InboundServices/BlockedInbound";
import { startDelayOf } from "../../helpers/ReplyPace";
import { inflight, settleInflight } from "./Inflight";

// how a flow starts (first message, keyword, any message...): FlowServices/Entry
export { parseEntry } from "./Entry";
export type { FlowEntry } from "./Entry";

export const hasActiveAiAgent = async (): Promise<boolean> => (await AiAgent.count({ where: { active: true } as any })) > 0;

// counters shown over the blocks of the flow: who passed, and (A1) how it went there: ok, a warning or an error with its code
const bump = async (flowId: number, nodeId: string, outcome?: Outcome): Promise<void> => {
  try {
    const [row] = await ChatFlowStat.findOrCreate({ where: { flowId, nodeId }, defaults: { flowId, nodeId, entered: 0 } as any });
    if (!outcome) {
      await row.increment("entered");
      return;
    }
    if (outcome.kind === "ok") await row.increment("succeeded");
    else if (outcome.kind === "warn") await row.increment("warned");
    else {
      await row.increment("failed");
      // only the code of the closed list and the HTTP status (never the message of the error)
      await row.update({ lastErrorCode: flowCode(outcome.code), lastErrorStatus: httpStatus(outcome.status), lastErrorAt: new Date() } as any);
    }
  } catch (err) {
    logger.warn(`flow stats: ${err}`);
  }
};

const recordOutcomes = async (flowId: number, path: string[], outcomes?: Outcome[]): Promise<void> => {
  for (const o of outcomesOf(path, outcomes)) {
    // eslint-disable-next-line no-await-in-loop
    await bump(flowId, o.node, o);
  }
};

const record = async (flow: ChatFlow, step: StepResult, started: boolean, crmBefore: boolean): Promise<void> => {
  if (started) await bump(flow.id, "__start");
  for (const id of step.path) {
    // eslint-disable-next-line no-await-in-loop
    await bump(flow.id, id);
  }
  await recordOutcomes(flow.id, step.path, step.outcomes);
  if (step.status === "done") await bump(flow.id, "__done");
  if (step.status === "handoff") await bump(flow.id, "__handoff");
  if (step.state.vars.__crm && !crmBefore) await bump(flow.id, "__crm");
};

const save = async (run: ChatFlowRun, step: StepResult): Promise<void> => {
  await run.update({
    nodeId: step.state.nodeId,
    vars: JSON.stringify(step.state.vars),
    tries: step.state.tries,
    status: step.status === "waiting" ? "waiting" : step.status === "delayed" ? "delayed" : step.status === "handoff" ? "handoff" : "done",
    // a message that arrived while the AI was thinking set the time of the next answer: saving the turn must not erase it
    ...(step.status === "waiting" ? {} : { resumeAt: step.status === "delayed" ? step.resumeAt : null })
  } as any);
};

const stateOf = (run: ChatFlowRun): RunState => {
  let vars = {};
  try {
    vars = JSON.parse(run.vars || "{}");
  } catch (e) {
    vars = {};
  }
  return { nodeId: run.nodeId, vars, tries: run.tries || 0 };
};

// a flow that ended hands the ticket back to the rest of the automation; an agent in blocks that ended does not start over at the
// next message (a person, or another automation, goes on)
const release = async (ticket: Ticket, step: StepResult, flow?: ChatFlow): Promise<void> => {
  if (step.status !== "done" && step.status !== "handoff") return;
  // an agent that handed over (or ended) stops answering; an "end" block marked "keep attending" leaves it on, so the person who comes
  // back tomorrow ("I'll think about it", "I'll send the transcript later") is attended again by a new run
  let keep = false;
  if (flow?.kind === "agent" && step.status === "done") {
    const last = parseGraph(flow.published).nodes.find(n => n.id === step.path[step.path.length - 1]);
    keep = !!last && last.type === "end" && last.data?.resume === true && !last.data?.close;
  }
  await ticket.update({ chatbotNodeId: -1, ...(flow?.kind === "agent" && !keep ? { aiActive: false } : {}) });
  // the agent left the conversation: the chat and the lists drop the "IA atendendo" mark
  if (flow?.kind === "agent" && !keep) await emitTicketUpdate(ticket.id);
};


// (vars.__manualBy: the person who ran it by hand; the automation talks on a conversation that person attends)
const contextOf = (flow: ChatFlow, vars?: Record<string, any>): FlowContext => ({ flowId: flow.id, agentId: flow.agentId, manualBy: Number(vars?.__manualBy) || null });

// how long to wait for more messages of the same burst before an AI stage answers (the setting of the agent that talks)
const waitOf = async (flow: ChatFlow, nodeId: string | null): Promise<number> => {
  const node = parseGraph(flow.published).nodes.find(n => n.id === nodeId);
  const id = (node ? cleanStage(node.data).agentId : null) || flow.agentId;
  const agent = id ? await AiAgent.findByPk(id) : null;
  return agent?.waitSeconds ?? 4;
};

// (vars: the values the run starts with, e.g. the fields of the webhook that started it ({{webhook.campo}}) or who ran it by hand)
const startRun = async (flow: ChatFlow, ticket: Ticket, fx?: Effects, pending?: string | null, vars: Record<string, any> = {}): Promise<void> => {
  if (flow.agentId && !(await agentForTicketInstitution(ticket, flow.agentId))) {
    noteAutomation(ticket.id, "o roteiro com IA não começou: o agente pertence a outra universidade da conversa ou está em \"Só acompanha\"");
    return;
  }
  const graph = parseGraph(flow.published);
  const start = firstNode(graph);
  if (!start) return;
  const run = await ChatFlowRun.create({ flowId: flow.id, ticketId: ticket.id, contactId: ticket.contactId, version: flow.version, status: "waiting", vars: JSON.stringify(vars) } as any);
  // while the flow talks, the old menu of the chatbot stays out of it
  await ticket.update({ chatbotNodeId: -1 });
  const effects = fx || ticketEffects(ticket, flow.name, contextOf(flow, vars));
  inflight.add(ticket.id);
  try {
    const step = await advance(graph, start.id, { nodeId: null, vars: { ...vars }, tries: 0, pending: pending ?? null }, effects);
    if (flow.kind !== "agent") {
      noteAutomation(ticket.id, `o fluxo "${flow.name}" (nº ${flow.id}, ${flow.whatsappId ? `da conexão ${flow.whatsappId}` : "de todas as conexões"}, entrada "${parseEntry(flow.entry).type}") começou e ${step.status === "done" ? "terminou" : step.status === "waiting" ? "ficou esperando a resposta da pessoa" : step.status === "handoff" ? "passou para a equipe" : "ficou em espera"} passando por ${step.path.length} bloco(s)`);
    }
    // the conversation is released before the run says "done": a message that arrives in between never finds the run ended with the
    // AI still on (it started the agent over)
    await release(ticket, step, flow);
    await save(run, step);
    await record(flow, step, true, false);
  } catch (err) {
    await failRun(run, ticket, flow, effects, err);
  } finally {
    inflight.delete(ticket.id);
  }
};

// Something broke while the flow was running (not the AI call, which has its own handling): the run ends, and an agent hands the
// conversation to the team instead of leaving the person without an answer and without a destination.
const failRun = async (run: ChatFlowRun, ticket: Ticket, flow: ChatFlow, effects: Effects, err: unknown): Promise<void> => {
  logger.error(`Flow ${flow.id} failed on ticket ${ticket.id}: ${err}`);
  // A1: the block that threw counts its error (and the blocks before it, their passage)
  const failedStep = (err as any)?.flowStep;
  if (failedStep && Array.isArray(failedStep.path)) {
    for (const id of failedStep.path) {
      // eslint-disable-next-line no-await-in-loop
      await bump(flow.id, id);
    }
    await recordOutcomes(flow.id, failedStep.path, failedStep.outcomes);
  }
  noteAutomation(ticket.id, `o roteiro "${flow.name}" parou por um erro: ${(err as any)?.response?.data?.error?.message || (err as any)?.message || err}`);
  await run.update({ status: "done", resumeAt: null } as any).catch(() => undefined);
  if (flow.kind !== "agent" || !flow.agentId) return;
  const agent = await agentForTicketInstitution(ticket, flow.agentId);
  if (!agent) return;
  await effects.say(agent.handoffMessage || "Vou chamar um de nossos atendentes. Um momento, por favor.").catch(() => undefined);
  await handoffToHuman(ticket.id, agent, "sem_resposta", undefined, "error").catch(e => logger.error(`Handoff after failure failed: ${e}`));
};

const lastUserText = async (ticketId: number): Promise<string> => {
  const m = await Message.findOne({ where: { ticketId, fromMe: false, isDeleted: false }, order: [["createdAt", "DESC"]] });
  return String(m?.body || "").replace(/‎/g, "");
};

// The person stopped writing while an AI stage was waiting: the AI answers the whole burst once.
export const resumeStageRun = async (ticketId: number): Promise<void> => withInstitutionOf({ ticketId }, () => resumeStageRunNow(ticketId));
const resumeStageRunNow = async (ticketId: number): Promise<void> => {
  const run = await ChatFlowRun.findOne({ where: { ticketId, status: "waiting" }, order: [["id", "DESC"]] });
  if (!run) return;
  const flow = await ChatFlow.findByPk(run.flowId);
  const ticket = await ShowTicketService(ticketId).catch(() => null);
  // a conversation with an attendant ends the stage, except the person who ran the automation by hand
  const byHand = Number(stateOf(run).vars.__manualBy) || 0;
  if (!flow || flow.status !== "published" || !ticket || ticket.status === "closed" || (ticket.userId && Number(ticket.userId) !== byHand)) {
    await run.update({ status: "done", resumeAt: null });
    noteAutomation(ticketId, `a etapa de IA não respondeu e o roteiro foi encerrado: ${!flow || flow.status !== "published" ? "o roteiro não está publicado" : !ticket ? "a conversa não existe" : ticket.status === "closed" ? "a conversa está fechada" : "um atendente assumiu a conversa"}`);
    return;
  }
  const graph = parseGraph(flow.published);
  // the run is still being advanced (its first answer is on the way): the burst is answered right after
  if (inflight.has(ticketId)) {
    debounce(`stage:${ticketId}`, 1, () => resumeStageRun(ticketId));
    return;
  }
  if (graph.nodes.find(n => n.id === run.nodeId)?.type !== "stage") {
    noteAutomation(ticketId, `a etapa de IA não respondeu: o roteiro está parado no bloco "${run.nodeId}", que não é uma etapa de IA (o roteiro publicado mudou?)`);
    return;
  }
  // another server is answering this conversation: this burst is answered right after (the turn counts what was already answered)
  if (!(await claimAi(ticketId))) {
    debounce(`stage:${ticketId}`, 3, () => resumeStageRun(ticketId));
    return;
  }
  await run.update({ resumeAt: null } as any);
  const state = stateOf(run);
  const crmBefore = !!state.vars.__crm;
  inflight.add(ticketId);
  const effects = ticketEffects(ticket, flow.name, contextOf(flow, state.vars));
  try {
    noteAutomation(ticketId, `a etapa de IA "${run.nodeId}" do roteiro "${flow.name}" está respondendo`);
    const step = await resume(graph, state, await lastUserText(ticketId), effects);
    noteAutomation(ticketId, `a etapa de IA terminou a vez: ${step.status === "waiting" ? "espera a próxima mensagem" : step.status === "handoff" ? "passou a conversa para a equipe" : step.status === "done" ? "o roteiro terminou" : "o roteiro ficou em espera"}`);
    // the conversation is released before the run says "done": a message that arrives in between never finds the run ended with the
    // AI still on (it started the agent over)
    await release(ticket, step, flow);
    await save(run, step);
    await record(flow, step, false, crmBefore);
  } catch (err) {
    await failRun(run, ticket, flow, effects, err);
  } finally {
    inflight.delete(ticketId);
    await releaseAi(ticketId);
  }
};

// a burst that was waiting when the server restarted (the timer is in memory, the deadline is in the database)
export const resumeStaleStageRuns = async (): Promise<void> => {
  const stale = await ChatFlowRun.findAll({ where: { status: "waiting", resumeAt: { [Op.lte]: new Date(Date.now() - 20000) } }, limit: 20 });
  for (const run of stale) {
    // eslint-disable-next-line no-await-in-loop
    await resumeStageRun(run.ticketId).catch(err => logger.error(`Stage resume failed: ${err}`));
  }
};

// The agent in blocks that talks for this conversation (an AI agent with a published graph), started once the person stopped writing.
export const runAgentGraph = async (ticket: Ticket, agent: AiAgent): Promise<boolean> => {
  const flow = await ChatFlow.findOne({ where: { kind: "agent", agentId: agent.id, status: "published" }, order: [["id", "DESC"]] });
  if (!flow) return false;
  // the first message of a conversation is answered at once; the next ones wait for the burst to end
  debounce(`agent-start:${ticket.id}`, await startDelayOf(ticket, agent.waitSeconds), async () => {
    const fresh = await ShowTicketService(ticket.id);
    if (!fresh.aiActive || fresh.userId || fresh.status === "closed" || !robotMayTalk(fresh)) {
      logger.info(`Agente ${agent.name} no ticket ${ticket.id}: não começou (aiActive ${fresh.aiActive}, atendente ${fresh.userId || "nenhum"}, status ${fresh.status})`);
      noteAutomation(ticket.id, `o agente "${agent.name}" não começou: a conversa já não está com o agente (aiActive ${fresh.aiActive ? "ligado" : "desligado"}, atendente ${fresh.userId || "nenhum"}, status ${fresh.status})`);
      return;
    }
    // already talking (a second burst before the first run was saved), here or in another server
    if (await ChatFlowRun.findOne({ where: { ticketId: fresh.id, status: { [Op.in]: ["waiting", "delayed"] } } })) {
      logger.info(`Agente ${agent.name} no ticket ${ticket.id}: já há uma conversa em andamento neste ticket`);
      noteAutomation(ticket.id, `o agente "${agent.name}" não começou de novo: já há uma conversa do roteiro em andamento nesta conversa`);
      return;
    }
    if (!(await claimAi(fresh.id))) {
      logger.info(`Agente ${agent.name} no ticket ${ticket.id}: outra instância já está respondendo`);
      return;
    }
    try {
      logger.info(`Agente ${agent.name} no ticket ${ticket.id}: começando o roteiro`);
      noteAutomation(ticket.id, `o agente "${agent.name}" começou o roteiro da conversa`);
      await startRun(flow, fresh, undefined, await lastUserText(fresh.id));
    } finally {
      await releaseAi(fresh.id);
    }
  });
  return true;
};

// Returns true when a flow took the message (the rest of the automation must stay quiet).
export const runFlowForTicket = async (ticket: Ticket, body: string, opts: { keywordOnly?: boolean; settled?: boolean } = {}): Promise<boolean> => {
  try {
    // the run of this conversation is being advanced right now: wait for its block to be saved, then read it again
    if (!opts.settled && inflight.has(ticket.id) && (await settleInflight(ticket.id))) return runFlowForTicket(ticket, body, { ...opts, settled: true });
    const active = await ChatFlowRun.findOne({ where: { ticketId: ticket.id, status: { [Op.in]: ["waiting", "delayed"] } }, order: [["id", "DESC"]] });
    if (active) {
      const flow = await ChatFlow.findByPk(active.flowId);
      // the agent of this connection goes first: a flow that began on any message (not a keyword) and is still hanging does not hold the
      // conversation, otherwise the agent never answers a chat that a generic flow touched before
      if (opts.keywordOnly && flow && flow.kind !== "agent" && parseEntry(flow.entry).type !== "keyword") {
        await active.update({ status: "done", resumeAt: null } as any);
        noteAutomation(ticket.id, `o fluxo "${flow.name}" (nº ${flow.id}) estava parado nesta conversa e foi encerrado para o agente de IA da conexão responder`);
        return false;
      }
      // the person writes while a delay counts time: nothing to answer yet
      if (active.status === "delayed") return true;
      if (!flow || flow.status !== "published") {
        await active.update({ status: "done" });
        return false;
      }
      const graph = parseGraph(flow.published);
      noteAutomation(ticket.id, `o fluxo "${flow.name}" (nº ${flow.id}) já estava em andamento nesta conversa, esperando no bloco "${active.nodeId || "início"}", e recebeu a mensagem`);
      // an AI stage waits for the burst of messages to end, then answers once (a run still being advanced answers it right after)
      if (inflight.has(ticket.id) || graph.nodes.find(n => n.id === active.nodeId)?.type === "stage") {
        const wait = await waitOf(flow, active.nodeId);
        await active.update({ resumeAt: new Date(Date.now() + wait * 1000) } as any);
        debounce(`stage:${ticket.id}`, wait, () => resumeStageRun(ticket.id));
        return true;
      }
      const state = stateOf(active);
      const crmBefore = !!state.vars.__crm;
      const step = await resume(graph, state, body, ticketEffects(ticket, flow.name, contextOf(flow, state.vars)));
      // the conversation is released before the run says "done": a message that arrives in between never finds the run ended with the
      // AI still on (it started the agent over)
      await release(ticket, step, flow);
      await save(active, step);
      await record(flow, step, false, crmBefore);
      return true;
    }

    const flows = await ChatFlow.findAll({
      // an agent in blocks is started by the AI step of the automation, never by the entry of a flow
      where: { status: "published", kind: { [Op.ne]: "agent" }, whatsappId: { [Op.or]: [ticket.whatsappId, null] } } as any,
      order: [["id", "ASC"]]
    });
    if (!flows.length) return false;
    const ticketHadRuns = (await ChatFlowRun.count({ where: { ticketId: ticket.id } })) > 0;
    // "any message": when each of these flows last started on this conversation (once every 10 minutes at most)
    const anyIds = flows.filter(f => parseEntry(f.entry).type === "any_message").map(f => f.id);
    const lastRunAt: Record<number, Date> = {};
    if (anyIds.length && !opts.keywordOnly) {
      const runs = await ChatFlowRun.findAll({ where: { ticketId: ticket.id, flowId: { [Op.in]: anyIds } } as any, attributes: ["flowId", "createdAt"], order: [["createdAt", "DESC"]], limit: 50 });
      runs.forEach(r => { if (!lastRunAt[r.flowId]) lastRunAt[r.flowId] = r.createdAt; });
    }
    // a keyword beats the first message, which beats "any message"
    const matching = pickEntryFlow(flows, body, { ticketHadRuns, keywordOnly: opts.keywordOnly, lastRunAt });
    if (!matching) return false;
    await startRun(matching, ticket, undefined, body);
    return true;
  } catch (err) {
    logger.error(`Flow run failed: ${err}`);
    return false;
  }
};

// start a flow for a ticket on purpose (a trigger, the "test on my number" button, "Rodar automação", the webhook of a flow)
// (pending: the message that started it, answered by an AI stage right away; vars: the values the run starts with)
export const startFlowForTicket = async (flowId: number, ticketId: number, pending?: string | null, vars?: Record<string, any>): Promise<boolean> => {
  const flow = await ChatFlow.findByPk(flowId);
  if (!flow || flow.status !== "published") return false;
  const ticket = await ShowTicketService(ticketId);
  if (ticket.isGroup) return false;
  // a contact blocked by the team (spam) is never written to by a flow, whatever started it (ContactServices/BlockContact)
  if (isBlockedContact(ticket.contact)) {
    noteAutomation(ticket.id, `o fluxo "${flow.name}" (nº ${flow.id}) não começou: o contato está bloqueado`);
    return false;
  }
  await ChatFlowRun.update({ status: "done" }, { where: { ticketId, status: { [Op.in]: ["waiting", "delayed"] } } });
  await startRun(flow, ticket, undefined, pending, vars);
  return true;
};

// the run a person started by hand on this conversation, still waiting for the answer of the person (the inbound automation passes the
// answer to it even when that attendant holds the conversation)
export const manualRunOf = async (ticketId: number, userId: number): Promise<boolean> => {
  const run = await ChatFlowRun.findOne({ where: { ticketId, status: "waiting" }, order: [["id", "DESC"]], attributes: ["id", "vars"] });
  return !!run && Number(stateOf(run).vars.__manualBy) === Number(userId);
};

// a "wait" block finished counting: the flow goes on (worker, every half minute)
export const resumeDelayedRuns = async (): Promise<void> => {
  const due = await ChatFlowRun.findAll({ where: { status: "delayed", resumeAt: { [Op.lte]: new Date() } }, limit: 30 });
  for (const run of due) {
    try {
      // eslint-disable-next-line no-await-in-loop
      const flow = await ChatFlow.findByPk(run.flowId);
      // eslint-disable-next-line no-await-in-loop
      const ticket = run.ticketId ? await ShowTicketService(run.ticketId).catch(() => null) : null;
      // (blocked by the team while it waited: the flow does not go on)
      if (!flow || flow.status !== "published" || !ticket || ticket.status === "closed" || isBlockedContact(ticket.contact)) {
        // eslint-disable-next-line no-await-in-loop
        await run.update({ status: "done" });
        continue;
      }
      const graph: Graph = parseGraph(flow.published);
      const state = stateOf(run);
      // claim it first: two workers must not resume the same run
      // eslint-disable-next-line no-await-in-loop
      const [claimed] = await ChatFlowRun.update({ status: "waiting", resumeAt: null } as any, { where: { id: run.id, status: "delayed" } });
      if (!claimed) continue;
      // eslint-disable-next-line no-await-in-loop
      const step = await resume(graph, state, "", ticketEffects(ticket, flow.name, contextOf(flow, state.vars)));
      // eslint-disable-next-line no-await-in-loop
      // released before the run says "done" (see above)
      // eslint-disable-next-line no-await-in-loop
      await release(ticket, step, flow);
      // eslint-disable-next-line no-await-in-loop
      await save(run, step);
      // eslint-disable-next-line no-await-in-loop
      await record(flow, step, false, !!state.vars.__crm);
    } catch (err) {
      logger.error(`Flow resume failed: ${err}`);
    }
  }
};

export const flowStats = async (flowId: number) => {
  const rows = await ChatFlowStat.findAll({ where: { flowId } });
  const nodes: Record<string, number> = {};
  // A1: per block, ok / warnings / errors and the last error (code of the closed list, HTTP status, when)
  const blocks: Record<string, { ok: number; warn: number; error: number; lastError: { code: string; status: number | null; at: Date } | null }> = {};
  rows.forEach(r => {
    nodes[r.nodeId] = r.entered;
    if (!r.nodeId.startsWith("__")) {
      blocks[r.nodeId] = {
        ok: r.succeeded || 0,
        warn: r.warned || 0,
        error: r.failed || 0,
        lastError: r.lastErrorCode ? { code: flowCode(r.lastErrorCode), status: r.lastErrorStatus ?? null, at: r.lastErrorAt } : null
      };
    }
  });
  const waiting = await ChatFlowRun.count({ where: { flowId, status: { [Op.in]: ["waiting", "delayed"] } } });
  return {
    nodes,
    blocks,
    started: nodes.__start || 0,
    done: nodes.__done || 0,
    handoff: nodes.__handoff || 0,
    crm: nodes.__crm || 0,
    waiting
  };
};
