import { Op } from "sequelize";

import ChatFlow from "../../models/ChatFlow";
import ChatFlowRun from "../../models/ChatFlowRun";
import Lead from "../../models/Lead";
import { logger } from "../../utils/logger";
import { firstActionIsTemplate, parseGraph } from "./Graph";

// The conversation where a trigger about a lead (stopped, lost, silent in a stage) talks: the lead's own conversation, opened or reopened as
// "Rodar automação" does (the number of its history, else the default one). Before opening anything the lead must be reachable: who asked
// to leave is never written to, and outside the 24 hours of the official API only a flow whose first block is an approved template goes.
// A conversation in the middle of another flow is left alone.
export const ticketForLead = async (leadId: number, flow: ChatFlow): Promise<number | null> => {
  const lead = await Lead.findByPk(leadId);
  if (!lead || lead.isHistorical) return null;
  const { resolveLeadTarget } = await import("../CrmServices/LeadCore");
  const { assertCanSend } = await import("../CrmServices/RetentionLog");
  const { default: FindOrCreateTicketService } = await import("../TicketServices/FindOrCreateTicketService");
  try {
    const { contact, whatsapp } = await resolveLeadTarget(lead, Number(lead.ownerId) || 0, null, { commercial: true });
    // a group, or a contact blocked by the team (spam): never written to by a flow
    if (contact.isGroup || contact.blockedAt) return null;
    await assertCanSend(contact, whatsapp, { allowTemplate: firstActionIsTemplate(parseGraph(flow.published)) });
    const ticket = await FindOrCreateTicketService(contact, whatsapp.id, 0);
    if (ticket.isGroup || ticket.isHistorical) return null;
    if (await ChatFlowRun.findOne({ where: { ticketId: ticket.id, status: { [Op.in]: ["waiting", "delayed"] } } as any, attributes: ["id"] })) return null;
    return ticket.id;
  } catch (err) {
    // opted out, window closed, no number, daily ceiling of a QR Code number: this lead is skipped (only the code goes to the log)
    logger.info(`Gatilho do fluxo ${flow.id}: o lead ${leadId} ficou de fora (${String((err as Error)?.message || "").slice(0, 60)})`);
    return null;
  }
};
