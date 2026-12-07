import AppError from "../../errors/AppError";
import { Graph, validateGraph } from "../FlowServices/Graph";

// A CAMPAIGN ANSWERED BY AN AI AGENT: the campaign keeps an internal flow (ChatFlow of kind "campaign", never listed among the flows) with one
// "Etapa com IA" that talks as the chosen agent, with the objective of the campaign and what the sender wrote it should do. The reply path is
// the one of any bot of a campaign (FlowServices/CampaignFlow).
export const CAMPAIGN_FLOW_KIND = "campaign";
export const MAX_AI_INSTRUCTIONS = 600;

export const cleanAiInstructions = (v: unknown): string | null => {
  const text = String(v ?? "").replace(/\r/g, "").replace(/[ \t]+/g, " ").replace(/\n{3,}/g, "\n\n").trim();
  return text ? text.slice(0, MAX_AI_INSTRUCTIONS) : null;
};

// the graph of the internal flow: the start and the stage of the agent (its exits not connected: the conversation goes to the team)
export const campaignAgentGraph = (opts: { agentId: number; objective?: string | null; instructions?: string | null }): Graph => {
  const objective = String(opts.objective || "").trim() || "Responder quem respondeu à campanha e entender o que a pessoa precisa.";
  return {
    nodes: [
      { id: "inicio", type: "start", x: 0, y: 0, data: {} },
      {
        id: "agente",
        type: "stage",
        x: 0,
        y: 160,
        data: {
          title: "Resposta da campanha",
          objective: `Esta pessoa respondeu a uma campanha. Objetivo da campanha: ${objective}`.slice(0, 600),
          instructions: cleanAiInstructions(opts.instructions) || "",
          opening: "",
          fields: [],
          tools: [],
          http: [],
          useKnowledge: true,
          maxTurns: 12,
          outcomes: [],
          agentId: opts.agentId,
          hooks: [],
          historyTurns: 6,
          quiet: false
        }
      },
      // the objective reached: the flow ends and the conversation follows the usual service of the number
      { id: "fim", type: "end", x: 0, y: 320, data: {} }
    ],
    edges: [
      { id: "inicio-agente", source: "inicio", target: "agente" },
      { id: "agente-fim", source: "agente", sourceHandle: "done", target: "fim" }
    ]
  };
};

const flowName = (campaignName: string | null | undefined): string => `Campanha: ${String(campaignName || "sem nome").trim()}`.slice(0, 80);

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

// creates or updates the internal flow of the campaign and publishes it; returns its id
export const saveCampaignAgentFlow = async (opts: {
  currentFlowId?: number | null;
  campaignName: string;
  agentId: number;
  objective?: string | null;
  instructions?: string | null;
  userId: number | null;
}): Promise<number> => {
  const { default: ChatFlow } = await import("../../models/ChatFlow");
  const { default: ChatFlowVersion } = await import("../../models/ChatFlowVersion");
  const graph = campaignAgentGraph(opts);
  if (validateGraph(graph, { hasAiAgent: true }).some(i => i.level === "error")) throw new AppError("ERR_CAMPAIGN_AI_AGENT", 400);
  const own = opts.currentFlowId ? await ChatFlow.findByPk(opts.currentFlowId) : null;
  const text = JSON.stringify(graph);
  const flow = own && own.kind === CAMPAIGN_FLOW_KIND ? own : await ChatFlow.create({
    name: flowName(opts.campaignName),
    kind: CAMPAIGN_FLOW_KIND,
    description: "Agente de IA de uma campanha (criado pelo formulário da campanha).",
    entry: JSON.stringify({ type: "manual", keywords: [] }),
    draft: text,
    createdBy: opts.userId
  } as any);
  if (flow.published === text && flow.status === "published" && flow.name === flowName(opts.campaignName)) return flow.id;
  await flow.update({ name: flowName(opts.campaignName), draft: text, published: text, status: "published", version: flow.version + 1, publishedAt: new Date() });
  await ChatFlowVersion.create({ flowId: flow.id, version: flow.version, graph: text, note: "Campanha", publishedBy: opts.userId } as any);
  return flow.id;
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
