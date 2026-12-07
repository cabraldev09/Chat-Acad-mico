import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { ThemeProvider, createTheme } from "@material-ui/core/styles";

// Menu novo, segunda parte (ESP-025, T01): painel contextual, dica de ajuda por tela e botão de ajuda. Dados de exemplo.
vi.mock("../services/api", () => ({ default: { get: vi.fn(), post: vi.fn(), put: vi.fn(), delete: vi.fn() } }));
vi.mock("../errors/toastError", () => ({ default: vi.fn() }));
vi.mock("react-toastify", () => ({ toast: { success: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() } }));
// the heavy parts of the layout are not what is tested here
vi.mock("../layout/MainListItems", () => ({ default: () => <div data-testid="menu-stub" /> }));
vi.mock("../components/NotificationsPopOver", () => ({ default: () => <div /> }));
vi.mock("../components/SidebarUserMenu", () => ({ default: () => <div /> }));
vi.mock("../components/CrmReminders", () => ({ default: () => <div /> }));
vi.mock("../components/ConnectionAlert", () => ({ default: () => <div /> }));
vi.mock("../components/TaskAlert", () => ({ default: () => <div />, useMyTasks: () => ({}) }));
vi.mock("../components/Notices", () => ({ Notices: ({ children }) => <div>{children}</div> }));
vi.mock("../components/BrandLogo", () => ({ default: () => <div /> }));
vi.mock("../components/IngressaLogo", () => ({ default: () => <div /> }));
vi.mock("../context/DarkMode", () => ({ useThemeContext: () => ({ darkMode: false, mode: "light", toggleTheme: () => {} }) }));

import api from "../services/api";
import toastError from "../errors/toastError";
import { AuthContext } from "../context/Auth/AuthContext";
import { CompanyContext } from "../context/Company/CompanyContext";
import LoggedInLayout from "../layout";
import HelpTip from "../layout/HelpTip";
import HelpButton, { OPEN_SEARCH_EVENT } from "../layout/HelpButton";
import ContextPanel, { moduleOf, readFolded } from "../layout/ContextPanel";
import { TIPS, tipFor } from "../layout/helpTips";
import { resetHelpTips } from "../layout/useHelpTips";

const theme = createTheme({ sizing: { appBar: 64 }, scrollbarStyles: {}, borderRadius: { small: 8, pill: 99 }, border: { divider: "1px solid #ccc" }, palette: { appBar: { background: "#fff" } }, typography: { sectionLabel: {} } });
let prefs = { helpDismissed: [] };
let flows = [];
let agents = [];
let failFlows = false;
beforeEach(() => {
  resetHelpTips();
  window.localStorage.clear();
  prefs = { helpDismissed: [] };
  flows = [
    { id: 1, name: "Boas-vindas do polo", status: "published", kind: "chatbot", changed: true },
    { id: 2, name: "Rascunho de teste", status: "draft", kind: "chatbot" },
    { id: 3, name: "Fluxo do agente", status: "published", kind: "agent" },
  ];
  agents = [{ id: 7, name: "Agente Exemplo", active: true }, { id: 8, name: "Agente Parado", active: false }];
  failFlows = false;
  api.get.mockImplementation((url) => {
    if (url === "/me/preferences") return Promise.resolve({ data: prefs });
    if (url === "/flows") return failFlows ? Promise.reject(new Error("falhou")) : Promise.resolve({ data: flows });
    if (url === "/ai-agents") return Promise.resolve({ data: agents });
    return Promise.resolve({ data: {} });
  });
  api.put.mockImplementation((url, body) => { if (url === "/me/preferences") prefs = { ...prefs, ...body }; return Promise.resolve({ data: prefs }); });
});
afterEach(() => { cleanup(); vi.clearAllMocks(); });

const admin = { id: 1, profile: "admin", role: "admin" };
const wrap = (ui, { path = "/tickets", user = admin, company = {} } = {}) => render(
  <ThemeProvider theme={theme}>
    <AuthContext.Provider value={{ user, loading: false }}>
      <CompanyContext.Provider value={{ company: { name: "Rede Exemplo", ...company }, loaded: true, reload: () => Promise.resolve() }}>
        <MemoryRouter initialEntries={[path]}>{ui}</MemoryRouter>
      </CompanyContext.Provider>
    </AuthContext.Provider>
  </ThemeProvider>
);

describe("dicas por tela", () => {
  it("cada tela tem a sua; o CRM, as propostas e as análises ficam sem dica (intactos)", () => {
    expect(tipFor("/tickets").key).toBe("tickets");
    expect(tipFor("/tickets/12").key).toBe("tickets");
    expect(tipFor("/chatbot/5").key).toBe("fluxos");
    expect(tipFor("/ai-agents/3/central").key).toBe("agentes");
    for (const p of ["/crm", "/crm/painel", "/crm/propostas", "/analise-curricular", "/analise-academica", "/", "/meus-alunos"]) expect(tipFor(p), p).toBeNull();
    // chaves únicas e no formato que o servidor aceita
    const keys = TIPS.map((t) => t.key);
    expect(new Set(keys).size).toBe(keys.length);
    keys.forEach((k) => expect(k).toMatch(/^[a-z0-9_-]{1,40}$/));
    TIPS.forEach((t) => expect(t.text).not.toMatch(/[\u{1F300}-\u{1FAFF}]/u));
  });

  it("mostra a dica da tela só depois de ler as preferências; 'Não mostrar de novo' grava e some", async () => {
    wrap(<HelpTip />, { path: "/tickets" });
    await waitFor(() => expect(screen.getByTestId("help-tip")).toBeTruthy());
    expect(screen.getByTestId("help-tip").textContent).toMatch(/Conversas\./);
    fireEvent.click(screen.getByRole("button", { name: "Não mostrar de novo" }));
    await waitFor(() => expect(api.put).toHaveBeenCalledWith("/me/preferences", { helpDismissed: ["tickets"] }));
    expect(screen.queryByTestId("help-tip")).toBeNull();
  });

  it("dica já dispensada não volta; tela sem dica não mostra nada", async () => {
    prefs = { helpDismissed: ["tickets"] };
    wrap(<HelpTip />, { path: "/tickets" });
    await waitFor(() => expect(api.get).toHaveBeenCalledWith("/me/preferences"));
    await act(async () => { await Promise.resolve(); });
    expect(screen.queryByTestId("help-tip")).toBeNull();
    cleanup();
    resetHelpTips();
    wrap(<HelpTip />, { path: "/crm" });
    await act(async () => { await Promise.resolve(); });
    expect(screen.queryByTestId("help-tip")).toBeNull();
  });

  it("se não conseguir gravar, a dica volta e o erro é mostrado", async () => {
    api.put.mockImplementation(() => Promise.reject(new Error("falhou")));
    wrap(<HelpTip />, { path: "/boletos" });
    await waitFor(() => expect(screen.getByTestId("help-tip")).toBeTruthy());
    fireEvent.click(screen.getByRole("button", { name: "Fechar a dica" }));
    await waitFor(() => expect(toastError).toHaveBeenCalled());
    await waitFor(() => expect(screen.getByTestId("help-tip")).toBeTruthy());
  });

  it("o botão de ajuda mostra a dica mesmo dispensada, traz de volta a dica e o contato do suporte, e abre a busca", async () => {
    prefs = { helpDismissed: ["tickets"] };
    const asked = vi.fn();
    window.addEventListener(OPEN_SEARCH_EVENT, asked);
    wrap(<><HelpTip /><HelpButton collapsed={false} /></>, { path: "/tickets", company: { supportEmail: "suporte@exemplo.test" } });
    // (with the popover open the rest of the page is aria-hidden: the button is read by its label)
    const helpBtn = () => document.querySelector('button[aria-label="Ajuda desta tela"]');
    await waitFor(() => expect(helpBtn().getAttribute("aria-expanded")).toBe("false"));
    fireEvent.click(helpBtn());
    const dialog = await screen.findByRole("presentation");
    expect(helpBtn().getAttribute("aria-expanded")).toBe("true");
    expect(within(dialog).getByText(/Aqui ficam as conversas/)).toBeTruthy();
    expect(within(dialog).getByRole("link", { name: "suporte@exemplo.test" }).getAttribute("href")).toBe("mailto:suporte@exemplo.test");
    fireEvent.click(within(dialog).getByRole("button", { name: "Buscar uma tela" }));
    expect(asked).toHaveBeenCalled();
    window.removeEventListener(OPEN_SEARCH_EVENT, asked);
    await waitFor(() => expect(helpBtn().getAttribute("aria-expanded")).toBe("false"));
    // the dismissed tip comes back from the button, and the banner follows (same state)
    fireEvent.click(helpBtn());
    fireEvent.click(await screen.findByRole("button", { name: "Mostrar a dica desta tela de novo" }));
    await waitFor(() => expect(api.put).toHaveBeenCalledWith("/me/preferences", { helpDismissed: [] }));
    await waitFor(() => expect(screen.getByTestId("help-tip")).toBeTruthy());
  });

  it("sem contato de suporte cadastrado, diz onde cadastrar", async () => {
    wrap(<HelpButton collapsed />, { path: "/crm" });
    fireEvent.click(screen.getByRole("button", { name: "Ajuda desta tela" }));
    expect(await screen.findByText(/cadastrado pela administração em Configurações/)).toBeTruthy();
    expect(screen.getByText(/Esta tela não tem uma dica própria/)).toBeTruthy();
  });
});

describe("painel contextual", () => {
  it("só dentro de um item de Automações ou de Agentes de IA; na lista ou em outra tela, nada", () => {
    expect(moduleOf("/chatbot/5")).toBe("automacoes");
    expect(moduleOf("/ai-agents/7/central")).toBe("agentes");
    expect(moduleOf("/ai-agents/7/editar")).toBe("agentes");
    for (const p of ["/chatbot", "/ai-agents", "/ai-agents/blocos/9", "/configuracoes", "/crm", "/tickets"]) expect(moduleOf(p), p).toBeNull();
  });

  it("só a gestão tem o painel: consultor, tutor e relacionamento num item não veem painel nem fazem pedido ao servidor", async () => {
    for (const user of [{ id: 4, profile: "user", role: "consultor" }, { id: 5, profile: "user", role: "tutor" }, { id: 7, profile: "user", role: "relacionamento" }]) {
      for (const path of ["/chatbot/12", "/ai-agents/7/central"]) {
        for (const narrow of [false, true]) {
          wrap(<ContextPanel narrow={narrow} />, { path, user });
          await act(async () => { await Promise.resolve(); await Promise.resolve(); });
          expect(screen.queryByTestId("context-panel"), `${user.role} ${path}`).toBeNull();
          expect(screen.queryByTestId("context-open")).toBeNull();
          expect(screen.queryByTestId("context-handle")).toBeNull();
          cleanup();
        }
      }
    }
    expect(api.get).not.toHaveBeenCalledWith("/flows");
    expect(api.get).not.toHaveBeenCalledWith("/ai-agents");
    // the coordination is management: it has the panel
    wrap(<ContextPanel narrow={false} />, { path: "/chatbot/12", user: { id: 2, profile: "user", role: "coordenacao", coordArea: "comercial" } });
    await waitFor(() => expect(screen.getByTestId("context-panel")).toBeTruthy());
  });

  it("Automações: os fluxos por situação, sem os do agente, com o aberto destacado e a busca", async () => {
    wrap(<ContextPanel narrow={false} />, { path: "/chatbot/2" });
    await waitFor(() => expect(screen.getByRole("navigation", { name: "Fluxos" })).toBeTruthy());
    expect(screen.getByText("Publicados (1)")).toBeTruthy();
    expect(screen.getByText("Rascunhos (1)")).toBeTruthy();
    expect(screen.queryByText("Fluxo do agente")).toBeNull();
    expect(screen.getByText("Alterações não publicadas")).toBeTruthy();
    const nav = screen.getByRole("navigation", { name: "Fluxos" });
    expect(within(nav).getByRole("link", { name: /Rascunho de teste/ }).getAttribute("aria-current")).toBe("page");
    expect(within(nav).getByRole("link", { name: /Boas-vindas do polo/ }).getAttribute("href")).toBe("/chatbot/1");
    fireEvent.change(screen.getByLabelText("Buscar em fluxos"), { target: { value: "BOAS" } });
    expect(within(nav).queryByText("Rascunho de teste")).toBeNull();
    expect(within(nav).getByText("Boas-vindas do polo")).toBeTruthy();
    fireEvent.change(screen.getByLabelText("Buscar em fluxos"), { target: { value: "zzz" } });
    expect(screen.getByText("Nada encontrado.")).toBeTruthy();
  });

  it("Agentes de IA: ligados e desligados, e o item aberto (central ou editor) fica destacado", async () => {
    wrap(<ContextPanel narrow={false} />, { path: "/ai-agents/7/editar" });
    await waitFor(() => expect(screen.getByRole("navigation", { name: "Agentes" })).toBeTruthy());
    expect(screen.getByText("Ligados (1)")).toBeTruthy();
    expect(screen.getByText("Desligados (1)")).toBeTruthy();
    expect(within(screen.getByRole("navigation", { name: "Agentes" })).getByRole("link", { name: "Agente Exemplo" }).getAttribute("aria-current")).toBe("page");
  });

  it("carregando mostra o esqueleto; erro oferece tentar de novo; vazio diz que não há", async () => {
    let release;
    api.get.mockImplementation((url) => (url === "/flows" ? new Promise((r) => { release = () => r({ data: flows }); }) : Promise.resolve({ data: prefs })));
    wrap(<ContextPanel narrow={false} />, { path: "/chatbot/1" });
    expect(screen.getByTestId("context-loading")).toBeTruthy();
    release();
    await waitFor(() => expect(screen.getByRole("navigation", { name: "Fluxos" })).toBeTruthy());
    cleanup();
    failFlows = true;
    api.get.mockImplementation((url) => (url === "/flows" ? (failFlows ? Promise.reject(new Error("x")) : Promise.resolve({ data: [] })) : Promise.resolve({ data: prefs })));
    wrap(<ContextPanel narrow={false} />, { path: "/chatbot/1" });
    await waitFor(() => expect(screen.getByText("Não foi possível carregar os fluxos.")).toBeTruthy());
    failFlows = false;
    fireEvent.click(screen.getByRole("button", { name: "Tentar de novo" }));
    await waitFor(() => expect(screen.getByText("Nenhum fluxo ainda.")).toBeTruthy());
  });

  it("recolhe e abre, e lembra a escolha por módulo e por pessoa", async () => {
    wrap(<ContextPanel narrow={false} />, { path: "/chatbot/1" });
    await waitFor(() => expect(screen.getByTestId("context-panel")).toBeTruthy());
    fireEvent.click(screen.getByRole("button", { name: "Recolher a lista de Automações" }));
    expect(screen.queryByTestId("context-panel")).toBeNull();
    expect(readFolded(1, "automacoes")).toBe(true);
    expect(readFolded(1, "agentes")).toBe(false);
    expect(readFolded(2, "automacoes")).toBe(false);
    // abrir a tela de novo (outra montagem): continua recolhida
    cleanup();
    wrap(<ContextPanel narrow={false} />, { path: "/chatbot/2" });
    expect(screen.getByTestId("context-handle")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Abrir a lista de Automações" }));
    await waitFor(() => expect(screen.getByTestId("context-panel")).toBeTruthy());
    expect(readFolded(1, "automacoes")).toBe(false);
  });

  it("no celular a lista abre em tela cheia, com Voltar, e fecha ao escolher um item", async () => {
    wrap(<ContextPanel narrow />, { path: "/chatbot/1" });
    expect(screen.queryByRole("navigation", { name: "Fluxos" })).toBeNull();
    fireEvent.click(screen.getByTestId("context-open"));
    await waitFor(() => expect(screen.getByRole("navigation", { name: "Fluxos" })).toBeTruthy());
    expect(screen.getByRole("button", { name: "Voltar" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Voltar" }));
    await waitFor(() => expect(screen.queryByRole("navigation", { name: "Fluxos" })).toBeNull());
  });
});

describe("no layout, atrás da chave ui_v2_menu", () => {
  const layout = (uiV2, path) => wrap(<LoggedInLayout><div data-testid="page">tela</div></LoggedInLayout>, { path, company: { uiV2 } });

  it("desligada (ou sem o campo): sem dica, sem botão de ajuda e sem painel", async () => {
    for (const uiV2 of [undefined, {}, { menu: false }]) {
      layout(uiV2, "/chatbot/1");
      await screen.findByTestId("page");
      await act(async () => { await Promise.resolve(); await Promise.resolve(); });
      expect(screen.queryByTestId("help-tip")).toBeNull();
      expect(screen.queryByRole("button", { name: "Ajuda desta tela" })).toBeNull();
      expect(screen.queryByTestId("context-panel")).toBeNull();
      expect(api.get).not.toHaveBeenCalledWith("/me/preferences");
      cleanup();
    }
  });

  it("ligada: dica, botão de ajuda e painel dentro de um fluxo", async () => {
    layout({ menu: true }, "/chatbot/1");
    await screen.findByTestId("page");
    await waitFor(() => expect(screen.getByTestId("help-tip")).toBeTruthy());
    expect(screen.getByRole("button", { name: "Ajuda desta tela" })).toBeTruthy();
    await waitFor(() => expect(screen.getByTestId("context-panel")).toBeTruthy());
  });
});
