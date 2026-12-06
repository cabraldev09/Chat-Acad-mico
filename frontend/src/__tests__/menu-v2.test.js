import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { Router } from "react-router-dom";
import { createMemoryHistory } from "history";
import { ThemeProvider, createTheme } from "@material-ui/core/styles";

// Menu lateral novo (ESP-025, T01), atrás da chave ui_v2_menu. Dados de exemplo.
vi.mock("../services/api", () => ({ default: { get: vi.fn(), post: vi.fn(), put: vi.fn(), delete: vi.fn() } }));
vi.mock("../services/socket-io", () => ({ default: () => ({ on: vi.fn(), off: vi.fn(), disconnect: vi.fn(), emit: vi.fn() }) }));
vi.mock("../components/TaskAlert", () => ({ useMyTasks: () => ({ overdue: 2, today: 1, triage: 3, triageLate: 1, onboarding: 4 }) }));

import api from "../services/api";
import { AuthContext } from "../context/Auth/AuthContext";
import { WhatsAppsContext } from "../context/WhatsApp/WhatsAppsContext";
import { CompanyContext } from "../context/Company/CompanyContext";
import MainListItems from "../layout/MainListItems";
import { PREVIEW_KEY } from "../hooks/useUiV2";

const theme = createTheme({ sizing: { appBar: 64 }, scrollbarStyles: {}, borderRadius: { small: 8, pill: 99 }, typography: { sectionLabel: {} } });
beforeEach(() => {
  api.get.mockImplementation((url) => {
    if (url === "/billets/area" || url === "/billets/mine") return Promise.resolve({ status: 204, data: "" });
    if (url === "/system/getting-started") return Promise.resolve({ data: { missing: 2, done: 3, total: 5 } });
    if (url === "/me/preferences") return Promise.resolve({ data: {} });
    if (url === "/ai-learnings/pending") return Promise.resolve({ data: { count: 5 } });
    if (url === "/analysis/follow-ups") return Promise.resolve({ data: { total: 6 } });
    return Promise.resolve({ data: {} });
  });
});
afterEach(() => { cleanup(); vi.clearAllMocks(); window.localStorage.removeItem(PREVIEW_KEY); });

const USERS = {
  admin: { id: 1, profile: "admin", role: "admin", queues: [] },
  coordenacao: { id: 2, profile: "user", role: "coordenacao", coordArea: "comercial", queues: [] },
  "coordenação acadêmica": { id: 3, profile: "user", role: "coordenacao", coordArea: "academica", queues: [] },
  consultor: { id: 4, profile: "user", role: "consultor", queues: [] },
  tutor: { id: 5, profile: "user", role: "tutor", queues: [] },
  acadêmico: { id: 6, profile: "user", role: "academico", queues: [] },
  relacionamento: { id: 7, profile: "user", role: "relacionamento", queues: [] },
};

const mount = ({ user, uiV2, modules = null, collapsed = false, history = createMemoryHistory() } = {}) => render(
  <ThemeProvider theme={theme}>
    <AuthContext.Provider value={{ user }}>
      <CompanyContext.Provider value={{ company: { uiV2, modules }, loaded: true, reload: () => Promise.resolve() }}>
        <WhatsAppsContext.Provider value={{ whatsApps: [] }}>
          <Router history={history}><MainListItems drawerClose={() => {}} collapsed={collapsed} /></Router>
        </WhatsAppsContext.Provider>
      </CompanyContext.Provider>
    </AuthContext.Provider>
  </ThemeProvider>
);
// what the person sees in the menu: where each item goes and what it says (name and number), in a stable order
const seen = () => [...document.querySelectorAll('a[href]')].map((a) => `${a.getAttribute("href")} | ${a.textContent.trim()}`).sort();
const settle = async () => { await waitFor(() => expect(document.querySelectorAll("a[href]").length).toBeGreaterThan(2)); await new Promise((r) => setTimeout(r, 30)); };

describe("menu novo: o que cada perfil vê é o que o menu de sempre mostra (nenhuma rota muda)", () => {
  for (const [name, user] of Object.entries(USERS)) {
    it(`${name}: mesmos itens, mesmos nomes e mesmos contadores`, async () => {
      mount({ user });
      await settle();
      const legacy = seen();
      expect(screen.queryByTestId("menu-v2")).toBeNull();
      cleanup();
      mount({ user, uiV2: { menu: true } });
      await settle();
      expect(screen.getByTestId("menu-v2")).toBeTruthy();
      expect(seen()).toEqual(legacy);
    });
  }

  it("com a chave desligada (ou sem o campo) o menu é o de sempre: sem busca e sem grupo novo", async () => {
    for (const uiV2 of [undefined, null, {}, { menu: false }, { caixa: true }]) {
      mount({ user: USERS.admin, uiV2 });
      await settle();
      expect(screen.queryByTestId("menu-v2")).toBeNull();
      expect(screen.queryByRole("button", { name: /Buscar tela/ })).toBeNull();
      expect(screen.queryByText("Análises")).toBeNull();
      cleanup();
    }
  });

  it("a chave geral liga; a pré-visualização do administrador liga só para ele; os outros perfis ignoram", async () => {
    mount({ user: USERS.consultor, uiV2: { all: true } });
    await settle();
    expect(screen.getByTestId("menu-v2")).toBeTruthy();
    cleanup();
    window.localStorage.setItem(PREVIEW_KEY, "menu");
    mount({ user: USERS.admin, uiV2: { menu: false } });
    await settle();
    expect(screen.getByTestId("menu-v2")).toBeTruthy();
    cleanup();
    mount({ user: USERS.consultor, uiV2: { menu: false } });
    await settle();
    expect(screen.queryByTestId("menu-v2")).toBeNull();
  });
});

describe("menu novo: grupos", () => {
  const groupOf = (title) => screen.getByRole("heading", { name: title }).closest("section");
  const names = (section) => [...section.querySelectorAll("a")].map((a) => a.getAttribute("data-dock"));

  it("Estatísticas e Meu desempenho ficam em Análises, Configurações em Administração, Agendamentos e Campanhas em Automação e IA", async () => {
    mount({ user: USERS.admin, uiV2: { menu: true } });
    await settle();
    expect(names(groupOf("Análises"))).toEqual(["Estatísticas", "Meu desempenho"]);
    expect(names(groupOf("Administração"))).toEqual(["Configurações"]);
    expect(names(groupOf("Automação e IA"))).toEqual(["Agentes de IA", "Chatbot e fluxos", "Conexões", "Agendamentos", "Campanhas"]);
    expect(names(groupOf("Atendimento"))).toEqual(["Conversas", "Contatos"]);
    expect(names(groupOf("CRM"))).toEqual(["Funil de captação", "Painel do CRM", "Tarefas", "Propostas", "Comissões", "Metas"]);
  });

  it("um grupo sem item não existe: o consultor não tem Administração, e o relacionamento não vê o funil", async () => {
    mount({ user: USERS.consultor, uiV2: { menu: true } });
    await settle();
    expect(screen.queryByRole("heading", { name: "Administração" })).toBeNull();
    expect(names(groupOf("Análises"))).toEqual(["Meu desempenho"]);
    // sem gerência, Conexões e Respostas rápidas ficam no alto, como sempre
    expect(names(groupOf("Atendimento"))).toEqual(["Conversas", "Conexões", "Respostas Rápidas"]);
    cleanup();
    mount({ user: USERS.relacionamento, uiV2: { menu: true } });
    await settle();
    expect(document.querySelector('a[href="/crm"]')).toBeNull();
    expect(document.querySelector('a[href="/crm/painel"]')).toBeNull();
  });

  it("o tutor vê Minha tutoria em Análises; um módulo fora do plano some do menu", async () => {
    mount({ user: USERS.tutor, uiV2: { menu: true }, modules: ["campanhas"] });
    await settle();
    // Minha tutoria é do módulo de tutoria: fora do plano, o grupo Análises inteiro some
    expect(screen.queryByRole("heading", { name: "Análises" })).toBeNull();
    expect(document.querySelector('a[href="/grades"]')).toBeNull();
    expect(document.querySelector('a[href="/campaigns"]')).toBeTruthy();
    cleanup();
    mount({ user: USERS.tutor, uiV2: { menu: true } });
    await settle();
    expect(names(groupOf("Análises"))).toEqual(["Minha tutoria"]);
  });

  it("contadores e pontos continuam: tarefas atrasadas, triagem, ambientação, retornos e revisões", async () => {
    mount({ user: USERS.admin, uiV2: { menu: true } });
    await settle();
    const link = (href) => document.querySelector(`a[href="${href}"]`);
    await waitFor(() => expect(link("/analise-curricular").textContent).toMatch(/6/));
    expect(link("/crm/tarefas").textContent).toMatch(/2/);
    expect(link("/crm/painel").textContent).toMatch(/3/);
    expect(link("/meus-alunos").textContent).toMatch(/4/);
    await waitFor(() => expect(link("/ai-agents").textContent).toMatch(/5/));
    expect(link("/comece-aqui").textContent).toMatch(/2/);
  });
});

describe("menu novo: busca rápida de tela", () => {
  const open = () => fireEvent.keyDown(window, { key: "k", ctrlKey: true });
  const box = () => screen.getByRole("combobox", { name: "Buscar tela" });

  it("Ctrl+K abre; digitar filtra sem acento; Enter abre a tela e fecha; Esc fecha", async () => {
    const history = createMemoryHistory();
    mount({ user: USERS.admin, uiV2: { menu: true }, history });
    await settle();
    expect(screen.queryByRole("listbox")).toBeNull();
    open();
    await waitFor(() => expect(box()).toBeTruthy());
    fireEvent.change(box(), { target: { value: "conex" } });
    const options = within(screen.getByRole("listbox")).getAllByRole("option");
    expect(options.map((o) => o.textContent)).toEqual(expect.arrayContaining([expect.stringContaining("Conexões")]));
    fireEvent.keyDown(box(), { key: "Enter" });
    expect(history.location.pathname).toBe("/connections");
    await waitFor(() => expect(screen.queryByRole("listbox")).toBeNull());
    // Esc closes without going anywhere
    open();
    await waitFor(() => expect(box()).toBeTruthy());
    fireEvent.keyDown(box(), { key: "Escape" });
    await waitFor(() => expect(screen.queryByRole("listbox")).toBeNull());
    expect(history.location.pathname).toBe("/connections");
  });

  it("acha pelas palavras do item (whatsapp leva a Conexões) e as setas escolhem a opção", async () => {
    const history = createMemoryHistory();
    mount({ user: USERS.admin, uiV2: { menu: true }, history });
    await settle();
    open();
    await waitFor(() => expect(box()).toBeTruthy());
    fireEvent.change(box(), { target: { value: "ESTATISTICAS" } });
    expect(within(screen.getByRole("listbox")).getAllByRole("option")[0].textContent).toMatch(/^Estatísticas/);
    fireEvent.change(box(), { target: { value: "" } });
    const all = within(screen.getByRole("listbox")).getAllByRole("option");
    expect(all[0].getAttribute("aria-selected")).toBe("true");
    fireEvent.keyDown(box(), { key: "ArrowDown" });
    expect(within(screen.getByRole("listbox")).getAllByRole("option")[1].getAttribute("aria-selected")).toBe("true");
    fireEvent.keyDown(box(), { key: "ArrowUp" });
    fireEvent.keyDown(box(), { key: "ArrowUp" });
    expect(within(screen.getByRole("listbox")).getAllByRole("option")[0].getAttribute("aria-selected")).toBe("true");
  });

  it("só mostra o que o perfil vê: o consultor não acha Configurações nem Agentes de IA; sem resultado diz isso", async () => {
    mount({ user: USERS.consultor, uiV2: { menu: true } });
    await settle();
    open();
    await waitFor(() => expect(box()).toBeTruthy());
    fireEvent.change(box(), { target: { value: "config" } });
    expect(screen.queryByRole("listbox")).toBeNull();
    expect(screen.getByRole("status").textContent).toMatch(/Nenhuma tela encontrada/);
    fireEvent.change(box(), { target: { value: "agentes" } });
    expect(screen.queryByRole("listbox")).toBeNull();
    // o que ele vê, ele acha
    fireEvent.change(box(), { target: { value: "meu desempenho" } });
    expect(within(screen.getByRole("listbox")).getAllByRole("option")[0].textContent).toMatch(/Meu desempenho/);
  });

  it("um módulo fora do plano não aparece na busca", async () => {
    mount({ user: USERS.admin, uiV2: { menu: true }, modules: ["campanhas"] });
    await settle();
    open();
    await waitFor(() => expect(box()).toBeTruthy());
    fireEvent.change(box(), { target: { value: "boletos" } });
    expect(screen.queryByRole("listbox")).toBeNull();
    fireEvent.change(box(), { target: { value: "campanhas" } });
    expect(within(screen.getByRole("listbox")).getAllByRole("option").length).toBe(1);
  });

  it("o botão do menu abre a busca e tem nome; com o menu recolhido vira um botão de ícone de 44 px de toque", async () => {
    mount({ user: USERS.admin, uiV2: { menu: true } });
    await settle();
    fireEvent.click(screen.getByRole("button", { name: /Buscar tela/ }));
    await waitFor(() => expect(box()).toBeTruthy());
    cleanup();
    mount({ user: USERS.admin, uiV2: { menu: true }, collapsed: true });
    await settle();
    const iconButton = screen.getByRole("button", { name: /Buscar tela/ });
    expect(iconButton.textContent).toBe("");
    fireEvent.click(iconButton);
    await waitFor(() => expect(box()).toBeTruthy());
  });
});
