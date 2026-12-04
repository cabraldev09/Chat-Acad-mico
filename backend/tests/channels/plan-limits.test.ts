import { afterEach, describe, expect, it } from "vitest";

import { assertRoom, cappedDailyUsd, contractedModules, moduleOfPath, moduleOn, planGuard, planLimits, planName } from "../../src/helpers/Plan";

// The plan of the client is set by the reseller in the .env of that installation (never in the screens of the client).
// Without any of the variables nothing changes: the operation that exists today has no limit.
const KEYS = ["PLANO", "MODULOS", "MAX_USUARIOS", "MAX_POLOS", "MAX_OFICIAIS", "IA_TETO_DIARIO_USD"];
const set = (env: Record<string, string>) => Object.assign(process.env, env);
afterEach(() => KEYS.forEach(k => delete process.env[k]));

describe("plano da instalação (revenda)", () => {
  it("sem variável: sem limite, todos os módulos", () => {
    expect(planName()).toBeNull();
    expect(planLimits()).toEqual({ users: null, polos: null, official: null, aiDailyUsd: null });
    expect(contractedModules()).toBeNull();
    expect(moduleOn("boletos")).toBe(true);
  });

  it("lê os limites e ignora valor que não é número inteiro positivo", () => {
    set({ PLANO: " Profissional ", MAX_USUARIOS: "6", MAX_POLOS: "0", MAX_OFICIAIS: "abc", IA_TETO_DIARIO_USD: "3,5" });
    expect(planName()).toBe("Profissional");
    expect(planLimits()).toEqual({ users: 6, polos: null, official: null, aiDailyUsd: 3.5 });
  });

  it("módulos contratados: só os da lista; nome desconhecido é ignorado", () => {
    set({ MODULOS: "Campanhas, boletos, xyz" });
    expect(contractedModules()).toEqual(["campanhas", "boletos"]);
    expect(moduleOn("boletos")).toBe(true);
    expect(moduleOn("tutoria")).toBe(false);
    set({ MODULOS: "nenhum" });
    expect(contractedModules()).toEqual([]);
  });

  it("cada rota pertence a um módulo pelo começo do caminho, nunca por um pedaço", () => {
    expect(moduleOfPath("/campaigns/5/start")).toBe("campanhas");
    expect(moduleOfPath("/billet-settings")).toBe("boletos");
    expect(moduleOfPath("/r/abc")).toBe("afiliados");
    expect(moduleOfPath("/retention")).toBe("tutoria");
    expect(moduleOfPath("/analysis/1")).toBe("analises");
    expect(moduleOfPath("/reports")).toBeNull();
    expect(moduleOfPath("/campaignsx")).toBeNull();
    expect(moduleOfPath("/tickets")).toBeNull();
  });

  it("rota de módulo fora do plano responde 404; as outras seguem", () => {
    set({ MODULOS: "campanhas" });
    const run = (path: string) => {
      let status = 0;
      let passed = false;
      planGuard({ path } as any, { status: (s: number) => { status = s; return { json: () => undefined }; } } as any, () => { passed = true; });
      return passed ? "segue" : status;
    };
    expect(run("/billets")).toBe(404);
    expect(run("/campaigns")).toBe("segue");
    expect(run("/tickets")).toBe("segue");
  });

  it("acima do limite recusa com o erro do plano; abaixo, segue", async () => {
    set({ MAX_USUARIOS: "3" });
    await expect(assertRoom("users", async () => 2)).resolves.toBeUndefined();
    await expect(assertRoom("users", async () => 3)).rejects.toMatchObject({ message: "ERR_PLAN_USERS_LIMIT", statusCode: 403 });
    await expect(assertRoom("polos", async () => 99)).resolves.toBeUndefined();
  });

  it("teto diário de IA do revendedor: o admin do cliente não passa dele", () => {
    expect(cappedDailyUsd(10)).toBe(10);
    set({ IA_TETO_DIARIO_USD: "4" });
    expect(cappedDailyUsd(10)).toBe(4);
    expect(cappedDailyUsd(2)).toBe(2);
    // 0 = "sem teto" no campo do admin: vale o do revendedor
    expect(cappedDailyUsd(0)).toBe(4);
  });
});
