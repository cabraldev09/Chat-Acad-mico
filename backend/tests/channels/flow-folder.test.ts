import { describe, expect, it } from "vitest";

import { cleanFolder } from "../../src/helpers/FlowFolder";

// Automações (A5): o grupo de cada fluxo na lista. Dados fictícios.
describe("grupo do fluxo", () => {
  it("texto simples de até 40 letras, sem espaços sobrando; vazio = sem grupo", () => {
    expect(cleanFolder("  Captação   de  leads ")).toBe("Captação de leads");
    expect(cleanFolder("x".repeat(60))).toBe("x".repeat(40));
    expect(cleanFolder("Pós-venda\n\tAlunos")).toBe("Pós-venda Alunos");
    for (const empty of ["", "   ", null, undefined]) expect(cleanFolder(empty)).toBe(null);
    expect(cleanFolder(123)).toBe("123");
  });
});
