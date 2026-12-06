import { describe, expect, it, vi } from "vitest";

vi.mock("../../src/models/ChatFlow", () => ({ default: {} }));
vi.mock("../../src/models/Lead", () => ({ default: {} }));
vi.mock("../../src/models/LeadStage", () => ({ default: {} }));
vi.mock("../../src/models/LeadTag", () => ({ default: {} }));
vi.mock("../../src/models/LeadTask", () => ({ default: {} }));
vi.mock("../../src/models/StageAutomation", () => ({ default: {} }));
vi.mock("../../src/models/StageAutomationRun", () => ({ default: {} }));
vi.mock("../../src/models/Tag", () => ({ default: {} }));
vi.mock("../../src/models/Ticket", () => ({ default: {} }));
vi.mock("../../src/models/User", () => ({ default: {} }));
vi.mock("../../src/services/CrmServices/LeadCore", () => ({ addActivity: vi.fn(), changeStage: vi.fn(), pickOwner: vi.fn() }));
vi.mock("../../src/helpers/Fire", () => ({ fire: vi.fn() }));
vi.mock("../../src/database", () => ({ default: { query: vi.fn() } }));

import { cleanAutomation } from "../../src/services/CrmServices/StageAutomations";

const stage = { id: 1 } as any;

describe("tarefa por etapa do funil: anotação e prioridade", () => {
  it("guarda a anotação e a prioridade escolhidas", async () => {
    const a = await cleanAutomation({ action: "create_task", params: { title: "Ligar", note: "  Perguntar do ENEM  ", priority: "high", dueMinutes: 30 } }, stage);
    expect(a.params).toMatchObject({ title: "Ligar", note: "Perguntar do ENEM", priority: "high", dueMinutes: 30 });
  });
  it("sem anotação e sem prioridade: como antes (prioridade normal)", async () => {
    const a = await cleanAutomation({ action: "create_task", params: { title: "Ligar" } }, stage);
    expect(a.params.note).toBeUndefined();
    expect(a.params.priority).toBe("normal");
  });
  it("prioridade desconhecida é recusada", async () => {
    await expect(cleanAutomation({ action: "create_task", params: { title: "Ligar", priority: "urgente" } }, stage)).rejects.toMatchObject({ message: "ERR_TASK_PRIORITY" });
  });
});
