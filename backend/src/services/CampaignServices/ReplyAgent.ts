import Campaign from "../../models/Campaign";
import Ticket from "../../models/Ticket";

// A CAMPAIGN ANSWERED BY AN AI AGENT: who answers a campaign that chose an agent (in the days after it reached them, FlowServices/CampaignFlow)
// has the conversation marked with that campaign. While the mark lasts the agent of the campaign is the agent of the conversation
// (AiServices/RunAiAgent.findAgentForTicket), even when it is not turned on for that number: it answers with its own tools, options,
// knowledge base, limits and costs, and the objective and the instructions of the campaign go into its prompt. Other conversations of the
// number keep their usual service.
export const CAMPAIGN_AGENT_DAYS = 7;

export const campaignAgentUntil = (repliedAt: Date): Date => new Date(repliedAt.getTime() + CAMPAIGN_AGENT_DAYS * 86400000);

export const campaignMarkActive = (ticket: { campaignId?: number | null; campaignUntil?: Date | string | null }, now = new Date()): boolean =>
  !!ticket.campaignId && !!ticket.campaignUntil && new Date(ticket.campaignUntil).getTime() > now.getTime();

// the campaign whose agent answers this conversation now: none when there is no mark, the time is over or the campaign has no agent anymore
export const replyCampaignOf = async (ticket: Pick<Ticket, "campaignId" | "campaignUntil">): Promise<Campaign | null> => {
  if (!campaignMarkActive(ticket)) return null;
  const campaign = await Campaign.findByPk(ticket.campaignId, { attributes: ["id", "name", "objective", "aiAgentId", "aiInstructions"] });
  return campaign && campaign.aiAgentId ? campaign : null;
};

// what the agent reads about the campaign (the part of the prompt that changes; the rules, tools and knowledge stay the agent's own)
export const campaignBrief = (campaign: { objective?: string | null; aiInstructions?: string | null }): string => {
  const objective = String(campaign.objective || "").replace(/\s+/g, " ").trim().slice(0, 600);
  const instructions = String(campaign.aiInstructions || "").trim().slice(0, 600);
  return [
    "Esta conversa começou com a resposta da pessoa a uma campanha enviada pela equipe.",
    objective ? `Objetivo da campanha: ${objective}` : null,
    instructions ? `O que a equipe pediu para você fazer nesta conversa:\n${instructions}` : null
  ].filter(Boolean).join("\n");
};

// the reply to the campaign: the conversation stays with its agent for the days that follow
export const markCampaignReply = async (ticket: Ticket, campaignId: number, now = new Date()): Promise<void> => {
  await ticket.update({ campaignId, campaignUntil: campaignAgentUntil(now) });
};
