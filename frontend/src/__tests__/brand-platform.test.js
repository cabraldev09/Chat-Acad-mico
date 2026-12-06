import { describe, expect, it, vi } from "vitest";

vi.mock("../config", () => ({ getBackendUrl: () => "http://api.test/" }));

import { usesPlatformBrand } from "../components/BrandLogo";

// a empresa chamada Ingressa, sem logo próprio, mostra a marca da plataforma (logo da Ingressa, sem "Chat Acadêmico" e sem rodapé)
describe("marca da plataforma", () => {
  it("vale para a empresa Ingressa sem logo próprio", () => {
    expect(usesPlatformBrand({ name: "Ingressa", logo: "" })).toBe(true);
  });
  it("continua valendo sem nome e com o nome do produto", () => {
    expect(usesPlatformBrand({ name: "", logo: "" })).toBe(true);
    expect(usesPlatformBrand({ name: "Chat Acadêmico", logo: "" })).toBe(true);
  });
  it("não vale com logo próprio ou outro nome", () => {
    expect(usesPlatformBrand({ name: "Ingressa", logo: "builtin" })).toBe(false);
    expect(usesPlatformBrand({ name: "Ingressa", logo: "custom" })).toBe(false);
    expect(usesPlatformBrand({ name: "Cruzeiro do Sul Virtual", logo: "" })).toBe(false);
  });
});
