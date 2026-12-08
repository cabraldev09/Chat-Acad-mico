import AppError from "../../errors/AppError";
import { cleanConnectionIds } from "../../helpers/AgentConnections";
import { roleOf } from "../../helpers/Roles";
import AiAgent from "../../models/AiAgent";
import AutomationTrigger from "../../models/AutomationTrigger";
import ChatFlow from "../../models/ChatFlow";
import Whatsapp from "../../models/Whatsapp";
import { logger } from "../../utils/logger";
import { defaultProvider } from "../AiServices/Keys";
import { recordRevision, snapshotOf } from "../AiServices/Revisions";
import { parseGraph } from "./Graph";
import { PublishResult, publishFlow } from "./Publish";

// "Ativar" in one step (the ready pack, the "Pronto para ativar" cards and the setup assistant): the number, the publication of the script
// and the switch, with the same rules as each step done by hand. Nothing is written when a step fails: the number, the script and the
// switch go together or not at all.

const checkConnections = async (ids: number[]): Promise<void> => {
  if (!ids.length) throw new AppError("ERR_ACTIVATE_CONNECTION_REQUIRED", 400);
  const found = await Whatsapp.findAll({ where: { id: ids } as any, attributes: ["id"] });
  if (found.length !== ids.length) throw new AppError("ERR_NOT_FOUND", 404);
};

// the draft of the script still to publish: the newest one, unless a version is already live (the agent already talks by its script)
const scriptToPublish = async (agentId: number): Promise<ChatFlow | null> => {
  const flows = await ChatFlow.findAll({ where: { kind: "agent", agentId } as any });
  if (!flows.length || flows.some(f => f.status === "published")) return null;
  return flows.sort((a, b) => b.id - a.id)[0];
};

export const activateAgent = async (id: number, rawIds: any, user: any): Promise<PublishResult> => {
  const agent = await AiAgent.findByPk(id);
  if (!agent) throw new AppError("ERR_NOT_FOUND", 404);
  const ids = cleanConnectionIds(rawIds);
  await checkConnections(ids);
  // the same key the agent answers with (its own, else the company's for its provider); an agent made before the key was saved moves to
  // the provider that has one
  const { resolveKey } = await import("../AiServices/RunAiAgent");
  const patch: Record<string, any> = {};
  if (!(await resolveKey(agent))) {
    const other = await defaultProvider();
    if (agent.apiKey || other.provider === agent.provider || !(await resolveKey({ provider: other.provider } as AiAgent))) throw new AppError("ERR_AI_KEY_REQUIRED", 400);
    patch.provider = other.provider;
    patch.model = other.model;
  }
  const script = await scriptToPublish(agent.id);
  if (script) {
    const out = await publishFlow(script, parseGraph(script.draft), { role: roleOf(user || {}), userId: Number(user?.id) || null, note: "Ativado em um passo" });
    if (!out.ok) return out;
  }
  const before = snapshotOf(agent);
  agent.set({ ...patch, whatsappIds: ids, whatsappId: null, active: true } as any);
  await agent.save();
  await recordRevision(agent.id, before, snapshotOf(agent), Number(user?.id) || null).catch(err => logger.warn(`agent history not saved: ${err}`));
  return { ok: true };
};

export const activateFlow = async (id: number, rawId: any, user: any): Promise<PublishResult> => {
  const flow = await ChatFlow.findByPk(id);
  // an agent's script is activated with its agent
  if (!flow || flow.kind === "agent") throw new AppError("ERR_NOT_FOUND", 404);
  const whatsappId = Number(rawId);
  if (!Number.isInteger(whatsappId) || whatsappId <= 0) throw new AppError("ERR_ACTIVATE_CONNECTION_REQUIRED", 400);
  await checkConnections([whatsappId]);
  const out = await publishFlow(flow, parseGraph(flow.draft), { role: roleOf(user || {}), userId: Number(user?.id) || null, note: "Ativado em um passo", patch: { whatsappId } });
  if (!out.ok) return out;
  const triggers = await AutomationTrigger.findAll({ where: { flowId: flow.id } as any });
  for (const t of triggers) {
    // eslint-disable-next-line no-await-in-loop
    if (!t.active) await t.update({ active: true });
  }
  return { ok: true };
};
