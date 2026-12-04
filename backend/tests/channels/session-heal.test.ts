import { describe, expect, it } from "vitest";
import { needsHeal } from "../../src/helpers/SessionHeal";

const base = { state: "CONNECTED", ready: true, injected: true, starting: false };

describe("reparo da página do número QR", () => {
  it("conectada, pronta e com as ferramentas: nada a fazer", () => {
    expect(needsHeal(base)).toBe(false);
  });
  it("conectada sem o ready (caso antigo): repara", () => {
    expect(needsHeal({ ...base, ready: false, injected: null })).toBe(true);
  });
  it("pronta, mas a página recarregou e perdeu as ferramentas: repara (caso do envio da grade que não saiu)", () => {
    expect(needsHeal({ ...base, injected: false })).toBe(true);
  });
  it("não sabe se tem as ferramentas (consulta falhou) e já estava pronta: não mexe", () => {
    expect(needsHeal({ ...base, injected: null })).toBe(false);
  });
  it("ainda iniciando ou tentando de novo: não mexe", () => {
    expect(needsHeal({ ...base, injected: false, starting: true })).toBe(false);
  });
  it("página fora de CONNECTED: não mexe", () => {
    expect(needsHeal({ ...base, state: "OPENING", injected: false })).toBe(false);
  });
});

import { isMissingHelpers } from "../../src/helpers/SessionHeal";

describe("erro de envio com a página sem as ferramentas", () => {
  it("o erro do registro (getChat indefinido) quer dizer que nada saiu", () => {
    expect(isMissingHelpers(new TypeError("Cannot read properties of undefined (reading 'getChat')"))).toBe(true);
    expect(isMissingHelpers("Evaluation failed: TypeError: Cannot read properties of undefined (reading 'sendMessage')")).toBe(true);
    expect(isMissingHelpers(new Error("Cannot read properties of undefined (reading 'getChats')"))).toBe(true);
  });
  it("outros erros continuam como antes", () => {
    expect(isMissingHelpers(new Error("Protocol error: Target closed"))).toBe(false);
    expect(isMissingHelpers(new Error("Cannot read properties of undefined (reading 'id')"))).toBe(false);
    expect(isMissingHelpers(null)).toBe(false);
  });
});
