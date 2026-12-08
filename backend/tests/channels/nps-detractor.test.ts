import fs from "fs";
import path from "path";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { Op } from "sequelize";

// Nota de 0 a 6 na pesquisa de satisfação vira ação: a coordenação do polo é avisada no sino (sem coordenação, a administração) e a
// conversa aberta sem atendente passa para a equipe com o motivo "nps_baixo" (dados fictícios).
const notify = vi.fn(async () => 1);
let coordination: number[] = [];
vi.mock("../../src/services/NotificationServices/Notify", () => ({
  notify: (ids: number[], n: any) => notify(ids, n),
  coordinationIdsOfPolos: async () => coordination,
  adminIds: async () => [1]
}));
let ticket: any = null;
const findOne = vi.fn(async () => ticket);
const ticketUpdate = vi.fn(async () => [1]);
vi.mock("../../src/models/Ticket", () => ({ default: { findOne: (q: any) => findOne(q), update: (v: any, q: any) => ticketUpdate(v, q) } }));
vi.mock("../../src/models/Queue", () => ({ default: { findOne: async (q: any) => (q.where.poloId === 3 && q.where.role === "coordenacao" ? { id: 40 } : null), findByPk: async () => null } }));
const events = vi.fn(async () => undefined);
vi.mock("../../src/models/TicketEvent", () => ({ default: { create: (v: any) => events(v) } }));
const updateTicket = vi.fn(async () => undefined);
vi.mock("../../src/services/TicketServices/UpdateTicketService", () => ({ default: (a: any) => updateTicket(a) }));
vi.mock("../../src/utils/logger", () => ({ logger: { warn: vi.fn(), info: vi.fn(), error: vi.fn() } }));

import { detractorAction } from "../../src/services/CrmServices/NpsDetractor";

const lead: any = { id: 5, name: "Aluno Fictício", poloId: 3 };

beforeEach(() => {
  notify.mockClear(); findOne.mockClear(); ticketUpdate.mockClear(); events.mockClear(); updateTicket.mockClear();
  coordination = [20, 21];
  ticket = { id: 9, userId: null, status: "pending", queueId: null };
});

describe("NPS baixo vira ação", () => {
  it("avisa a coordenação do polo e passa a conversa aberta sem atendente para a equipe", async () => {
    await detractorAction(lead, { contactId: 70, whatsappId: 2, score: 4, surveyId: 33 });
    expect(notify).toHaveBeenCalledWith([20, 21], expect.objectContaining({ kind: "nps_detractor", level: "warning", link: "/tickets/9" }));
    const q = (findOne.mock.calls[0] as any)[0].where;
    expect(q.contactId).toBe(70);
    expect(q.status).toEqual({ [Op.in]: ["open", "pending"] });
    const [values, guard] = ticketUpdate.mock.calls[0] as any;
    expect(values).toMatchObject({ aiActive: false, handoffReason: "nps_baixo" });
    expect(values.handoffAt).toBeInstanceOf(Date);
    expect(guard.where).toMatchObject({ id: 9, userId: { [Op.is]: null } });
    expect(updateTicket).toHaveBeenCalledWith(expect.objectContaining({ ticketId: 9, ticketData: expect.objectContaining({ queueId: 40 }) }));
    expect(events).toHaveBeenCalledWith(expect.objectContaining({ ticketId: 9, type: "handoff" }));
  });

  it("conversa já numa fila (ex.: Relacionamento): passa para a equipe sem sair da fila dela", async () => {
    ticket = { id: 9, userId: null, status: "pending", queueId: 55 };
    await detractorAction(lead, { contactId: 70, whatsappId: 2, score: 3, surveyId: 36 });
    expect(ticketUpdate).toHaveBeenCalled();
    expect(updateTicket).not.toHaveBeenCalled();
  });

  it("sem coordenação no polo: a administração é avisada", async () => {
    coordination = [];
    await detractorAction(lead, { contactId: 70, whatsappId: 2, score: 0, surveyId: 34 });
    expect(notify).toHaveBeenCalledWith([1], expect.anything());
  });

  it("conversa com atendente: só o aviso, a conversa não muda", async () => {
    ticket = { id: 9, userId: 12, status: "open" };
    await detractorAction(lead, { contactId: 70, whatsappId: 2, score: 6, surveyId: 35 });
    expect(notify).toHaveBeenCalled();
    expect(ticketUpdate).not.toHaveBeenCalled();
    expect(updateTicket).not.toHaveBeenCalled();
  });

  it("sem conversa aberta: o aviso leva ao lead no CRM", async () => {
    ticket = null;
    await detractorAction(lead, { contactId: 70, whatsappId: 2, score: 3, surveyId: 36 });
    expect(notify).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ link: "/crm?lead=5" }));
    expect(ticketUpdate).not.toHaveBeenCalled();
  });

  it("a pesquisa chama a ação só para notas de 0 a 6", () => {
    const nps = fs.readFileSync(path.join(__dirname, "../../src/services/CrmServices/Nps.ts"), "utf8");
    const branch = nps.slice(nps.indexOf('if (category === "detractor") {'), nps.indexOf("} else {", nps.indexOf('if (category === "detractor") {')));
    expect(branch).toContain("detractorAction(");
  });
});
