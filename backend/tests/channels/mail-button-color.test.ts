import { afterEach, describe, expect, it } from "vitest";

import { useCompanyForTests } from "../../src/helpers/Company";
import { resetPasswordMail, staffInviteMail } from "../../src/services/MailServices/Templates";

// The button and the link of the e-mails (invite, new password) take the color of the company. A defect left the text of the function in the
// style ("background:() => ..."): the button had no color and its white text was invisible.
const colorsOf = (html: string): string[] => [...html.matchAll(/(?:background|color):\s*([^;"]+)/g)].map(m => m[1].trim());

describe("cor do botão e do link nos e-mails", () => {
  afterEach(() => useCompanyForTests({}));

  it("convite: o botão e o link têm a cor padrão (#0B4279), nunca o texto da função", () => {
    useCompanyForTests({});
    const { html } = staffInviteMail("Pessoa Exemplo", "consultor", "https://crm.exemplo/convite/abc", 7);
    expect(html).not.toMatch(/=>|companyNow/);
    expect(html).toMatch(/<td style="border-radius:10px;background:#0B4279">/);
    expect(html).toMatch(/<a href="https:\/\/crm\.exemplo\/convite\/abc" style="color:#0B4279">/);
    for (const c of colorsOf(html)) expect(c).toMatch(/^(#[0-9A-Fa-f]{3,8}|transparent)$/);
  });

  it("nova senha: com a cor da empresa", () => {
    useCompanyForTests({ color: "#123456" });
    const { html } = resetPasswordMail("Pessoa Exemplo", "https://crm.exemplo/reset/xyz", 30);
    expect(html).not.toMatch(/=>|companyNow/);
    expect(html).toMatch(/background:#123456"><a href="https:\/\/crm\.exemplo\/reset\/xyz"/);
    expect(html).toMatch(/style="color:#123456">https:\/\/crm\.exemplo\/reset\/xyz/);
  });
});
