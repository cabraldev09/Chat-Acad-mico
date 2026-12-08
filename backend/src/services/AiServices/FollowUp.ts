import { Op } from "sequelize";
import Ticket from "../../models/Ticket";
import Lead from "../../models/Lead";
import ChatFlowRun from "../../models/ChatFlowRun";
import Message from "../../models/Message";
import ShowTicketService from "../TicketServices/ShowTicketService";
import { isWithinBusinessHours } from "../AutomationServices/BusinessHours";
import { findAgentForTicket } from "./RunAiAgent";
import { policyOf, reminderIsDue, wantsToStop } from "./Policy";
import { endByAgent, handoffToHuman } from "./Handoff";
import { isWonOrEnrolled } from "../CrmServices/WonOrEnrolled";

// The retakes of an unanswered exchange (up to three, each with its own wait): fixed texts, no model call, no paid template.
export const remindAiTicket = async (ticketId: number, say: (ticket: Ticket, body: string) => Promise<void>): Promise<void> => {
  const ticket = await ShowTicketService(ticketId);
  const agent = await findAgentForTicket(ticket);
  if (!agent || ticket.isGroup || ticket.isHistorical || !ticket.whatsapp || !isWithinBusinessHours(ticket.whatsapp)) return;
  // 48 hours after a slip sent by this number to this contact, no robot writes here (ESP-021 2C, C-05)
  if (await import("../BilletServices/QrQueue").then(m => m.recentBilletTo(ticket.contactId, ticket.whatsappId)).catch(() => true)) return;
  const config = policyOf(agent.persona).followUp;
  if (!config.enabled) return;
  if (ticket.chatbotNodeId !== null && ticket.chatbotNodeId !== undefined && ticket.chatbotNodeId >= 0) return;
  if (await ChatFlowRun.count({ where: { ticketId, status: { [Op.in]: ["waiting", "delayed"] } } })) return;
  // never a sales retake to a student nor to a won lead, whichever lead of the contact says so (an imported student has no wonAt)
  const leads = await Lead.findAll({ where: { contactId: ticket.contactId }, attributes: ["id", "wonAt", "lostAt"] });
  if (leads[0]?.lostAt) return;
  for (const lead of leads) if (lead.wonAt || (await isWonOrEnrolled(lead.id))) return; // eslint-disable-line no-await-in-loop
  const [inbound, latest] = await Promise.all([
    Message.findOne({ where: { ticketId, fromMe: false, isDeleted: false }, order: [["createdAt", "DESC"], ["id", "DESC"]] }),
    Message.findOne({ where: { ticketId, isDeleted: false }, order: [["createdAt", "DESC"], ["id", "DESC"]] })
  ]);
  if (!latest?.fromMe || !inbound || wantsToStop(inbound.body)) return;
  const sent = ticket.botReminderCount || 0;
  const step = config.steps[sent];
  if (!step || !reminderIsDue({
    enabled: config.enabled, minutes: step.minutes, now: Date.now(),
    lastInbound: new Date(inbound.createdAt).getTime(), lastOutbound: new Date(latest.createdAt).getTime(),
    sent, total: config.steps.length, active: ticket.aiActive, assigned: !!ticket.userId,
    closed: ticket.status === "closed", optedOut: !!ticket.contact?.optOut
  })) return;

  // Compare-and-set also protects against overlapping worker ticks/processes.
  const [claimed] = await Ticket.update({ botReminderAt: new Date(), botReminderCount: sent + 1 }, {
    where: {
      id: ticketId, aiActive: true, userId: { [Op.is]: null }, status: { [Op.ne]: "closed" },
      botReminderCount: sent, updatedAt: ticket.updatedAt, lastMessageId: latest.id
    } as any
  });
  if (!claimed) return;
  const fresh = await ShowTicketService(ticketId);
  const current = await Message.findOne({ where: { ticketId, isDeleted: false }, order: [["createdAt", "DESC"], ["id", "DESC"]] });
  if (!fresh.aiActive || fresh.userId || fresh.status === "closed" || fresh.contact?.optOut || current?.id !== latest.id) return;
  try {
    await say(fresh, step.message);
  } catch (err) {
    // Do not retry an ambiguous delivery and charge twice. Leave a handoff for the team.
    await handoffToHuman(ticketId, agent, "sem_resposta");
    throw err;
  }
  // the last retake went out: a person takes the conversation if the administrator chose so (the lead still answers the agent until then)
  if (sent + 1 >= config.steps.length && config.afterLast === "equipe") await handoffToHuman(ticketId, agent, "sem_resposta");
  // ...or the attendance ends there (the next message of the person opens a new one)
  if (sent + 1 >= config.steps.length && config.afterLast === "encerrar") await endByAgent(ticketId, agent, null, "sem_resposta");
};
