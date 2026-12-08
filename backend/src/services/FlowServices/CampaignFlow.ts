import { Op } from "sequelize";

import { brPhoneVariants } from "../../helpers/PhoneVariants";
import Campaign from "../../models/Campaign";
import CampaignShipping from "../../models/CampaignShipping";
import ChatFlow from "../../models/ChatFlow";
import ChatFlowRun from "../../models/ChatFlowRun";
import Contact from "../../models/Contact";
import Message from "../../models/Message";
import Ticket from "../../models/Ticket";
import { logger } from "../../utils/logger";
import { campaignMarkActive, markCampaignReply } from "../CampaignServices/ReplyAgent";

// The bot of a campaign: who answers a campaign (in the 7 days after it reached them) goes into the flow chosen for that campaign, which
// qualifies them (buttons, the questions, the consultant). A campaign that chose an AI agent marks the conversation instead: that agent
// answers it as its own conversation, with its tools (CampaignServices/ReplyAgent). Only once per send, never over a flow already going on,
// and never when a person of the team already wrote to them after the campaign.
export const CAMPAIGN_FLOW_DAYS = 7;

// the reply counts on the number the campaign went out from, or on the number chosen for the replies (the conversation moved there)
export const answeredOnCampaignNumber = (campaign: { whatsappId?: number | null; replyWhatsappId?: number | null }, ticketWhatsappId: number | null | undefined): boolean => {
  if (!campaign.whatsappId) return true;
  return [campaign.whatsappId, campaign.replyWhatsappId].filter(Boolean).some(id => Number(id) === Number(ticketWhatsappId));
};

// what answers the reply: the AI agent of the campaign (kind "agent") or its bot (flowId)
type CampaignReply = { kind: string; campaignId: number; flowId: number | null; agentId: number | null };

export const campaignFlowFor = async (ticket: Ticket): Promise<CampaignReply | null> => {
  if (ticket.isGroup) return null;
  // already answering a campaign with an agent: that one goes on
  if (campaignMarkActive(ticket)) return null;
  const going = await ChatFlowRun.count({ where: { ticketId: ticket.id, status: { [Op.in]: ["waiting", "delayed"] } } });
  if (going) return null;
  const contact = await Contact.findByPk(ticket.contactId, { attributes: ["id", "number", "optOut"] });
  if (!contact?.number) return null;
  const since = new Date(Date.now() - CAMPAIGN_FLOW_DAYS * 86400000);
  const shipping = await CampaignShipping.findOne({
    where: { number: { [Op.in]: brPhoneVariants(contact.number) }, status: "sent", sentAt: { [Op.gte]: since } } as any,
    include: [{
      model: Campaign,
      as: "campaign",
      attributes: ["id", "flowId", "aiAgentId", "whatsappId", "replyWhatsappId"],
      where: { [Op.or]: [{ flowId: { [Op.ne]: null } }, { aiAgentId: { [Op.ne]: null } }] } as any,
      required: true
    }],
    order: [["sentAt", "DESC"]]
  });
  const campaign: any = shipping && (shipping as any).campaign;
  if (!shipping || !campaign) return null;
  if (!answeredOnCampaignNumber(campaign, ticket.whatsappId)) return null;
  // a person of the team already talks with them: the bot stays out (the campaign messages themselves went out in the first minute; what
  // the system sends by itself, as the notice that the conversation moved to the number of the replies, is not a person)
  const humanWrote = async (): Promise<boolean> => (await Message.count({
    where: {
      ticketId: ticket.id,
      fromMe: true,
      createdAt: { [Op.gte]: new Date(new Date(shipping.sentAt).getTime() + 60000) },
      [Op.or]: [{ authorUserId: null }, { authorUserId: { [Op.ne]: 0 } }]
    } as any
  })) > 0;
  // the AI agent of the campaign (it wins over a flow left from before): never for who asked to leave the campaigns
  if (campaign.aiAgentId) {
    if ((contact as any).optOut || (await humanWrote())) return null;
    return { kind: "agent", campaignId: campaign.id, agentId: Number(campaign.aiAgentId), flowId: null };
  }
  const flow = await ChatFlow.findByPk(campaign.flowId, { attributes: ["id", "status", "kind"] });
  if (!flow || flow.status !== "published") return null;
  // once per send: a flow of this campaign already ran for this conversation after the message
  const ran = await ChatFlowRun.count({ where: { ticketId: ticket.id, flowId: flow.id, createdAt: { [Op.gte]: shipping.sentAt } } as any });
  if (ran) return null;
  if (await humanWrote()) return null;
  return { flowId: flow.id, campaignId: campaign.id, kind: flow.kind || "flow", agentId: null };
};

// starts the bot of the campaign this person answered; true when it did. A campaign with an AI agent only marks the conversation (false):
// the automation then calls that agent (RunInboundAutomation.runCampaignAgent).
export const runCampaignFlow = async (ticket: Ticket): Promise<boolean> => {
  try {
    const found = await campaignFlowFor(ticket);
    if (!found) return false;
    if (found.agentId) {
      await markCampaignReply(ticket, found.campaignId);
      return false;
    }
    const { startFlowForTicket } = await import("./Runner");
    return await startFlowForTicket(Number(found.flowId), ticket.id);
  } catch (err) {
    logger.warn(`campaign flow: ${err}`);
    return false;
  }
};
