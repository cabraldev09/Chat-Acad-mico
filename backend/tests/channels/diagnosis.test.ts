import { describe, expect, it } from "vitest";
import { countSituations, situationOf } from "../../src/services/ReadingServices/Diagnosis";

describe("the situation of a reading in the Diagnosis of the portfolio", () => {
  it("not a lead and enrollments to confirm come from the action", () => {
    expect(situationOf({ action: "nao_lead" })).toBe("pessoal");
    expect(situationOf({ action: "confirmar", categoria: "qualificado" })).toBe("confirmar");
  });
  it("the others from the category the reading saved", () => {
    expect(situationOf({ action: "andamento", categoria: "qualificado" })).toBe("quente");
    expect(situationOf({ action: "recuperar", categoria: "follow_up" })).toBe("retomar");
    expect(situationOf({ action: "andamento", categoria: "esquecido" })).toBe("esquecido");
    expect(situationOf({ action: "recuperar", categoria: "perdido" })).toBe("perdido");
  });
  it("an old reading without category still has a place; nothing to show stays out", () => {
    expect(situationOf({ action: "recuperar", situation: "desistiu" })).toBe("perdido");
    expect(situationOf({ action: "andamento" })).toBe("retomar");
    expect(situationOf({ action: "nada" })).toBe(null);
    expect(situationOf(null)).toBe(null);
  });
  it("counts from the saved JSON text, ignoring what cannot be read", () => {
    const c = countSituations([JSON.stringify({ action: "nao_lead" }), JSON.stringify({ action: "andamento", categoria: "qualificado" }), "não é json", null]);
    expect(c).toEqual({ quente: 1, retomar: 0, esquecido: 0, perdido: 0, confirmar: 0, pessoal: 1 });
  });
});
