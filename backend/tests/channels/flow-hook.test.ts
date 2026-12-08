import { beforeEach, describe, expect, it, vi } from "vitest";

// Webhook de entrada que inicia uma automação (dados fictícios, sem banco)
const db: any = {};
vi.mock("../../src/models/AutomationTrigger", () => ({ default: { findOne: vi.fn(async ({ where }: any) => (db.trigger && db.trigger.hookTokenHash === where.hookTokenHash && where.event === db.trigger.event ? db.trigger : null)) } }));
vi.mock("../../src/models/ChatFlow", () => ({ default: { findByPk: vi.fn(async () => db.flow) } }));
vi.mock("../../src/models/ChatFlowRun", () => ({ default: { findOne: vi.fn(async () => db.run) } }));
vi.mock("../../src/models/Contact", () => ({ default: { findByPk: vi.fn(async () => db.contact) } }));
const upsertLead = vi.fn(async (input: any) => ({ lead: { ...db.lead, ...input, reload: async () => undefined }, created: true }));
const resolveLeadTarget = vi.fn(async () => ({ contact: db.contact, whatsapp: db.whatsapp }));
vi.mock("../../src/services/CrmServices/LeadCore", () => ({ upsertLead: (...a: any[]) => (upsertLead as any)(...a), resolveLeadTarget: (...a: any[]) => (resolveLeadTarget as any)(...a) }));
const recordImportLegalBasis = vi.fn(async () => { db.contact.consentAt = new Date(); return "recorded"; });
vi.mock("../../src/services/CrmServices/LeadImport", async () => {
  const real: any = await vi.importActual("../../src/services/CrmServices/LeadImport");
  return { legalBasisOf: real.legalBasisOf, recordImportLegalBasis: (...a: any[]) => (recordImportLegalBasis as any)(...a) };
});
vi.mock("../../src/services/ChannelServices/CloudWindow", () => ({ insideServiceWindow: vi.fn(async () => db.inside) }));
vi.mock("../../src/services/TicketServices/FindOrCreateTicketService", () => ({ default: vi.fn(async () => db.ticket) }));
vi.mock("../../src/services/TicketServices/UpdateTicketService", () => ({ default: vi.fn() }));
vi.mock("../../src/models/Ticket", () => ({ default: {} }));
vi.mock("../../src/models/Whatsapp", () => ({ default: {} }));
vi.mock("../../src/models/Lead", () => ({ default: {} }));
vi.mock("../../src/models/LeadReminderLog", () => ({ default: {} }));
const startFlowForTicket = vi.fn(async () => true);
vi.mock("../../src/services/FlowServices/Runner", () => ({ startFlowForTicket: (...a: any[]) => (startFlowForTicket as any)(...a) }));
vi.mock("../../src/services/AutomationServices/AutomationTrace", () => ({ noteAutomation: vi.fn() }));

import { hashHookToken, hookTokenMatches, hookVars, newHookToken, receiveHook, HOOK_EVENT } from "../../src/services/FlowServices/FlowHook";
import { EVENTS } from "../../src/services/FlowServices/Events";

const TOKEN = newHookToken();
const codeOf = async (p: Promise<unknown>): Promise<any> => p.then(() => null, e => e);

beforeEach(() => {
  db.trigger = { id: 3, event: HOOK_EVENT, active: true, flowId: 5, hookTokenHash: hashHookToken(TOKEN), runCount: 0, update: vi.fn() };
  db.flow = { id: 5, name: "Formulário do site", status: "published", kind: "flow", whatsappId: null, published: JSON.stringify({ nodes: [{ id: "s", type: "start" }, { id: "m", type: "message", data: { text: "Oi {{webhook.curso}}" } }], edges: [{ id: "a", source: "s", target: "m" }] }) };
  db.lead = { id: 40, contactId: 3, ownerId: null };
  db.contact = { id: 3, optOut: false, consentAt: null };
  db.whatsapp = { id: 2, channel: "whatsapp" };
  db.ticket = { id: 11, status: "pending" };
  db.run = null;
  db.inside = true;
  startFlowForTicket.mockClear();
  upsertLead.mockClear();
  recordImportLegalBasis.mockClear();
});

describe("o segredo do endereço", () => {
  it("é longo, aleatório e só o hash fica guardado; a conferência não aceita outro", () => {
    const a = newHookToken();
    expect(a).toMatch(/^[A-Za-z0-9_-]{32,}$/);
    expect(a).not.toBe(newHookToken());
    expect(hashHookToken(a)).toMatch(/^[0-9a-f]{64}$/);
    expect(hookTokenMatches(hashHookToken(a), a)).toBe(true);
    expect(hookTokenMatches(hashHookToken(a), `${a}x`)).toBe(false);
    expect(hookTokenMatches(null, a)).toBe(false);
  });

  it("o evento existe no catálogo", () => {
    expect(EVENTS.find(e => e.key === HOOK_EVENT)).toMatchObject({ available: true });
  });
});

describe("os campos viram variáveis {{webhook.campo}}", () => {
  it("achata objetos, junta listas e limita o tamanho", () => {
    const v = hookVars({ nome: "Ana", curso: "Pedagogia", endereco: { cidade: "Porto Velho" }, tags: ["a", "b"], "campo estranho!": 1, longo: "x".repeat(900) });
    expect(v["webhook.nome"]).toBe("Ana");
    expect(v["webhook.endereco.cidade"]).toBe("Porto Velho");
    expect(v["webhook.tags"]).toBe("a, b");
    expect(v["webhook.campo_estranho_"]).toBe("1");
    expect(v["webhook.longo"].length).toBe(500);
    const many: any = {};
    for (let i = 0; i < 80; i += 1) many[`c${i}`] = i;
    expect(Object.keys(hookVars(many)).length).toBe(50);
  });
});

describe("receber o webhook", () => {
  it("endereço errado ou gatilho pausado: não encontrado", async () => {
    expect((await codeOf(receiveHook("curto", { phone: "11999990000" })))?.message).toBe("ERR_NOT_FOUND");
    expect((await codeOf(receiveHook(newHookToken(), { phone: "11999990000" })))?.message).toBe("ERR_NOT_FOUND");
    db.trigger.active = false;
    expect((await codeOf(receiveHook(TOKEN, { phone: "11999990000" })))?.message).toBe("ERR_NOT_FOUND");
  });

  it("precisa do telefone", async () => {
    expect((await codeOf(receiveHook(TOKEN, { nome: "Ana" })))?.message).toBe("ERR_FLOW_HOOK_PHONE");
    expect((await codeOf(receiveHook(TOKEN, [] as any)))?.message).toBe("ERR_FLOW_HOOK_PHONE");
  });

  it("com base legal: cria o lead, registra a base e começa a automação com as variáveis", async () => {
    const out = await receiveHook(TOKEN, { phone: "(11) 99999-0000", nome: "Ana", email: "ana@exemplo.com", curso: "Pedagogia", baseLegal: "consentimento" });
    expect(out).toEqual({ ok: true, started: true });
    expect(upsertLead).toHaveBeenCalledWith(expect.objectContaining({ name: "Ana", email: "ana@exemplo.com", source: "Webhook" }));
    expect(recordImportLegalBasis).toHaveBeenCalled();
    expect(startFlowForTicket).toHaveBeenCalledWith(5, 11, null, expect.objectContaining({ "webhook.curso": "Pedagogia", "webhook.nome": "Ana" }));
    expect(db.trigger.update).toHaveBeenCalled();
  });

  it("sem base legal e sem consentimento anterior: cria o lead mas não manda mensagem", async () => {
    const out = await receiveHook(TOKEN, { phone: "11999990000", nome: "Ana" });
    expect(out).toEqual({ ok: true, started: false, reason: "sem_base_legal" });
    expect(upsertLead).toHaveBeenCalled();
    expect(startFlowForTicket).not.toHaveBeenCalled();
  });

  it("consentimento já registrado antes vale; quem pediu para sair não recebe", async () => {
    db.contact.consentAt = new Date();
    expect(await receiveHook(TOKEN, { phone: "11999990000" })).toEqual({ ok: true, started: true });
    db.contact.optOut = true;
    expect(await receiveHook(TOKEN, { phone: "11999990000" })).toEqual({ ok: true, started: false, reason: "pediu_para_sair" });
  });

  it("base legal inválida é recusada", async () => {
    expect((await codeOf(receiveHook(TOKEN, { phone: "11999990000", baseLegal: "porque sim" })))?.message).toBe("ERR_IMPORT_LEGAL_BASIS");
  });

  it("automação despublicada ou outra em andamento: o lead fica, a automação não começa", async () => {
    db.contact.consentAt = new Date();
    db.run = { id: 1 };
    expect(await receiveHook(TOKEN, { phone: "11999990000" })).toEqual({ ok: true, started: false, reason: "automacao_em_andamento" });
    db.flow.status = "draft";
    expect((await codeOf(receiveHook(TOKEN, { phone: "11999990000" })))?.message).toBe("ERR_FLOW_HOOK_INACTIVE");
  });
});

describe("o segredo não vai para o log", () => {
  it("o endereço aparece mascarado", async () => {
    const { redactUrl } = await import("../../src/helpers/Redact");
    expect(redactUrl(`/public/flow-hooks/${TOKEN}`)).toBe("/public/flow-hooks/***");
  });
});
