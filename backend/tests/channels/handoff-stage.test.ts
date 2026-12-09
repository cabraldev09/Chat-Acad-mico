import { beforeEach, describe, expect, it, vi } from "vitest";

// A passagem da IA para a equipe leva o lead aberto para "Qualificado" (pela regra única do funil, que nunca volta etapa), mas nunca um
// aluno ou um ganho (o aluno importado não tem wonAt).
const changeStage = vi.fn(async () => undefined);
const applyJudgement = vi.fn(async () => ({ moved: "qualified", suggested: null, why: "" }));
let lead: any;
let columnType = "open";
vi.mock("../../src/models/Ticket", () => ({ default: { findByPk: async () => ({ id: 1, contactId: 2, aiSlots: {}, update: async () => undefined }) } }));
vi.mock("../../src/models/TicketEvent", () => ({ default: { create: async () => undefined } }));
vi.mock("../../src/models/Lead", () => ({ default: { findOne: async () => lead, findByPk: async () => lead } }));
vi.mock("../../src/models/LeadStage", () => ({ default: { findByPk: async () => ({ id: lead.stageId, type: columnType }), findOne: async () => ({ id: 4 }) } }));
vi.mock("../../src/models/LeadTask", () => ({ default: {} }));
vi.mock("../../src/models/AiAgent", () => ({ default: {} }));
vi.mock("../../src/services/CrmServices/LeadCore", () => ({ addActivity: async () => undefined, changeStage: (...a: any[]) => (changeStage as any)(...a) }));
vi.mock("../../src/services/CrmServices/Pipelines", () => ({ stagesOf: async () => ({}) }));
vi.mock("../../src/utils/logger", () => ({ logger: { warn: vi.fn(), info: vi.fn() } }));
vi.mock("../../src/services/WebhookServices/DispatchWebhook", () => ({ default: async () => undefined }));
vi.mock("../../src/services/AiServices/Tools", () => ({ slotsOf: () => [], missingSlots: () => [] }));
vi.mock("../../src/services/CommercialServices/Brief", () => ({ briefIfCommercial: async () => false }));
vi.mock("../../src/services/CommercialServices/Router", () => ({ WHY_TEXT: {}, routeToCommercial: async () => null }));
vi.mock("../../src/services/CrmServices/StageSuggestions", () => ({ applyJudgement: (...a: any[]) => (applyJudgement as any)(...a) }));

import { handoffToHuman } from "../../src/services/AiServices/Handoff";

const agent: any = { id: 9, name: "Agente" };

describe("passagem da IA para a equipe", () => {
  beforeEach(() => { changeStage.mockClear(); applyJudgement.mockClear(); columnType = "open"; lead = { id: 5, stageId: 3, wonAt: null, lostAt: null, enrolledAt: null }; });

  it("lead aberto vai para Qualificado, pela regra única do funil (os dados coletados são a prova)", async () => {
    await handoffToHuman(1, agent, "qualificado");
    expect(applyJudgement).toHaveBeenCalledWith(5, expect.objectContaining({ target: "qualified", floor: "qualified", source: "repasse" }));
    expect(changeStage).not.toHaveBeenCalled();
  });

  it("aluno importado (coluna de ganho, matrícula, sem wonAt) não é reaberto", async () => {
    columnType = "won";
    lead.enrolledAt = new Date();
    await handoffToHuman(1, agent, "qualificado");
    expect(changeStage).not.toHaveBeenCalled();
    expect(applyJudgement).not.toHaveBeenCalled();
  });

  it("matrícula numa coluna aberta, ou coluna de ganho sem matrícula: também não", async () => {
    lead.enrolledAt = new Date();
    await handoffToHuman(1, agent, "pedido");
    lead.enrolledAt = null;
    columnType = "won";
    await handoffToHuman(1, agent, "pedido");
    expect(changeStage).not.toHaveBeenCalled();
  });
});
