import { describe, expect, it, beforeAll } from "vitest";
import { useCompanyForTests } from "../../src/helpers/Company";
import { mailLogoType, rebrandHtml, rebrandText } from "../../src/services/MailServices/Brand";
import { testMail } from "../../src/services/MailServices/Templates";

describe("the e-mail of a person of another university of the group", () => {
  beforeAll(() => useCompanyForTests({ name: "Grupo Educa", color: "#0B4279", footer: "Educação a distância" }));
  const from = { name: "Grupo Educa", color: "#0B4279", footer: "Grupo Educa · Educação a distância" };
  const to = { name: "Universidade Norte", color: "#7A1F2B", footer: "Universidade Norte · Campus digital" };

  it("goes out with the color, the name of the logo and the footer of the university, on the same layout", () => {
    const mail = testMail();
    expect(mail.html).toContain("#0B4279");
    const html = rebrandHtml(mail.html, from, to);
    expect(html).not.toMatch(/#0B4279/i);
    expect(html).toContain("#7A1F2B");
    expect(html).toContain('alt="Universidade Norte"');
    expect(html).toContain("Universidade Norte · Campus digital · ©");
    expect(html).not.toContain("Grupo Educa · Educação a distância · ©");
    // the message itself does not change
    expect(html.replace(/#7A1F2B/g, "#0B4279").replace('alt="Universidade Norte"', 'alt="Grupo Educa"').replace("Universidade Norte · Campus digital", "Grupo Educa · Educação a distância")).toBe(mail.html);
  });

  it("a piece the university does not have keeps the company's", () => {
    const html = rebrandHtml('<td style="background:#0B4279"><img alt="Grupo Educa"></td>', from, { name: "Universidade Norte", color: "vermelho" });
    expect(html).toContain("#0B4279");
    expect(html).toContain('alt="Universidade Norte"');
  });

  it("the text version changes only the footer", () => {
    expect(rebrandText("Olá\n\nGrupo Educa · Educação a distância", from, to)).toBe("Olá\n\nUniversidade Norte · Campus digital");
  });

  it("only a png or jpg logo goes in the header", () => {
    expect(mailLogoType("logo.png")).toBe("image/png");
    expect(mailLogoType("logo.JPG")).toBe("image/jpeg");
    expect(mailLogoType("logo.svg")).toBe(null);
    expect(mailLogoType(null)).toBe(null);
  });
});
