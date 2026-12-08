import { Op } from "sequelize";

import AgentMetricEvent from "../../models/AgentMetricEvent";

// What the Análises of the agent count besides the usage (AiUsage): each tool the agent used in a real conversation ("tool_used", with
// whether it wrote in the CRM) and each message it sent ("message_sent"). Kept in the events table the agents already use (no new table);
// the tester and "só acompanha" record nothing. A failure here never touches the conversation.

// the result of a tool says whether something was written in the CRM
export const wroteToCrm = (name: string, out: any): boolean => {
  if (!out || typeof out !== "object" || out.erro || out.simulado) return false;
  switch (name) {
    case "salvar_lead": return Array.isArray(out.salvo) && out.salvo.length > 0;
    case "atualizar_lead": return Array.isArray(out.atualizado) && out.atualizado.length > 0;
    case "colocar_etiqueta": return out.colocada === true;
    case "tirar_etiqueta": return out.retirada === true;
    case "agendar_horario": return out.agendado === true;
    case "criar_lead": return out.criado === true;
    case "mover_etapa": return out.movido === true;
    case "criar_tarefa": return out.criada === true;
    case "adicionar_nota": return out.ok === true;
    default: return false;
  }
};

export const recordToolUse = async (agentId: number, ticketId: number | null | undefined, leadId: number | null | undefined, name: string, out: any): Promise<void> => {
  try {
    await AgentMetricEvent.create({ leadId: leadId || null, agentId, flowId: null, event: "tool_used", once: false, meta: JSON.stringify({ tool: String(name).slice(0, 60), crm: wroteToCrm(name, out), ticketId: ticketId || null }) } as any);
  } catch (err) { /* only a number on a screen */ }
};

export const recordMessageSent = async (agentId: number, ticketId: number): Promise<void> => {
  try {
    await AgentMetricEvent.create({ leadId: null, agentId, flowId: null, event: "message_sent", once: false, meta: JSON.stringify({ ticketId }) } as any);
  } catch (err) { /* only a number on a screen */ }
};

const HANDOFF = /^handoff_/;
const NOT_HANDOFF = new Set(["handoff_brief", "handoff_routing_failed"]);

// the counts of a period: messages sent, tools used (by name), activities in the CRM and hand-overs to the team
export const activityOf = async (agentId: number, since: Date): Promise<{ messages: number; tools: Array<{ tool: string; count: number }>; crmActions: number; handoffs: number }> => {
  const rows: any[] = await AgentMetricEvent.findAll({
    where: { agentId, createdAt: { [Op.gte]: since }, [Op.or]: [{ event: { [Op.in]: ["tool_used", "message_sent"] } }, { event: { [Op.like]: "handoff_%" } }] } as any,
    attributes: ["event", "meta"],
    raw: true
  });
  const byTool = new Map<string, number>();
  let messages = 0;
  let crmActions = 0;
  let handoffs = 0;
  rows.forEach(r => {
    if (r.event === "message_sent") { messages += 1; return; }
    if (HANDOFF.test(r.event)) { if (!NOT_HANDOFF.has(r.event)) handoffs += 1; return; }
    let meta: any = {};
    try { meta = r.meta ? JSON.parse(r.meta) : {}; } catch (e) { meta = {}; }
    const tool = String(meta.tool || "?");
    byTool.set(tool, (byTool.get(tool) || 0) + 1);
    if (meta.crm === true) crmActions += 1;
  });
  return { messages, tools: [...byTool.entries()].map(([tool, count]) => ({ tool, count })).sort((a, b) => b.count - a.count), crmActions, handoffs };
};
