import sequelize from "../../database";
import { getSetting, setSetting } from "../../helpers/AppSettings";
import { companyConfigured, loadCompany } from "../../helpers/Company";
import { defaultInstitution, loadInstitution } from "../../helpers/Institution";
import AiAgent from "../../models/AiAgent";
import AutomationTrigger from "../../models/AutomationTrigger";
import ChatFlow from "../../models/ChatFlow";
import { logger } from "../../utils/logger";
import { createAgentFromTemplate } from "../AiServices/AgentFromTemplate";
import { AGENT_TEMPLATES } from "../FlowServices/AgentTemplates";
import { EVENTS } from "../FlowServices/Events";
import { TEMPLATES } from "../FlowServices/Templates";

// The ready pack: a few agents and automations installed by themselves in a new installation, so the team starts from good examples
// instead of an empty screen. Everything is born OFF: the agents turned off and with no number, the flows as drafts and their triggers off.
// Nothing of it counts in "Comece aqui" (it counts active agents and published flows) until the team activates it ("Ativar": the number,
// the publication and the switch in one step, StarterActivate).
// The setting keeps which models were already installed (model key -> id of what was made): a model is installed once and never again,
// so what the client deleted never comes back.
export const STARTER_PACK_SETTING = "starter_pack_installed";
export const STARTER_AGENTS = ["atendimento_geral", "secretaria_documentos", "recuperacao_lead_parado", "pos_venda_aluno"];
export const STARTER_FLOWS = ["confirmacao-matricula", "documentos-completos", "follow-up-lead-parado"];

type Installed = Record<string, number>;

const readInstalled = async (): Promise<Installed> => {
  try {
    const parsed = JSON.parse(String((await getSetting(STARTER_PACK_SETTING, "")) || "{}"));
    return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : {};
  } catch (e) {
    return {};
  }
};

// one installation at a time: in this process (the start and a save of the company together) and between processes (two containers)
let running: Promise<any> | null = null;
const exclusive = async <T>(fn: () => Promise<T>): Promise<T> => {
  if (sequelize.getDialect() !== "postgres") return fn();
  return sequelize.transaction(async transaction => {
    await sequelize.query("SELECT pg_advisory_xact_lock(hashtext('starter_pack'))", { transaction } as any);
    return fn();
  });
};

const install = async (): Promise<{ skipped?: string; created: string[] }> => {
  // the texts speak for the company: an installation not configured yet waits (it runs again at the next start or save of the company)
  // (loaded here: the start script runs in a process of its own, and the texts of the flows carry the name of the institution)
  if (!companyConfigured(await loadCompany())) return { skipped: "empresa", created: [] };
  await loadInstitution();
  const institution = await defaultInstitution();
  if (!institution) return { skipped: "instituicao", created: [] };
  const installed = await readInstalled();
  const created: string[] = [];
  const remember = async (key: string, id: number) => {
    installed[key] = id;
    created.push(key);
    // written after each item: a failure in the middle never makes the same item twice
    await setSetting(STARTER_PACK_SETTING, JSON.stringify(installed));
  };
  for (const key of STARTER_AGENTS) {
    const t = AGENT_TEMPLATES.find(x => x.key === key);
    if (!t || installed[`agent:${key}`] !== undefined) continue;
    // eslint-disable-next-line no-await-in-loop
    const made = await createAgentFromTemplate({ institutionId: institution.id, name: t.name, persona: t.persona, faq: t.faq, kb: t.kb, graph: t.graph, tools: t.tools, description: `Modelo: ${t.name}` }, null);
    // eslint-disable-next-line no-await-in-loop
    await remember(`agent:${key}`, made.agentId);
  }
  for (const key of STARTER_FLOWS) {
    const t = TEMPLATES.find(x => x.key === key);
    if (!t || installed[`flow:${key}`] !== undefined) continue;
    // eslint-disable-next-line no-await-in-loop
    const flow = await ChatFlow.create({ name: t.name, kind: "flow", description: t.description, whatsappId: null, entry: JSON.stringify({ type: t.entry.type, keywords: t.entry.keywords || [] }), draft: JSON.stringify(t.graph), createdBy: null } as any);
    if (t.trigger) {
      // eslint-disable-next-line no-await-in-loop
      await AutomationTrigger.create({ name: t.name, event: t.trigger.event, config: JSON.stringify(t.trigger.config || {}), flowId: flow.id, active: false, createdBy: null } as any);
    }
    // eslint-disable-next-line no-await-in-loop
    await remember(`flow:${key}`, flow.id);
  }
  return { created };
};

export const installStarterPack = async (): Promise<{ skipped?: string; created: string[] }> => {
  while (running) {
    // eslint-disable-next-line no-await-in-loop
    await running.catch(() => undefined);
  }
  const job = exclusive(install);
  running = job;
  try {
    const out = await job;
    if (out.created.length) logger.info(`starter pack: ${out.created.length} item(s) installed`);
    return out;
  } finally {
    running = null;
  }
};

// After the company is saved (the setup assistant): the pack goes in without waiting for the next start. Never fails the save.
export const installStarterPackLater = (): void => {
  installStarterPack().catch(err => logger.warn(`starter pack not installed: ${err}`));
};

// the agents that came with the pack (the setup assistant still offers the commercial agent while only these exist)
export const starterAgentIds = async (): Promise<Set<number>> => {
  const installed = await readInstalled();
  return new Set(STARTER_AGENTS.map(k => installed[`agent:${k}`]).filter(id => Number.isInteger(id)));
};

// "Pronto para ativar": the items of the pack that still exist and were not activated (agent off, flow not published)
export const readyToActivate = async () => {
  const installed = await readInstalled();
  const idsOf = (prefix: string, keys: string[]) => keys.map(k => installed[`${prefix}:${k}`]).filter(id => Number.isInteger(id));
  const keyOf = (prefix: string, id: number) => Object.keys(installed).find(k => k.startsWith(`${prefix}:`) && installed[k] === id)?.slice(prefix.length + 1) || "";
  const agentIds = idsOf("agent", STARTER_AGENTS);
  const flowIds = idsOf("flow", STARTER_FLOWS);
  const [agents, flows] = await Promise.all([
    agentIds.length ? AiAgent.findAll({ where: { id: agentIds } as any, attributes: ["id", "name", "active"] }) : Promise.resolve([] as AiAgent[]),
    flowIds.length ? ChatFlow.findAll({ where: { id: flowIds } as any, attributes: ["id", "name", "status", "description"] }) : Promise.resolve([] as ChatFlow[])
  ]);
  const order = (list: string[], prefix: string) => (a: { id: number }, b: { id: number }) => list.indexOf(keyOf(prefix, a.id)) - list.indexOf(keyOf(prefix, b.id));
  return {
    agents: agents.filter(a => !a.active).sort(order(STARTER_AGENTS, "agent")).map(a => {
      const key = keyOf("agent", a.id);
      return { key, id: a.id, name: a.name, description: AGENT_TEMPLATES.find(t => t.key === key)?.description || "" };
    }),
    flows: flows.filter(f => f.status !== "published").sort(order(STARTER_FLOWS, "flow")).map(f => {
      const key = keyOf("flow", f.id);
      const event = TEMPLATES.find(t => t.key === key)?.trigger?.event;
      return { key, id: f.id, name: f.name, description: f.description || "", trigger: EVENTS.find(e => e.key === event)?.label || "" };
    })
  };
};
