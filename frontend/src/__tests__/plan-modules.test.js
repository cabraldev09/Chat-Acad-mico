import { describe, expect, it } from "vitest";
import { moduleOfScreen, screenInPlan } from "../utils/planModules";

describe("menu conforme o plano", () => {
  it("sem lista de módulos, tudo aparece", () => {
    expect(screenInPlan({ modules: null }, "/boletos")).toBe(true);
    expect(screenInPlan({}, "/campaigns")).toBe(true);
  });
  it("com lista, só as telas dos módulos contratados; o núcleo sempre", () => {
    const company = { modules: ["campanhas"] };
    expect(screenInPlan(company, "/campaigns")).toBe(true);
    expect(screenInPlan(company, "/boletos")).toBe(false);
    expect(screenInPlan(company, "/alunos")).toBe(false);
    expect(screenInPlan(company, "/tickets")).toBe(true);
    expect(screenInPlan(company, "/crm")).toBe(true);
    expect(moduleOfScreen("/crm/retencao")).toBe("tutoria");
    expect(moduleOfScreen("/crm/painel")).toBeNull();
  });
});
