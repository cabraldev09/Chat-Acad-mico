import { describe, expect, it } from "vitest";

import { aucOf, scoreOf, train, MIN_CLOSED, type WinRow } from "../../src/services/CrmServices/WinModel";

// a lead with the signs of a buyer (fast answer, grade, proposal seen several times, talking) or of a cold lead
const lead = (id: number, y: number | null, warm: boolean, noise = 0): WinRow => ({
  id,
  y,
  source: id % 3 === 0 ? "Instagram" : "Site",
  hasCourse: warm || noise % 2 === 0,
  timeline: warm ? "Decide esta semana" : null,
  firstMinutes: warm ? 5 + noise : 240 + noise * 10,
  grades: warm ? 1 : 0,
  proposals: warm ? 1 : noise % 3 === 0 ? 1 : 0,
  viewed: warm ? 1 : 0,
  views: warm ? 2 + (noise % 3) : 0,
  inbound: warm ? 8 + noise : noise % 2,
  human: warm ? 5 : 1,
  idleDays: warm ? 1 : 9 + noise,
  temperature: warm ? "hot" : "cold"
});

const history = (n: number): WinRow[] =>
  Array.from({ length: n }, (_, i) => {
    // mostly separable, with some noise so the model is not trivial
    const warm = i % 2 === 0;
    const y = (warm && i % 10 !== 0) || (!warm && i % 9 === 0) ? 1 : 0;
    return lead(i + 1, y, warm, i % 5);
  });

describe("chance de matrícula (regressão logística, sem IA)", () => {
  it("com menos leads encerrados que o mínimo, não mostra número", () => {
    const m = train(history(MIN_CLOSED - 1));
    expect(m.insufficient).toBe(true);
    expect(scoreOf(m, lead(9999, null, true))).toBeNull();
  });

  it("aprende a ordem: o lead com sinais de compra tem chance maior que o frio", () => {
    const m = train(history(400));
    expect(m.insufficient).toBe(false);
    expect(m.auc).toBeGreaterThan(0.8);
    const warm = scoreOf(m, lead(9001, null, true))!;
    const cold = scoreOf(m, lead(9002, null, false))!;
    expect(warm.chance).toBeGreaterThan(cold.chance);
    expect(warm.chance).toBeGreaterThanOrEqual(1);
    expect(warm.chance).toBeLessThanOrEqual(99);
  });

  it("explica o número com frases curtas, a favor e contra", () => {
    const m = train(history(400));
    const warm = scoreOf(m, lead(9003, null, true))!;
    expect(warm.up.length).toBeGreaterThan(0);
    warm.up.forEach(t => expect(t).toMatch(/^[a-zà-ú"]/));
    const cold = scoreOf(m, lead(9004, null, false))!;
    expect(cold.down.length).toBeGreaterThan(0);
    expect(cold.down.join(" ")).toMatch(/sem|ainda/);
  });

  it("precisa de matrículas e de perdas: só um lado não treina", () => {
    const allWon = history(300).map(r => ({ ...r, y: 1 }));
    expect(train(allWon).insufficient).toBe(true);
  });

  it("AUC: ordem perfeita é 1, ordem invertida é 0, um lado só não tem número", () => {
    expect(aucOf([0.1, 0.2, 0.8, 0.9], [0, 0, 1, 1])).toBe(1);
    expect(aucOf([0.9, 0.8, 0.2, 0.1], [0, 0, 1, 1])).toBe(0);
    expect(aucOf([0.1, 0.2], [1, 1])).toBeNull();
  });
});
