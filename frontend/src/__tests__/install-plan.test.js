import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { ThemeProvider, createTheme } from "@material-ui/core/styles";

// Plano da instalação e módulos (docs/PLANOS.md): Boletos no menu lateral já no primeiro acesso pelo plano, e o menu liga e desliga
// sem recarregar quando a chave é salva (nesta tela ou por outra pessoa, pelo socket). Dados de exemplo.
const sockets = vi.hoisted(() => []);
vi.mock("../services/api", () => ({ default: { get: vi.fn(), post: vi.fn(), put: vi.fn(), delete: vi.fn() } }));
vi.mock("../services/socket-io", () => ({
  default: () => {
    const handlers = {};
    const s = { on: vi.fn((ev, fn) => { (handlers[ev] = handlers[ev] || []).push(fn); }), off: vi.fn((ev, fn) => { handlers[ev] = (handlers[ev] || []).filter((f) => f !== fn); }), disconnect: vi.fn(), emit: vi.fn(), handlers };
    sockets.push(s);
    return s;
  },
}));
vi.mock("../errors/toastError", () => ({ default: vi.fn() }));
vi.mock("react-toastify", () => ({ toast: { success: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() } }));
vi.mock("../components/ConfirmDialog", () => ({ confirmDialog: vi.fn(() => Promise.resolve(true)), promptDialog: vi.fn(() => Promise.resolve("x")) }));
vi.mock("../components/TaskAlert", () => ({ useMyTasks: () => ({ onboarding: 0, total: 0 }) }));

import api from "../services/api";
import { AuthContext } from "../context/Auth/AuthContext";
import { WhatsAppsContext } from "../context/WhatsApp/WhatsAppsContext";
import MainListItems from "../layout/MainListItems";
import BilletSettings from "../pages/SettingsHub/BilletSettings";
import InstallPlan from "../pages/SettingsHub/InstallPlan";
import PlanUsage from "../pages/SettingsHub/PlanUsage";
import { BILLETS_CHANGED } from "../hooks/useBilletsArea";

const theme = createTheme({ sizing: { appBar: 64 }, scrollbarStyles: {}, borderRadius: { small: 8 } });
const admin = { id: 1, profile: "admin", role: "admin", queues: [] };
let area = "on";
beforeEach(() => {
  area = "on";
  sockets.length = 0;
  api.get.mockImplementation((url) => {
    if (url === "/billets/area" || url === "/billets/mine") return area === "on" ? Promise.resolve({ status: 204, data: "" }) : Promise.reject(Object.assign(new Error("404"), { response: { status: 404 } }));
    return Promise.resolve({ data: { total: 0, count: 0 } });
  });
});
afterEach(() => { cleanup(); vi.clearAllMocks(); });

const menu = (user = admin) => render(
  <ThemeProvider theme={theme}>
    <AuthContext.Provider value={{ user }}>
      <WhatsAppsContext.Provider value={{ whatsApps: [] }}>
        <MemoryRouter><MainListItems /></MemoryRouter>
      </WhatsAppsContext.Provider>
    </AuthContext.Provider>
  </ThemeProvider>
);
// the items of the menu are links (<a href>) shown as buttons of the list
const billetsLink = () => document.querySelector('a[href="/boletos"]');

describe("Boletos no menu lateral, pelo plano da instalação", () => {
  it("sem configuração salva (plano completo): o item aparece para o administrador no primeiro acesso, entre Retenção e Análise acadêmica", async () => {
    menu();
    await waitFor(() => expect(billetsLink()).toBeTruthy());
    expect(billetsLink().getAttribute("href")).toBe("/boletos");
    expect(billetsLink().textContent).toMatch(/Boletos/);
    const hrefs = [...document.querySelectorAll("a[href]")].map((a) => a.getAttribute("href"));
    const at = hrefs.indexOf("/boletos");
    expect(hrefs.indexOf("/crm/retencao")).toBeGreaterThan(-1);
    expect(hrefs.indexOf("/crm/retencao")).toBeLessThan(at);
    expect(hrefs.indexOf("/analise-academica")).toBeGreaterThan(at);
  });
  it("desligar some sem recarregar; ligar aparece sem recarregar (nesta tela pelo evento, das outras pelo socket)", async () => {
    menu();
    await waitFor(() => expect(billetsLink()).toBeTruthy());
    const checks = () => api.get.mock.calls.filter(([u]) => u === "/billets/area").length;
    const before = checks();
    area = "off";
    act(() => { window.dispatchEvent(new Event(BILLETS_CHANGED)); });
    await waitFor(() => expect(billetsLink()).toBeNull());
    expect(checks()).toBe(before + 1);
    area = "on";
    // another person saved it: the server tells every one connected, with no data
    const live = sockets.find((s) => s.handlers.billets && s.handlers.billets.length);
    expect(live).toBeTruthy();
    act(() => { live.handlers.billets.forEach((fn) => fn({ action: "area" })); });
    await waitFor(() => expect(billetsLink()).toBeTruthy());
  });
  it("consultor não pergunta nem vê; o tutor pergunta só pelos próprios alunos", async () => {
    menu({ id: 2, profile: "user", role: "consultor", queues: [] });
    await waitFor(() => expect(api.get).toHaveBeenCalled());
    expect(api.get.mock.calls.some(([u]) => /^\/billets/.test(u))).toBe(false);
    expect(billetsLink()).toBeNull();
    cleanup();
    menu({ id: 3, profile: "user", role: "tutor", queues: [] });
    await waitFor(() => expect(billetsLink()).toBeTruthy());
    expect(api.get.mock.calls.some(([u]) => u === "/billets/area")).toBe(false);
    expect(api.get.mock.calls.some(([u]) => u === "/billets/mine")).toBe(true);
  });
});

const settings = (over = {}) => ({
  switches: { billets_enabled: true, billets_templates_enabled: false, finance_consent_in_form: false, billets_qr_fallback: false },
  switchSources: { billets_enabled: "plano", billets_templates_enabled: "salvo", finance_consent_in_form: "salvo", billets_qr_fallback: "salvo" },
  plan: { id: "completo", label: "Completo", known: true },
  activeStatuses: ["0"], defaultActiveStatuses: ["0"], parseRules: { rgm: "", amount: "", due: "" }, defaultParseRules: {}, templates: {}, templateKinds: {}, templateDrafts: {},
  approvers: 1, iAmApprover: true, financeTerm: { version: "rascunho-1", text: "Texto de exemplo", draft: true }, currentStudentsWithoutOptIn: 0, currentStudentsDoc: "contrato de matrícula",
  pdfRetentionDays: 7, polos: [], ...over,
});

describe("Configurações", () => {
  it("Boletos: \"Ligada (padrão do plano)\"; desligar salva e avisa o menu na hora", async () => {
    api.get.mockImplementation((url) => (url === "/billet-settings" ? Promise.resolve({ data: settings() }) : Promise.resolve({ data: {} })));
    api.put.mockResolvedValueOnce({ data: settings({ switches: { ...settings().switches, billets_enabled: false }, switchSources: { ...settings().switchSources, billets_enabled: "salvo" } }) });
    const heard = vi.fn();
    window.addEventListener(BILLETS_CHANGED, heard);
    render(<ThemeProvider theme={theme}><BilletSettings /></ThemeProvider>);
    await screen.findByText("Ligada (padrão do plano)");
    expect(screen.getByText(/Plano da instalação: Completo/)).toBeTruthy();
    fireEvent.click(screen.getByLabelText("Ligada (padrão do plano)"));
    await screen.findByText("Desligada");
    expect(api.put).toHaveBeenCalledWith("/billet-settings", { switches: { billets_enabled: false } });
    expect(heard).toHaveBeenCalledTimes(1);
    window.removeEventListener(BILLETS_CHANGED, heard);
  });
  it("Plano e uso, áreas do plano: o plano e cada área com a origem, só leitura", async () => {
    api.get.mockImplementation((url) => (url === "/install-plan" ? Promise.resolve({ data: { plan: { id: "completo", label: "Completo", known: true }, plans: [{ id: "completo", label: "Completo" }], modules: [{ id: "boletos", label: "Boletos dos alunos", description: "Exemplo", setting: "billets_enabled", inPlan: true, on: true, source: "plano" }] } }) : Promise.resolve({ data: {} })));
    render(<ThemeProvider theme={theme}><InstallPlan /></ThemeProvider>);
    expect((await screen.findByTestId("install-plan-name")).textContent).toBe("Completo");
    expect(screen.getByTestId("module-boletos").textContent).toBe("Ligada (padrão do plano)");
    expect(screen.queryByRole("checkbox")).toBeNull();
    expect(screen.queryByTestId("install-trial")).toBeNull();
  });
  it("Plano e uso: as áreas que já vêm ligadas aparecem na mesma tela, e uma área fora de MODULOS nunca aparece como ligada", async () => {
    const install = { plan: { id: "completo", label: "Completo", known: true }, plans: [], modules: [{ id: "boletos", label: "Boletos dos alunos", description: "", setting: "billets_enabled", inPlan: true, on: true, source: "plano" }] };
    const company = (on) => ({ plan: "Profissional", usage: { users: { used: 1, limit: null }, polos: { used: 1, limit: null }, qr: { used: 0, limit: null }, official: { used: 0, limit: null } }, ai: { todayUsd: 0, dailyCapUsd: 0, resellerCapUsd: 0 }, modules: [{ key: "boletos", on }] });
    for (const [on, expected] of [[true, "Ligada (padrão do plano)"], [false, "Fora do plano contratado (não aparece no menu)"]]) {
      api.get.mockImplementation((url) => Promise.resolve({ data: url === "/install-plan" ? install : company(on) }));
      render(<ThemeProvider theme={theme}><PlanUsage /></ThemeProvider>);
      expect((await screen.findByTestId("module-boletos")).textContent).toBe(expected);
      expect(screen.getByText("Áreas que já vêm ligadas")).toBeTruthy();
      expect(screen.getByText("Plano Profissional")).toBeTruthy();
      cleanup();
    }
  });
  it("teste grátis com data de fim e limites do plano (só leitura)", async () => {
    api.get.mockImplementation(() => Promise.resolve({ data: { plan: { id: "completo", label: "Completo", known: true, status: "teste", trialEndsAt: "2026-12-11", limits: { usuarios: 5, conexoes: null } }, plans: [], modules: [] } }));
    render(<ThemeProvider theme={theme}><InstallPlan /></ThemeProvider>);
    expect((await screen.findByTestId("install-trial")).textContent).toBe("Teste grátis até 11/12/2026.");
    expect(screen.getByTestId("install-limits").textContent).toBe("Limites do plano: usuarios: 5 · conexoes: sem limite");
  });
  it("plano desconhecido aparece como tal", async () => {
    api.get.mockImplementation(() => Promise.resolve({ data: { plan: { id: "premiun", label: "premiun", known: false }, plans: [], modules: [{ id: "boletos", label: "Boletos dos alunos", description: "", setting: "billets_enabled", inPlan: false, on: false, source: "plano" }] } }));
    render(<ThemeProvider theme={theme}><InstallPlan /></ThemeProvider>);
    expect((await screen.findByTestId("install-plan-name")).textContent).toMatch(/plano desconhecido/);
    expect(screen.getByTestId("module-boletos").textContent).toBe("Desligada (padrão do plano)");
  });
});

describe("Comece aqui no menu lateral", () => {
  const startLink = () => document.querySelector('a[href="/comece-aqui"]');
  const answer = (gs, prefs = {}) => api.get.mockImplementation((url) => {
    if (url === "/system/getting-started") return Promise.resolve({ data: gs });
    if (url === "/me/preferences") return Promise.resolve({ data: prefs });
    return Promise.resolve({ data: { total: 0, count: 0 } });
  });
  it("aparece no topo para o gestor, com os obrigatórios que faltam", async () => {
    answer({ done: 3, total: 12, missing: 7 });
    menu();
    await waitFor(() => expect(startLink()).toBeTruthy());
    expect(startLink().textContent).toMatch(/Comece aqui/);
    expect(startLink().textContent).toMatch(/7/);
    const hrefs = [...document.querySelectorAll("a[href]")].map((a) => a.getAttribute("href"));
    expect(hrefs[0]).toBe("/comece-aqui");
  });
  it("sai com tudo feito ou quando a pessoa escondeu, e nunca aparece para quem não é gestor", async () => {
    answer({ done: 12, total: 12, missing: 0 });
    menu();
    await waitFor(() => expect(api.get).toHaveBeenCalledWith("/system/getting-started"));
    await act(async () => { await new Promise((r) => setTimeout(r, 20)); });
    expect(startLink()).toBeNull();
    cleanup();
    answer({ done: 3, total: 12, missing: 7 }, { gettingStartedHidden: true });
    menu();
    await waitFor(() => expect(api.get).toHaveBeenCalledWith("/me/preferences"));
    await act(async () => { await new Promise((r) => setTimeout(r, 20)); });
    expect(startLink()).toBeNull();
    cleanup();
    vi.clearAllMocks();
    answer({ done: 3, total: 12, missing: 7 });
    menu({ id: 5, profile: "user", role: "consultor", queues: [] });
    await waitFor(() => expect(document.querySelector('a[href="/tickets"]')).toBeTruthy());
    expect(startLink()).toBeNull();
    expect(api.get).not.toHaveBeenCalledWith("/system/getting-started");
  });
});
