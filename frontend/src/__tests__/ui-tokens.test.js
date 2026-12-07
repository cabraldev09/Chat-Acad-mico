import React from "react";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render, screen, act } from "@testing-library/react";

import { CompanyContext } from "../context/Company/CompanyContext";
import { AuthContext } from "../context/Auth/AuthContext";
import useUiV2, { PREVIEW_KEY, previewSays, resolveUiV2, setUiV2Preview } from "../hooks/useUiV2";

afterEach(() => { cleanup(); window.localStorage.removeItem(PREVIEW_KEY); });

// ---- contraste AA dos tokens, nos dois temas (ESP-025, critério 7) ----------------------------------------------------------------
const css = fs.readFileSync(path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../styles/ui.css"), "utf8");
const blocks = (selectorRe) => [...css.matchAll(new RegExp(`${selectorRe}\\s*\\{([^}]*)\\}`, "g"))].map((m) => m[1]).join("\n");
const vars = (text) => Object.fromEntries([...text.matchAll(/(--[\w-]+)\s*:\s*([^;]+);/g)].map((m) => [m[1], m[2].trim()]));
const light = vars(blocks(":root"));
const dark = { ...light, ...vars(blocks(':root\\[data-theme="dark"\\]')) };

const rgb = (hex) => { const h = hex.replace("#", ""); return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16)); };
const mix = (a, b, pa) => a.map((v, i) => Math.round(v * pa + b[i] * (1 - pa)));
const lum = (c) => { const [r, g, b] = c.map((v) => { const s = v / 255; return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };

describe("tokens da base visual v2", () => {
  it("a escala tem 5 tamanhos e a grade é de 8 px", () => {
    expect(["--fs-xs", "--fs-sm", "--fs-md", "--fs-lg", "--fs-xl"].map((k) => light[k])).toEqual(["12px", "14px", "16px", "20px", "28px"]);
    expect([light["--fw-regular"], light["--fw-strong"]]).toEqual(["400", "600"]);
    expect([light["--sp-2"], light["--sp-3"], light["--sp-4"], light["--sp-5"]]).toEqual(["8px", "16px", "24px", "32px"]);
    expect(light["--touch-min"]).toBe("44px");
    expect(light["--ctl-h"]).toBe("40px");
  });

  const TONES = { won: "--c-won", warn: "--c-warn", lost: "--c-lost", info: "--c-leads" };
  for (const [theme, v] of [["claro", light], ["escuro", dark]]) {
    it(`a tinta de cada tom passa de 4,5:1 sobre a superfície e sobre o fundo suave do tom (tema ${theme})`, () => {
      const surface = rgb(v["--surface"]);
      const tint = Number(v["--tint"].replace("%", "")) / 100;
      for (const [tone, colorVar] of Object.entries(TONES)) {
        const ink = rgb(v[`--ink-${tone}`]);
        const soft = mix(rgb(v[colorVar]), surface, tint);
        expect(ratio(ink, surface), `${tone} sobre a superfície`).toBeGreaterThanOrEqual(4.5);
        expect(ratio(ink, soft), `${tone} sobre o fundo suave`).toBeGreaterThanOrEqual(4.5);
      }
      const muted = rgb(v["--ink-muted"]);
      expect(ratio(muted, surface)).toBeGreaterThanOrEqual(4.5);
      // o chip "muted" usa o --track (translúcido) sobre a superfície
      expect(ratio(muted, mix([15, 23, 42], surface, 0.06))).toBeGreaterThanOrEqual(4.5);
    });
    it(`o texto comum e o secundário passam de 4,5:1 (tema ${theme})`, () => {
      expect(ratio(rgb(v["--text-1"]), rgb(v["--surface"]))).toBeGreaterThanOrEqual(4.5);
      expect(ratio(rgb(v["--text-2"]), rgb(v["--surface"]))).toBeGreaterThanOrEqual(4.5);
    });
  }
});

// ---- a chave ui_v2_<tela> ----------------------------------------------------------------------------------------------------------
describe("chave das telas novas (ui_v2)", () => {
  it("desligada por padrão: sem campo, campo vazio ou tela desconhecida, nada liga", () => {
    expect(resolveUiV2({ flags: undefined, screen: "menu" })).toBe(false);
    expect(resolveUiV2({ flags: null, screen: "menu" })).toBe(false);
    expect(resolveUiV2({ flags: {}, screen: "caixa" })).toBe(false);
    expect(resolveUiV2({ flags: { all: true }, screen: "inexistente" })).toBe(false);
    // só `true` de verdade liga (texto "true" ou 1 não liga)
    expect(resolveUiV2({ flags: { menu: "true", caixa: 1 }, screen: "menu" })).toBe(false);
  });
  it("liga a tela da chave ou todas pela chave geral", () => {
    expect(resolveUiV2({ flags: { menu: true }, screen: "menu" })).toBe(true);
    expect(resolveUiV2({ flags: { menu: true }, screen: "caixa" })).toBe(false);
    expect(resolveUiV2({ flags: { all: true }, screen: "caixa" })).toBe(true);
  });
  it("a pré-visualização vale só para o administrador e vence a chave da empresa", () => {
    expect(previewSays("menu, caixa", "caixa")).toBe(true);
    // uma lista só acrescenta: o que não está nela segue a empresa
    expect(previewSays("menu", "caixa")).toBeNull();
    expect(previewSays("all", "caixa")).toBe(true);
    expect(previewSays("off", "caixa")).toBe(false);
    expect(previewSays("", "caixa")).toBeNull();
    expect(resolveUiV2({ flags: {}, screen: "menu", admin: true, preview: "menu" })).toBe(true);
    expect(resolveUiV2({ flags: { menu: true }, screen: "menu", admin: true, preview: "off" })).toBe(false);
    // quem não é administrador ignora a pré-visualização
    expect(resolveUiV2({ flags: {}, screen: "menu", admin: false, preview: "all" })).toBe(false);
    expect(resolveUiV2({ flags: { menu: true }, screen: "menu", admin: false, preview: "off" })).toBe(true);
  });

  const Probe = ({ screen }) => <span data-testid="on">{String(useUiV2(screen))}</span>;
  const mount = (uiV2, profile) => render(
    <AuthContext.Provider value={{ user: { id: 1, profile } }}>
      <CompanyContext.Provider value={{ company: { uiV2 }, loaded: true, reload: () => Promise.resolve() }}><Probe screen="menu" /></CompanyContext.Provider>
    </AuthContext.Provider>
  );
  it("o gancho lê a chave da empresa e acompanha a pré-visualização do administrador sem recarregar", () => {
    mount({ menu: false }, "admin");
    expect(screen.getByTestId("on").textContent).toBe("false");
    act(() => setUiV2Preview("menu"));
    expect(screen.getByTestId("on").textContent).toBe("true");
    act(() => setUiV2Preview(""));
    expect(screen.getByTestId("on").textContent).toBe("false");
  });
  it("o gancho para um consultor ignora a pré-visualização e segue a empresa", () => {
    window.localStorage.setItem(PREVIEW_KEY, "all");
    mount({ menu: true }, "consultor");
    expect(screen.getByTestId("on").textContent).toBe("true");
    cleanup();
    mount({ menu: false }, "consultor");
    expect(screen.getByTestId("on").textContent).toBe("false");
  });
});
