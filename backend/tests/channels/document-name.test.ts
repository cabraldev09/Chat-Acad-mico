import { describe, expect, it } from "vitest";

import { documentName } from "../../src/helpers/DocumentName";

describe("nome do documento enviado", () => {
  it("mantém o nome original, com acento e sublinhado", () => {
    expect(documentName("Pós_Graduação_Black.xlsx")).toBe("Pós_Graduação_Black.xlsx");
  });
  it("tira pastas e caracteres de controle", () => {
    expect(documentName("C:\\Users\\ana\\planilha.xlsx")).toBe("planilha.xlsx");
    expect(documentName("../../etc/passwd")).toBe("passwd");
    expect(documentName("nome\u0000ruim.pdf")).toBe("nomeruim.pdf");
  });
  it("corta nomes longos guardando a extensão", () => {
    const name = documentName(`${"a".repeat(200)}.xlsx`)!;
    expect(name.length).toBe(120);
    expect(name.endsWith(".xlsx")).toBe(true);
  });
  it("sem nome, nada", () => {
    expect(documentName("")).toBe(null);
    expect(documentName("..")).toBe(null);
  });
});
