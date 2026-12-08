import { describe, expect, it } from "vitest";

import { CARD_FIELDS, PRESET_QUEUES, QUEUE_KEYS, winColor, winText, winWhy } from "../pages/CRM/CardKit";

describe("onda 4: chance de matrícula no CRM", () => {
  it("o cartão do funil pode mostrar a chance, e há a fila pronta 'Chance alta'", () => {
    expect(CARD_FIELDS.some((f) => f.key === "chance")).toBe(true);
    expect(PRESET_QUEUES.find((q) => q.name === "Chance alta").filters).toEqual({ chance: "alta" });
    expect(QUEUE_KEYS).toContain("chance");
  });

  it("o porquê vem do servidor em frases, a favor e contra; um valor estragado não quebra a tela", () => {
    const lead = { winChance: 72, winReasons: JSON.stringify({ up: ["recebeu a grade", "abriu a proposta 3 vezes"], down: ["sem resposta há 4 dias"] }) };
    expect(winWhy(lead).up).toHaveLength(2);
    expect(winText(lead)).toBe("A favor: recebeu a grade, abriu a proposta 3 vezes. Contra: sem resposta há 4 dias");
    expect(winWhy({ winReasons: "{quebrado" })).toEqual({ up: [], down: [] });
    expect(winText({})).toBe("");
  });

  it("a cor acompanha a chance: alta verde, média âmbar, baixa cinza", () => {
    expect(winColor(80)).toBe("var(--c-won)");
    expect(winColor(40)).toBe("var(--c-warn)");
    expect(winColor(10)).toBe("var(--c-muted)");
  });
});
