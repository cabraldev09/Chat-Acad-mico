import { describe, expect, it } from "vitest";

import { UI_FLAG_KEYS, isUiFlagKey, uiFlagsFrom, validUiFlagValue } from "../../src/helpers/UiFlags";
import { CREATABLE } from "../../src/services/SettingServices/UpdateSettingService";

// Chaves das telas novas (ESP-025): dados fictícios.
describe("chaves das telas novas (ui_v2)", () => {
  it("são onze e podem ser criadas na primeira gravação", () => {
    expect([...UI_FLAG_KEYS]).toEqual(["ui_v2", "ui_v2_menu", "ui_v2_boasvindas", "ui_v2_caixa", "ui_v2_conexoes", "ui_v2_automacoes", "ui_v2_config", "ui_v2_boletos", "ui_v2_dashboard", "ui_v2_agentes", "ui_v2_revenda", "ui_v2_stats"]);
    for (const k of UI_FLAG_KEYS) { expect(isUiFlagKey(k)).toBe(true); expect(CREATABLE).toContain(k); }
    expect(isUiFlagKey("ui_v2_inexistente")).toBe(false);
    expect(isUiFlagKey("company_name")).toBe(false);
  });

  it("só o texto exato true ou false vale", () => {
    expect(validUiFlagValue("true")).toBe(true);
    expect(validUiFlagValue("false")).toBe(true);
    for (const bad of [true, false, 1, 0, "1", "0", "TRUE", "True", "sim", "", " true", null, undefined, {}, []]) expect(validUiFlagValue(bad)).toBe(false);
  });

  it("sem linha, ou com valor estranho, a chave está desligada (menos automações e agentes, ligadas por padrão); devolve só os booleanos", () => {
    expect(uiFlagsFrom([])).toEqual({ all: false, menu: false, boasvindas: false, caixa: false, conexoes: false, automacoes: true, config: true, boletos: false, dashboard: false, agentes: true, revenda: false, stats: true });
    expect(uiFlagsFrom([{ key: "ui_v2_menu", value: "true" }, { key: "ui_v2_caixa", value: "false" }, { key: "ui_v2_conexoes", value: "true" }])).toEqual({ all: false, menu: true, boasvindas: false, caixa: false, conexoes: true, automacoes: true, config: true, boletos: false, dashboard: false, agentes: true, revenda: false, stats: true });
    expect(uiFlagsFrom([{ key: "ui_v2_caixa", value: "talvez" }]).caixa).toBe(false);
    expect(uiFlagsFrom([{ key: "ui_v2", value: "true" }, { key: "company_name", value: "Nome" }, { key: "mail_pass", value: "segredo" }])).toEqual({ all: true, menu: false, boasvindas: false, caixa: false, conexoes: false, automacoes: true, config: true, boletos: false, dashboard: false, agentes: true, revenda: false, stats: true });
    expect(Object.keys(uiFlagsFrom([{ key: "mail_pass", value: "segredo" }]))).toEqual(["all", "menu", "boasvindas", "caixa", "conexoes", "automacoes", "config", "boletos", "dashboard", "agentes", "revenda", "stats"]);
    expect(uiFlagsFrom([{ key: "ui_v2_automacoes", value: "true" }]).automacoes).toBe(true);
    expect(uiFlagsFrom([{ key: "ui_v2_dashboard", value: "true" }])).toEqual({ all: false, menu: false, boasvindas: false, caixa: false, conexoes: false, automacoes: true, config: true, boletos: false, dashboard: true, agentes: true, revenda: false, stats: true });
    expect(uiFlagsFrom([{ key: "ui_v2", value: null }]).all).toBe(false);
  });

  it("automações: a lista nova é o padrão; só \"false\" desliga", () => {
    expect(uiFlagsFrom([]).automacoes).toBe(true);
    expect(uiFlagsFrom([{ key: "ui_v2_automacoes", value: "false" }]).automacoes).toBe(false);
    expect(uiFlagsFrom([{ key: "ui_v2_automacoes", value: "true" }]).automacoes).toBe(true);
    expect(uiFlagsFrom([{ key: "ui_v2_automacoes", value: null }]).automacoes).toBe(true);
    // as outras chaves continuam desligadas por padrão
    expect(uiFlagsFrom([]).caixa).toBe(false);
  });

  it("a tela nova dos agentes vem ligada: só o texto false a desliga", () => {
    expect(uiFlagsFrom([]).agentes).toBe(true);
    expect(uiFlagsFrom([{ key: "ui_v2_agentes", value: "false" }]).agentes).toBe(false);
    expect(uiFlagsFrom([{ key: "ui_v2_agentes", value: "true" }]).agentes).toBe(true);
    expect(uiFlagsFrom([{ key: "ui_v2_agentes", value: "talvez" }]).agentes).toBe(true);
  });
});
