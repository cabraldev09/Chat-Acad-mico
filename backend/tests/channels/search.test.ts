import { describe, expect, it } from "vitest";

import { foldText, matchesSearch, searchSql, searchWords } from "../../src/helpers/Search";

describe("busca do sistema: sem acento, sem maiúscula, palavras em qualquer ordem", () => {
  it("dobra acentos e maiúsculas", () => {
    expect(foldText("Mãe do VÍTOR")).toBe("mae do vitor");
    expect(searchWords("  Administração   EAD ")).toEqual(["administracao", "ead"]);
  });
  it("cada palavra precisa aparecer, em qualquer ordem", () => {
    expect(matchesSearch(["Mãe do Vitor"], "mae")).toBe(true);
    expect(matchesSearch(["Mãe do Vitor"], "vitor mae")).toBe(true);
    expect(matchesSearch(["Mãe do Vitor"], "vitor pai")).toBe(false);
    expect(matchesSearch(["João Silva", "Pedagogia"], "joao pedagogia")).toBe(true);
    expect(matchesSearch(["qualquer"], "   ")).toBe(true);
  });
  it("os curingas do LIKE digitados não viram curinga", () => {
    expect(searchWords("100%_certo")).toEqual(["100", "certo"]);
  });
  it("monta uma condição por palavra e procura os dígitos no telefone", () => {
    const sql = searchSql("mae 6999", ['"Contact"."name"'], ['"Contact"."number"'])!;
    expect(sql.split(" AND ").length).toBe(2);
    expect(sql).toContain("translate(");
    expect(sql).toContain("regexp_replace");
    expect(searchSql("", ['"Contact"."name"'])).toBe(null);
  });
});
