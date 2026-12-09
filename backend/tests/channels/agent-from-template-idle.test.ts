import { describe, expect, it, vi } from "vitest";

// Um agente criado de um modelo leva o "Encerrar quando a pessoa some" do modelo (só o atendimento geral e a secretaria o têm).
const created: any[] = [];
vi.mock("../../src/database", () => ({ default: { query: vi.fn(), getDialect: () => "postgres", transaction: vi.fn() } }));
vi.mock("../../src/models/AiAgent", () => ({ default: { create: async (row: any) => { created.push(row); return { id: 1, ...row }; } } }));
vi.mock("../../src/models/ChatFlow", () => ({ default: { create: async () => ({ id: 2 }) } }));
vi.mock("../../src/services/AiServices/Kb", () => ({ addDocument: async () => ({ id: 3 }) }));
vi.mock("../../src/services/AiServices/Keys", () => ({ defaultProvider: async () => ({ provider: "anthropic", model: "modelo-teste" }) }));
vi.mock("../../src/services/CommercialServices/Pipeline", () => ({ ensurePipeline: async () => ({ created: [], missing: [] }) }));
vi.mock("../../src/utils/logger", () => ({ logger: { warn: vi.fn() } }));

import { createAgentFromTemplate } from "../../src/services/AiServices/AgentFromTemplate";

const persona = { systemPrompt: "x", tone: "t", rules: "r", forbidden: "f", handoffMessage: "h", unknownMessage: "u" };

describe("agente criado de um modelo", () => {
  it("leva o encerrar quando a pessoa some do modelo, e só quando o modelo tem", async () => {
    await createAgentFromTemplate({ institutionId: 1, name: "A", description: "d", faq: [], persona: { ...persona, idleClose: { enabled: true, askMinutes: 10, closeMinutes: 30 } } }, null);
    await createAgentFromTemplate({ institutionId: 1, name: "B", description: "d", faq: [], persona }, null);
    expect(created[0].persona.idleClose).toEqual({ enabled: true, askMinutes: 10, closeMinutes: 30 });
    expect(created[1].persona.idleClose).toBeUndefined();
  });
});
