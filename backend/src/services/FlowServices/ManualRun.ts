import { Op } from "sequelize";

import AppError from "../../errors/AppError";
import ChatFlow from "../../models/ChatFlow";
import ChatFlowRun from "../../models/ChatFlowRun";
import Contact from "../../models/Contact";
import Lead from "../../models/Lead";
import Ticket from "../../models/Ticket";
import Whatsapp from "../../models/Whatsapp";
import { insideServiceWindow } from "../ChannelServices/CloudWindow";
import { isBlockedContact } from "../InboundServices/BlockedInbound";
import { noteAutomation } from "../AutomationServices/AutomationTrace";
import { resolveLeadTarget } from "../CrmServices/LeadCore";
import FindOrCreateTicketService from "../TicketServices/FindOrCreateTicketService";
import UpdateTicketService from "../TicketServices/UpdateTicketService";
import { Graph, nextNodeId, parseGraph } from "./Graph";
import { startFlowForTicket } from "./Runner";

// "Rodar automação": a person starts a published automation on a conversation (or on the conversation of a lead, opened for them as
// "Abrir conversa" does). It is refused when another automation is already waiting on that conversation, when the person asked not to
// receive messages or was blocked by the team, and when the official API's 24 hours are closed and the first block sends free text (the
// Meta would refuse it; a flow that starts with the approved template goes, as in the triggers: the template opens the conversation).
// The run remembers who started it (vars.__manualBy): the automation talks on a conversation that person attends (FlowServices/Effects).

// blocks that say nothing and lead to one next block: the check looks past them
const PASS_THROUGH = ["start", "comment", "crm", "setfield"];
// blocks that write to the person right away
const TEXT_BLOCKS = ["message", "links", "buttons", "ask", "polo", "stage", "commercial", "flow"];

export const firstBlockSendsText = (graph: Graph): boolean => {
  const byId = new Map(graph.nodes.map(n => [n.id, n]));
  const start = graph.nodes.find(n => n.type === "start");
  let id: string | null = start ? start.id : null;
  const seen = new Set<string>();
  while (id && !seen.has(id)) {
    seen.add(id);
    const node = byId.get(id);
    if (!node) return false;
    if (PASS_THROUGH.includes(node.type)) {
      id = nextNodeId(graph, node.id, "out");
      continue;
    }
    if (TEXT_BLOCKS.includes(node.type)) return true;
    // the AI and the transfer say something only when the block has a text
    if (node.type === "ai" || node.type === "transfer") return !!String(node.data?.text || "").trim();
    return false;
  }
  return false;
};

const refuse = (code: string, status = 409): never => {
  throw new AppError(code, status);
};

const checkFlow = async (flowId: number): Promise<ChatFlow> => {
  const flow = await ChatFlow.findByPk(flowId);
  // an agent in blocks is started by its agent, never by hand
  if (!flow || flow.status !== "published" || flow.kind === "agent") return refuse("ERR_FLOW_RUN_NOT_PUBLISHED", 400);
  return flow as ChatFlow;
};

const checkContact = async (flow: ChatFlow, contact: Contact | null, whatsapp: Whatsapp | null): Promise<void> => {
  if (contact?.optOut) refuse("ERR_CONTACT_OPTED_OUT");
  // blocked by the team (spam): no automation writes to them, by hand or not (ContactServices/BlockContact)
  if (isBlockedContact(contact)) refuse("ERR_CONTACT_BLOCKED");
  if (whatsapp?.channel === "whatsapp_cloud" && contact && firstBlockSendsText(parseGraph(flow.published))) {
    if (!(await insideServiceWindow(contact.id, whatsapp.id))) refuse("ERR_FLOW_RUN_WINDOW_CLOSED");
  }
};

const checkIdle = async (ticketId: number): Promise<void> => {
  if (await ChatFlowRun.findOne({ where: { ticketId, status: { [Op.in]: ["waiting", "delayed"] } } as any, attributes: ["id"] })) refuse("ERR_FLOW_RUN_BUSY");
};

export const runFlowManually = async (flowId: number, target: { ticketId?: number; leadId?: number }, actorId: number): Promise<{ ticketId: number }> => {
  const flow = await checkFlow(flowId);
  let ticketId: number;
  if (target.ticketId) {
    const ticket = await Ticket.findByPk(target.ticketId, { attributes: ["id", "contactId", "whatsappId", "isGroup", "status", "userId"] });
    if (!ticket) return refuse("ERR_NO_TICKET_FOUND", 404);
    if (ticket.isGroup) refuse("ERR_FLOW_RUN_GROUP", 400);
    const [contact, whatsapp] = await Promise.all([Contact.findByPk(ticket.contactId), Whatsapp.findByPk(ticket.whatsappId)]);
    await checkContact(flow, contact, whatsapp);
    await checkIdle(ticket.id);
    ticketId = ticket.id;
  } else {
    const lead = await Lead.findByPk(Number(target.leadId));
    if (!lead) return refuse("ERR_LEAD_NOT_FOUND", 404);
    // the lead's conversation, as "Abrir conversa" picks it (the number of the history, else the default one)
    const { contact, whatsapp } = await resolveLeadTarget(lead, actorId, null, { commercial: true });
    await checkContact(flow, contact, whatsapp);
    const ticket = await FindOrCreateTicketService(contact, whatsapp.id, 0);
    await checkIdle(ticket.id);
    if (ticket.status === "pending" || ticket.status === "closed") {
      await UpdateTicketService({ ticketData: { status: "open", userId: actorId }, ticketId: ticket.id });
    }
    ticketId = ticket.id;
  }
  if (!(await startFlowForTicket(flow.id, ticketId, null, { __manualBy: actorId }))) refuse("ERR_FLOW_RUN_NOT_STARTED");
  noteAutomation(ticketId, `a automação "${flow.name}" (nº ${flow.id}) foi rodada à mão pelo usuário nº ${actorId}`);
  return { ticketId };
};
