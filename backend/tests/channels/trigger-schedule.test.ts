import { describe, expect, it } from "vitest";

import { chainAllows, datetimeProblem, debounced, dueSlot, wallToUtc, withTrigger } from "../../src/services/FlowServices/TriggerSchedule";

const TZ = "America/Porto_Velho"; // UTC-4, no summer time

describe("gatilho Data e hora: o horário que deve rodar", () => {
  it("converte o relógio da empresa para o instante certo", () => {
    expect(wallToUtc("2026-12-07", "09:00", TZ).toISOString()).toBe("2026-12-07T13:00:00.000Z");
    expect(wallToUtc("2026-12-07", "09:00", "America/Sao_Paulo").toISOString()).toBe("2026-12-07T12:00:00.000Z");
  });

  it("uma vez: roda depois do horário, só uma vez, e não roda um horário vencido há muito tempo", () => {
    const c = { mode: "once" as const, date: "2026-12-07", time: "09:00", stageId: 3 };
    const created = new Date("2026-12-01T00:00:00Z");
    // before the time: nothing
    expect(dueSlot(c, new Date("2026-12-07T12:59:00Z"), TZ, created)).toBeNull();
    // at the time and a little later: the slot
    expect(dueSlot(c, new Date("2026-12-07T13:00:00Z"), TZ, created)?.toISOString()).toBe("2026-12-07T13:00:00.000Z");
    expect(dueSlot(c, new Date("2026-12-07T15:30:00Z"), TZ, created)?.toISOString()).toBe("2026-12-07T13:00:00.000Z");
    // already run (the last run is after the slot): never again, even after a restart
    expect(dueSlot(c, new Date("2026-12-07T15:30:00Z"), TZ, new Date("2026-12-07T13:00:30Z"))).toBeNull();
    // the server was off for more than the grace time: skipped instead of sending late
    expect(dueSlot(c, new Date("2026-12-08T13:00:00Z"), TZ, created)).toBeNull();
    // a trigger created after its time does not fire for the past
    expect(dueSlot(c, new Date("2026-12-07T13:10:00Z"), TZ, new Date("2026-12-07T13:05:00Z"))).toBeNull();
  });

  it("toda semana: o último dia marcado, uma vez por dia", () => {
    // Monday and Wednesday at 08:30 (Porto Velho); 2026-12-07 is a Monday
    const c = { mode: "weekly" as const, weekdays: [1, 3], time: "08:30", tagId: 5 };
    const created = new Date("2026-11-01T00:00:00Z");
    expect(dueSlot(c, new Date("2026-12-07T12:29:00Z"), TZ, created)).toBeNull();
    const monday = dueSlot(c, new Date("2026-12-07T12:31:00Z"), TZ, created);
    expect(monday?.toISOString()).toBe("2026-12-07T12:30:00.000Z");
    // Monday ran: Tuesday has nothing, Wednesday has its own slot
    expect(dueSlot(c, new Date("2026-12-08T13:00:00Z"), TZ, new Date("2026-12-07T12:31:00Z"))).toBeNull();
    expect(dueSlot(c, new Date("2026-12-09T12:45:00Z"), TZ, new Date("2026-12-07T12:31:00Z"))?.toISOString()).toBe("2026-12-09T12:30:00.000Z");
    // a day not chosen never runs
    expect(dueSlot({ ...c, weekdays: [2] }, new Date("2026-12-07T12:31:00Z"), TZ, created)).toBeNull();
  });

  it("diz o que falta na configuração", () => {
    expect(datetimeProblem({ mode: "once", date: "2026-12-07", stageId: 1 })).toBe("time");
    expect(datetimeProblem({ mode: "once", time: "25:00", date: "2026-12-07", stageId: 1 })).toBe("time");
    expect(datetimeProblem({ mode: "once", time: "09:00", stageId: 1 })).toBe("date");
    expect(datetimeProblem({ mode: "weekly", time: "09:00", weekdays: [], stageId: 1 })).toBe("weekdays");
    expect(datetimeProblem({ mode: "once", time: "09:00", date: "2026-12-07" })).toBe("audience");
    expect(datetimeProblem({ mode: "weekly", time: "09:00", weekdays: [1], tagId: 2 })).toBeNull();
    // a config with a problem never fires
    expect(dueSlot({ mode: "once", time: "09:00", date: "2026-12-07" }, new Date("2026-12-07T14:00:00Z"), TZ, null)).toBeNull();
  });
});

describe("gatilho Campo do lead mudou: sem laço e sem repetir", () => {
  it("um fluxo não dispara o próprio gatilho, e a corrente para na profundidade máxima", async () => {
    expect(chainAllows(1)).toBe(true);
    await withTrigger(1, async () => {
      // the flow of trigger 1 changed the stage: trigger 1 again is a loop
      expect(chainAllows(1)).toBe(false);
      // another trigger may start once
      expect(chainAllows(2)).toBe(true);
      await withTrigger(2, async () => {
        expect(chainAllows(1)).toBe(false);
        expect(chainAllows(2)).toBe(false);
        // depth 2 reached: a third one does not start either
        expect(chainAllows(3)).toBe(false);
      });
    });
    // outside the flows everything is allowed again
    expect(chainAllows(1)).toBe(true);
  });

  it("a corrente segue pelas promessas e pelos timers do fluxo", async () => {
    const seen = await withTrigger(7, () => new Promise<boolean>(resolve => setImmediate(() => resolve(chainAllows(7)))));
    expect(seen).toBe(false);
  });

  it("o mesmo lead e o mesmo gatilho no máximo uma vez em 24 horas", () => {
    const now = new Date("2026-12-07T12:00:00Z");
    expect(debounced(null, now)).toBe(false);
    expect(debounced(new Date("2026-12-07T00:00:00Z"), now)).toBe(true);
    expect(debounced(new Date("2026-12-06T11:59:00Z"), now)).toBe(false);
  });
});
