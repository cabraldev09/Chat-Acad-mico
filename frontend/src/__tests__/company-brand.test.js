import React from "react";
import { describe, expect, it, vi, afterEach } from "vitest";
import { render, cleanup, screen } from "@testing-library/react";

vi.mock("../config", () => ({ getBackendUrl: () => "http://api.test/" }));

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

  it("sem nome nenhum (nunca configurada): a logo da plataforma, Ingressa", () => {
    const { container } = withCompany({ configured: false }, <BrandLogo />);
    expect(screen.getByRole("img", { name: "Ingressa" })).toBeTruthy();
    expect(container.textContent).toBe("ingressa");
  });

  it("com o nome de produto como nome da empresa e sem logo: também a logo da plataforma", () => {
    withCompany({ name: "Chat Acadêmico" }, <BrandLogo />);
    expect(screen.getByRole("img", { name: "Ingressa" })).toBeTruthy();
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

// the public page "Aproveitamento" (#300) carries the brand of the company, never the one of the current operation in a new installation
vi.mock("axios", () => {
  const get = vi.fn(() => Promise.resolve({ data: { courses: [], color: null } }));
  return { default: { create: () => ({ get, post: vi.fn() }) } };
});

describe("página pública de aproveitamento", () => {
  it("instalação nova: o nome da empresa no topo e no título, sem a marca de outro cliente", async () => {
    const { default: Aproveitamento } = await import("../pages/Aproveitamento");
    const { container } = withCompany({ name: "Rede Teste de Polos" }, <Aproveitamento />);
    expect(await screen.findByText("Rede Teste de Polos")).toBeTruthy();
    expect(document.title).toBe("Descubra quantas matérias você aproveita · Rede Teste de Polos");
    expect(container.innerHTML).not.toMatch(/cruzeiro/i);
    expect(document.title).not.toMatch(/cruzeiro/i);
  });

  it("instalação atual (logo do sistema): o logo de sempre", async () => {
    const { default: Aproveitamento } = await import("../pages/Aproveitamento");
    const { container } = withCompany({ name: "Cruzeiro do Sul Virtual", logo: "builtin" }, <Aproveitamento />);
    await screen.findByAltText("Cruzeiro do Sul Virtual");
    expect(container.querySelector(".ap-top img").getAttribute("src")).toMatch(/logo-cruzeiro-color/);
  });
});

// the conversations screen with no conversation open: the name of the company of this installation, not a fixed one
vi.mock("../components/TicketsManager/", () => ({ default: () => null }));
vi.mock("../components/Ticket/", () => ({ default: () => null }));
vi.mock("../components/ShortcutsDialog", () => ({ default: () => null }));
vi.mock("../pages/CRM/CardKit", () => ({ QueueRunBar: () => null }));

describe("tela de conversas sem conversa aberta", () => {
  const mountTickets = async (company) => {
    const { MemoryRouter, Route } = await import("react-router-dom");
    const { ThemeProvider, createTheme } = await import("@material-ui/core/styles");
    const { default: Tickets } = await import("../pages/Tickets");
    const theme = createTheme({ sizing: { appBar: 64 } });
    return withCompany(company, <ThemeProvider theme={theme}><MemoryRouter initialEntries={["/tickets"]}><Route path="/tickets/:ticketId?" component={Tickets} /></MemoryRouter></ThemeProvider>);
  };

  it("mostra o nome da empresa configurada", async () => {
    await mountTickets({ name: "Rede Teste de Polos" });
    expect(screen.getByText("Rede Teste de Polos")).toBeTruthy();
    expect(screen.queryByText("Chat Acadêmico")).toBeNull();
  });

  it("sem nome (nunca configurada): o nome do produto", async () => {
    await mountTickets({ configured: false });
    expect(screen.getByText("Plataforma Ingressa")).toBeTruthy();
  });
});
