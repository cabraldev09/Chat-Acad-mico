import { describe, expect, it } from "vitest";

import { cleanHelpKeys } from "../../src/controllers/PreferencesController";

// Dicas de ajuda por tela (ESP-025, T01): só chaves curtas e conhecidas, sem repetição. Dados fictícios.
describe("dicas de ajuda dispensadas (preferências do usuário)", () => {
  it("guarda só chaves curtas no formato esperado, sem repetir", () => {
    expect(cleanHelpKeys(["tickets", "chatbot", "tickets", "ai-agents"])).toEqual(["tickets", "chatbot", "ai-agents"]);
  });
  it("joga fora o que não parece uma chave (maiúscula, espaço, símbolo, texto longo, não texto)", () => {
    expect(cleanHelpKeys(["Tickets", "com espaço", "<script>", "a".repeat(41), "", null, undefined, 5, {}, "ok_1"])).toEqual(["ok_1"]);
  });
  it("não é lista: nada", () => {
    for (const bad of [undefined, null, "tickets", 3, { a: 1 }]) expect(cleanHelpKeys(bad)).toEqual([]);
  });
  it("no máximo 40 chaves", () => {
    const many = Array.from({ length: 80 }, (_, i) => `k${i}`);
    expect(cleanHelpKeys(many).length).toBe(40);
  });
});
