import { describe, expect, it } from "vitest";
import { matchesSearch, searchFilterOptions } from "../utils/search";

describe("busca das telas", () => {
  it("sem acento, sem maiúscula, palavras em qualquer ordem", () => {
    expect(matchesSearch("Mãe do Vitor", "mae")).toBe(true);
    expect(matchesSearch("Mãe do Vitor", "VITOR mãe")).toBe(true);
    expect(matchesSearch("Mãe do Vitor", "vitor pai")).toBe(false);
    expect(matchesSearch(["Administração", "EAD"], "administracao ead")).toBe(true);
    expect(matchesSearch(null, "")).toBe(true);
  });
  it("filtra as opções de um Autocomplete", () => {
    const filter = searchFilterOptions((o) => o.name);
    expect(filter([{ name: "João Silva" }, { name: "Maria" }], { inputValue: "joao" })).toEqual([{ name: "João Silva" }]);
  });
});
