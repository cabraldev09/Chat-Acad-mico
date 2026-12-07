import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const store: { saved: Record<string, Record<string, number | null>> } = { saved: {} };
vi.mock("../../src/services/ResellerServices/PlanCatalog", () => ({ savedLimitsOf: async (id: string) => store.saved[id] || null }));

import { PLANS } from "../../src/helpers/InstallPlan";
import { assertRoom } from "../../src/helpers/Plan";

// B3: com INSTALL_PLAN, criar acima do limite efetivo do plano (o que o dono salvou, senão o padrão do código) é recusado.
const ENV = ["INSTALL_PLAN", "MAX_USUARIOS", "MAX_POLOS", "MAX_OFICIAIS", "PLAN_LIMITS"];
const kept: Record<string, string | undefined> = {};

describe("bloqueio por limite do plano (B3)", () => {
  beforeEach(() => { store.saved = {}; ENV.forEach(k => { kept[k] = process.env[k]; delete process.env[k]; }); });
  afterEach(() => { ENV.forEach(k => { if (kept[k] === undefined) delete process.env[k]; else process.env[k] = kept[k]; }); });

  it("sem INSTALL_PLAN (instalação do dono) nada muda, e nem consulta o banco", async () => {
    await expect(assertRoom("users", async () => 999)).resolves.toBeUndefined();
    await expect(assertRoom("qr", async () => 999)).resolves.toBeUndefined();
  });

  it("captação: 3 usuários, 1 polo, 1 QR; número oficial não faz parte (0)", async () => {
    process.env.INSTALL_PLAN = "captacao";
    await expect(assertRoom("users", async () => 2)).resolves.toBeUndefined();
    await expect(assertRoom("users", async () => 3)).rejects.toMatchObject({ message: "ERR_PLAN_USERS_LIMIT", statusCode: 403 });
    await expect(assertRoom("polos", async () => 1)).rejects.toMatchObject({ message: "ERR_PLAN_POLOS_LIMIT" });
    await expect(assertRoom("qr", async () => 1)).rejects.toMatchObject({ message: "ERR_PLAN_QR_LIMIT" });
    await expect(assertRoom("official", async () => 0)).rejects.toMatchObject({ message: "ERR_PLAN_OFFICIAL_LIMIT" });
  });

  it("o que o dono salvou vale no lugar do padrão", async () => {
    process.env.INSTALL_PLAN = "polo";
    await expect(assertRoom("users", async () => 6)).rejects.toMatchObject({ message: "ERR_PLAN_USERS_LIMIT" });
    store.saved.polo = { users: 10, polos: 3, qr: 1, official: 1, aiCredits: 5000 };
    await expect(assertRoom("users", async () => 6)).resolves.toBeUndefined();
    await expect(assertRoom("users", async () => 10)).rejects.toMatchObject({ message: "ERR_PLAN_USERS_LIMIT" });
  });

  it("limite vazio (sob medida) não limita; plano gestão e plano desconhecido também não", async () => {
    process.env.INSTALL_PLAN = "gestao";
    await expect(assertRoom("users", async () => 500)).resolves.toBeUndefined();
    process.env.INSTALL_PLAN = "plano-com-erro-de-digitacao";
    await expect(assertRoom("users", async () => 500)).resolves.toBeUndefined();
    process.env.INSTALL_PLAN = "rede";
    store.saved.rede = { users: null, polos: 10, qr: 2, official: 2, aiCredits: null };
    await expect(assertRoom("users", async () => 500)).resolves.toBeUndefined();
  });

  it("o MAX_* do ambiente continua valendo junto com o plano", async () => {
    process.env.INSTALL_PLAN = "rede";
    process.env.MAX_USUARIOS = "5";
    await expect(assertRoom("users", async () => 5)).rejects.toMatchObject({ message: "ERR_PLAN_USERS_LIMIT" });
  });
});

describe("módulos do plano", () => {
  it("Boletos NÃO vem ligado na captação; vem no polo, na rede e na gestão", () => {
    expect(PLANS.captacao.modules).toEqual([]);
    expect(PLANS.polo.modules).toContain("boletos");
    expect(PLANS.rede.modules).toBe("all");
    expect(PLANS.gestao.modules).toBe("all");
  });
});
