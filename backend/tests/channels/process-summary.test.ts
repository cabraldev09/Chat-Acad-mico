import { describe, expect, it } from "vitest";

import { summarizeProcess } from "../../src/services/AnalyticsServices/ProcessSummary";

// "o que o consultor não fez do processo de vendas", from the facts of each conversation (no AI): a required step not done while a later step
// of the process was done (the rule of Estatísticas, SalesInsights.skippedSteps), counted over the conversations of the period
const steps = [
  { key: "course", label: "Curso de interesse" },
  { key: "grade", label: "Grade do curso" },
  { key: "bolsa", label: "Dados para a bolsa" },
  { key: "proposal", label: "Proposta" },
  { key: "afiliado", label: "Programa de afiliados", optional: true },
  { key: "enroll", label: "Matrícula" }
];

describe("o processo de vendas nas conversas de um consultor", () => {
  it("conta, por etapa obrigatória, em quantas conversas ela faltou antes de uma etapa seguinte", () => {
    const s = summarizeProcess([
      { doneKeys: ["course", "proposal"] },
      { doneKeys: ["course", "grade", "bolsa", "proposal"] },
      { doneKeys: JSON.stringify(["course", "bolsa"]) },
      { doneKeys: ["course"] }
    ], steps);
    expect(s.conversations).toBe(4);
    const by = Object.fromEntries(s.steps.map(x => [x.key, x]));
    expect(by.grade).toMatchObject({ label: "Grade do curso", skipped: 2, done: 1 });
    expect(by.bolsa).toMatchObject({ skipped: 1, done: 2 });
    expect(by.course).toMatchObject({ skipped: 0, done: 4 });
    // the last step done is never "skipped", nor what comes after it
    expect(by.proposal.skipped).toBe(0);
    expect(by.enroll.skipped).toBe(0);
    // an optional step is never counted as skipped
    expect(s.steps.some(x => x.key === "afiliado")).toBe(false);
  });
  it("ordena pela etapa mais pulada e diz a parte das conversas", () => {
    const s = summarizeProcess([{ doneKeys: ["proposal"] }, { doneKeys: ["proposal"] }, { doneKeys: ["course", "grade", "proposal"] }], steps);
    expect(s.steps[0].skipped).toBeGreaterThanOrEqual(s.steps[1].skipped);
    expect(s.steps.find(x => x.key === "course")!.share).toBe(66.7);
  });
  it("sem conversas: nada a mostrar", () => {
    expect(summarizeProcess([], steps)).toEqual({ conversations: 0, steps: [] });
  });
});
