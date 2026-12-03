import { afterEach, describe, expect, it, vi } from "vitest";

// ESP-018, decision of the owner: 15 days late → the owner and the client by e-mail. The e-mail to the client is off by default
// (RESELLER_LATE_MAIL_CLIENT) and its text is a template the owner edits.
const store: Record<string, string> = {};
vi.mock("../../src/helpers/AppSettings", () => ({
  getSetting: async (k: string, d = "") => (k in store ? store[k] : d),
  setSetting: async (k: string, v: string) => { store[k] = v; }
}));

import { LATE_MAIL_DEFAULT, clientLateMail, clientLateMailOn, lateVars, ownerLateMail, readLateTemplate, saveLateTemplate } from "../../src/services/ResellerServices/LateMail";

const inv = { slug: "escola-a", mes: "2026-11", total: 1250.5, dueDate: "2026-12-10", billetLink: "https://boleto.example/7" };

describe("late notice to the client", () => {
  afterEach(() => { delete process.env.RESELLER_LATE_MAIL_CLIENT; Object.keys(store).forEach(k => delete store[k]); });

  it("is off unless RESELLER_LATE_MAIL_CLIENT=on", () => {
    expect(clientLateMailOn()).toBe(false);
    process.env.RESELLER_LATE_MAIL_CLIENT = "true";
    expect(clientLateMailOn()).toBe(false);
    process.env.RESELLER_LATE_MAIL_CLIENT = "on";
    expect(clientLateMailOn()).toBe(true);
  });

  it("starts with the draft of the coordination and fills every field", async () => {
    const t = await readLateTemplate();
    expect(t.assunto).toBe(LATE_MAIL_DEFAULT.assunto);
    const m = clientLateMail(t, lateVars(inv, { pagadorNome: "Escola A Ltda", responsavelNome: "Maria Souza" }, "suporte@revenda.test"));
    expect(m.subject).toBe("Mensalidade em aberto - Escola A Ltda");
    expect(m.text.replace(/\u00a0/g, " ")).toBe(
      "Olá, Maria Souza. A mensalidade de 11/2026 do sistema da Escola A Ltda, no valor de R$ 1.250,50, venceu em 10/12/2026 e ainda consta em aberto. " +
      "Para evitar a suspensão do acesso após 30 dias de atraso, pague pelo link: https://boleto.example/7. Se já pagou, desconsidere esta mensagem. Dúvidas: suporte@revenda.test."
    );
    expect(m.html).toContain('<a href="https://boleto.example/7">https://boleto.example/7</a>.');
    expect(m.text).not.toMatch(/\{\{/);
  });

  it("without the person's name greets the company; without a payer, the client's short name", () => {
    expect(lateVars(inv, { pagadorNome: "Escola A Ltda" }, "").responsavel).toBe("Escola A Ltda");
    expect(lateVars(inv, null, "").empresa).toBe("escola-a");
  });

  it("the owner edits the text; an unknown field or a subject with a line break is refused", async () => {
    await saveLateTemplate({ assunto: "Fatura em aberto - {{empresa}}", corpo: "Prezados, a fatura de {{mes}} ({{valor}}) está em aberto: {{link}}", suporte: "(69) 0000-0000" });
    const t = await readLateTemplate();
    expect(clientLateMail(t, lateVars(inv, { pagadorNome: "Escola A Ltda" }, t.suporte)).subject).toBe("Fatura em aberto - Escola A Ltda");
    await expect(saveLateTemplate({ assunto: "x", corpo: "venceu em {{vencimneto}}" })).rejects.toMatchObject({ message: "ERR_RESELLER_LATE_TEMPLATE", statusCode: 400 });
    await expect(saveLateTemplate({ assunto: "linha 1\nlinha 2", corpo: "x" })).rejects.toMatchObject({ message: "ERR_RESELLER_LATE_TEMPLATE" });
    await expect(saveLateTemplate({ assunto: "x", corpo: "" })).rejects.toMatchObject({ message: "ERR_RESELLER_LATE_TEMPLATE" });
  });

  it("escapes what the owner typed in the HTML", () => {
    const m = clientLateMail({ assunto: "a", corpo: "<script>x</script> {{empresa}}", suporte: "" }, lateVars(inv, { pagadorNome: "A & B" }, ""));
    expect(m.html).toContain("&lt;script&gt;x&lt;/script&gt; A &amp; B");
  });

  it("the owner's e-mail says whether the client was told", () => {
    expect(ownerLateMail(inv, 16, "desligado").text).toContain("RESELLER_LATE_MAIL_CLIENT");
    expect(ownerLateMail(inv, 16, "sem e-mail").text).toContain("não tem e-mail de cobrança");
    expect(ownerLateMail(inv, 16, "enviado").subject).toBe("Fatura de escola-a (2026-11) atrasada 16 dias");
  });
});
