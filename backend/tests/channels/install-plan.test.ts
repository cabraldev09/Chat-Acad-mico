import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// O plano da instalação (INSTALL_PLAN) decide o padrão dos módulos; o que o administrador salvou vale sobre o plano
const saved = vi.hoisted(() => new Map<string, string>());
vi.mock("../../src/helpers/AppSettings", () => ({
  getSetting: vi.fn(async (key: string, fallback = "") => (saved.has(key) ? saved.get(key) : fallback)),
  setSetting: vi.fn(async (key: string, value: string) => void saved.set(key, value))
}));

import { MODULES, PLANS, currentPlan, installModules, moduleOfSetting } from "../../src/helpers/InstallPlan";
import { BILLET_SWITCHES, billetsOn, switchOn, switchSource } from "../../src/services/BilletServices/Settings";

const env = process.env.INSTALL_PLAN;
const trial = process.env.INSTALL_TRIAL_ENDS;
beforeEach(() => { saved.clear(); delete process.env.INSTALL_PLAN; delete process.env.INSTALL_TRIAL_ENDS; });
afterEach(() => {
  if (env === undefined) delete process.env.INSTALL_PLAN; else process.env.INSTALL_PLAN = env;
  if (trial === undefined) delete process.env.INSTALL_TRIAL_ENDS; else process.env.INSTALL_TRIAL_ENDS = trial;
});

describe("plano da instalação", () => {
  it("sem INSTALL_PLAN = completo, com todos os módulos do catálogo; um módulo novo entra com uma linha", () => {
    expect(currentPlan()).toEqual({ id: "completo", label: "Completo", known: true, modules: MODULES.map(m => m.id), limits: {}, status: "ativo", trialEndsAt: null });
    expect(MODULES.map(m => m.id)).toContain("boletos");
    expect(moduleOfSetting("billets_enabled")!.id).toBe("boletos");
    expect(PLANS.completo.modules).toBe("all");
    expect(currentPlan(" COMPLETO ").id).toBe("completo");
  });
  it("plano desconhecido (erro de digitação) não liga nada pelo plano e diz que não existe", () => {
    expect(currentPlan("premiun")).toEqual({ id: "premiun", label: "premiun", known: false, modules: [], limits: {}, status: "ativo", trialEndsAt: null });
  });
  it("formato pronto para a ESP-022: limites por plano (vazio = sem limite) e o estado de teste com a data de fim, sem bloquear nada", () => {
    expect(currentPlan("completo", "2026-12-11")).toMatchObject({ status: "teste", trialEndsAt: "2026-12-11", modules: MODULES.map(m => m.id) });
    for (const bad of ["", "11/12/2026", "2026-13-40x", "amanhã"]) expect(currentPlan("completo", bad)).toMatchObject({ status: "ativo", trialEndsAt: null });
    expect(currentPlan("completo", "2026-12-11").limits).toEqual({});
    PLANS.exemplo = { label: "Exemplo", modules: ["boletos", "nao-existe"], limits: { usuarios: 5, conexoes: null, ruim: -1 as any } };
    try {
      expect(currentPlan("exemplo")).toMatchObject({ known: true, modules: ["boletos"], limits: { usuarios: 5, conexoes: null, ruim: null } });
    } finally { delete PLANS.exemplo; }
  });
  it("billets_enabled: nunca salvo → o plano (completo = ligada); salvo vale sobre o plano", async () => {
    expect(await billetsOn()).toBe(true);
    expect(await switchSource("billets_enabled")).toBe("plano");
    saved.set("billets_enabled", "false");
    expect(await billetsOn()).toBe(false);
    expect(await switchSource("billets_enabled")).toBe("salvo");
    saved.set("billets_enabled", "true");
    process.env.INSTALL_PLAN = "premiun";
    expect(await billetsOn()).toBe(true);
    saved.delete("billets_enabled");
    expect(await billetsOn()).toBe(false);
  });
  it("as chaves que enviam mensagem ou dependem de texto jurídico ficam fora do plano: continuam desligadas sem configuração", async () => {
    for (const k of BILLET_SWITCHES.filter(x => x !== "billets_enabled")) {
      expect(await switchOn(k)).toBe(false);
      expect(moduleOfSetting(k)).toBeUndefined();
    }
    for (const k of ["nps_enabled", "crm_queue_mode", "billets_templates_enabled", "finance_consent_in_form"]) expect(moduleOfSetting(k)).toBeUndefined();
  });
  it("a lista para Configurações: plano, planos conhecidos e cada módulo com a origem", async () => {
    let r = await installModules();
    expect(r.plan).toEqual({ id: "completo", label: "Completo", known: true, status: "ativo", trialEndsAt: null, limits: {} });
    expect(r.modules[0]).toMatchObject({ id: "boletos", setting: "billets_enabled", inPlan: true, on: true, source: "plano" });
    saved.set("billets_enabled", "false");
    r = await installModules();
    expect(r.modules[0]).toMatchObject({ inPlan: true, on: false, source: "salvo" });
  });
});
