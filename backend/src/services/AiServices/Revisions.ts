import { getAppTz } from "../../helpers/AppTime";
import AiAgent from "../../models/AiAgent";
import AiAgentRevision from "../../models/AiAgentRevision";
import AppError from "../../errors/AppError";

// What counts as "how the agent behaves": these fields are kept in the history and put back by a restore (never the key, the connection or on/off)
export const TRACKED: Array<[string, string]> = [
  ["name", "Nome"],
  ["systemPrompt", "Quem é o agente"],
  ["handoffMessage", "Mensagem ao passar para a equipe"],
  ["persona", "Como fala (tom, regras, estilo)"],
  ["slots", "O que descobrir do cliente"],
  ["functions", "Ações automáticas"],
  ["provider", "Provedor de IA"],
  ["model", "Modelo de IA"],
  ["maxTokens", "Tamanho da resposta"],
  ["dailyTokenCap", "Limite diário de tokens"],
  ["handoffAfterTurns", "Passar para a equipe após N respostas"],
  ["waitSeconds", "Espera antes de responder"],
  ["learnFromTeam", "Aprender com a equipe"],
  ["queueId", "Fila"],
  ["whatsappId", "Conexão"],
  ["whatsappIds", "Conexões"]
];

// the options kept inside the persona that the history names by themselves (any other change of the persona is "Como fala")
export const PERSONA_TRACKED: Array<[string, string]> = [
  ["greeting", "Saudação automática"],
  ["currentOnly", "Apenas atendimento atual"],
  ["turnLimitAction", "Ao atingir o limite de respostas"],
  ["handoffTarget", "Quem assume ao transferir"],
  ["tools", "Ferramentas internas"],
  ["toolTags", "Etiquetas que o agente pode usar"],
  ["toolStages", "Etapas para onde o agente pode mover"],
  ["leadFields", "Campos que o agente pode corrigir"],
  ["observeWrites", "Gravar no CRM o que perceber"],
  ["mode", "Como o agente trabalha"]
];
const PERSONA_KEYS = new Set(PERSONA_TRACKED.map(([k]) => k));

const KEYS = TRACKED.map(([k]) => k);
const MAX_PER_AGENT = 60;

export const snapshotOf = (agent: any): Record<string, any> => {
  const row = agent && typeof agent.get === "function" ? agent.get({ plain: true }) : agent || {};
  return KEYS.reduce((o: Record<string, any>, k) => ({ ...o, [k]: row[k] === undefined ? null : row[k] }), {});
};

const same = (a: any, b: any): boolean => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);

// the labels of what differs between two snapshots
export const changedLabels = (before: Record<string, any>, after: Record<string, any>): string[] => {
  const out: string[] = [];
  TRACKED.forEach(([k, label]) => {
    if (same(before[k], after[k])) return;
    if (k !== "persona") { out.push(label); return; }
    const a = (before.persona && typeof before.persona === "object" ? before.persona : {}) as Record<string, any>;
    const b = (after.persona && typeof after.persona === "object" ? after.persona : {}) as Record<string, any>;
    PERSONA_TRACKED.forEach(([pk, pl]) => { if (!same(a[pk], b[pk])) out.push(pl); });
    const rest = (p: Record<string, any>) => Object.fromEntries(Object.keys(p).filter(x => !PERSONA_KEYS.has(x) && x !== "draft").sort().map(x => [x, p[x]]));
    if (!same(rest(a), rest(b))) out.push(label);
  });
  return out;
};

// kept after a change (the first change also keeps how the agent was before it, so the beginning can be restored)
export const recordRevision = async (agentId: number, before: Record<string, any>, after: Record<string, any>, userId: number | null, note?: string): Promise<void> => {
  const changed = changedLabels(before, after);
  if (!changed.length) return;
  if (!(await AiAgentRevision.count({ where: { agentId } }))) {
    await AiAgentRevision.create({ agentId, userId: null, note: "Como estava antes da primeira alteração registrada", fields: JSON.stringify([]), snapshot: JSON.stringify(before) } as any);
  }
  await AiAgentRevision.create({ agentId, userId, note: note || null, fields: JSON.stringify(changed), snapshot: JSON.stringify(after) } as any);
  const extra = await AiAgentRevision.findAll({ where: { agentId }, order: [["id", "DESC"]], offset: MAX_PER_AGENT, attributes: ["id"] });
  if (extra.length) await AiAgentRevision.destroy({ where: { id: extra.map(r => r.id) } });
};

// `check` sees the version before anything is written and may refuse it (throws): the rules of the save hold for a restore too
export const restoreRevision = async (agent: AiAgent, revisionId: number, userId: number, check?: (snap: Record<string, any>) => void): Promise<AiAgent> => {
  const rev = await AiAgentRevision.findOne({ where: { id: revisionId, agentId: agent.id } });
  if (!rev) throw new AppError("ERR_NO_REVISION", 404);
  const snap = JSON.parse(rev.snapshot);
  if (check) check(snap);
  const before = snapshotOf(agent);
  const patch: Record<string, any> = {};
  KEYS.forEach(k => { if (k in snap) patch[k] = snap[k]; });
  await agent.update(patch);
  await recordRevision(agent.id, before, snapshotOf(agent), userId, `Restaurado da versão de ${new Date(rev.createdAt).toLocaleString("pt-BR", { timeZone: getAppTz() })}`);
  return agent;
};
