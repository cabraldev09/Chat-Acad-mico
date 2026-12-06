import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../../src/models/Ticket", () => ({ default: { findByPk: vi.fn(async () => ({ id: 3, contactId: 30 })) } }));
vi.mock("../../src/models/TicketNote", () => ({ default: {} }));
vi.mock("../../src/models/User", () => ({ default: {} }));
vi.mock("../../src/models/Lead", () => ({ default: { findOne: vi.fn(async () => ({ id: 10 })) } }));
vi.mock("../../src/libs/socket", () => ({ getIO: () => ({ to: () => ({ emit: () => undefined }) }) }));
vi.mock("../../src/middleware/canAccessTicket", () => ({ assertTicketAccess: vi.fn() }));
let inScope = true;
vi.mock("../../src/middleware/scope", () => ({ assertLead: vi.fn(async () => { if (!inScope) throw new Error("ERR_NO_PERMISSION"); }) }));
const touchable = vi.fn(async () => [{ id: 1, title: "Mandar a proposta", note: "valor com desconto", dueAt: new Date("2026-12-04T20:00:00Z"), priority: "high" }]);
vi.mock("../../src/services/CrmServices/TaskRules", () => ({ touchableOpenTasks: (...a: any[]) => (touchable as any)(...a) }));

import { context } from "../../src/controllers/TicketNoteController";

const res = () => { const r: any = {}; r.json = vi.fn((b: any) => { r.body = b; return r; }); return r; };
const req = { params: { ticketId: "3" }, user: { id: "7", profile: "user", role: "consultor" } } as any;

beforeEach(() => { inScope = true; touchable.mockClear(); });

describe("a conversa mostra as tarefas abertas do lead", () => {
  it("quem pode agir no lead recebe as tarefas que pode mexer", async () => {
    const r = res();
    await context(req, r);
    expect(r.body.leadId).toBe(10);
    expect(r.body.tasks).toHaveLength(1);
    expect(r.body.tasks[0].note).toBe("valor com desconto");
    expect(touchable).toHaveBeenCalledWith(req, 10);
  });
  it("lead de outra pessoa (ou da fila): nenhuma tarefa, nem o texto", async () => {
    inScope = false;
    const r = res();
    await context(req, r);
    expect(r.body).toEqual({ leadId: 10, tasks: [] });
    expect(touchable).not.toHaveBeenCalled();
  });
});
