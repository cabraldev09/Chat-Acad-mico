import { describe, expect, it } from "vitest";

import { cleanCompanyInput, publicCompany, validCnpj } from "../../src/helpers/Company";

const code = (fn: () => unknown): string => { try { fn(); return "ok"; } catch (e: any) { return e.message; } };
const base = { name: "", legalName: "", cnpj: "", logo: "", color: "", colorAccent: "", footer: "", supportEmail: "", supportPhone: "", timezone: "America/Sao_Paulo" };

describe("empresa da instalação", () => {
  it("CNPJ: confere os dígitos verificadores, com ou sem máscara", () => {
    expect(validCnpj("11.222.333/0001-81")).toBe(true);
    expect(validCnpj("11222333000181")).toBe(true);
    expect(validCnpj("11.222.333/0001-80")).toBe(false);
    expect(validCnpj("00.000.000/0000-00")).toBe(false);
    expect(validCnpj("123")).toBe(false);
  });

  it("valida e limpa só os campos que vieram; os erros são códigos traduzidos", () => {
    expect(cleanCompanyInput({ name: "  Rede   Polo  " })).toEqual({ company_name: "Rede Polo" });
    expect(cleanCompanyInput({})).toEqual({});
    expect(code(() => cleanCompanyInput({ name: "R" }))).toBe("ERR_COMPANY_NAME");
    expect(code(() => cleanCompanyInput({ cnpj: "11.222.333/0001-80" }))).toBe("ERR_COMPANY_CNPJ");
    expect(cleanCompanyInput({ cnpj: "11222333000181" }).company_cnpj).toBe("11.222.333/0001-81");
    expect(cleanCompanyInput({ cnpj: "" }).company_cnpj).toBe("");
    expect(code(() => cleanCompanyInput({ color: "blue" }))).toBe("ERR_COMPANY_COLOR");
    expect(cleanCompanyInput({ color: "#ABCDEF", colorAccent: "" })).toEqual({ company_color: "#abcdef", company_color_accent: "" });
    expect(code(() => cleanCompanyInput({ supportEmail: "x@" }))).toBe("ERR_COMPANY_EMAIL");
    expect(cleanCompanyInput({ supportEmail: " Oi@Exemplo.COM " }).support_email).toBe("oi@exemplo.com");
    expect(code(() => cleanCompanyInput({ supportPhone: "999" }))).toBe("ERR_COMPANY_PHONE");
    // social networks: https and the domain of the network, nothing else
    expect(cleanCompanyInput({ socialInstagram: " https://www.instagram.com/ingressa " }).social_instagram).toBe("https://www.instagram.com/ingressa");
    expect(cleanCompanyInput({ socialFacebook: "https://fb.me/ingressa", socialLinkedin: "https://br.linkedin.com/company/ingressa" })).toEqual({ social_facebook: "https://fb.me/ingressa", social_linkedin: "https://br.linkedin.com/company/ingressa" });
    expect(cleanCompanyInput({ socialInstagram: "" }).social_instagram).toBe("");
    for (const bad of ["http://instagram.com/x", "https://evil.com/instagram.com", "https://instagram.com.evil.com/x", "javascript:alert(1)", "instagram.com/x", "https://user:pw@instagram.com/x"]) {
      expect(code(() => cleanCompanyInput({ socialInstagram: bad }))).toBe("ERR_COMPANY_SOCIAL");
    }
    expect(code(() => cleanCompanyInput({ socialLinkedin: "https://instagram.com/x" }))).toBe("ERR_COMPANY_SOCIAL");
    expect(cleanCompanyInput({ supportPhone: "+55 (11) 3333-4444" }).support_phone).toBe("551133334444");
    expect(code(() => cleanCompanyInput({ timezone: "Lua/Base" }))).toBe("ERR_INVALID_TIMEZONE");
    expect(cleanCompanyInput({ timezone: "America/Manaus" })).toEqual({ appTimezone: "America/Manaus" });
  });

  it("a parte pública diz se está configurada e de onde vem o logo, nunca o nome do arquivo", () => {
    expect(publicCompany(base)).toMatchObject({ configured: false, name: "", logo: "" });
    expect(publicCompany({ ...base, name: "Rede", logo: "builtin" })).toMatchObject({ configured: true, logo: "builtin" });
    const custom = publicCompany({ ...base, name: "Rede", logo: "company-logo-abc.png" });
    expect(custom.logo).toBe("custom");
    expect(JSON.stringify(custom)).not.toContain("company-logo-abc");
  });
});
