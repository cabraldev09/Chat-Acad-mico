import React from "react";
import { describe, expect, it, vi, afterEach } from "vitest";
import { render, cleanup, screen } from "@testing-library/react";

vi.mock("../services/api", () => ({ default: { get: vi.fn(() => new Promise(() => {})), defaults: { baseURL: "http://api.test/" } } }));

import { CompanyContext } from "../context/Company/CompanyContext";
import BrandLogo from "../components/BrandLogo";
import { appTz, setAppTz } from "../utils/appTime";

afterEach(() => cleanup());

const withCompany = (company, ui) => render(<CompanyContext.Provider value={{ company: { configured: true, name: "", logo: "", ...company }, loaded: true, reload: vi.fn() }}>{ui}</CompanyContext.Provider>);

describe("marca da empresa (instalação nova e instalação atual)", () => {
  it("instalação nova, sem logo: mostra só o nome da empresa, sem a marca de outro cliente", () => {
    const { container } = withCompany({ name: "Rede Teste de Polos" }, <BrandLogo />);
    expect(screen.getByText("Rede Teste de Polos")).toBeTruthy();
    expect(container.querySelector("img")).toBeNull();
    expect(container.innerHTML).not.toMatch(/cruzeiro/i);
  });

  it("sem nome nenhum (nunca configurada): o nome do produto", () => {
    withCompany({ configured: false }, <BrandLogo />);
    expect(screen.getByText("Chat Acadêmico")).toBeTruthy();
  });

  it("logo enviado pelo administrador: a imagem do servidor, com o nome da empresa no alt", () => {
    const { container } = withCompany({ name: "Rede Teste", logo: "custom" }, <BrandLogo tone="white" />);
    const img = container.querySelector("img");
    expect(img.getAttribute("src")).toMatch(/^http:\/\/api\.test\/company\/logo\?v=/);
    expect(img.getAttribute("alt")).toBe("Rede Teste");
    expect(img.style.filter).toContain("invert(1)");
  });

  it("instalação atual (logo do sistema): os arquivos de sempre, colorido e branco", () => {
    const color = withCompany({ name: "Cruzeiro do Sul Virtual", logo: "builtin" }, <BrandLogo tone="color" />).container.querySelector("img");
    cleanup();
    const white = withCompany({ name: "Cruzeiro do Sul Virtual", logo: "builtin" }, <BrandLogo tone="white" />).container.querySelector("img");
    expect(color.getAttribute("src")).not.toBe(white.getAttribute("src"));
    expect(color.getAttribute("src")).not.toMatch(/company\/logo/);
    expect(color.style.filter).toBe("");
  });

  it("o fuso da empresa vale para as datas; um fuso inválido é ignorado", () => {
    setAppTz("America/Manaus");
    expect(appTz()).toBe("America/Manaus");
    setAppTz("Lua/Base");
    expect(appTz()).toBe("America/Manaus");
    const d = new Date("2026-12-02T03:30:00Z");
    expect(d.toLocaleDateString("en-CA", { timeZone: appTz() })).toBe("2026-12-01");
  });
});
