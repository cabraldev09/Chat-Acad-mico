import { describe, expect, it, vi } from "vitest";

vi.mock("../../src/database", () => ({ default: { query: vi.fn(), getDialect: () => "postgres", transaction: vi.fn() } }));
// the catalog of events is read without the models (the triggers, flows, leads and conversations are not used here)
for (const m of ["AutomationTrigger", "ChatFlow", "Lead", "LeadReminderLog", "Ticket"]) vi.doMock(`../../src/models/${m}`, () => ({ default: {} }));
vi.mock("../../src/services/FlowServices/Runner", () => ({ startFlowForTicket: vi.fn() }));

import { dueFor, DOWN_STATUSES } from "../../src/helpers/ConnectionDownRules";
import { EVENTS } from "../../src/services/FlowServices/Events";

// A2: gatilhos novos (dados fictícios)
describe("A2: conexão caiu", () => {
  const now = Date.parse("2026-12-07T12:00:00Z");
  const ago = (min: number) => new Date(now - min * 60000);
  const t = (id: number, config: Record<string, any>) => ({ id, config });

  it("avisa só depois dos minutos do gatilho, só para conexão fora e só da conexão escolhida (ou qualquer uma)", () => {
    const triggers = [t(1, { minutes: "5" }), t(2, { minutes: "30" }), t(3, { minutes: "5", whatsappId: 9 })];
    expect(dueFor({ id: 4, status: "DISCONNECTED", statusSince: ago(6) }, triggers, now).map(x => x.id)).toEqual([1]);
    expect(dueFor({ id: 9, status: "TIMEOUT", statusSince: ago(31) }, triggers, now).map(x => x.id)).toEqual([1, 2, 3]);
    expect(dueFor({ id: 4, status: "CONNECTED", statusSince: ago(60) }, triggers, now)).toEqual([]);
    expect(dueFor({ id: 4, status: "DISCONNECTED", statusSince: null }, triggers, now)).toEqual([]);
    expect(dueFor({ id: 4, status: "DISCONNECTED", statusSince: ago(3) }, triggers, now)).toEqual([]);
  });

  it("minutos fora de 2 a 120 valem 5", () => {
    expect(dueFor({ id: 4, status: "DISCONNECTED", statusSince: ago(5) }, [t(1, { minutes: "1" }), t(2, { minutes: "999" }), t(3, { minutes: "x" })], now).map(x => x.id)).toEqual([1, 2, 3]);
    expect(dueFor({ id: 4, status: "DISCONNECTED", statusSince: ago(4) }, [t(1, { minutes: "1" })], now)).toEqual([]);
    expect(DOWN_STATUSES).toEqual(["DISCONNECTED", "TIMEOUT"]);
  });
});

describe("A2: catálogo", () => {
  it("os eventos novos existem, vêm marcados para a tela nova e a conexão caída não roda fluxo", () => {
    const byKey = Object.fromEntries(EVENTS.map(e => [e.key, e]));
    for (const k of ["ticket.queue_changed", "task.done", "connection.down"]) expect(byKey[k]).toMatchObject({ available: true, v2: true });
    expect(byKey["connection.down"]).toMatchObject({ noFlow: true });
    expect(byKey["ticket.queue_changed"].filters![0]).toMatchObject({ key: "queueId", kind: "queue" });
    expect(byKey["task.done"].filters![0].options!.map(o => o.value)).toContain("ligar");
    // the events of always are not marked (the screen with the key off shows exactly the list of today)
    expect(EVENTS.filter(e => e.v2).map(e => e.key).sort()).toEqual(["connection.down", "task.done", "ticket.queue_changed"]);
  });
});
