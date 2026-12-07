import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { alertText, inAlertHours, windowTimes, EVENTS, MAX_WINDOW_MIN } from "../../src/services/BilletServices/CollectWindows";
import { cleanTokenInput, queryInt } from "../../src/helpers/ApiTokens";
import { canReportCollect } from "../../src/middleware/apiScope";

// ESP-024 PR 3b: the pure parts (dados fictícios)
describe("o texto do aviso (E.4)", () => {
  it("é exatamente o pedido, o criador e a frase anti-golpe, sem dado de aluno", () => {
    expect(alertText("Centro", "11:30", "Ana Lima")).toBe("Aprove o acesso ao SIAA no autenticador para a coleta do polo Centro, janela até 11:30. Janela criada por Ana Lima. Se você não iniciou o acesso ao SIAA agora, não aprove e avise o administrador.");
  });
  it("sem nome de criador, cita o administrador", () => {
    expect(alertText("Centro", "11:30", "")).toContain("Janela criada por administrador.");
  });
});

describe("o horário dos avisos (7h às 21h, fuso da empresa)", () => {
  it("6h59 não, 7h sim, 20h59 sim, 21h não", () => {
    expect(inAlertHours(new Date("2027-03-10T09:59:00Z"))).toBe(false); // 06:59 em Brasília
    expect(inAlertHours(new Date("2027-03-10T10:00:00Z"))).toBe(true);
    expect(inAlertHours(new Date("2027-03-10T23:59:00Z"))).toBe(true);
    expect(inAlertHours(new Date("2027-03-11T00:00:00Z"))).toBe(false); // 21:00
  });
  it("as horas podem ser ajustadas", () => {
    expect(inAlertHours(new Date("2027-03-11T00:30:00Z"), 0, 24)).toBe(true);
  });
});

describe("a janela", () => {
  it("o dia e as horas são do fuso da empresa; ou dois instantes", () => {
    expect(windowTimes({ day: "2027-03-10", from: "10:00", to: "11:30" })).toEqual({ startsAt: new Date("2027-03-10T13:00:00Z"), endsAt: new Date("2027-03-10T14:30:00Z") });
    expect(windowTimes({ startsAt: "2027-03-10T13:00:00Z", endsAt: "2027-03-10T14:00:00Z" }).endsAt).toEqual(new Date("2027-03-10T14:00:00Z"));
  });
  it("recusa o que falta ou não é horário", () => {
    for (const bad of [{}, { day: "10/03/2027", from: "10:00", to: "11:00" }, { day: "2027-03-10", from: "25:00", to: "26:00" }, { startsAt: "x", endsAt: "y" }]) expect(() => windowTimes(bad)).toThrow();
  });
  it("tem os quatro avisos do agente e no máximo 2 h", () => {
    expect([...EVENTS]).toEqual(["second_factor_needed", "session_lost", "session_started", "session_alive"]);
    expect(MAX_WINDOW_MIN).toBe(120);
  });
});

describe("S-8: o token do agente", () => {
  it("tem só o escopo billets:collect e um único polo", () => {
    expect(cleanTokenInput({ name: "agente", scopes: ["billets:collect"], poloIds: [3] }).poloIds).toEqual([3]);
    for (const bad of [{ scopes: ["billets:collect", "leads:read"], poloIds: [3] }, { scopes: ["billets:collect"] }, { scopes: ["billets:collect"], poloIds: [3, 4] }]) {
      expect(() => cleanTokenInput({ name: "agente", ...bad })).toThrow();
    }
  });
  it("a verificação nova recusa o acesso total, o token antigo e o que não tem o escopo", () => {
    const run = (caller: any) => canReportCollect({ apiToken: caller } as any, {} as any, () => undefined);
    expect(() => run({ id: 1, scopes: ["*"], poloIds: null, legacy: false })).toThrow();
    expect(() => run({ id: null, scopes: ["*"], poloIds: null, legacy: true })).toThrow();
    expect(() => run({ id: 2, scopes: ["leads:read"], poloIds: [3], legacy: false })).toThrow();
    expect(() => run({ id: 3, scopes: ["billets:collect", "*"], poloIds: [3], legacy: false })).toThrow();
    expect(() => run({ id: 4, scopes: ["billets:collect"], poloIds: [3], legacy: false })).not.toThrow();
  });
});

describe("X-7 junto: os números da consulta", () => {
  it("vazio é o padrão; fora do aceito é erro", () => {
    expect(queryInt(undefined, 50, 1, 200)).toBe(50);
    expect(queryInt("500", 50, 1, 200)).toBe(200);
    for (const bad of ["0", "-1", "1.5", "abc"]) expect(() => queryInt(bad, 50, 1, 200)).toThrow();
  });
});

describe("o worker dos avisos", () => {
  beforeEach(() => { vi.useFakeTimers(); vi.resetModules(); });
  afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); delete process.env.SKIP_BILLET_COLLECT_ALERTS; });
  it("a cada minuto chama o relógio dos avisos, só com a área ligada; os testes o desligam", async () => {
    const tick = vi.fn(async () => 0);
    let on = true;
    vi.doMock("../../src/services/BilletServices/CollectWindows", () => ({ tick }));
    vi.doMock("../../src/services/BilletServices/Settings", () => ({ billetsOn: async () => on }));
    const { startBilletCollectAlerts } = await import("../../src/workers/BilletCollectAlerts");
    startBilletCollectAlerts();
    await vi.advanceTimersByTimeAsync(60000);
    expect(tick).toHaveBeenCalledTimes(1);
    on = false;
    await vi.advanceTimersByTimeAsync(60000);
    expect(tick).toHaveBeenCalledTimes(1);
    vi.doUnmock("../../src/services/BilletServices/CollectWindows");
    vi.doUnmock("../../src/services/BilletServices/Settings");
  });
  it("com SKIP_BILLET_COLLECT_ALERTS=1 nada é agendado", async () => {
    process.env.SKIP_BILLET_COLLECT_ALERTS = "1";
    const tick = vi.fn(async () => 0);
    vi.doMock("../../src/services/BilletServices/CollectWindows", () => ({ tick }));
    vi.doMock("../../src/services/BilletServices/Settings", () => ({ billetsOn: async () => true }));
    const { startBilletCollectAlerts } = await import("../../src/workers/BilletCollectAlerts");
    startBilletCollectAlerts();
    await vi.advanceTimersByTimeAsync(180000);
    expect(tick).not.toHaveBeenCalled();
    vi.doUnmock("../../src/services/BilletServices/CollectWindows");
    vi.doUnmock("../../src/services/BilletServices/Settings");
  });
});
