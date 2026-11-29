import { describe, expect, it } from "vitest";

import { DEFAULT_DISCLAIMER, studentDisclaimer } from "../../src/services/ProposalServices/Texts";

describe("aviso da projeção para o aluno", () => {
  it("preenche os percentuais do modelo", () => {
    expect(studentDisclaimer(DEFAULT_DISCLAIMER, 5, 11)).toContain("entre 5% e 11%");
    expect(studentDisclaimer("Reajuste de {{reajuste_min}}% a {{ reajuste_max }}%.", 4.5, 9)).toBe("Reajuste de 4,5% a 9%.");
  });
  it("o texto antigo, escrito ao consultor, vira o texto para o aluno", () => {
    const old = "Apresente ao aluno uma faixa de planejamento: 5% é o cenário anual mínimo e 11% é o teto. A projeção é uma estimativa de planejamento, não uma promessa de mensalidade futura.";
    const shown = studentDisclaimer(old, 6, 10);
    expect(shown).not.toMatch(/Apresente ao aluno/);
    expect(shown).toContain("entre 6% e 10%");
  });
  it("um texto editado fica como está; vazio continua vazio", () => {
    expect(studentDisclaimer("Valores sujeitos a reajuste anual.", 5, 11)).toBe("Valores sujeitos a reajuste anual.");
    expect(studentDisclaimer("", 5, 11)).toBe("");
  });
});
