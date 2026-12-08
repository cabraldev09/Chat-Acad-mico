import AppError from "../../errors/AppError";

// A CAMPAIGN ANSWERED BY AN AI AGENT: the agent chosen answers the replies itself, with its tools (CampaignServices/ReplyAgent). Up to the
// version before, the campaign kept an internal flow (ChatFlow of kind "campaign", never listed among the flows) with one "Etapa com IA" that
// talked as the agent, without its tools. No new conversation enters those flows; one already in it goes on until it ends, and the flow is
// retired when the campaign's agent is edited or cleared, or the campaign is deleted.
export const CAMPAIGN_FLOW_KIND = "campaign";
export const MAX_AI_INSTRUCTIONS = 600;

export const cleanAiInstructions = (v: unknown): string | null => {
  const text = String(v ?? "").replace(/\r/g, "").replace(/[ \t]+/g, " ").replace(/\n{3,}/g, "\n\n").trim();
  return text ? text.slice(0, MAX_AI_INSTRUCTIONS) : null;
};

// the agent chosen for a campaign: it exists, is on and belongs to the university of the campaign
export const assertCampaignAgent = async (agentId: number, institutionId: number | null): Promise<void> => {
  const { default: AiAgent } = await import("../../models/AiAgent");
  const agent = await AiAgent.findByPk(agentId, { attributes: ["id", "active", "institutionId", "persona"] });
  const { observesOnly } = await import("../AiServices/AgentOptions");
  // an agent in "só acompanha" never answers the people, so it cannot answer a campaign either
  if (!agent || agent.active === false || observesOnly(agent.persona)) throw new AppError("ERR_CAMPAIGN_AI_AGENT", 400);
  const { legacyInstitutionId } = await import("../../helpers/Institution");
  const { sameAgentInstitution } = await import("../FlowServices/AgentInstitution");
  const legacyId = await legacyInstitutionId();
  if (!sameAgentInstitution(agent.institutionId, institutionId || legacyId, legacyId)) throw new AppError("ERR_CAMPAIGN_AI_AGENT", 400);
};

// the campaign no longer uses its internal flow: nobody new enters it (the conversations in it end as the flow is unpublished)
export const retireCampaignAgentFlow = async (flowId: number | null | undefined): Promise<void> => {
  if (!flowId) return;
  const { default: ChatFlow } = await import("../../models/ChatFlow");
  const flow = await ChatFlow.findByPk(flowId, { attributes: ["id", "kind", "status"] });
  if (!flow || flow.kind !== CAMPAIGN_FLOW_KIND || flow.status !== "published") return;
  await flow.update({ status: "draft" });
  const { default: ChatFlowRun } = await import("../../models/ChatFlowRun");
  await ChatFlowRun.update({ status: "done" }, { where: { flowId: flow.id, status: ["waiting", "delayed"] } as any });
};

export const isCampaignAgentFlow = async (flowId: number | null | undefined): Promise<boolean> => {
  if (!flowId) return false;
  const { default: ChatFlow } = await import("../../models/ChatFlow");
  const flow = await ChatFlow.findByPk(flowId, { attributes: ["id", "kind"] });
  return flow?.kind === CAMPAIGN_FLOW_KIND;
};
