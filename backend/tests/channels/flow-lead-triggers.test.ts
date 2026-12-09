import { beforeEach, describe, expect, it, vi } from "vitest";

// "Lead parado" e os gatilhos de reativação: a conversa do lead é aberta ou reaberta, o lembrete só é gravado depois que o fluxo começou,
// e o limite do dia vale para os dois gatilhos de reativação. Dados fictícios.
const query = vi.fn();
const created: string[] = [];
const order: string[] = [];
const emit = vi.fn();
const settings: Record<string, string> = {};

vi.mock("../../src/database", () => ({ default: { query: (...a: any[]) => query(...a), getDialect: () => "postgres", transaction: vi.fn() } }));
vi.mock("../../src/helpers/AppSettings", () => ({ getSetting: async (k: string, d: string) => (k in settings ? settings[k] : d) }));
vi.mock("../../src/models/LeadReminderLog", () => ({ default: { create: async (row: any) => { created.push(row.key); order.push(`log:${row.key}`); return row; }, findOne: async () => null } }));
vi.mock("../../src/models/AutomationTrigger", () => ({ default: { findAll: async ({ where }: any) => triggers.filter(t => t.event === where.event) } }));
vi.mock("../../src/services/FlowServices/Events", () => ({ emitEvent: (...a: any[]) => { order.push(`emit:${a[0]}`); return emit(...a); } }));
vi.mock("../../src/services/CrmServices/Documents", () => ({ runDocumentReminders: async () => 0 }));
vi.mock("../../src/services/CrmServices/Nps", () => ({ runNpsSurveys: async () => 0 }));
vi.mock("../../src/services/CrmServices/Retention", () => ({ runRematricula: async () => 0, runRiskScan: async () => 0 }));
vi.mock("../../src/services/CrmServices/Pilot", () => ({ runPilot: async () => ({ sent: 0 }) }));

let triggers: Array<{ event: string; config: string }> = [];

import { runIdleCadences, runReactivationCadences } from "../../src/services/CrmServices/Cadences";

beforeEach(() => {
  query.mockReset();
  emit.mockReset();
  created.length = 0;
  order.length = 0;
  Object.keys(settings).forEach(k => delete settings[k]);
});

describe("lead parado", () => {
  it("grava o lembrete só depois que o fluxo começou", async () => {
    triggers = [{ event: "lead.idle", config: JSON.stringify({ days: 3 }) }];
    query.mockResolvedValueOnce([{ id: 11, contactId: 21 }]);
    emit.mockResolvedValueOnce(1);
    expect(await runIdleCadences()).toBe(1);
    expect(order).toEqual(["emit:lead.idle", "log:idle:3"]);
  });

  it("um lead que o fluxo não alcançou não ganha o lembrete: fica marcado como tentado por um dia", async () => {
    triggers = [{ event: "lead.idle", config: JSON.stringify({ days: 3 }) }];
    query.mockResolvedValueOnce([{ id: 11, contactId: 21 }]);
    emit.mockResolvedValueOnce(0);
    expect(await runIdleCadences()).toBe(0);
    expect(created).toEqual(["tried:idle:3"]);
    // the search leaves out who was tried in the last day
    expect(String(query.mock.calls[0][0])).toMatch(/interval '1 day'/);
    expect(query.mock.calls[0][1].replacements.tried).toBe("tried:idle:3");
  });
});

describe("gatilhos de reativação", () => {
  it("perdido há N dias e sem resposta na etapa: uma vez por lead e no máximo o limite do dia", async () => {
    settings.flow_reactivation_daily_max = "2";
    triggers = [
      { event: "lead.lost_days", config: JSON.stringify({ days: 30 }) },
      { event: "lead.stage_silent", config: JSON.stringify({ stageId: 4, days: 5 }) }
    ];
    // already reached today: 1 -> 1 left
    query.mockResolvedValueOnce([{ n: 1 }]);
    query.mockResolvedValueOnce([{ id: 1, contactId: 2, lostAt: new Date() }]);
    emit.mockResolvedValue(1);
    expect(await runReactivationCadences()).toBe(1);
    expect(created).toEqual(["lost:30"]);
    // the limit was used up: the stage trigger does not even look for leads
    expect(query).toHaveBeenCalledTimes(2);
    expect(query.mock.calls[1][1].replacements.limit).toBe(1);
    expect(emit).toHaveBeenCalledWith("lead.lost_days", expect.objectContaining({ leadId: 1, days: 30 }));
  });

  it("sem resposta na etapa: procura pela etapa e pelos dias do gatilho", async () => {
    triggers = [{ event: "lead.stage_silent", config: JSON.stringify({ stageId: 4, days: 5 }) }];
    query.mockResolvedValueOnce([{ n: 0 }]);
    query.mockResolvedValueOnce([{ id: 7, contactId: 8 }]);
    emit.mockResolvedValue(1);
    expect(await runReactivationCadences()).toBe(1);
    expect(query.mock.calls[1][1].replacements).toMatchObject({ stageId: 4, days: 5, key: "stagesilent:4:5" });
    expect(emit).toHaveBeenCalledWith("lead.stage_silent", expect.objectContaining({ leadId: 7, stageId: 4, days: 5 }));
    expect(created).toEqual(["stagesilent:4:5"]);
  });

  it("limite do dia já usado: ninguém é procurado", async () => {
    settings.flow_reactivation_daily_max = "3";
    triggers = [{ event: "lead.lost_days", config: JSON.stringify({ days: 30 }) }];
    query.mockResolvedValueOnce([{ n: 3 }]);
    expect(await runReactivationCadences()).toBe(0);
    expect(query).toHaveBeenCalledTimes(1);
  });
});
