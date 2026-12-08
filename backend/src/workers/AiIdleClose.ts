import { Op } from "sequelize";

import AiAgent from "../models/AiAgent";
import ChatFlowRun from "../models/ChatFlowRun";
import Contact from "../models/Contact";
import Message from "../models/Message";
import Ticket from "../models/Ticket";
import Whatsapp from "../models/Whatsapp";
import { robotMayTalk } from "../helpers/AgentScope";
import { idleCloseOf, observesOnly } from "../services/AiServices/AgentOptions";
import { endByAgent } from "../services/AiServices/Handoff";
import { findAgentForTicket } from "../services/AiServices/RunAiAgent";
import { noteAutomation } from "../services/AutomationServices/AutomationTrace";
import { assertCanSend } from "../services/CrmServices/RetentionLog";
import { claimAi, releaseAi } from "../services/FlowServices/Claim";
import ShowTicketService from "../services/TicketServices/ShowTicketService";
import SendWhatsAppMessage from "../services/WbotServices/SendWhatsAppMessage";
import { logger } from "../utils/logger";

// "ENCERRAR QUANDO A PESSOA SOME" (agent option in Configurações, off by default): X minutes after the last message of the agent with no answer
// (10 by default, at least 3) it asks ONCE per conversation "Posso ajudar em mais alguma coisa?"; Y minutes later (30 by default) with still no
// answer the attendance ends (endByAgent: the satisfaction survey goes when the connection has it on close). If the person answered in between,
// the agent does not ask again: it ends Y minutes after its last answer. Never with a person of the team on the conversation, the AI off, the
// conversation closed, the retakes of the agent on ("Retomada automática", see AiServices/FollowUp) or a script stage waiting for the person
// (its own reminders, workers/AiReactivation); never 48 hours after a slip sent to the contact (ESP-021 2C).
export const IDLE_QUESTION = "Posso ajudar em mais alguma coisa?";
const MARK = "‎";
const WINDOW_MS = 23 * 3600000;
const BATCH = 50;
const MIN = 60000;

let running = false;
const cursors = { ask: 0, close: 0 };

export const idleStep = async (ticketId: number, now = Date.now()): Promise<"perguntou" | "encerrou" | null> => {
  const ticket = await ShowTicketService(ticketId);
  if (!ticket || !ticket.aiActive || ticket.userId || ticket.status === "closed" || !robotMayTalk(ticket) || ticket.contact?.optOut) return null;
  const agent = await findAgentForTicket(ticket);
  if (!agent || observesOnly(agent.persona)) return null;
  const config = idleCloseOf(agent.persona);
  if (!config.enabled) return null;
  if (await ChatFlowRun.count({ where: { ticketId, status: { [Op.in]: ["waiting", "delayed"] } } as any })) return null;
  const latest = await Message.findOne({ where: { ticketId, isDeleted: false }, order: [["createdAt", "DESC"], ["id", "DESC"]] } as any);
  if (!latest || !latest.fromMe) return null;
  const lastAt = new Date(latest.createdAt).getTime();
  const askedAt = ticket.aiIdleAskedAt ? new Date(ticket.aiIdleAskedAt).getTime() : 0;

  if (!askedAt) {
    if (now - lastAt < config.askMinutes * MIN || now - lastAt > WINDOW_MS) return null;
    if (await import("../services/BilletServices/QrQueue").then(m => m.recentBilletTo(ticket.contactId, ticket.whatsappId)).catch(() => true)) return null;
    if (!(await claimAi(ticket.id))) return null;
    try {
      // compare-and-set: the question goes once per conversation, even with two ticks at the same time
      const [claimed] = await Ticket.update({ aiIdleAskedAt: new Date(now) } as any, {
        where: { id: ticket.id, aiIdleAskedAt: { [Op.is]: null }, aiActive: true, userId: { [Op.is]: null }, status: { [Op.ne]: "closed" } } as any
      });
      if (!claimed) return null;
      const [contact, whatsapp] = await Promise.all([Contact.findByPk(ticket.contactId), Whatsapp.findByPk(ticket.whatsappId)]);
      try {
        if (!contact || !whatsapp) throw new Error("no contact or connection");
        await assertCanSend(contact, whatsapp);
        await SendWhatsAppMessage({ body: `${MARK}${IDLE_QUESTION}`, ticket, automated: true });
        noteAutomation(ticket.id, `a pessoa parou de responder: o agente "${agent.name}" perguntou se pode ajudar em mais alguma coisa`);
      } catch (err) {
        // the question could not go (window closed, opted out, limit of the number): the attendance still ends after Y minutes
        logger.info(`AI idle question not sent for ticket ${ticket.id}: ${err}`);
      }
      return "perguntou";
    } finally {
      await releaseAi(ticket.id);
    }
  }

  if (now - Math.max(askedAt, lastAt) < config.closeMinutes * MIN) return null;
  if (!(await claimAi(ticket.id))) return null;
  try {
    await Ticket.update({ aiIdleAskedAt: null } as any, { where: { id: ticket.id } });
    await endByAgent(ticket.id, agent, null, "inativo");
    noteAutomation(ticket.id, `a pessoa não respondeu à pergunta final: o agente "${agent.name}" encerrou o atendimento`);
    return "encerrou";
  } finally {
    await releaseAi(ticket.id);
  }
};

// the conversations the AI answered whose last message is ours; each one is checked against its own agent in idleStep
const candidates = async (phase: "ask" | "close", minutes: number, now: number): Promise<number[]> => {
  const rows = await Ticket.findAll({
    where: {
      id: { [Op.gt]: cursors[phase] },
      status: { [Op.ne]: "closed" }, userId: { [Op.is]: null }, aiActive: true, isGroup: false, isHistorical: false,
      aiTurns: { [Op.gt]: 0 }, lastMessageFromMe: true,
      ...(phase === "ask"
        ? { aiIdleAskedAt: { [Op.is]: null }, lastMessageAt: { [Op.lt]: new Date(now - minutes * MIN), [Op.gt]: new Date(now - WINDOW_MS) } }
        : { aiIdleAskedAt: { [Op.lt]: new Date(now - minutes * MIN) }, lastMessageAt: { [Op.lt]: new Date(now - minutes * MIN) } })
    } as any,
    attributes: ["id"],
    order: [["id", "ASC"]],
    limit: BATCH
  });
  cursors[phase] = rows.length === BATCH ? rows[rows.length - 1].id : 0;
  return rows.map(r => r.id);
};

export const tick = async (): Promise<void> => {
  if (running) return;
  running = true;
  try {
    const configs = (await AiAgent.findAll({ where: { active: true }, attributes: ["id", "persona"] } as any))
      .filter(a => !observesOnly(a.persona)).map(a => idleCloseOf(a.persona)).filter(c => c.enabled);
    if (!configs.length) return;
    const now = Date.now();
    const ask = await candidates("ask", Math.min(...configs.map(c => c.askMinutes)), now);
    const close = await candidates("close", Math.min(...configs.map(c => c.closeMinutes)), now);
    for (const id of [...ask, ...close]) {
      // eslint-disable-next-line no-await-in-loop
      await idleStep(id, now).catch(err => logger.warn(`AI idle close failed for ticket ${id}: ${err}`));
    }
  } catch (err) {
    logger.warn(`AI idle close tick failed: ${err}`);
  } finally {
    running = false;
  }
};

export const startAiIdleClose = (): void => {
  setInterval(tick, 60 * 1000).unref?.();
};

export { tick as runAiIdleCloseOnce };
