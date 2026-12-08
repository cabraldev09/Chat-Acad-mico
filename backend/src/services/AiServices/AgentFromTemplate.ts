import AiAgent from "../../models/AiAgent";
import ChatFlow from "../../models/ChatFlow";
import { logger } from "../../utils/logger";
import { ensurePipeline } from "../CommercialServices/Pipeline";
import { OPTIONAL_TOOLS, OptionalTool } from "./AgentOptions";
import { addDocument } from "./Kb";
import { defaultProvider } from "./Keys";

const DEFAULT_MODEL = "claude-haiku-5-5";

// An agent made from a ready example (a model of the gallery, "Criar com IA" or the ready pack): the persona, a few answers in the knowledge
// base and, when the example has one, the blocks of its script. It starts turned off (the script as a draft): nobody is answered until the
// team reviews it, publishes it and turns it on.
export interface NewAgent {
  institutionId: number;
  name: string;
  persona: {
    systemPrompt: string; tone: string; rules: string; forbidden: string; handoffMessage: string; unknownMessage: string; assistantName?: string; catalog?: boolean;
    // "Encerrar quando a pessoa some" already on (AgentOptions.idleCloseOf)
    idleClose?: { enabled: boolean; askMinutes: number; closeMinutes: number };
  };
  // what the agent finds out (O que descobrir); absent: the default fields of a student
  slots?: Array<{ key: string; label: string; required: boolean }>;
  faq: Array<{ title: string; content: string; keywords?: string }>;
  // the script in blocks; an agent of the simple mode has none (it answers by its persona, rules and knowledge)
  graph?: any;
  description: string;
  kb?: Array<{ title: string; content: string; topic: string; keywords?: string }>;
  // the internal tools the agent may use (the others stay off); absent: the defaults of AgentOptions
  tools?: Partial<Record<OptionalTool, boolean>>;
  // map (and create when missing) the columns of the commercial funnel
  funnel?: boolean;
}

export interface MadeAgent { agentId: number; flowId: number | null; funnel?: { created: string[]; missing: string[] } }

const toolsOf = (wanted: Partial<Record<OptionalTool, boolean>>): Record<string, boolean> =>
  Object.fromEntries(OPTIONAL_TOOLS.map(name => [name, wanted[name] === true]));

// the agent (turned off), its answers in the knowledge base and its blocks (a draft)
export const createAgentFromTemplate = async (a: NewAgent, userId: number | null): Promise<MadeAgent> => {
  const access = await defaultProvider();
  const agent = await AiAgent.create({
    name: a.name,
    institutionId: a.institutionId,
    provider: access.provider,
    model: access.model || DEFAULT_MODEL,
    systemPrompt: a.persona.systemPrompt,
    handoffMessage: a.persona.handoffMessage,
    persona: {
      tone: a.persona.tone, rules: a.persona.rules, forbidden: a.persona.forbidden, unknownMessage: a.persona.unknownMessage,
      ...(a.persona.assistantName ? { assistantName: a.persona.assistantName } : {}),
      ...(a.persona.catalog === false ? { catalog: false } : {}),
      ...(a.persona.idleClose ? { idleClose: a.persona.idleClose } : {}),
      ...(a.tools ? { tools: toolsOf(a.tools) } : {})
    },
    active: false,
    maxTokens: 350,
    handoffAfterTurns: 14,
    waitSeconds: 4,
    learnFromTeam: true,
    ...(a.slots && a.slots.length ? { slots: a.slots } : {})
  } as any);
  for (const f of a.faq) {
    // eslint-disable-next-line no-await-in-loop
    await addDocument({ title: f.title, content: f.content, kind: "faq", source: "texto", keywords: f.keywords, agentId: agent.id } as any);
  }
  for (const k of a.kb || []) {
    // eslint-disable-next-line no-await-in-loop
    await addDocument({ title: k.title, content: k.content, kind: "doc", source: "texto", keywords: k.keywords, topic: k.topic, agentId: agent.id } as any);
  }
  const flow = a.graph
    ? await ChatFlow.create({ name: a.name, kind: "agent", agentId: agent.id, entry: JSON.stringify({ type: "agent", keywords: [] }), draft: JSON.stringify(a.graph), description: a.description, createdBy: userId } as any)
    : null;
  const funnel = a.funnel ? await ensurePipeline({ create: true }) : undefined;
  // the commercial agent also learns the national norms of the register (their status included)
  if ((a.kb || []).some(k => k.topic === "institutional/mec")) await (await import("../CommercialServices/MecDefaults")).syncMecKnowledge().catch(err => logger.warn(`norms not taught to the new agent: ${err}`));
  return { agentId: agent.id, flowId: flow ? flow.id : null, ...(funnel ? { funnel: { created: funnel.created, missing: funnel.missing } } : {}) };
};
