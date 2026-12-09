import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { Router } from "react-router-dom";
import { createMemoryHistory } from "history";
import { ThemeProvider, createTheme } from "@material-ui/core/styles";

// Moldura nova das Configurações (ESP-025, T06b), atrás da chave ui_v2_config (ligada por padrão desde a T06). /configuracoes
// abre a página inicial (settings-home.test.js); a moldura com a lista à esquerda aparece quando um grupo está aberto. Dados fictícios.
vi.mock("../services/api", () => ({ default: { get: vi.fn(), post: vi.fn(), put: vi.fn(), delete: vi.fn() } }));
vi.mock("../services/socket-io", () => ({ default: () => ({ on: vi.fn(), off: vi.fn(), emit: vi.fn(), disconnect: vi.fn() }) }));
vi.mock("../errors/toastError", () => ({ default: vi.fn() }));
vi.mock("react-toastify", () => ({ toast: { success: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() } }));
const chooseTheme = vi.hoisted(() => vi.fn());
vi.mock("../context/DarkMode", () => ({ useThemeContext: () => ({ mode: "auto", darkMode: false, chooseTheme, toggleTheme: vi.fn() }) }));
vi.mock("../components/UserModal", () => ({ default: ({ open, userId }) => (open ? <div data-testid="user-modal">editar {userId}</div> : null) }));
vi.mock("../pages/Users", () => ({ default: () => <div data-testid="users-page">lista de usuários</div> }));

import api from "../services/api";
import { AuthContext } from "../context/Auth/AuthContext";
import { CompanyContext } from "../context/Company/CompanyContext";
import SettingsHub from "../pages/SettingsHub";
import { readClosed } from "../pages/SettingsHub/FrameV2";

const theme = createTheme({ sizing: { appBar: 64 }, scrollbarStyles: {}, borderRadius: { small: 8 }, border: { divider: "1px solid #ccc" }, palette: { cards: { background: "#fff" } } });
let owner = false;
beforeEach(() => {
  owner = false;
  window.localStorage.clear();
  api.get.mockImplementation((url) => {
    if (url === "/settings") return Promise.resolve({ data: [] });
    if (url === "/system/readiness") return Promise.resolve({ data: { items: [{ key: "x", ok: false, level: "required" }] } });
    if (url === "/crm/settings") return Promise.resolve({ data: {} });
    if (url === "/revenda/aviso-atraso") return owner ? Promise.resolve({ data: {} }) : Promise.reject(Object.assign(new Error("403"), { response: { status: 403 } }));
    return Promise.resolve({ data: { users: [], items: [] } });
  });
});
afterEach(() => { cleanup(); vi.clearAllMocks(); });

const ADMIN = { id: 1, name: "Admin Exemplo", email: "admin@exemplo.test", profile: "admin", role: "admin" };
const COORD = { id: 2, name: "Coord Exemplo", email: "coord@exemplo.test", profile: "user", role: "coordenacao", coordArea: "comercial" };
const GROUP = "/configuracoes?secao=geral";
const mount = ({ uiV2 = { config: true }, user = ADMIN, path = GROUP } = {}) => {
  const history = createMemoryHistory({ initialEntries: [path] });
  render(
    <ThemeProvider theme={theme}>
      <AuthContext.Provider value={{ user }}>
        <CompanyContext.Provider value={{ company: { uiV2 }, loaded: true, reload: () => Promise.resolve() }}><Router history={history}><SettingsHub /></Router></CompanyContext.Provider>
      </AuthContext.Provider>
    </ThemeProvider>
  );
  return history;
};
const nav = () => screen.getByRole("navigation", { name: "Grupos de configurações" });
const itemNames = () => [...nav().querySelectorAll("button:not([aria-expanded])")].map((b) => b.textContent.replace(/\d+$/, ""));

describe("moldura nova das configurações", () => {
  it("chave desligada: a tela de sempre, sem Meu perfil nem a moldura nova", async () => {
    mount({ uiV2: { config: false } });
    await waitFor(() => expect(nav()).toBeTruthy());
    expect(screen.queryByTestId("settings-v2")).toBeNull();
    expect(screen.queryByText("Meu perfil")).toBeNull();
    expect(api.get).not.toHaveBeenCalledWith("/revenda/aviso-atraso");
  });

  it("todas as páginas de hoje continuam na lista (mesmos nomes), com Meu perfil primeiro; os endereços não mudam", async () => {
    mount({ uiV2: { config: false } });
    await waitFor(() => expect(nav()).toBeTruthy());
    const legacy = [...nav().querySelectorAll("button")].map((b) => b.getAttribute("title") && b.querySelector("span span").textContent).filter(Boolean);
    cleanup();
    const history = mount();
    await waitFor(() => expect(screen.getByTestId("settings-v2")).toBeTruthy());
    const names = itemNames();
    expect(names[0]).toBe("Visão geral");
    expect(names[1]).toBe("Meu perfil");
    // the resale leaves the list (it has its own shortcut, for its owner)
    expect(names.slice(2)).toEqual(legacy.filter((n) => n !== "Clientes da revenda"));
    fireEvent.click(within(nav()).getByRole("button", { name: "Etiquetas" }));
    expect(history.location.search).toBe("?secao=etiquetas");
  });

  it("a coordenação vê só o que vê hoje (sem as páginas do administrador), mais o próprio perfil", async () => {
    mount({ user: COORD });
    await waitFor(() => expect(screen.getByTestId("settings-v2")).toBeTruthy());
    const names = itemNames();
    for (const hidden of ["Pagamentos", "E-mail", "Telas novas", "Plano e uso", "API e webhooks"]) expect(names, hidden).not.toContain(hidden);
    expect(names).toContain("Usuários");
    expect(names).toContain("Meu perfil");
    expect(api.get).not.toHaveBeenCalledWith("/revenda/aviso-atraso");
  });

  it("a página aberta tem título, descrição e fica marcada; o selo de pendências fica em Prontidão", async () => {
    mount({ path: "/configuracoes?secao=geral" });
    await waitFor(() => expect(screen.getByRole("heading", { level: 2, name: "Geral" })).toBeTruthy());
    expect(screen.getByText("Nome da instituição e fuso")).toBeTruthy();
    expect(within(nav()).getByRole("button", { name: "Geral" }).getAttribute("aria-current")).toBe("page");
    await waitFor(() => expect(within(nav()).getByLabelText("1 pendência(s) obrigatória(s)")).toBeTruthy(), { timeout: 3000 });
  });

  it("o item da página aberta é trazido para a vista, mesmo no fim da lista", async () => {
    const seen = [];
    const original = Element.prototype.scrollIntoView;
    Element.prototype.scrollIntoView = function scrollIntoView(opts) { seen.push([this.textContent, opts]); };
    try {
      mount({ path: "/configuracoes?secao=erros" });
      await waitFor(() => expect(seen.some(([text, opts]) => /Erros de tela/.test(text) && opts.block === "nearest")).toBe(true));
    } finally { Element.prototype.scrollIntoView = original; }
  });

  it("uma lista que é página própria (Usuários) não ganha um segundo título", async () => {
    mount({ path: "/configuracoes?secao=usuarios" });
    await waitFor(() => expect(screen.getByTestId("users-page")).toBeTruthy(), { timeout: 4000 });
    expect(screen.queryByRole("heading", { level: 2, name: "Usuários" })).toBeNull();
  });

  it("os grupos abrem e fecham e a escolha fica lembrada por pessoa; o grupo da página aberta não some", async () => {
    mount({ path: "/configuracoes?secao=geral" });
    await waitFor(() => expect(screen.getByTestId("settings-v2")).toBeTruthy());
    const group = (name) => within(nav()).getByRole("button", { name, expanded: undefined });
    const equipe = within(nav()).getByRole("button", { name: "Equipe" });
    expect(equipe.getAttribute("aria-expanded")).toBe("true");
    fireEvent.click(equipe);
    expect(equipe.getAttribute("aria-expanded")).toBe("false");
    expect(within(nav()).queryByRole("button", { name: "Usuários" })).toBeNull();
    expect(readClosed(1)).toEqual(["Equipe"]);
    expect(readClosed(2)).toEqual([]);
    // the group of the open page stays open even if closed
    fireEvent.click(group("Atendimento"));
    expect(within(nav()).getByRole("button", { name: "Geral" })).toBeTruthy();
    cleanup();
    mount();
    await waitFor(() => expect(screen.getByTestId("settings-v2")).toBeTruthy());
    expect(within(nav()).getByRole("button", { name: "Equipe" }).getAttribute("aria-expanded")).toBe("false");
  });

  it("a busca acha pela palavra, abre grupos fechados e diz quando não acha", async () => {
    window.localStorage.setItem("ui_v2_cfg_closed_1", JSON.stringify(["Matrícula"]));
    mount();
    await waitFor(() => expect(screen.getByTestId("settings-v2")).toBeTruthy());
    fireEvent.change(screen.getByLabelText("Buscar uma configuração"), { target: { value: "boleto" } });
    expect(within(nav()).getByRole("button", { name: "Boletos dos alunos" })).toBeTruthy();
    expect(within(nav()).queryByRole("button", { name: "Etiquetas" })).toBeNull();
    fireEvent.change(screen.getByLabelText("Buscar uma configuração"), { target: { value: "zzzz" } });
    expect(screen.getByRole("status").textContent).toMatch(/Nada encontrado/);
  });

  it("busca que só acharia a revenda escondida diz 'Nada encontrado' a quem não é o dono; o dono vê o atalho", async () => {
    mount();
    await waitFor(() => expect(api.get).toHaveBeenCalledWith("/revenda/aviso-atraso"));
    await act(async () => { await Promise.resolve(); });
    fireEvent.change(screen.getByLabelText("Buscar uma configuração"), { target: { value: "suspender" } });
    expect(screen.getByRole("status").textContent).toMatch(/Nada encontrado/);
    cleanup();
    owner = true;
    mount();
    await waitFor(() => expect(within(nav()).getByRole("button", { name: "Revenda" })).toBeTruthy());
    fireEvent.change(screen.getByLabelText("Buscar uma configuração"), { target: { value: "suspender" } });
    expect(within(nav()).getByRole("button", { name: "Revenda" })).toBeTruthy();
    expect(screen.queryByRole("status")).toBeNull();
  });

  it("o atalho Revenda aparece só para o dono da revenda e abre o mesmo endereço de hoje", async () => {
    mount();
    await waitFor(() => expect(api.get).toHaveBeenCalledWith("/revenda/aviso-atraso"));
    await act(async () => { await Promise.resolve(); });
    expect(within(nav()).queryByRole("button", { name: "Revenda" })).toBeNull();
    cleanup();
    owner = true;
    const history = mount();
    await waitFor(() => expect(within(nav()).getByRole("button", { name: "Revenda" })).toBeTruthy());
    fireEvent.click(within(nav()).getByRole("button", { name: "Revenda" }));
    expect(history.location.search).toBe("?secao=revenda");
  });

  it("Meu perfil: os dados, a janela de sempre para editar e a escolha do tema", async () => {
    mount({ path: "/configuracoes?secao=perfil" });
    await waitFor(() => expect(screen.getByRole("heading", { level: 2, name: "Meu perfil" })).toBeTruthy());
    expect(screen.getByText("Admin Exemplo")).toBeTruthy();
    expect(screen.getByText("admin@exemplo.test")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Editar meus dados e senha" }));
    expect(screen.getByTestId("user-modal").textContent).toBe("editar 1");
    fireEvent.mouseDown(screen.getByRole("button", { name: /Automático/ }));
    fireEvent.click(screen.getByRole("option", { name: "Escuro" }));
    expect(chooseTheme).toHaveBeenCalledWith("dark");
  });

  it("a lista começa pela Visão geral, que volta à página inicial", async () => {
    const history = mount();
    await waitFor(() => expect(screen.getByTestId("settings-v2")).toBeTruthy());
    fireEvent.click(within(nav()).getByRole("button", { name: "Visão geral" }));
    expect(history.location.search).toBe("");
    await waitFor(() => expect(screen.getByTestId("settings-home")).toBeTruthy());
  });

  it("no celular a página inicial é a primeira tela e a página abre com Voltar", async () => {
    const original = window.matchMedia;
    window.matchMedia = (query) => ({ matches: /max-width/.test(query), media: query, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {} });
    try {
      mount({ path: "/configuracoes" });
      await waitFor(() => expect(screen.getByTestId("settings-home")).toBeTruthy());
      fireEvent.click(screen.getByRole("button", { name: "Geral" }));
      await waitFor(() => expect(screen.getByRole("heading", { level: 2, name: "Geral" })).toBeTruthy());
      expect(screen.queryByRole("navigation", { name: "Grupos de configurações" })).toBeNull();
      fireEvent.click(screen.getByRole("button", { name: "Voltar" }));
      await waitFor(() => expect(screen.getByTestId("settings-home")).toBeTruthy());
    } finally { window.matchMedia = original; }
  });
});
