import { beforeEach, describe, expect, it, vi } from "vitest";

// the tasks already created (the unique automationKey of the database)
const created = new Map<string, any>();
vi.mock("../../src/models/LeadTask", () => ({
  default: {
    findOrCreate: vi.fn(async ({ where, defaults }: any) => {
      if (created.has(where.automationKey)) return [created.get(where.automationKey), false];
      created.set(where.automationKey, defaults);
      return [defaults, true];
    })
  }
}));
let templates: any[] = [];
vi.mock("../../src/models/TaskTemplate", () => ({ default: { findAll: vi.fn(async () => templates) } }));
let users: any[] = [];
vi.mock("../../src/models/User", () => ({ default: { findAll: vi.fn(async () => users) } }));
let members: any[] = [];
vi.mock("../../src/models/PoloMember", () => ({ default: { findAll: vi.fn(async () => members) } }));
let business: any = { enabled: false, days: {} };
vi.mock("../../src/helpers/BusinessTime", () => ({ getBusinessConfig: vi.fn(async () => business) }));
vi.mock("../../src/helpers/AppSettings", () => ({ getSetting: async (_k: string, d = "") => d, setSetting: async () => undefined }));

import { routineDueAt, routineKey, routineTargets, runDailyRoutine } from "../../src/workers/DailyRoutine";
import { setAppTz } from "../../src/helpers/AppTime";

const NOW = new Date("2026-12-04T13:00:00Z");
const recent = new Date("2026-12-01T12:00:00Z");

beforeEach(() => {
  created.clear();
  setAppTz("America/Porto_Velho");
  business = { enabled: false, days: {} };
  users = [
    { id: 1, role: "consultor", profile: "user", lastSeenAt: recent },
    { id: 2, role: "consultor", profile: "user", lastSeenAt: recent },
    { id: 3, role: "tutor", profile: "user", lastSeenAt: recent },
    // not seen for months: left the team, gets nothing
    { id: 4, role: "consultor", profile: "user", lastSeenAt: new Date("2026-06-01T12:00:00Z") },
    { id: 5, role: "coordenacao", profile: "user", lastSeenAt: recent },
  ];
  members = [{ userId: 2, poloId: 10 }, { userId: 3, poloId: 10 }, { userId: 1, poloId: 20 }];
  templates = [{ id: 7, title: "Responder os leads novos", note: "Antes das 10h", type: "whatsapp", priority: "high", dueTime: "09:30", roles: ["consultor"], userIds: [], poloIds: [], active: true }];
});

describe("rotina diária: quem recebe", () => {
  it("os perfis escolhidos (todos, quando não há polo)", () => {
    expect(routineTargets({ roles: ["consultor"], userIds: [], poloIds: [] }, users, members, NOW)).toEqual([1, 2]);
  });
  it("perfis com polos: só as pessoas daqueles perfis nos polos", () => {
    expect(routineTargets({ roles: ["consultor"], userIds: [], poloIds: [10] }, users, members, NOW)).toEqual([2]);
  });
  it("só polos: todos do polo; pessoas escolhidas somam", () => {
    expect(routineTargets({ roles: [], userIds: [5], poloIds: [10] }, users, members, NOW)).toEqual([2, 3, 5]);
  });
  it("quem não entra no sistema há mais de 30 dias não recebe", () => {
    expect(routineTargets({ roles: [], userIds: [4], poloIds: [] }, users, members, NOW)).toEqual([]);
  });
});

describe("rotina diária: hora no fuso da empresa e sem repetir", () => {
  it("09:30 em Porto Velho é 13:30 UTC", () => {
    expect(routineDueAt("2026-12-04", "09:30").toISOString()).toBe("2026-12-04T13:30:00.000Z");
    setAppTz("America/Sao_Paulo");
    expect(routineDueAt("2026-12-04", "09:30").toISOString()).toBe("2026-12-04T12:30:00.000Z");
  });
  it("a chave junta modelo, dia e pessoa", () => {
    expect(routineKey(7, "2026-12-04", 2)).toBe("routine:7:2026-12-04:2");
  });
  it("cria uma tarefa sem lead para cada pessoa; rodar de novo no mesmo dia não duplica", async () => {
    const first = await runDailyRoutine("2026-12-04", NOW);
    expect(first).toEqual({ created: 2, skipped: false });
    const task = created.get("routine:7:2026-12-04:1");
    expect(task).toMatchObject({ leadId: null, userId: 1, kind: "routine", title: "Responder os leads novos", note: "Antes das 10h", priority: "high", type: "whatsapp" });
    expect(task.dueAt.toISOString()).toBe("2026-12-04T13:30:00.000Z");
    const again = await runDailyRoutine("2026-12-04", NOW);
    expect(again.created).toBe(0);
    expect(created.size).toBe(2);
  });
  it("dia sem expediente (com o horário da empresa ligado) não cria nada", async () => {
    business = { enabled: true, days: { "6": [] } };
    // 2026-12-05 is a Saturday
    expect(await runDailyRoutine("2026-12-05", NOW)).toEqual({ created: 0, skipped: true });
  });
});
