import { describe, expect, it } from "vitest";

import { backendUrlFor } from "../config";

describe("uma build para todos os clientes (ESP-017)", () => {
  const tpl = "https://{cliente}.clientes.exemplo.com.br/";
  const suffix = ".app.exemplo.com.br";
  it("a tela aberta no endereço de um cliente fala com a API dele", () => {
    expect(backendUrlFor("escola-norte.app.exemplo.com.br", tpl, suffix, "https://api.operacao/")).toBe("https://escola-norte.clientes.exemplo.com.br/");
  });
  it("qualquer outro endereço (a operação, o domínio da Vercel) usa a API configurada", () => {
    expect(backendUrlFor("chat.operacao.com.br", tpl, suffix, "https://api.operacao/")).toBe("https://api.operacao/");
    expect(backendUrlFor("app.exemplo.com.br", tpl, suffix, "https://api.operacao/")).toBe("https://api.operacao/");
    expect(backendUrlFor("escola.app.exemplo.com.br", null, suffix, "https://api.operacao/")).toBe("https://api.operacao/");
  });
  it("um nome que não é de cliente (outro nível, maiúsculas estranhas, curto) não monta endereço", () => {
    expect(backendUrlFor("a.b.app.exemplo.com.br", tpl, suffix, "F")).toBe("F");
    expect(backendUrlFor("ab.app.exemplo.com.br", tpl, suffix, "F")).toBe("F");
    expect(backendUrlFor("ESCOLA.APP.EXEMPLO.COM.BR", tpl, suffix, "F")).toBe("https://escola.clientes.exemplo.com.br/");
  });
});
