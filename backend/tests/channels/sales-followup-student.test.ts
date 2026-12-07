import { beforeEach, describe, expect, it, vi } from "vitest";

// Retorno de venda nunca vai a quem está matriculado ou ganho (o aluno importado tem matrícula e não tem wonAt). Dados fictícios.
let leads: any[] = [];
const columns: Record<number, string> = { 3: "open", 8: "won" };
const say = vi.fn(async () => undefined);
const ensureTask = vi.fn(async () => undefined);
let tasks: any[] = [];
const closed: string[] = [];

const ticket = () => ({ id: 1, contactId: 2, whatsappId: 3, isGroup: false, isHistorical: false, whatsapp: {}, chatbotNodeId: null, botReminderCount: 0, aiActive: true, userId: null, status: "pending", contact: { optOut: false }, updatedAt: new Date() });
vi.mock("../../src/models/Ticket", () => ({ default: { update: async () => [1] } }));
vi.mock("../../src/models/ChatFlowRun", () => ({ default: { count: async () => 0 } }));
vi.mock("../../src/models/Message", () => ({ default: { findOne: async ({ where }: any) => ({ id: where.fromMe === false ? 10 : 11, fromMe: where.fromMe !== false, body: "quero saber o preço", createdAt: new Date(Date.now() - 3600000) }) } }));
vi.mock("../../src/services/TicketServices/ShowTicketService", () => ({ default: async () => ticket() }));
vi.mock("../../src/services/AutomationServices/BusinessHours", () => ({ isWithinBusinessHours: () => true }));
vi.mock("../../src/services/BilletServices/QrQueue", () => ({ recentBilletTo: async () => false }));
vi.mock("../../src/services/AiServices/RunAiAgent", () => ({ findAgentForTicket: async () => ({ persona: "{}" }) }));
vi.mock("../../src/services/AiServices/Policy", () => ({ policyOf: () => ({ followUp: { enabled: true, steps: [{ minutes: 1, message: "Ainda posso ajudar?" }], afterLast: "nada" } }), reminderIsDue: () => true, wantsToStop: () => false }));
vi.mock("../../src/services/AiServices/Handoff", () => ({ handoffToHuman: async () => undefined }));
vi.mock("../../src/models/Lead", () => ({ default: { findAll: async () => leads, findOne: async () => leads[0] || null, findByPk: async (id: number) => leads.find(l => l.id === id) || null } }));
vi.mock("../../src/models/LeadStage", () => ({ default: { findByPk: async (id: number) => ({ id, type: columns[id] }) } }));
vi.mock("../../src/models/Contact", () => ({ default: { findByPk: async () => ({ optOut: false }) } }));
vi.mock("../../src/models/Proposal", () => ({ default: { findAll: async () => [{ id: 4, leadId: 5, sentAt: new Date(Date.now() - 86400000), viewedAt: null, courseName: "Curso Exemplo" }], findByPk: async () => ({ status: "sent" }) } }));
vi.mock("../../src/models/Payment", () => ({ default: { findAll: async () => [{ id: 6, leadId: 5, createdAt: new Date(Date.now() - 86400000) }], findByPk: async () => ({ status: "pending", createdAt: new Date(Date.now() - 86400000) }) } }));
vi.mock("../../src/models/LeadTask", () => ({ default: { findAll: async ({ where }: any) => (where.automationKey ? [] : tasks) } }));
vi.mock("../../src/services/CrmServices/Tasks", () => ({ ensureTask: (...a: any[]) => (ensureTask as any)(...a) }));
vi.mock("../../src/helpers/AppSettings", () => ({ getSetting: async (_k: string, d: string) => d }));
vi.mock("../../src/utils/logger", () => ({ logger: { warn: vi.fn(), info: vi.fn() } }));

import { remindAiTicket } from "../../src/services/AiServices/FollowUp";
import { tickCommercialFollowUp } from "../../src/workers/CommercialFollowUp";

const lead = (extra: any = {}) => ({ id: 5, contactId: 2, ownerId: 9, stageId: 3, wonAt: null, lostAt: null, enrolledAt: null, lastInboundAt: null, ...extra });
const STUDENTS = [
  ["aluno importado (ganho, matrícula, sem wonAt)", { stageId: 8, enrolledAt: new Date() }],
  ["matrícula numa coluna aberta", { enrolledAt: new Date() }],
  ["ganho sem matrícula", { stageId: 8 }]
] as const;

describe("retorno automático de venda", () => {
  beforeEach(() => {
    say.mockClear();
    ensureTask.mockClear();
    closed.length = 0;
    tasks = ["proposal:4:1", "payment:6", "stage-auto:1:1"].map(key => ({ leadId: 5, automationKey: key, update: async () => { closed.push(key); } }));
  });

  it("lead aberto recebe a retomada da IA e as tarefas de venda", async () => {
    leads = [lead()];
    await remindAiTicket(1, say as any);
    expect(say).toHaveBeenCalledTimes(1);
    await tickCommercialFollowUp();
    expect(ensureTask).toHaveBeenCalledTimes(2);
    expect(closed).toEqual([]);
  });

  it.each(STUDENTS)("%s: nenhuma mensagem, nenhuma tarefa nova, as agendadas fecham", async (_name, extra) => {
    leads = [lead(extra)];
    await remindAiTicket(1, say as any);
    expect(say).not.toHaveBeenCalled();
    await tickCommercialFollowUp();
    expect(ensureTask).not.toHaveBeenCalled();
    // só as de venda: a tarefa de outra automação fica
    expect(closed).toEqual(["proposal:4:1", "payment:6"]);
  });

  it("aluno que tem também um lead aberto não recebe a retomada", async () => {
    leads = [lead(), lead({ id: 7, stageId: 8, enrolledAt: new Date() })];
    await remindAiTicket(1, say as any);
    expect(say).not.toHaveBeenCalled();
  });
});
