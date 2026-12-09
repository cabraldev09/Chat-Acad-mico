import { beforeEach, describe, expect, it, vi } from "vitest";

// Rodar uma automação à mão numa conversa ou num lead (dados fictícios, sem banco)
const db: any = { flow: null, ticket: null, run: null, contact: null, whatsapp: null, lead: null, inside: true };
vi.mock("../../src/models/ChatFlow", () => ({ default: { findByPk: vi.fn(async () => db.flow) } }));
vi.mock("../../src/models/ChatFlowRun", () => ({ default: { findOne: vi.fn(async () => db.run) } }));
vi.mock("../../src/models/Ticket", () => ({ default: { findByPk: vi.fn(async () => db.ticket) } }));
vi.mock("../../src/models/Contact", () => ({ default: { findByPk: vi.fn(async () => db.contact) } }));
vi.mock("../../src/models/Whatsapp", () => ({ default: { findByPk: vi.fn(async () => db.whatsapp) } }));
vi.mock("../../src/models/Lead", () => ({ default: { findByPk: vi.fn(async () => db.lead) } }));
vi.mock("../../src/services/ChannelServices/CloudWindow", () => ({ insideServiceWindow: vi.fn(async () => db.inside) }));
const startFlowForTicket = vi.fn(async () => true);
vi.mock("../../src/services/FlowServices/Runner", () => ({ startFlowForTicket: (...a: any[]) => (startFlowForTicket as any)(...a) }));
vi.mock("../../src/services/AutomationServices/AutomationTrace", () => ({ noteAutomation: vi.fn() }));
const resolveLeadTarget = vi.fn(async () => ({ contact: db.contact, whatsapp: db.whatsapp }));
vi.mock("../../src/services/CrmServices/LeadCore", () => ({ resolveLeadTarget: (...a: any[]) => (resolveLeadTarget as any)(...a) }));
const findOrCreate = vi.fn(async () => db.ticket);
vi.mock("../../src/services/TicketServices/FindOrCreateTicketService", () => ({ default: (...a: any[]) => (findOrCreate as any)(...a) }));
const updateTicket = vi.fn(async () => undefined);
vi.mock("../../src/services/TicketServices/UpdateTicketService", () => ({ default: (...a: any[]) => (updateTicket as any)(...a) }));
const assertTicketAccess = vi.fn(async () => undefined);
vi.mock("../../src/middleware/canAccessTicket", () => ({ assertTicketAccess: (...a: any[]) => (assertTicketAccess as any)(...a) }));
const assertLead = vi.fn(async () => undefined);
vi.mock("../../src/middleware/scope", () => ({ assertLead: (...a: any[]) => (assertLead as any)(...a) }));

import { firstBlockSendsText, runFlowManually } from "../../src/services/FlowServices/ManualRun";
import canRunFlow from "../../src/middleware/canRunFlow";

const graphOf = (first: [string, any]) => JSON.stringify({
  nodes: [{ id: "s", type: "start", data: {} }, { id: "n", type: first[0], data: first[1] }, { id: "e", type: "end", data: {} }],
  edges: [{ id: "a", source: "s", target: "n" }, { id: "b", source: "n", target: "e" }]
});

const codeOf = async (p: Promise<unknown>): Promise<any> => p.then(() => null, e => e);

beforeEach(() => {
  db.flow = { id: 5, name: "Boas-vindas", status: "published", kind: "flow", published: graphOf(["message", { text: "Oi" }]) };
  db.ticket = { id: 11, contactId: 3, whatsappId: 2, isGroup: false, status: "open", userId: 7 };
  db.run = null;
  db.contact = { id: 3, optOut: false };
  db.whatsapp = { id: 2, channel: "whatsapp_cloud" };
  db.lead = { id: 40, contactId: 3 };
  db.inside = true;
  startFlowForTicket.mockClear();
  updateTicket.mockClear();
  findOrCreate.mockClear();
  assertTicketAccess.mockClear();
  assertLead.mockClear();
});

describe("o primeiro bloco manda texto livre?", () => {
  it("mensagem e perguntas sim; condição e espera não; blocos sem fala são pulados", () => {
    const g = (t: string, d: any = {}) => JSON.parse(graphOf([t, d]));
    expect(firstBlockSendsText(g("message", { text: "Oi" }))).toBe(true);
    expect(firstBlockSendsText(g("buttons", { text: "Escolha" }))).toBe(true);
    expect(firstBlockSendsText(g("condition"))).toBe(false);
    expect(firstBlockSendsText(g("delay", { seconds: 60 }))).toBe(false);
    expect(firstBlockSendsText(g("ai", {}))).toBe(false);
    expect(firstBlockSendsText(g("ai", { text: "Vou te passar para a IA" }))).toBe(true);
    const chain = { nodes: [{ id: "s", type: "start" }, { id: "c", type: "crm", data: {} }, { id: "m", type: "message", data: { text: "x" } }], edges: [{ id: "1", source: "s", target: "c" }, { id: "2", source: "c", target: "m" }] };
    expect(firstBlockSendsText(chain as any)).toBe(true);
  });
});

describe("rodar automação numa conversa", () => {
  it("começa a automação publicada e marca quem rodou", async () => {
    const out = await runFlowManually(5, { ticketId: 11 }, 7);
    expect(out).toEqual({ ticketId: 11 });
    expect(startFlowForTicket).toHaveBeenCalledWith(5, 11, null, { __manualBy: 7 });
  });

  it("só automação publicada", async () => {
    db.flow.status = "draft";
    expect((await codeOf(runFlowManually(5, { ticketId: 11 }, 7)))?.message).toBe("ERR_FLOW_RUN_NOT_PUBLISHED");
    db.flow = { ...db.flow, status: "published", kind: "agent" };
    expect((await codeOf(runFlowManually(5, { ticketId: 11 }, 7)))?.message).toBe("ERR_FLOW_RUN_NOT_PUBLISHED");
    expect(startFlowForTicket).not.toHaveBeenCalled();
  });

  it("recusa quando já há automação esperando nesta conversa", async () => {
    db.run = { id: 1, status: "waiting" };
    expect((await codeOf(runFlowManually(5, { ticketId: 11 }, 7)))?.message).toBe("ERR_FLOW_RUN_BUSY");
  });

  it("recusa quem pediu para não receber mensagens", async () => {
    db.contact.optOut = true;
    expect((await codeOf(runFlowManually(5, { ticketId: 11 }, 7)))?.message).toBe("ERR_CONTACT_OPTED_OUT");
  });

  it("fora das 24 horas da API oficial: recusa se o primeiro bloco manda texto livre", async () => {
    db.inside = false;
    expect((await codeOf(runFlowManually(5, { ticketId: 11 }, 7)))?.message).toBe("ERR_FLOW_RUN_WINDOW_CLOSED");
    db.flow.published = graphOf(["condition", { rules: [] }]);
    expect(await codeOf(runFlowManually(5, { ticketId: 11 }, 7))).toBeNull();
    // QR Code: a janela não se aplica
    db.flow.published = graphOf(["message", { text: "Oi" }]);
    db.whatsapp.channel = "whatsapp";
    expect(await codeOf(runFlowManually(5, { ticketId: 11 }, 7))).toBeNull();
  });

  it("fora das 24 horas: o fluxo que começa pelo Modelo aprovado roda (o modelo abre a conversa), como nos gatilhos de data e hora", async () => {
    db.inside = false;
    db.flow.published = graphOf(["template", { name: "retomada", language: "pt_BR", params: [] }]);
    expect(await codeOf(runFlowManually(5, { ticketId: 11 }, 7))).toBeNull();
    // also past the blocks that say nothing (a CRM action before the template)
    db.flow.published = JSON.stringify({
      nodes: [{ id: "s", type: "start", data: {} }, { id: "c", type: "crm", data: {} }, { id: "t", type: "template", data: { name: "retomada" } }],
      edges: [{ id: "1", source: "s", target: "c" }, { id: "2", source: "c", target: "t" }]
    });
    expect(await codeOf(runFlowManually(5, { leadId: 40 }, 7))).toBeNull();
    expect(startFlowForTicket).toHaveBeenCalledTimes(2);
  });

  it("recusa contato bloqueado pela equipe, numa conversa ou num lead, sem abrir nada", async () => {
    db.contact.blockedAt = new Date();
    expect((await codeOf(runFlowManually(5, { ticketId: 11 }, 7)))?.message).toBe("ERR_CONTACT_BLOCKED");
    expect((await codeOf(runFlowManually(5, { leadId: 40 }, 7)))?.message).toBe("ERR_CONTACT_BLOCKED");
    db.flow.published = graphOf(["template", { name: "retomada" }]);
    expect((await codeOf(runFlowManually(5, { leadId: 40 }, 7)))?.message).toBe("ERR_CONTACT_BLOCKED");
    expect(findOrCreate).not.toHaveBeenCalled();
    expect(startFlowForTicket).not.toHaveBeenCalled();
  });

  it("num lead: usa a conversa do lead e a abre para quem rodou, como Abrir conversa", async () => {
    db.ticket = { ...db.ticket, status: "pending", userId: null };
    const out = await runFlowManually(5, { leadId: 40 }, 7);
    expect(out).toEqual({ ticketId: 11 });
    expect(updateTicket).toHaveBeenCalledWith({ ticketData: { status: "open", userId: 7 }, ticketId: 11 });
    expect(startFlowForTicket).toHaveBeenCalledWith(5, 11, null, { __manualBy: 7 });
  });

  it("num lead que pediu para sair: nada é aberto", async () => {
    db.contact.optOut = true;
    expect((await codeOf(runFlowManually(5, { leadId: 40 }, 7)))?.message).toBe("ERR_CONTACT_OPTED_OUT");
    expect(findOrCreate).not.toHaveBeenCalled();
  });
});

describe("quem pode rodar", () => {
  const req = (role: string, body: any) => ({ user: { id: 7, profile: "user", role }, body, params: { id: "5" } }) as any;
  const pass = async (r: any) => { const next = vi.fn(); await canRunFlow(r, {} as any, next); return next.mock.calls.length === 1; };

  it("gestão, consultor e tutor, conferindo a conversa (para enviar) ou o lead", async () => {
    expect(await pass(req("consultor", { ticketId: 11 }))).toBe(true);
    expect(assertTicketAccess).toHaveBeenCalledWith(expect.anything(), 11, "send");
    expect(await pass(req("coordenacao", { leadId: 40 }))).toBe(true);
    expect(assertLead).toHaveBeenCalledWith(expect.anything(), 40);
  });

  it("recusa outros perfis, alvo ausente e conversa fora do alcance", async () => {
    expect((await codeOf(pass(req("relacionamento", { ticketId: 11 }))))?.message).toBe("ERR_NO_PERMISSION");
    expect((await codeOf(pass(req("consultor", {}))))?.message).toBe("ERR_FLOW_RUN_TARGET");
    assertTicketAccess.mockImplementationOnce(async () => { throw new Error("ERR_NO_PERMISSION"); });
    expect((await codeOf(pass(req("consultor", { ticketId: 99 }))))?.message).toBe("ERR_NO_PERMISSION");
  });
});
