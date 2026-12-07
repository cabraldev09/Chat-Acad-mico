import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import fs from "fs";

const saved = new Map<string, any>();
const log: any[] = [];
vi.mock("../../src/models/ResellerPlan", () => ({ default: {
  findAll: async () => [...saved.values()],
  findByPk: async (id: string) => saved.get(id) || null,
  upsert: async (row: any) => { saved.set(row.planId, { ...row, updatedAt: new Date("2026-12-07T12:00:00Z") }); }
} }));
vi.mock("../../src/models/ResellerPlanLog", () => ({ default: { bulkCreate: async (rows: any[]) => { log.push(...rows); }, findAll: async () => [] } }));
vi.mock("../../src/models/User", () => ({ default: { findAll: async () => [] } }));

import { catalog, publicPlans, savePlan, savedLimitsOf } from "../../src/services/ResellerServices/PlanCatalog";

const polo = { monthly: 997, setup: 1997, extraUser: 49, users: 6, polos: 3, qr: 1, official: 1, aiCredits: 5000 };

describe("planos e preços (fonte única no banco da operação)", () => {
  const env = process.env.PLAN_LIMITS;
  beforeEach(() => { saved.clear(); log.length = 0; delete process.env.PLAN_LIMITS; });
  afterEach(() => { if (env === undefined) delete process.env.PLAN_LIMITS; else process.env.PLAN_LIMITS = env; });

  it("sem nada salvo: os valores da tabela do site", async () => {
    const list = await catalog();
    expect(list.map(p => p.id)).toEqual(["captacao", "polo", "rede", "gestao"]);
    expect(list[0]).toMatchObject({ name: "Captação", saved: false, monthly: 497, setup: 997, extraUser: 59, users: 3, polos: 1, qr: 1, official: 0, aiCredits: 1500 });
    expect(list[1]).toMatchObject(polo);
    expect(list[2]).toMatchObject({ monthly: 1897, setup: 3497, extraUser: 39, users: 12, polos: 10, qr: 2, official: 2, aiCredits: 15000 });
    expect(list[3]).toMatchObject({ name: "Gestão Completa", monthly: 3900, setup: 3997, extraUser: null, users: null, polos: null, qr: null, official: null, aiCredits: null });
  });

  it("o PLAN_LIMITS é só o padrão: o que foi salvo vale por cima", async () => {
    process.env.PLAN_LIMITS = JSON.stringify({ polo: { users: 8 } });
    expect((await catalog())[1].users).toBe(8);
    expect(await savedLimitsOf("polo")).toBeNull();
    await savePlan("polo", { ...polo, users: 10, monthly: 1097.5 }, 7);
    expect((await catalog())[1]).toMatchObject({ saved: true, users: 10, monthly: 1097.5 });
    expect(await savedLimitsOf("polo")).toEqual({ users: 10, polos: 3, qr: 1, official: 1, aiCredits: 5000 });
  });

  it("registra quem mudou o quê (só os campos que mudaram)", async () => {
    await savePlan("polo", { ...polo, monthly: 1097.5, qr: 2 }, 7);
    expect(log).toEqual([
      { planId: "polo", field: "monthly", fromValue: "997", toValue: "1097.5", actorId: 7 },
      { planId: "polo", field: "qr", fromValue: "1", toValue: "2", actorId: 7 }
    ]);
    log.length = 0;
    await savePlan("polo", { ...polo, monthly: 1097.5, qr: 2 }, 7);
    expect(log).toEqual([]);
  });

  it("recusa valor negativo, texto, mais de 2 casas, limite quebrado e “sob medida” fora da Gestão Completa", async () => {
    for (const bad of [{ monthly: -1 }, { monthly: "997" }, { monthly: 10.005 }, { setup: null }, { users: 1.5 }, { users: null }, { polos: -2 }, { aiCredits: 1e12 }, { extraUser: undefined }]) {
      await expect(savePlan("polo", { ...polo, ...bad }, 7), JSON.stringify(bad)).rejects.toMatchObject({ message: "ERR_PLAN_VALUE", statusCode: 400 });
    }
    await expect(savePlan("inexistente", polo, 7)).rejects.toMatchObject({ message: "ERR_NOT_FOUND", statusCode: 404 });
    expect(log).toEqual([]);
    await savePlan("gestao", { monthly: null, setup: 3997, extraUser: null, users: null, polos: null, qr: null, official: null, aiCredits: null }, 7);
    expect((await catalog())[3]).toMatchObject({ saved: true, monthly: null });
  });

  it("o que sai em público: só nome, preços e limites; nada de quem mudou nem da taxa do sistema", async () => {
    await savePlan("polo", { ...polo, monthly: 1000 }, 7);
    const out = await publicPlans();
    expect(Object.keys(out[1]).sort()).toEqual(["aiCredits", "extraUser", "id", "monthly", "name", "official", "polos", "qr", "setup", "users"]);
    expect(out[1].monthly).toBe(1000);
    expect(JSON.stringify(out)).not.toMatch(/7[.,]82|fee|taxa|updated|actor/i);
  });

  it("só o dono da revenda edita; o público é só leitura, com limite de chamadas", () => {
    const routes = fs.readFileSync("src/routes/resellerRoutes.ts", "utf8");
    expect(routes).toContain('r.get("/revenda/planos", isAuth, isSystemAdmin, isResellerOwner, Plans.index);');
    expect(routes).toContain('r.put("/revenda/planos/:id", isAuth, isSystemAdmin, isResellerOwner, Plans.update);');
    // /public is the private files (a signed link): the prices are mounted before it, only for reading and with the limit of the public pages
    const app = fs.readFileSync("src/app.ts", "utf8");
    const mount = app.indexOf('app.use("/public/planos", cors({ origin: true }), publicLimiter, plansPublicRoutes);');
    expect(mount).toBeGreaterThan(0);
    expect(mount).toBeLessThan(app.indexOf("privateFiles,"));
    expect(fs.readFileSync("src/routes/plansPublicRoutes.ts", "utf8")).not.toMatch(/r\.(post|put|delete|patch|use|all)\(/);
  });
});
