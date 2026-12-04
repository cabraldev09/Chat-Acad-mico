import { afterEach, describe, expect, it } from "vitest";

import { brandFooter, brandName, inBrand, ofBrand, useCompanyForTests } from "../../src/helpers/Company";
import { institutionName, setInstitution } from "../../src/helpers/Institution";
import { MAIL_CATALOG } from "../../src/services/MailServices/Templates";
import { holidaysOfYear } from "../../src/helpers/WorkCalendar";

const MENTION = /cruzeiro|sested|porto[ _]velho|rond[oô]nia|vilhena/i;
const CURRENT = { name: "Cruzeiro do Sul Virtual", footer: "Educação a distância", logo: "builtin", article: "o" };

// every test leaves the company of the current operation, as the setup of the suite gave it
afterEach(() => { useCompanyForTests(CURRENT, true); setInstitution("Cruzeiro do Sul Virtual"); });

describe("textos da empresa: instalação atual igual, instalação nova sem a marca de outro cliente", () => {
  it("instalação atual: os textos de sempre", () => {
    expect(brandName()).toBe("Cruzeiro do Sul Virtual");
    expect(brandFooter()).toBe("Cruzeiro do Sul Virtual · Educação a distância");
    expect(ofBrand()).toBe("do Cruzeiro do Sul Virtual");
    expect(institutionName()).toBe("Cruzeiro do Sul Virtual");
    const welcome = MAIL_CATALOG.find(m => m.key === "staff-welcome")!.build();
    expect(welcome.text).toContain("o sistema de atendimento e acompanhamento do Cruzeiro do Sul Virtual.");
    expect(welcome.html).toContain("Cruzeiro do Sul Virtual · Educação a distância · ©");
  });

  it("instalação nova, ainda sem nome: nada da operação atual em nenhum e-mail; o nome do produto e frases neutras", () => {
    useCompanyForTests({}, false);
    setInstitution("");
    expect(brandName()).toBe("Ingressa");
    expect(institutionName()).toBe("nossa instituição");
    for (const m of MAIL_CATALOG) {
      const mail = m.build();
      expect(`${mail.subject} ${mail.html} ${mail.text}`, m.key).not.toMatch(MENTION);
    }
  });

  it("instalação nova com a empresa: o nome, o artigo, o rodapé e a cor dela", () => {
    useCompanyForTests({ name: "Rede Polo Norte", footer: "Cursos a distância", color: "#123abc", article: "a" }, false);
    setInstitution("");
    expect(ofBrand()).toBe("da Rede Polo Norte");
    expect(inBrand()).toBe("na Rede Polo Norte");
    expect(institutionName()).toBe("Rede Polo Norte");
    const welcome = MAIL_CATALOG.find(m => m.key === "staff-welcome")!.build();
    expect(welcome.text).toContain("acompanhamento da Rede Polo Norte.");
    expect(welcome.html).toContain("Rede Polo Norte · Cursos a distância · ©");
    expect(welcome.html).toContain("background:#123abc");
    useCompanyForTests({ name: "Grupo X" }, false);
    expect(ofBrand()).toBe("de Grupo X");
  });

  it("o produto se chama Ingressa em todo e-mail (o nome antigo não aparece em nenhum), com a gramática do feminino", () => {
    for (const company of [CURRENT, {}]) {
      useCompanyForTests(company, false);
      for (const m of MAIL_CATALOG) {
        const mail = m.build();
        expect(`${mail.subject} ${mail.html} ${mail.text}`, m.key).not.toMatch(/Chat Acad/i);
      }
    }
    useCompanyForTests(CURRENT, true);
    const reset = MAIL_CATALOG.find(m => m.key === "password-reset")!.build();
    expect(reset.subject).toBe("Redefinir a sua senha da Ingressa");
    expect(reset.text).toContain("sua conta na Ingressa");
    const welcome = MAIL_CATALOG.find(m => m.key === "staff-welcome")!.build();
    expect(welcome.subject).toBe("Boas-vindas à Ingressa");
    expect(welcome.text).toContain("Uma conta foi criada para você na Ingressa, o sistema de atendimento e acompanhamento do Cruzeiro do Sul Virtual.");
  });

  it("feriados de Rondônia só no fuso de Rondônia", () => {
    const names = (tz: string) => holidaysOfYear(2027, tz).map(h => h.name).join("|");
    expect(names("America/Porto_Velho")).toMatch(/Rondônia/);
    expect(names("America/Sao_Paulo")).not.toMatch(/Rondônia/);
    expect(holidaysOfYear(2027, "America/Sao_Paulo").some(h => h.name === "Natal")).toBe(true);
  });
});
