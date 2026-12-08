import { beforeEach, describe, expect, it, vi } from "vitest";

// O agente encerra o atendimento (resposta pronta "encerrar", pessoa que sumiu): nunca fecha a conversa que um atendente pegou.
let fresh: any = null;
const updates: any[] = [];
const closed = vi.fn(async () => undefined);
vi.mock("../../src/database", () => ({ default: { query: vi.fn(), getDialect: () => "postgres", transaction: vi.fn() } }));
vi.mock("../../src/models/Ticket", () => ({ default: { findByPk: async (_id: number, opts?: any) => (opts ? fresh : { id: 7, contactId: 2, update: async (d: any) => { updates.push(d); } }) } }));
const notes: string[] = [];
vi.mock("../../src/models/TicketEvent", () => ({ default: { create: async (d: any) => { notes.push(d.note); } } }));
vi.mock("../../src/models/Lead", () => ({ default: { findOne: async () => null } }));
vi.mock("../../src/services/CrmServices/LeadCore", () => ({ addActivity: async () => undefined, changeStage: async () => undefined }));
vi.mock("../../src/services/TicketServices/UpdateTicketService", () => ({ default: (...a: any[]) => (closed as any)(...a) }));
vi.mock("../../src/services/CommercialServices/Router", () => ({ WHY_TEXT: {}, routeToCommercial: async () => null }));
vi.mock("../../src/services/CommercialServices/Brief", () => ({ briefIfCommercial: async () => false }));
vi.mock("../../src/services/WebhookServices/DispatchWebhook", () => ({ default: async () => undefined }));
vi.mock("../../src/services/AiServices/Tools", () => ({ slotsOf: () => [], missingSlots: () => [] }));
vi.mock("../../src/services/AutomationServices/AssignmentPolicy", () => ({ eligibleForAssignment: () => true }));
vi.mock("../../src/services/CrmServices/WonOrEnrolled", () => ({ isWonOrEnrolled: async () => false }));
vi.mock("../../src/utils/logger", () => ({ logger: { warn: vi.fn(), info: vi.fn() } }));

import { endByAgent } from "../../src/services/AiServices/Handoff";

const agent = { id: 1, name: "Agente Teste", persona: {} } as any;

beforeEach(() => { closed.mockClear(); updates.length = 0; notes.length = 0; });

describe("encerrar pelo agente", () => {
  it("sem atendente: a conversa fecha", async () => {
    fresh = { id: 7, userId: null, status: "pending" };
    await endByAgent(7, agent, "resposta pronta: Horário");
    expect(closed).toHaveBeenCalledWith({ ticketData: { status: "closed" }, ticketId: 7 });
    expect(updates[0]).toEqual({ aiActive: false });
  });

  it("com atendente na conversa: não fecha", async () => {
    fresh = { id: 7, userId: 5, status: "open" };
    await endByAgent(7, agent, "resposta pronta: Horário");
    expect(closed).not.toHaveBeenCalled();
  });

  it("pessoa que sumiu: recomeça a contagem de respostas e fecha", async () => {
    fresh = { id: 7, userId: null, status: "pending" };
    await endByAgent(7, agent, null, "inativo");
    expect(updates[0]).toEqual({ aiActive: false, aiTurns: 0 });
    expect(notes[0]).toBe('Atendimento com IA encerrado pelo agente "Agente Teste": a pessoa não respondeu à pergunta final.');
    expect(closed).toHaveBeenCalled();
  });
});
