import { withInstitutionOf } from "../../helpers/Institution";
import { withReactiveReply } from "../../helpers/ReactiveReply";
import { isEmail } from "../../helpers/Email";
import { isRelationshipConnection } from "../RelationshipServices/Relationship";
import { subHours } from "date-fns";

import ChatbotNode from "../../models/ChatbotNode";
import Ticket from "../../models/Ticket";
import Message from "../../models/Message";
import User from "../../models/User";
import { logger } from "../../utils/logger";
import { robotMayTalk } from "../../helpers/AgentScope";
import ShowTicketService from "../TicketServices/ShowTicketService";
import UpdateTicketService from "../TicketServices/UpdateTicketService";
import ShowWhatsAppService from "../WhatsappService/ShowWhatsAppService";
import SendWhatsAppMessage from "../WbotServices/SendWhatsAppMessage";
import { AiRunOptions, campaignAgentOf, commercialAgentForTicket, findAgentForTicket, findDedicatedAgent, runAiForTicket } from "../AiServices/RunAiAgent";
import { runAgentGraph } from "../FlowServices/Runner";
import { noteAutomation } from "./AutomationTrace";
import emitTicketUpdate from "../TicketServices/EmitTicketUpdate";
import { runFlowForTicket } from "../FlowServices/Runner";
import { runCampaignFlow } from "../FlowServices/CampaignFlow";
import { moveCampaignReply } from "../CampaignServices/ReplyNumber";
import { TUTORIA_SEGMENTS } from "../ChannelServices/ConnectionTeam";
import { addActivity } from "../CrmServices/LeadCore";
import { moveStageByFlow } from "../FlowServices/FlowStage";
import { applyToLead } from "../AiServices/Tools";
import Lead from "../../models/Lead";
import Polo from "../../models/Polo";
import Queue from "../../models/Queue";
import Tag from "../../models/Tag";
import LeadTag from "../../models/LeadTag";
import { safeRequest } from "../../helpers/SafeUrl";
import AutoAssignTicket from "./AutoAssignTicket";
import { isWithinBusinessHours } from "./BusinessHours";
import { Op } from "sequelize";
import { remindAiTicket } from "../AiServices/FollowUp";
import { humanHasTicket } from "../../helpers/HumanOwnership";
import { paceBeforeSend, startDelayOf } from "../../helpers/ReplyPace";
import { polishReply, repeatsHandoff, withoutRepeats } from "../../helpers/ReplyPolish";
import { asksCourseList, sendCourseFolder } from "../CommercialServices/CourseFolder";


// Bot messages carry an invisible mark so they can be told apart from agent
// messages (same convention the queue greeting already used).
const MARK = "‎";

const say = async (ticket: Ticket, body: string, options?: { optOutNotice?: boolean; outsideHoursNotice?: boolean }): Promise<void> => {
  try {
    // a person may have taken the conversation while the robot was thinking: the robot never talks after that
    if (await humanHasTicket(ticket.id)) {
      logger.info(`Automação do ticket ${ticket.id}: resposta descartada, um atendente assumiu a conversa`);
      return;
    }
    await SendWhatsAppMessage({ body: `${MARK}${body}`, ticket, automated: true, optOutNotice: options?.optOutNotice, outsideHoursNotice: options?.outsideHoursNotice });
  } catch (err) {
    logger.error(`Automation could not send message: ${err}`);
  }

};

// chatbotNodeId: null = not started, 0 = waiting at root menu,
// >0 = waiting at that menu node, -1 = flow finished for this ticket
const FLOW_DONE = -1;
const ROOT = 0;

const normalize = (s: string): string =>
  s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .trim();

const loadChildren = (whatsappId: number, parentId: number | null) =>
  ChatbotNode.findAll({
    where: {
      parentId: parentId === null ? { [Op.is]: null } : parentId,
      whatsappId: { [Op.or]: [whatsappId, null] }
    } as any,
    order: [
      ["position", "ASC"],
      ["id", "ASC"]
    ]
  });

const menuText = (
  intro: string | null | undefined,
  options: ChatbotNode[],
  withBack: boolean
): string => {
  const list = options.map((n, i) => `*${i + 1}* - ${n.title}`).join("\n");
  const back = withBack ? "\n*0* - Voltar" : "";
  return `${intro ? `${intro}\n\n` : ""}${list}${back}`;
};

const finishFlow = (ticket: Ticket) =>
  ticket.update({ chatbotNodeId: FLOW_DONE });

// after an action that does not wait for the person: run the node's first child, or end the flow
const goNext = async (ticket: Ticket, node: ChatbotNode): Promise<void> => {
  const [next] = await loadChildren(ticket.whatsappId, node.id);
  if (next) await runNodeAction(ticket, next);
  else await finishFlow(ticket);
};

const runNodeAction = async (ticket: Ticket, node: ChatbotNode): Promise<void> => {
  const whatsappId = ticket.whatsappId;
  switch (node.action) {
    case "menu": {
      const children = await loadChildren(whatsappId, node.id);
      if (!children.length) {
        if (node.message) await say(ticket, node.message);
        await finishFlow(ticket);
        return;
      }
      await ticket.update({ chatbotNodeId: node.id });
      await say(ticket, menuText(node.message || node.title, children, true));
      return;
    }
    case "queue": {
      if (node.message) await say(ticket, node.message);
      await UpdateTicketService({
        ticketData: { queueId: node.targetId },
        ticketId: ticket.id
      });
      await finishFlow(ticket);
      await AutoAssignTicket(await ShowTicketService(ticket.id));
      return;
    }
    case "user": {
      if (node.message) await say(ticket, node.message);
      const user = node.targetId ? await User.findByPk(node.targetId) : null;
      if (user) {
        await UpdateTicketService({
          ticketData: { userId: user.id, status: "open" },
          ticketId: ticket.id
        });
      }
      await finishFlow(ticket);
      return;
    }
    case "close": {
      if (node.message) await say(ticket, node.message);
      await finishFlow(ticket);
      await UpdateTicketService({
        ticketData: { status: "closed" },
        ticketId: ticket.id
      });
      return;
    }
    case "ai": {
      await ticket.update({ chatbotNodeId: FLOW_DONE, aiActive: true });
      await emitTicketUpdate(ticket.id);
      if (node.message) await say(ticket, node.message);
      return;
    }
    case "ask": {
      // wait for a free-text answer; it is saved to the lead when it arrives
      await ticket.update({ chatbotNodeId: node.id });
      await say(ticket, node.message || node.title);
      return;
    }
    case "polo": {
      const polos = await Polo.findAll({ where: { active: true }, order: [["name", "ASC"]] });
      if (!polos.length) {
        await goNext(ticket, node);
        return;
      }
      await ticket.update({ chatbotNodeId: node.id });
      await say(
        ticket,
        `${node.message || "Qual polo fica mais perto de você?"}\n\n${polos
          .map((p, i) => `*${i + 1}* - ${p.name}${p.city ? ` (${p.city})` : ""}`)
          .join("\n")}`
      );
      return;
    }
    case "stage": {
      const lead = await Lead.findOne({ where: { contactId: ticket.contactId } });
      if (lead && node.targetId) await moveStageByFlow(lead.id, Number(node.targetId), "Chatbot", ticket.id).catch(err => logger.warn(`chatbot stage: ${err}`));
      if (node.message) await say(ticket, node.message);
      await goNext(ticket, node);
      return;
    }
    case "tag": {
      const lead = await Lead.findOne({ where: { contactId: ticket.contactId } });
      const tag = node.targetId ? await Tag.findByPk(node.targetId) : null;
      if (lead && tag) await LeadTag.findOrCreate({ where: { leadId: lead.id, tagId: tag.id }, defaults: { leadId: lead.id, tagId: tag.id } as any });
      if (node.message) await say(ticket, node.message);
      await goNext(ticket, node);
      return;
    }
    case "webhook": {
      // sends what the bot knows to another system (only public https/http addresses)
      if (node.field) {
        // safeRequest checks the address again when it connects and does not follow redirects (a public address that redirects or re-resolves to an internal one is refused)
        await safeRequest({ method: "POST", url: node.field, data: { ticketId: ticket.id, contactId: ticket.contactId, collected: ticket.aiSlots || {} }, timeout: 5000 })
          .catch(err => logger.warn(`chatbot webhook failed: ${err.message}`));
      }
      if (node.message) await say(ticket, node.message);
      await goNext(ticket, node);
      return;
    }
    default: {
      // "message": answer with text and end the flow
      if (node.message) await say(ticket, node.message);
      await finishFlow(ticket);
    }
  }
};

// Returns true when the chatbot flow consumed the message
const runChatbot = async (
  ticket: Ticket,
  body: string,
  greeting: string | undefined
): Promise<boolean> => {
  const whatsappId = ticket.whatsappId;
  const nodeCount = await ChatbotNode.count({
    where: { whatsappId: { [Op.or]: [whatsappId, null] } } as any
  });
  if (!nodeCount || ticket.chatbotNodeId === FLOW_DONE) return false;

  const showRoot = async (prefix = "") => {
    const roots = await loadChildren(whatsappId, null);
    if (!roots.length) {
      await finishFlow(ticket);
      return false;
    }
    await ticket.update({ chatbotNodeId: ROOT });
    await say(
      ticket,
      prefix +
        menuText(greeting || "Olá {{name}}! Como posso ajudar? Escolha uma opção:", roots, false)
    );
    return true;
  };

  if (ticket.chatbotNodeId === null || ticket.chatbotNodeId === undefined) {
    return showRoot();
  }

  const currentId = ticket.chatbotNodeId;

  // the bot asked a question or offered polos: this message is the answer
  if (currentId !== ROOT) {
    const waiting = await ChatbotNode.findByPk(currentId);
    if (waiting?.action === "ask") {
      const field = waiting.field || "nome";
      const value = body.trim().slice(0, 200);
      if (field === "email" && !isEmail(value)) {
        await say(ticket, "Não consegui entender o e-mail. Pode digitar de novo?");
        return true;
      }
      const collected = { ...(ticket.aiSlots || {}), [field]: value };
      await ticket.update({ aiSlots: collected });
      await applyToLead(ticket, collected);
      await goNext(ticket, waiting);
      return true;
    }
    if (waiting?.action === "polo") {
      const polos = await Polo.findAll({ where: { active: true }, order: [["name", "ASC"]] });
      const typed = normalize(body);
      const chosenPolo =
        (/^\d+$/.test(typed) ? polos[Number(typed) - 1] : undefined) ||
        polos.find(p => normalize(p.name) === typed || (p.city && normalize(p.city) === typed));
      if (!chosenPolo) {
        await say(ticket, "Não encontrei esse polo. Responda com o número de um polo da lista.");
        return true;
      }
      const lead = await Lead.findOne({ where: { contactId: ticket.contactId } });
      if (lead) {
        await lead.update({ poloId: chosenPolo.id });
        await addActivity(lead.id, null, "system", `Polo escolhido no atendimento automático: ${chosenPolo.name}`);
      }
      const salesQueue = await Queue.findOne({ where: { poloId: chosenPolo.id, role: "comercial" } });
      if (salesQueue) {
        await UpdateTicketService({ ticketData: { queueId: salesQueue.id }, ticketId: ticket.id });
        await ticket.reload();
      }
      await goNext(ticket, waiting);
      // when nothing follows, the polo's sales team takes the conversation
      if (salesQueue && (await ticket.reload()).chatbotNodeId === FLOW_DONE) {
        await AutoAssignTicket(await ShowTicketService(ticket.id));
      }
      return true;
    }
  }

  const parentId = currentId === ROOT ? null : currentId;
  const options = await loadChildren(whatsappId, parentId);
  const answer = normalize(body);

  if (answer === "0" && currentId !== ROOT) {
    const current = await ChatbotNode.findByPk(currentId);
    if (current && current.parentId) {
      const parent = await ChatbotNode.findByPk(current.parentId);
      if (parent) {
        await runNodeAction(ticket, parent);
        return true;
      }
    }
    return showRoot();
  }

  const index = /^\d+$/.test(answer) ? Number(answer) - 1 : -1;
  const chosen =
    options[index] ||
    options.find(n => normalize(n.title) === answer) ||
    options.find(n =>
      (n.keywords || "")
        .split(",")
        .map(k => normalize(k))
        .filter(Boolean)
        .includes(answer)
    );

  if (!chosen) {
    const text = menuText(null, options, currentId !== ROOT);
    await say(ticket, `Opção inválida. Escolha uma das opções:\n\n${text}`);
    return true;
  }

  await runNodeAction(ticket, chosen);
  return true;
};

// The person may write several short messages in a row: wait until they stop, then answer once.
const aiTimers = new Map<number, NodeJS.Timeout>();
const aiRunning = new Set<number>();

export const remindAiWaiting = async (ticketId: number): Promise<void> => {
  if (aiRunning.has(ticketId) || aiTimers.has(ticketId)) return;
  aiRunning.add(ticketId);
  try { await remindAiTicket(ticketId, say); }
  finally { aiRunning.delete(ticketId); }
};

export const cancelAiTimer = (ticketId: number): void => {
  const timer = aiTimers.get(ticketId);
  if (timer) clearTimeout(timer);
  aiTimers.delete(ticketId);

};

// what the AI agent says goes polished, without repeating itself and at a human pace
const agentSay = async (t: Ticket, raw: string): Promise<void> => { const body = await withoutRepeats(t.id, polishReply(raw)); if (!body || (await repeatsHandoff(t.id, body))) return undefined as any; await paceBeforeSend(t, body); return say(t, body); };

// the AI came back after being out of service (AiServices/Outage.ts): it answers the last message of a conversation it had handed to the team
export const resumeAfterOutage = async (ticketId: number): Promise<void> => {
  if (aiRunning.has(ticketId) || aiTimers.has(ticketId)) return;
  aiRunning.add(ticketId);
  try { await runAiForTicket(ticketId, agentSay, { afterOutage: true }); }
  finally { aiRunning.delete(ticketId); }
};

const scheduleAi = (ticketId: number, waitSeconds: number, opts: AiRunOptions = {}): void => {
  const previous = aiTimers.get(ticketId);
  if (previous) clearTimeout(previous);
  aiTimers.set(
    ticketId,
    setTimeout(async () => {
      aiTimers.delete(ticketId);
      if (aiRunning.has(ticketId)) {
        scheduleAi(ticketId, 1, opts);
        return;
      }
      aiRunning.add(ticketId);
      try {
        await runAiForTicket(ticketId, agentSay, opts);
      } catch (err) {
        logger.error(`AI run failed: ${err}`);
        noteAutomation(ticketId, `o agente de IA falhou: ${(err as any)?.message || err}`);
      } finally {
        aiRunning.delete(ticketId);
      }
    }, Math.min(15, Math.max(0, waitSeconds)) * 1000)
  );
};

// Why the robot stayed quiet (or started), one line per message: "o robô não respondeu" is answered by the log, not by guessing
const trace = (ticket: Ticket, what: string): void => {
  logger.info(`Automação do ticket ${ticket.id}: ${what}`);
  noteAutomation(ticket.id, what);
};

// "Quais cursos vocês têm?" to the AI agent: the folder with every course goes instead of a list typed by the model (once per conversation)
const folderFirst = async (ticket: Ticket, body: string): Promise<boolean> => {
  if (!ticket.aiActive || !asksCourseList(body)) return false;
  try {
    if (!(await sendCourseFolder(ticket))) return false;
    trace(ticket, "a pessoa perguntou quais cursos há: o folder dos cursos foi enviado no lugar da resposta da IA");
    return true;
  } catch (err) {
    logger.warn(`Course folder not sent to ticket ${ticket.id}: ${err}`);
    return false;
  }
};

const runAi = async (ticket: Ticket, opts: AiRunOptions = {}): Promise<boolean> => {
  if (!ticket.aiActive) {
    trace(ticket, "agente de IA não entra: a conversa já saiu do agente (aiActive desligado, por exemplo depois de uma transferência)");
    return false;
  }
  const agent = await findAgentForTicket(ticket);
  if (!agent) {
    trace(ticket, `agente de IA não entra: nenhum agente ligado serve esta conversa (fila ${ticket.queueId || "—"}, conexão ${ticket.whatsappId})`);
    return false;
  }
  // an agent built in blocks (with a published graph) talks through the flow engine; the others keep the single prompt
  if (await runAgentGraph(ticket, agent)) {
    trace(ticket, `agente "${agent.name}" (roteiro em blocos) vai responder${(await startDelayOf(ticket, agent.waitSeconds)) ? ` em ${agent.waitSeconds ?? 4}s` : " na hora (primeira mensagem)"}`);
    return true;
  }
  // a consultant handed this conversation to the AI to qualify ("IA qualificar") and the agent of the connection has no process of its own: the
  // sales agent with a published process takes it, so the lead goes through the whole process instead of the short "name and city" of the simple mode
  const seller = ticket.aiReturnUserId && !TUTORIA_SEGMENTS.includes(String(ticket.segment || "")) ? await commercialAgentForTicket(ticket) : null;
  if (seller && seller.id !== agent.id && (await runAgentGraph(ticket, seller))) {
    trace(ticket, `agente "${agent.name}" sem roteiro publicado: o processo comercial do agente "${seller.name}" responde`);
    return true;
  }
  const wait = await startDelayOf(ticket, agent.waitSeconds);
  trace(ticket, `agente "${agent.name}" sem roteiro publicado: responde pelo modo simples em ${wait}s`);
  scheduleAi(ticket.id, wait, opts);
  return true;
};

// A conversation that answers a campaign with an AI agent (CampaignServices/ReplyAgent): that agent answers it at any hour, with its tools,
// options, limits and costs, ahead of the flows that start on any message, the old menu and the agent of the number. Only a flow the person
// asked for by keyword, or the script of the agent already going on, comes first. Once the agent passed the conversation to the team
// (aiActive off) the usual service of the number follows.
const runCampaignAgent = async (ticket: Ticket, body: string, opts: AiRunOptions = {}): Promise<boolean> => {
  if (!ticket.aiActive) return false;
  const found = await campaignAgentOf(ticket).catch(() => null);
  if (!found) return false;
  if (await runFlowForTicket(ticket, body, { keywordOnly: true })) {
    trace(ticket, `conversa da campanha "${found.campaign.name}": o roteiro em andamento ou um fluxo por palavra-chave respondeu`);
    return true;
  }
  trace(ticket, `a pessoa respondeu à campanha "${found.campaign.name}": o agente "${found.agent.name}", escolhido na campanha, responde`);
  return runAi(ticket, opts);
};

// Reminder for people who left the bot hanging at a menu or question (see workers/ChatbotReminder)
export const remindWaiting = async (ticketId: number): Promise<void> => {
  const ticket = await ShowTicketService(ticketId);
  if (ticket.status === "closed" || ticket.userId || ticket.isGroup || ticket.contact?.optOut || ticket.botReminderAt || !(ticket.chatbotNodeId > 0)) return;
  if (!ticket.whatsapp || !isWithinBusinessHours(ticket.whatsapp)) return;
  const inbound = await Message.findOne({ where: { ticketId, fromMe: false, isDeleted: false }, order: [["createdAt", "DESC"]] });
  if (!inbound || Date.now() - new Date(inbound.createdAt).getTime() >= 23 * 3600000) return;
  const [claimed] = await Ticket.update({ botReminderAt: new Date() }, {
    where: { id: ticketId, botReminderAt: { [Op.is]: null }, userId: { [Op.is]: null }, status: "pending", updatedAt: ticket.updatedAt } as any
  });
  if (!claimed) return;
  await say(ticket, "Ainda está por aí? Responda quando puder e eu continuo de onde paramos. 🙂");
};

const runClassicQueueMenu = async (
  ticket: Ticket,
  body: string,
  whatsappId: number
): Promise<void> => {
  const { queues, greetingMessage } = await ShowWhatsAppService(whatsappId);
  if (ticket.queueId || !queues.length) return;

  if (queues.length === 1) {
    await UpdateTicketService({
      ticketData: { queueId: queues[0].id },
      ticketId: ticket.id
    });
    await AutoAssignTicket(await ShowTicketService(ticket.id));
    return;
  }

  const chosen = queues[+body - 1];
  if (chosen) {
    await UpdateTicketService({
      ticketData: { queueId: chosen.id },
      ticketId: ticket.id
    });
    if (chosen.greetingMessage) await say(ticket, chosen.greetingMessage);
    await AutoAssignTicket(await ShowTicketService(ticket.id));
    return;
  }

  const options = queues.map((q, i) => `*${i + 1}* - ${q.name}`).join("\n");
  await say(ticket, `${greetingMessage}\n${options}`);
};

interface Input {
  ticketId: number;
  body: string;
}

const RunInboundAutomation = async ({ ticketId, body }: Input): Promise<void> => {
  try {
    const ticket = await ShowTicketService(ticketId);
    // groups, communities, channels, the team's chats and personal contacts: no robot answers there, ever
    if (!robotMayTalk(ticket)) {
      const c = (ticket as any).contact;
      trace(
        ticket,
        `nenhum robô responde aqui: ${ticket.isGroup ? "é um grupo" : c?.isStaff ? "o contato está marcado como Equipe" : c?.isPersonal ? "o contato está marcado como Amigo ou pessoal" : "o contato é de um tipo que o robô não atende"}. Em Contatos, mude a relação para Cliente para o agente responder`
      );
      return;
    }
    // the answer to the satisfaction survey sent when the conversation was finalized: read by the system (CrmServices/Nps), no robot answers it
    if (await import("../CrmServices/Nps").then(m => m.answeringCloseSurvey(ticket.contactId, ticket.whatsappId, body)).catch(() => false)) {
      trace(ticket, "a pessoa está respondendo a pesquisa de satisfação enviada ao finalizar: nenhum robô responde, o sistema registra a nota");
      return;
    }
    // an agent in "só acompanha" reads the conversation after the person stops writing and leaves a note for the team, also when a person
    // of the team is the one answering; it never sends anything (AiServices/Observe.ts)
    if (ticket.status !== "closed") import("../AiServices/Observe").then(m => m.observeLater(ticket.id)).catch(err => logger.warn(`AI observer not scheduled: ${err}`));
    // "Rodar automação": the automation a person ran by hand on the conversation they attend receives the answer it is waiting for
    if (ticket.status !== "closed" && ticket.userId && (await import("../FlowServices/Runner").then(m => m.manualRunOf(ticket.id, ticket.userId)).catch(() => false))) {
      trace(ticket, `a automação que o atendente ${ticket.userId} rodou nesta conversa recebe a resposta`);
      await runFlowForTicket(ticket, body);
      return;
    }
    if (ticket.status === "closed" || ticket.userId) {
      trace(ticket, ticket.userId ? `ninguém do automático responde: a conversa está com o atendente ${ticket.userId}` : "conversa fechada");
      return;
    }
    // the institution's own number belongs to the relationship team: no flow, chatbot, AI agent, greeting or queue menu answers
    // there (the satisfaction survey is read by the system and everything else waits in the queue for a person)
    if (await isRelationshipConnection(ticket.whatsappId)) {
      trace(ticket, `conexão ${ticket.whatsappId} é o número da instituição (Relacionamento): nenhum robô responde nela`);
      return;
    }
    // ESP-021 2C (C-05): 48 hours after a slip sent by this number, no robot answers this contact here (the conversation waits for the tutor)
    if (await import("../BilletServices/QrQueue").then(m => m.recentBilletTo(ticket.contactId, ticket.whatsappId)).catch(() => false)) {
      trace(ticket, "um boleto foi enviado a este contato por este número nas últimas 48 horas: nenhum robô responde, a conversa fica para o tutor");
      return;
    }
    if (ticket.botReminderAt || ticket.botReminderCount) await ticket.update({ botReminderAt: null, botReminderCount: 0 });
    // the answer to a campaign that continues on another number (by QR Code): the person is told, the conversation moves and the other
    // number writes first; the bot or AI agent of the campaign, if any, talks there
    const moved = await moveCampaignReply(ticket).catch(err => { logger.warn(`campaign reply move: ${err}`); return null; });
    if (moved) {
      trace(ticket, `a pessoa respondeu a uma campanha que atende em outro número: a conversa passou para a conexão ${moved.campaign.replyWhatsappId}`);
      const there = await ShowTicketService(moved.ticketId);
      if (await runCampaignFlow(there)) trace(there, "o bot da campanha começou no número das respostas");
      // the agent answers the message that came before the move (the notices of the move came after it)
      else if (await runCampaignAgent(there, body, { answerLast: true })) trace(there, "o agente de IA da campanha responde no número das respostas");
      return;
    }
    // Instagram: the answer to the private message of a comment starts the flow of that trigger; a story mention with its own trigger is
    // answered by that trigger's flow (services/ChannelServices/InstagramComments.ts)
    {
      const ig = await import("../ChannelServices/InstagramComments");
      if (await ig.runCommentFlow(ticket, body).catch(err => { logger.warn(`instagram comment flow: ${err}`); return false; })) {
        trace(ticket, "a pessoa respondeu a mensagem privada de um comentário no Instagram: o gatilho seguiu (pedido para seguir, botões ou fluxo)");
        return;
      }
      if (await ig.storyTriggerAnswers(ticket, body).catch(() => false)) {
        trace(ticket, "menção em story com gatilho próprio: o fluxo do gatilho responde, não o agente");
        return;
      }
    }
    // the answer to a campaign with a bot: that bot qualifies the person (at any hour, ahead of the agent of the number)
    if (await runCampaignFlow(ticket)) {
      trace(ticket, "a pessoa respondeu a uma campanha com bot: o bot da campanha começou");
      return;
    }
    // the answer to a campaign with an AI agent (now or in the days before): the agent of the campaign answers
    if (await runCampaignAgent(ticket, body)) return;

    const whatsapp = await ShowWhatsAppService(ticket.whatsappId);

    if (!isWithinBusinessHours(whatsapp)) {
      trace(ticket, "fora do horário da conexão");
      // an AI agent answers at any hour: the lead is qualified at night and the handover says when the team answers (Router: next opening,
      // task for the first quarter of an hour). The "out of hours" text is only for numbers with no agent.
      if (ticket.aiActive && (await findAgentForTicket(ticket))) {
        // a conversation of the agent already going on is answered by its stage (not only the first message of the night)
        if (await runFlowForTicket(ticket, body, { keywordOnly: true })) {
          trace(ticket, "fora do horário: o roteiro em andamento respondeu");
          return;
        }
        if (await folderFirst(ticket, body)) return;
        await runAi(ticket);
        return;
      }
      const recently =
        ticket.outOfHoursSentAt && ticket.outOfHoursSentAt > subHours(new Date(), 6);
      if (whatsapp.outOfHoursMessage && !recently) {
        await ticket.update({ outOfHoursSentAt: new Date() });
        await say(ticket, whatsapp.outOfHoursMessage, { outsideHoursNotice: true });
      }
      return;
    }

    // the visual flows come first; the old menu and the AI agent only answer when no flow took the message
    // an agent given to this connection (or queue) answers first: only a flow with a keyword (the person asked for it) or one already in
    // progress goes ahead of it, and the old menu stays out
    const dedicated = ticket.aiActive ? await findDedicatedAgent(ticket) : null;
    // the tutoring talks to enrolled students: no sales flow, old menu, course folder or sales agent answers there. Only an agent given to
    // the tutoring number or queue on purpose (with its flows by keyword); without one, the conversation waits for the tutor
    if (TUTORIA_SEGMENTS.includes(String(ticket.segment || "")) && !dedicated) {
      trace(ticket, "conversa da tutoria: nenhum robô de vendas responde aqui; a conversa espera o tutor");
      return;
    }
    if (dedicated) trace(ticket, `o agente "${dedicated.name}" foi escolhido para esta conexão: fluxos que começam em qualquer mensagem e o menu antigo ficam de fora`);
    if (await runFlowForTicket(ticket, body, { keywordOnly: !!dedicated })) {
      trace(ticket, "um fluxo do Chatbot e fluxos respondeu antes do agente de IA");
      return;
    }
    if (!dedicated && (await runChatbot(ticket, body, whatsapp.greetingMessage))) {
      trace(ticket, "o chatbot antigo respondeu antes do agente de IA");
      return;
    }
    if (await folderFirst(ticket, body)) return;
    if (await runAi(ticket)) return;
    await runClassicQueueMenu(ticket, body, ticket.whatsappId);
  } catch (err) {
    logger.error({ info: "Inbound automation error", err });
  }
};

// the automation of a conversation speaks for the university of that conversation (the number it came through)
export default (input: Input): Promise<void> => withInstitutionOf({ ticketId: input.ticketId }, () => withReactiveReply(() => RunInboundAutomation(input)));
