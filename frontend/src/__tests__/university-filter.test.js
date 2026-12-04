import { describe, expect, it } from "vitest";

import { universityFilters } from "../hooks/useUniversities";

const unis = [
  { id: 1, name: "Cruzeiro do Sul Virtual", shortName: "Cruzeiro" },
  { id: 2, name: "SESTED Educação" },
];

describe("filtro Universidade nas listas", () => {
  it("com uma universidade só (ou nenhuma) não aparece filtro", () => {
    expect(universityFilters([])).toEqual([]);
    expect(universityFilters([unis[0]])).toEqual([]);
  });

  it("com duas ou mais, lista o nome curto e, sem ele, o nome", () => {
    const [f] = universityFilters(unis);
    expect(f.key).toBe("institutionId");
    expect(f.label).toBe("Universidade");
    expect(f.options).toEqual([{ value: 1, label: "Cruzeiro" }, { value: 2, label: "SESTED Educação" }]);
  });

  it("deixa passar só a linha da universidade escolhida (o valor do menu pode vir como texto)", () => {
    const [f] = universityFilters(unis);
    expect(f.match({ institutionId: 2 }, 2)).toBe(true);
    expect(f.match({ institutionId: 2 }, "2")).toBe(true);
    expect(f.match({ institutionId: 1 }, 2)).toBe(false);
    expect(f.match({ institutionId: null }, 2)).toBe(false);
    expect(f.match({}, 1)).toBe(false);
  });
});
