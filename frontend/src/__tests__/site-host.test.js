import { describe, expect, it } from "vitest";
import { isSiteHost } from "../pages/Site/config";

describe("isSiteHost: o endereço com www mostra o site na raiz", () => {
  it("vale para www.<dominio>", () => {
    expect(isSiteHost("www.ingressa.site")).toBe(true);
    expect(isSiteHost("WWW.Exemplo.com.br")).toBe(true);
  });
  it("não vale para o painel, o domínio puro, o cliente nem o ambiente local", () => {
    for (const h of ["app.ingressa.site", "ingressa.site", "cliente.ingressa.site", "localhost", "www", "www.", "", undefined]) expect(isSiteHost(h)).toBe(false);
  });
});
