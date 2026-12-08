import { describe, expect, it, vi } from "vitest";

// Análises do agente: o que ele fez no período, a partir dos eventos já gravados. Dados fictícios.
const rows = [
  { event: "message_sent", meta: "{\"ticketId\":1}" },
  { event: "message_sent", meta: "{\"ticketId\":1}" },
  { event: "tool_used", meta: "{\"tool\":\"buscar_curso\",\"crm\":false}" },
  { event: "tool_used", meta: "{\"tool\":\"salvar_lead\",\"crm\":true}" },
  { event: "tool_used", meta: "{\"tool\":\"salvar_lead\",\"crm\":false}" },
  { event: "tool_used", meta: "{\"tool\":\"mover_etapa\",\"crm\":true}" },
  { event: "handoff_human_request", meta: null },
  { event: "handoff_brief", meta: null },
  { event: "handoff_routing_failed", meta: null },
  { event: "tool_used", meta: "não é json" }
];
vi.mock("../../src/models/AgentMetricEvent", () => ({ default: { findAll: async () => rows } }));

describe("atividade do agente no período", () => {
  it("conta mensagens, ferramentas por nome, atividades no CRM e passagens à equipe", async () => {
    const { activityOf } = await import("../../src/services/AiServices/AgentMetrics");
    const out = await activityOf(1, new Date(0));
    expect(out.messages).toBe(2);
    expect(out.crmActions).toBe(2);
    expect(out.handoffs).toBe(1);
    expect(out.tools).toEqual([{ tool: "salvar_lead", count: 2 }, { tool: "buscar_curso", count: 1 }, { tool: "mover_etapa", count: 1 }, { tool: "?", count: 1 }]);
  });
});
