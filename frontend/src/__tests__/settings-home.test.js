import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { Router } from "react-router-dom";
import { createMemoryHistory } from "history";
import { ThemeProvider } from "@material-ui/core/styles";
import createAppTheme from "../theme";

// Página inicial das Configurações (T06, ui_v2_config ligada por padrão): busca, um cartão por seção com como ela está, as pendências
// da Prontidão e o que cada perfil vê. Endereços antigos (?secao=captacao) continuam valendo. Dados fictícios.
vi.mock("../services/api", () => ({ default: { get: vi.fn(), post: vi.fn(), put: vi.fn(), delete: vi.fn() } }));
vi.mock("../services/socket-io", () => ({ default: () => ({ on: vi.fn(), off: vi.fn(), emit: vi.fn(), disconnect: vi.fn() }) }));
vi.mock("../errors/toastError", () => ({ default: vi.fn() }));
vi.mock("../config", () => ({ getBackendUrl: () => "http://api.test" }));
vi.mock("react-toastify", () => ({ toast: { success: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() } }));
vi.mock("../context/DarkMode", () => ({ useThemeContext: () => ({ mode: "auto", darkMode: false, chooseTheme: vi.fn(), toggleTheme: vi.fn() }) }));

import api from "../services/api";
import { AuthContext } from "../context/Auth/AuthContext";
import { CompanyContext } from "../context/Company/CompanyContext";
import { WhatsAppsContext } from "../context/WhatsApp/WhatsAppsContext";
import SettingsHub from "../pages/SettingsHub";
import { SECTIONS, visibleGroups } from "../pages/SettingsHub/groups";
import * as shim from "../icons/phosphor-shim";

if (!globalThis.ResizeObserver) globalThis.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} };
const theme = createAppTheme("light");
const ADMIN = { id: 1, name: "Admin Exemplo", email: "admin@exemplo.test", profile: "admin", role: "admin" };
const COORD = { id: 2, name: "Coord Exemplo", email: "coord@exemplo.test", profile: "user", role: "coordenacao", coordArea: "comercial" };
const READY = [
  { key: "efi", ok: false, level: "required", label: "Chave da Efí", detail: "Sem ela os boletos não saem." },
  { key: "hours", ok: false, level: "recommended", label: "Horário de atendimento", detail: "Fora do horário a IA avisa." },
  { key: "mail", ok: true, level: "recommended", label: "E-mail", detail: "" },
];
let readiness;
beforeEach(() => {
  window.localStorage.clear();
  readiness = () => Promise.resolve({ data: { items: READY } });
  api.get.mockImplementation((url) => {
    if (url === "/system/readiness") return readiness();
    if (url === "/company/plan") return Promise.resolve({ data: { usage: { users: { used: 7, limit: 10 } } } });
    if (url === "/settings") return Promise.resolve({ data: [] });
    if (url === "/crm/settings") return Promise.resolve({ data: {} });
    if (url === "/revenda/aviso-atraso") return Promise.reject(Object.assign(new Error("403"), { response: { status: 403 } }));
    return Promise.resolve({ data: { users: [], items: [] } });
  });
});
afterEach(() => { cleanup(); vi.clearAllMocks(); });

const mount = ({ user = ADMIN, path = "/configuracoes", uiV2 } = {}) => {
  const history = createMemoryHistory({ initialEntries: [path] });
  render(
    <ThemeProvider theme={theme}>
      <AuthContext.Provider value={{ user }}>
        <CompanyContext.Provider value={{ company: uiV2 ? { uiV2 } : {}, loaded: true, reload: () => Promise.resolve() }}>
          <WhatsAppsContext.Provider value={{ whatsApps: [{ id: 1, channel: "whatsapp", status: "CONNECTED" }, { id: 2, channel: "whatsapp_cloud", status: "DISCONNECTED" }] }}>
            <Router history={history}><SettingsHub /></Router>
          </WhatsAppsContext.Provider>
        </CompanyContext.Provider>
      </AuthContext.Provider>
    </ThemeProvider>
  );
  return history;
};
const home = () => screen.getByTestId("settings-home");
const card = (name) => home().querySelector(`[data-section="${name}"]`);
const links = () => [...home().querySelectorAll(".cfg-card__link")].map((b) => b.textContent);

describe("página inicial das configurações", () => {
  it("é o padrão (sem a chave na empresa): título, busca e um cartão por seção com uma frase", async () => {
    mount();
    expect(screen.getByRole("heading", { level: 1, name: "Configurações" })).toBeTruthy();
    expect(screen.getByLabelText("Buscar uma configuração")).toBeTruthy();
    for (const s of SECTIONS) {
      expect(card(s.name), s.name).toBeTruthy();
      expect(within(card(s.name)).getByRole("heading", { level: 2, name: s.name })).toBeTruthy();
      expect(within(card(s.name)).getByText(s.text)).toBeTruthy();
    }
    expect(screen.queryByRole("navigation", { name: "Grupos de configurações" })).toBeNull();
    await waitFor(() => expect(within(card("Equipe")).getByText("7 de 10 usuários do plano")).toBeTruthy());
    expect(within(card("WhatsApp e custos")).getByText("1 de 2 números conectados")).toBeTruthy();
  });

  it("cada seção tem um ícone que existe no conjunto do sistema", () => {
    const known = new Set(Object.values(shim));
    for (const s of SECTIONS) expect(known.has(s.icon), s.name).toBe(true);
  });

  it("a busca filtra os grupos pelo nome e pelas palavras de cada um, sem acento; sem resultado, diz", async () => {
    mount();
    const box = screen.getByLabelText("Buscar uma configuração");
    fireEvent.change(box, { target: { value: "boleto" } });
    expect(links()).toContain("Boletos dos alunos");
    expect(links()).not.toContain("Etiquetas");
    expect(card("Equipe")).toBeNull();
    // the pending items leave while searching
    expect(screen.queryByRole("region", { name: "Pendências" })).toBeNull();
    fireEvent.change(box, { target: { value: "HORARIO" } });
    expect(links()).toContain("Horário e prazos");
    fireEvent.change(box, { target: { value: "zzzz" } });
    expect(screen.getByRole("status").textContent).toMatch(/Nada encontrado com “zzzz”/);
  });

  it("um grupo abre pelo endereço de sempre, na moldura com a lista", async () => {
    const history = mount();
    fireEvent.click(within(card("Equipe")).getByRole("button", { name: "Etiquetas" }));
    expect(history.location.search).toBe("?secao=etiquetas");
    await waitFor(() => expect(screen.getByTestId("settings-v2")).toBeTruthy());
  });

  it("o administrador vê os cartões do sistema; a coordenação não vê nada que é só do administrador", async () => {
    mount();
    expect(links()).toEqual(expect.arrayContaining(["Pagamentos", "E-mail", "Telas novas", "Plano e uso", "API e webhooks", "Empresa e marca"]));
    cleanup();
    api.get.mockClear();
    mount({ user: COORD });
    const adminOnly = visibleGroups({ admin: true, system: true, uiV2: true }).filter((g) => g.system || g.admin && !visibleGroups({ admin: true, system: false, uiV2: true }).some((x) => x.id === g.id));
    expect(adminOnly.length).toBeGreaterThan(5);
    for (const g of adminOnly) expect(links(), g.label).not.toContain(g.label);
    expect(links()).toContain("Usuários");
    expect(links()).toContain("Rotina e tarefas padrão");
    // the coordination never asks for the plan (it is the administrator's)
    expect(api.get).not.toHaveBeenCalledWith("/company/plan");
    // a pending item it cannot fix here keeps saying what is missing, without the button to a page it does not see
    const pend = await screen.findByRole("region", { name: "Pendências" });
    await waitFor(() => expect(within(pend).getByText("Chave da Efí")).toBeTruthy(), { timeout: 3000 });
    expect(within(pend).queryByRole("button", { name: "Abrir Pagamentos" })).toBeNull();
    expect(within(pend).getByRole("button", { name: "Definir o horário" })).toBeTruthy();
  });

  it("pendências: carregando, depois o que falta (obrigatório primeiro) e o estado de cada seção", async () => {
    mount();
    const pend = screen.getByRole("region", { name: "Pendências" });
    expect(within(pend).getByLabelText("Carregando")).toBeTruthy();
    await waitFor(() => expect(within(pend).getByText("Chave da Efí")).toBeTruthy(), { timeout: 3000 });
    const rows = [...pend.querySelectorAll(".cfg-pending__row")].map((r) => r.querySelector(".cfg-pending__text").firstChild.textContent);
    expect(rows).toEqual(["Chave da Efí", "Horário de atendimento"]);
    expect(within(pend).getByRole("button", { name: "Abrir Pagamentos" }).getAttribute("href")).toBe("/configuracoes?secao=pagamentos");
    expect(within(card("Matrícula")).getByText("Falta: Chave da Efí").closest("[data-tone]").getAttribute("data-tone")).toBe("lost");
    expect(within(card("Sistema")).getByText("Tudo em ordem")).toBeTruthy();
  });

  it("pendências: se a conferência falha, diz isso e tenta de novo; o resto da página continua", async () => {
    readiness = () => Promise.reject(new Error("rede"));
    mount();
    const pend = screen.getByRole("region", { name: "Pendências" });
    await waitFor(() => expect(within(pend).getByRole("alert").textContent).toMatch(/Não foi possível conferir as pendências agora/), { timeout: 3000 });
    expect(card("Equipe")).toBeTruthy();
    readiness = () => Promise.resolve({ data: { items: READY } });
    fireEvent.click(within(pend).getByRole("button", { name: "Tentar de novo" }));
    await waitFor(() => expect(within(pend).getByText("Chave da Efí")).toBeTruthy(), { timeout: 3000 });
  });
});

describe("endereços antigos das configurações", () => {
  it("?secao=captacao vai para o formulário de captação (o nome de hoje)", async () => {
    const history = mount({ path: "/configuracoes?secao=captacao" });
    await waitFor(() => expect(history.location.search).toBe("?secao=formularios"));
    await waitFor(() => expect(screen.getByRole("heading", { level: 2, name: "Formulário de captação" })).toBeTruthy());
  });

  it("?secao=meta e ?secao=custos vão para os limites; ?secao=modelos abre os modelos da Meta", async () => {
    let history = mount({ path: "/configuracoes?secao=meta" });
    await waitFor(() => expect(history.location.search).toBe("?secao=limites"));
    cleanup();
    history = mount({ path: "/configuracoes?secao=custos" });
    await waitFor(() => expect(history.location.search).toBe("?secao=limites"));
    cleanup();
    history = mount({ path: "/configuracoes?secao=modelos" });
    await waitFor(() => expect(screen.getByRole("heading", { level: 2, name: "Modelos da Meta" })).toBeTruthy());
    expect(history.location.search).toBe("?secao=modelos");
  });

  it("um grupo que não existe, ou que o perfil não abre, cai na página inicial", async () => {
    mount({ path: "/configuracoes?secao=nao-existe" });
    expect(home()).toBeTruthy();
    cleanup();
    mount({ user: COORD, path: "/configuracoes?secao=pagamentos" });
    expect(home()).toBeTruthy();
    expect(screen.queryByRole("heading", { level: 2, name: "Pagamentos" })).toBeNull();
  });

  it("com a chave desligada, o endereço antigo leva à moldura de sempre", async () => {
    const history = mount({ path: "/configuracoes?secao=captacao", uiV2: { config: false } });
    await waitFor(() => expect(history.location.search).toBe("?secao=formularios"));
    expect(screen.queryByTestId("settings-home")).toBeNull();
    expect(screen.getByRole("navigation", { name: "Grupos de configurações" })).toBeTruthy();
  });
});
