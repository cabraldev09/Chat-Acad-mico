import AppError from "../../errors/AppError";
import { legacyInstitutionId } from "../../helpers/Institution";
import AiAgent from "../../models/AiAgent";
import ChatFlow from "../../models/ChatFlow";
import ChatFlowVersion from "../../models/ChatFlowVersion";
import Whatsapp from "../../models/Whatsapp";
import { sameAgentInstitution, stageAgentIds } from "./AgentInstitution";
import { wonStageIssues } from "./FlowStage";
import { Graph, Issue, outboundTargets, parseGraph, validateGraph } from "./Graph";
import { hasActiveAiAgent } from "./Runner";

// Publishing a flow (the draft becomes what people talk to): the one place of its rules, used by "Publicar" on the canvas and by "Ativar"
// (the ready pack, in one step). A flow with errors never goes live.

// C-02: an address outside the CRM (a "webhook" block, an external tool of an AI stage) receives what people type in the conversation.
// Only the administrator adds or changes one; the coordination edits the rest of a flow and keeps the addresses already there.
export const assertOutboundAllowed = (role: string, next: Graph, ...approved: Array<string | null | undefined>): void => {
  if (role === "admin") return;
  const ok = new Set(approved.flatMap(raw => (raw ? outboundTargets(parseGraph(raw)) : [])));
  if (outboundTargets(next).some(url => !ok.has(url))) throw new AppError("ERR_FLOW_OUTBOUND_ADMIN_ONLY", 403);
};

export const assertStageAgentInstitutions = async (flowAgentId: number | null, whatsappId: number | null, graph: Graph): Promise<void> => {
  const ids = stageAgentIds(graph);
  if (!ids.length && !flowAgentId) return;
  const legacyId = await legacyInstitutionId();
  const baseAgent = flowAgentId ? await AiAgent.findByPk(flowAgentId, { attributes: ["id", "institutionId"] }) : null;
  const whatsapp = whatsappId ? await Whatsapp.findByPk(whatsappId, { attributes: ["id", "institutionId"] }) : null;
  if (whatsappId && !whatsapp) throw new AppError("ERR_FLOW_AGENT_INSTITUTION", 400);
  const targetInstitutionId = whatsapp?.institutionId || baseAgent?.institutionId || null;
  // A generic flow without a university or a connection has no safe institution context for an explicit AI stage.
  if (!baseAgent && !whatsappId) throw new AppError("ERR_FLOW_AGENT_INSTITUTION", 400);
  if (!targetInstitutionId && !legacyId) throw new AppError("ERR_FLOW_AGENT_INSTITUTION", 400);
  if (baseAgent && !sameAgentInstitution(baseAgent.institutionId, targetInstitutionId, legacyId)) throw new AppError("ERR_FLOW_AGENT_INSTITUTION", 400);
  const agents = await AiAgent.findAll({ where: { id: ids } as any, attributes: ["id", "institutionId"] });
  if (agents.length !== ids.length || agents.some(agent => !sameAgentInstitution(agent.institutionId, targetInstitutionId, legacyId))) {
    throw new AppError("ERR_FLOW_AGENT_INSTITUTION", 400);
  }
};

export type PublishResult = { ok: true } | { ok: false; issues: Issue[] };

// the draft (graph, already cleaned by the caller) becomes the published version; `patch` goes in the same save (the number of "Ativar")
export const publishFlow = async (flow: ChatFlow, graph: Graph, opts: { role: string; userId: number | null; note?: string | null; patch?: Record<string, any> }): Promise<PublishResult> => {
  assertOutboundAllowed(opts.role, graph, flow.draft, flow.published);
  const whatsappId = opts.patch && opts.patch.whatsappId !== undefined ? opts.patch.whatsappId : flow.whatsappId || null;
  await assertStageAgentInstitutions(flow.agentId || null, whatsappId, graph);
  const issues = [...validateGraph(graph, { hasAiAgent: await hasActiveAiAgent(), kind: flow.kind }), ...(await wonStageIssues(graph))];
  if (issues.some(i => i.level === "error")) return { ok: false, issues };
  await flow.update({ ...(opts.patch || {}), draft: JSON.stringify(graph), published: JSON.stringify(graph), status: "published", version: flow.version + 1, publishedAt: new Date() });
  // every publication is kept: it can be read and restored later
  await ChatFlowVersion.create({ flowId: flow.id, version: flow.version, graph: JSON.stringify(graph), note: opts.note || null, publishedBy: opts.userId } as any);
  return { ok: true };
};
