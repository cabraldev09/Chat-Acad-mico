import { beforeEach, describe, expect, it, vi } from "vitest";

// "Encerrar quando a pessoa some": depois da última mensagem do agente sem resposta, pergunta uma vez "Posso ajudar em mais alguma coisa?"
// e, sem resposta, encerra. Nunca com atendente, com a IA desligada, conversa fechada ou com a retomada automática ligada. Dados fictícios.
const MIN = 60000;
const NOW = new Date("2026-12-08T15:00:00Z").getTime();
let ticket: any;
let latest: any;
let persona: any;
let runs = 0;
const sent: string[] = [];
const ended: any[] = [];
const casUpdates: any[] = [];

vi.mock("../../src/services/TicketServices/ShowTicketService", () => ({ default: async () => ticket }));
vi.mock("../../src/services/AiServices/RunAiAgent", () => ({ findAgentForTicket: async () => ({ id: 1, name: "Agente Teste", persona }) }));
vi.mock("../../src/models/ChatFlowRun", () => ({ default: { count: async () => runs } }));
vi.mock("../../src/models/Message", () => ({ default: { findOne: async () => latest } }));
vi.mock("../../src/models/Contact", () => ({ default: { findByPk: async () => ({ id: 2, optOut: false }) } }));
vi.mock("../../src/models/Whatsapp", () => ({ default: { findByPk: async () => ({ id: 3 }) } }));
vi.mock("../../src/models/AiAgent", () => ({ default: { findAll: async () => [{ id: 1, active: true, persona }] } }));
vi.mock("../../src/models/Ticket", () => ({
  default: {
    update: async (data: any, opts: any) => {
      casUpdates.push({ data, where: opts.where });
      // compare-and-set: only once (the column was empty)
      if ("aiIdleAskedAt" in data && data.aiIdleAskedAt && ticket.aiIdleAskedAt) return [0];
      Object.assign(ticket, data);
      return [1];
    },
    findAll: async () => [ticket]
  }
}));
vi.mock("../../src/services/WbotServices/SendWhatsAppMessage", () => ({ default: async ({ body }: any) => { sent.push(body); } }));
vi.mock("../../src/services/FlowServices/Claim", () => ({ claimAi: async () => true, releaseAi: async () => undefined }));
vi.mock("../../src/services/BilletServices/QrQueue", () => ({ recentBilletTo: async () => false }));
vi.mock("../../src/services/CrmServices/RetentionLog", () => ({ assertCanSend: async () => ({ outsideWindow: false }) }));
vi.mock("../../src/services/AiServices/Handoff", () => ({ endByAgent: async (...a: any[]) => { ended.push(a); } }));
vi.mock("../../src/services/AutomationServices/AutomationTrace", () => ({ noteAutomation: () => undefined }));
vi.mock("../../src/utils/logger", () => ({ logger: { warn: vi.fn(), info: vi.fn(), error: vi.fn() } }));

import { IDLE_QUESTION, idleStep } from "../../src/workers/AiIdleClose";
import { idleCloseOf } from "../../src/services/AiServices/AgentOptions";

const reset = (extra: any = {}) => {
  ticket = { id: 9, contactId: 2, whatsappId: 3, status: "pending", userId: null, aiActive: true, isGroup: false, aiIdleAskedAt: null, contact: { optOut: false }, ...extra };
  latest = { id: "m1", fromMe: true, createdAt: new Date(NOW - 11 * MIN) };
  persona = { idleClose: { enabled: true, askMinutes: 10, closeMinutes: 30 } };
  runs = 0;
  sent.length = 0;
  ended.length = 0;
  casUpdates.length = 0;
};

beforeEach(() => reset());

describe("opção do agente", () => {
  it("desligada por padrão; 10 e 30 minutos; pergunta no mínimo depois de 3", () => {
    expect(idleCloseOf({})).toEqual({ enabled: false, askMinutes: 10, closeMinutes: 30 });
    expect(idleCloseOf({ idleClose: { enabled: true, askMinutes: 1, closeMinutes: 45 } })).toEqual({ enabled: true, askMinutes: 3, closeMinutes: 45 });
  });
  it("nunca junto com a retomada automática", () => {
    expect(idleCloseOf({ idleClose: { enabled: true }, followUp: { enabled: true } }).enabled).toBe(false);
  });
});

describe("pessoa que sumiu", () => {
  it("antes do tempo, nada", async () => {
    latest.createdAt = new Date(NOW - 5 * MIN);
    expect(await idleStep(9, NOW)).toBeNull();
    expect(sent).toEqual([]);
  });

  it("pergunta uma vez só", async () => {
    expect(await idleStep(9, NOW)).toBe("perguntou");
    expect(sent).toHaveLength(1);
    expect(sent[0]).toContain(IDLE_QUESTION);
    expect(IDLE_QUESTION).toBe("Posso ajudar em mais alguma coisa?");
    // a pergunta é a última mensagem agora: no minuto seguinte não pergunta de novo nem encerra
    latest = { id: "m2", fromMe: true, createdAt: new Date(NOW) };
    expect(await idleStep(9, NOW + MIN)).toBeNull();
    expect(sent).toHaveLength(1);
    expect(ended).toEqual([]);
  });

  it("encerra depois de Y minutos sem resposta à pergunta", async () => {
    ticket.aiIdleAskedAt = new Date(NOW);
    latest = { id: "m2", fromMe: true, createdAt: new Date(NOW) };
    expect(await idleStep(9, NOW + 29 * MIN)).toBeNull();
    expect(await idleStep(9, NOW + 31 * MIN)).toBe("encerrou");
    expect(ended).toHaveLength(1);
    expect(ended[0][0]).toBe(9);
    expect(ended[0][3]).toBe("inativo");
    expect(sent).toEqual([]);
  });

  it("a pessoa respondeu depois da pergunta: não encerra enquanto a última mensagem é dela", async () => {
    ticket.aiIdleAskedAt = new Date(NOW - 60 * MIN);
    latest = { id: "m3", fromMe: false, createdAt: new Date(NOW - 50 * MIN) };
    expect(await idleStep(9, NOW)).toBeNull();
    expect(ended).toEqual([]);
  });

  it("depois que a pessoa respondeu, não pergunta de novo: encerra Y minutos depois da última resposta do agente", async () => {
    ticket.aiIdleAskedAt = new Date(NOW - 60 * MIN);
    latest = { id: "m4", fromMe: true, createdAt: new Date(NOW - 20 * MIN) };
    expect(await idleStep(9, NOW)).toBeNull();
    expect(sent).toEqual([]);
    expect(await idleStep(9, NOW + 11 * MIN)).toBe("encerrou");
  });

  it.each([
    ["com atendente", { userId: 5 }],
    ["com a IA desligada", { aiActive: false }],
    ["conversa fechada", { status: "closed" }]
  ])("%s: nada", async (_name, extra) => {
    reset(extra);
    expect(await idleStep(9, NOW)).toBeNull();
    ticket.aiIdleAskedAt = new Date(NOW - 60 * MIN);
    expect(await idleStep(9, NOW)).toBeNull();
    expect(sent).toEqual([]);
    expect(ended).toEqual([]);
  });

  it("com a retomada automática ligada: nada", async () => {
    persona = { idleClose: { enabled: true }, followUp: { enabled: true } };
    expect(await idleStep(9, NOW)).toBeNull();
    expect(sent).toEqual([]);
  });

  it("com a retomada do roteiro esperando a pessoa: nada", async () => {
    runs = 1;
    expect(await idleStep(9, NOW)).toBeNull();
    expect(sent).toEqual([]);
  });

  it("opção desligada: nada", async () => {
    persona = {};
    expect(await idleStep(9, NOW)).toBeNull();
    expect(sent).toEqual([]);
  });
});
