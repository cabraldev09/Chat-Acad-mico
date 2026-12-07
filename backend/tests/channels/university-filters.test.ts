import { describe, expect, it, vi } from "vitest";

vi.mock("../../src/database", () => ({ default: { query: vi.fn(), getDialect: () => "postgres" } }));
vi.mock("../../src/helpers/AppSettings", () => ({ getSetting: vi.fn(async (_k: string, fallback: string) => fallback), setSetting: vi.fn() }));

import { inInstitutionSql, institutionReplacements, withAnalyticsInstitution } from "../../src/services/AnalyticsServices/InstitutionScope";
import { spendInInstitution } from "../../src/services/MarketingServices/CostPerEnrollment";
import { portalBrandOf, singleInstitutionOf } from "../../src/helpers/PortalBrand";

describe("filtro Universidade no custo por matrícula", () => {
  it("sem universidade escolhida, todo gasto conta", () => {
    expect(spendInInstitution(null, null)).toBe(true);
    expect(spendInInstitution(3, null)).toBe(true);
  });

  it("com uma universidade, só o gasto dela; o gasto sem universidade conta para a do histórico", () => {
    const legacy = { id: 1, isDefault: true, isLegacy: true };
    const other = { id: 2, isDefault: false, isLegacy: false };
    expect(spendInInstitution(2, other)).toBe(true);
    expect(spendInInstitution(1, other)).toBe(false);
    expect(spendInInstitution(null, other)).toBe(false);
    expect(spendInInstitution(null, legacy)).toBe(true);
    expect(spendInInstitution(2, legacy)).toBe(false);
  });

  it("as consultas leem a universidade da tela pelos mesmos marcadores das Estatísticas", async () => {
    expect(inInstitutionSql("l")).toContain("l.institutionId = :inst_id");
    expect(institutionReplacements()).toEqual({ inst_id: null, inst_default: false, inst_legacy: false });
    const inside = await withAnalyticsInstitution({ id: 4, isDefault: false, isLegacy: false }, async () => institutionReplacements());
    expect(inside).toEqual({ inst_id: 4, inst_default: false, inst_legacy: false });
  });
});

describe("logo da universidade nos portais", () => {
  const inst = (over: Record<string, unknown> = {}) => ({ id: 2, name: "Universidade Dois", shortName: "UD", isDefault: false, active: true, logoFile: "ud.png", ...over }) as any;
  const logo = (file?: string | null) => (file ? `data:image/png;base64,${file}` : null);

  it("aluno ou afiliado de outra universidade com logo: o nome curto e o logo dela", () => {
    expect(portalBrandOf(inst(), logo)).toEqual({ name: "UD", logo: "data:image/png;base64,ud.png" });
  });

  it("sem logo, universidade padrão, desativada ou nenhuma: a marca da empresa (nada)", () => {
    expect(portalBrandOf(inst({ logoFile: null }), logo)).toBeNull();
    expect(portalBrandOf(inst({ isDefault: true }), logo)).toBeNull();
    expect(portalBrandOf(inst({ active: false }), logo)).toBeNull();
    expect(portalBrandOf(null, logo)).toBeNull();
    // the file was removed from the server
    expect(portalBrandOf(inst(), () => null)).toBeNull();
  });

  it("o polo do afiliado só decide a universidade quando atende uma só", () => {
    expect(singleInstitutionOf([5])).toBe(5);
    expect(singleInstitutionOf([5, 5])).toBe(5);
    expect(singleInstitutionOf([5, 6])).toBeNull();
    expect(singleInstitutionOf([])).toBeNull();
  });
});
