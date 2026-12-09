import { beforeEach, describe, expect, it, vi } from "vitest";

// A conversa onde os gatilhos de lead (parado, perdido, sem resposta na etapa) falam: aberta ou reaberta para o lead, só quando ele pode
// ser alcançado. Dados fictícios.
const assertCanSend = vi.fn();
const findOrCreate = vi.fn();
const busy = vi.fn();
const lead = { id: 5, contactId: 9, ownerId: 3, isHistorical: false };

vi.mock("../../src/database", () => ({ default: { query: vi.fn(), getDialect: () => "postgres", transaction: vi.fn() } }));
vi.mock("../../src/models/Lead", () => ({ default: { findByPk: async () => lead } }));
vi.mock("../../src/models/ChatFlowRun", () => ({ default: { findOne: (...a: any[]) => busy(...a) } }));
vi.mock("../../src/models/ChatFlow", () => ({ default: {} }));
const target: any = { contact: { id: 9, isGroup: false }, whatsapp: { id: 2, channel: "whatsapp_cloud" } };
vi.mock("../../src/services/CrmServices/LeadCore", () => ({ resolveLeadTarget: async () => target }));
vi.mock("../../src/services/CrmServices/RetentionLog", () => ({ assertCanSend: (...a: any[]) => assertCanSend(...a) }));
vi.mock("../../src/services/TicketServices/FindOrCreateTicketService", () => ({ default: (...a: any[]) => findOrCreate(...a) }));

import { ticketForLead } from "../../src/services/FlowServices/LeadTicket";

const flowOf = (first: string) => ({
  id: 1,
  published: JSON.stringify({
    nodes: [{ id: "s", type: "start", data: {} }, { id: "a", type: first, data: first === "message" ? { text: "oi" } : { name: "x" } }],
    edges: [{ id: "1", source: "s", target: "a", sourceHandle: "out" }]
  })
}) as any;

beforeEach(() => {
  assertCanSend.mockReset();
  findOrCreate.mockReset();
  busy.mockReset();
  findOrCreate.mockResolvedValue({ id: 77, isGroup: false, isHistorical: false });
  busy.mockResolvedValue(null);
  target.contact = { id: 9, isGroup: false };
});

describe("conversa do lead para os gatilhos", () => {
  it("abre ou reabre a conversa do lead e devolve o número dela", async () => {
    expect(await ticketForLead(5, flowOf("template"))).toBe(77);
    expect(findOrCreate).toHaveBeenCalledWith({ id: 9, isGroup: false }, 2, 0);
    // the first block is an approved template: outside the 24 hours it may go
    expect(assertCanSend.mock.calls[0][2]).toEqual({ allowTemplate: true });
  });

  it("fluxo que começa com texto livre: a janela fechada deixa o lead de fora, sem abrir conversa", async () => {
    assertCanSend.mockRejectedValueOnce(new Error("ERR_CLOUD_WINDOW_CLOSED"));
    expect(await ticketForLead(5, flowOf("message"))).toBeNull();
    expect(assertCanSend.mock.calls[0][2]).toEqual({ allowTemplate: false });
    expect(findOrCreate).not.toHaveBeenCalled();
  });

  it("conversa no meio de outro fluxo fica de fora", async () => {
    busy.mockResolvedValueOnce({ id: 1 });
    expect(await ticketForLead(5, flowOf("template"))).toBeNull();
  });

  it("contato bloqueado pela equipe fica de fora, sem abrir conversa, mesmo com Modelo aprovado", async () => {
    target.contact = { id: 9, isGroup: false, blockedAt: new Date() };
    expect(await ticketForLead(5, flowOf("template"))).toBeNull();
    expect(findOrCreate).not.toHaveBeenCalled();
  });
});
