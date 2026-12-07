import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import fs from "fs";

const counts = { users: 4, polos: 2, qr: 1, answers: 900 };
vi.mock("../../src/models/User", () => ({ default: { count: async () => counts.users } }));
vi.mock("../../src/models/Polo", () => ({ default: { count: async () => counts.polos } }));
vi.mock("../../src/models/Whatsapp", () => ({ default: { count: async () => counts.qr } }));
const asked: any[] = [];
vi.mock("../../src/models/AiUsage", () => ({ default: { count: async (q: any) => { asked.push(q.where.kind); return counts.answers; }, sum: async () => 1.234 } }));
vi.mock("../../src/services/ResellerServices/PlanCatalog", () => ({ savedLimitsOf: async (id: string) => (counts as any).saved?.[id] || null }));
vi.mock("../../src/helpers/AppSettings", () => ({ getSetting: async () => "5" }));
vi.mock("../../src/helpers/AppTime", () => ({ getAppTz: () => "America/Porto_Velho", dayBounds: () => ({ start: new Date("2026-12-01T04:00:00Z"), end: new Date() }) }));

import { PLANS } from "../../src/helpers/InstallPlan";
import { planBars } from "../../src/services/PlanServices/Usage";

const ENV = ["INSTALL_PLAN", "PLANO", "MAX_USUARIOS", "MAX_POLOS", "WHATSAPP_MAX_QR", "MAX_OFICIAIS", "PLAN_LIMITS"];
const saved: Record<string, string | undefined> = {};
const bar = (view: any, key: string) => view.bars.find((b: any) => b.key === key);

describe("Planos e uso (T12): só mostra, nada bloqueia", () => {
  beforeEach(() => { ENV.forEach(k => { saved[k] = process.env[k]; delete process.env[k]; }); });
  afterEach(() => { ENV.forEach(k => { if (saved[k] === undefined) delete process.env[k]; else process.env[k] = saved[k]; }); });

  it("uma configuração só, com os números da tabela do site; a instalação sem plano não tem limite", () => {
    expect(PLANS.captacao.limits).toEqual({ users: 3, polos: 1, qr: 1, official: 0, aiCredits: 1500 });
    expect(PLANS.polo.limits).toEqual({ users: 6, polos: 3, qr: 1, official: 1, aiCredits: 5000 });
    expect(PLANS.rede.limits).toEqual({ users: 12, polos: 10, qr: 2, official: 2, aiCredits: 15000 });
    expect(PLANS.completo.limits).toEqual({});
  });

  it("a instalação sem plano definido: contagens reais, sem limite (menos o de números QR do servidor)", async () => {
    const view = await planBars();
    expect(view.plan).toMatchObject({ label: "Rede", unlimited: true, provisional: false });
    expect(bar(view, "users")).toEqual({ key: "users", used: 4, limit: null });
    expect(bar(view, "polos")).toEqual({ key: "polos", used: 2, limit: null });
    expect(bar(view, "qr")).toEqual({ key: "qr", used: 1, limit: 3 });
    expect(view.ai).toMatchObject({ used: 900, limit: null, monthUsd: 1.23, todayUsd: 1.23, dailyCapUsd: 5 });
    expect(asked[0]).toEqual(["reply", "copilot"]);
  });

  it("o limite do plano; PLAN_LIMITS troca sem versão nova; o contrato (ambiente) vale por cima", async () => {
    process.env.INSTALL_PLAN = "captacao";
    let view = await planBars();
    expect(view.plan).toMatchObject({ label: "Captação", unlimited: false, provisional: true });
    expect(bar(view, "users")).toEqual({ key: "users", used: 4, limit: 3 });
    expect(bar(view, "official")).toEqual({ key: "official", used: 1, limit: 0 });
    expect(view.ai.limit).toBe(1500);
    process.env.PLAN_LIMITS = JSON.stringify({ captacao: { users: 7, aiCredits: 2000 }, polo: { users: 99 } });
    view = await planBars();
    expect(bar(view, "users").limit).toBe(7);
    expect(view.ai.limit).toBe(2000);
    expect(bar(view, "polos").limit).toBe(1);
    process.env.MAX_USUARIOS = "5";
    process.env.WHATSAPP_MAX_QR = "2";
    view = await planBars();
    expect(bar(view, "users").limit).toBe(5);
    expect(bar(view, "qr").limit).toBe(2);
    process.env.PLAN_LIMITS = "{quebrado";
    expect((await planBars()).ai.limit).toBe(1500);
  });

  it("o que o dono da revenda salvou vale por cima dos números do código", async () => {
    process.env.INSTALL_PLAN = "polo";
    (counts as any).saved = { polo: { users: 20, polos: 5, qr: 4, official: 1, aiCredits: 100 } };
    try {
      const view = await planBars();
      expect(bar(view, "users").limit).toBe(20);
      expect(bar(view, "qr").limit).toBe(4);
      expect(view.ai.limit).toBe(100);
      expect(view.plan.provisional).toBe(false);
    } finally { delete (counts as any).saved; }
  });

  it("a rota é só do administrador: os números são da instalação inteira, e a coordenação é de um polo", () => {
    const routes = fs.readFileSync("src/routes/companyRoutes.ts", "utf8");
    expect(routes).toContain('r.get("/company/plan-usage", isAuth, isSystemAdmin, Company.planBarsOf);');
  });
});
