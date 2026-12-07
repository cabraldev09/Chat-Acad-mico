import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter, Route } from "react-router-dom";

// Boas-vindas (ESP-025, T07), atrás da chave ui_v2_boasvindas. Dados de exemplo.
vi.mock("../services/api", () => ({ default: { get: vi.fn(), post: vi.fn(), put: vi.fn(), delete: vi.fn() } }));
vi.mock("../errors/toastError", () => ({ default: vi.fn() }));
vi.mock("react-toastify", () => ({ toast: { success: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() } }));

import api from "../services/api";
import { AuthContext } from "../context/Auth/AuthContext";
import { CompanyContext } from "../context/Company/CompanyContext";
import Entry from "../pages/GettingStarted/Entry";
import Welcome, { WelcomeRoute } from "../pages/Welcome";
import { CORE, coreDone, guideFor, nextCore } from "../pages/Welcome/welcomeModel";
import { buildMenu, flatMenu } from "../layout/menuModel";

const STEP_KEYS = ["empresa", "polos", "cursos", "propostas", "equipe", "funil", "canal", "agente", "fluxo", "lead", "campanha", "matricula"];
const PHASE = { empresa: 1, polos: 1, cursos: 1, propostas: 1, equipe: 2, funil: 2, canal: 3, agente: 3, fluxo: 3, lead: 4, campanha: 4, matricula: 4 };
const stepsWith = (okKeys) => ({ missing: 3, done: okKeys.length, total: STEP_KEYS.length, steps: STEP_KEYS.map((key) => ({ key, ok: okKeys.includes(key), count: okKeys.includes(key) ? 2 : 0, phase: PHASE[key], level: CORE.includes(key) ? "required" : "recommended" })) });
let server = stepsWith(["empresa", "polos"]);

beforeEach(() => {
  server = stepsWith(["empresa", "polos"]);
  api.get.mockImplementation((url) => (url === "/system/getting-started" ? Promise.resolve({ data: server }) : Promise.resolve({ data: {} })));
});
afterEach(() => { cleanup(); vi.clearAllMocks(); });

const USERS = {
  admin: { id: 1, profile: "admin", role: "admin" },
  coordenacao: { id: 2, profile: "user", role: "coordenacao", coordArea: "comercial" },
  consultor: { id: 4, profile: "user", role: "consultor" },
  tutor: { id: 5, profile: "user", role: "tutor" },
  relacionamento: { id: 7, profile: "user", role: "relacionamento" },
};
const mount = (ui, { user = USERS.admin, uiV2, company = {}, path = "/comece-aqui" } = {}) => render(
  <AuthContext.Provider value={{ user }}>
    <CompanyContext.Provider value={{ company: { name: "Rede Exemplo", uiV2, ...company }, loaded: true, reload: () => Promise.resolve() }}>
      <MemoryRouter initialEntries={[path]}>
        <Route path="/comece-aqui">{ui}</Route>
        <Route path="/boas-vindas">{ui}</Route>
        <Route exact path="/"><div data-testid="home">início</div></Route>
        <Route path="/configuracoes"><div data-testid="settings">configurações</div></Route>
      </MemoryRouter>
    </CompanyContext.Provider>
  </AuthContext.Provider>
);
const step = (key) => document.querySelector(`[data-step="${key}"]`);

describe("modelo das boas-vindas", () => {
  it("conta só os cinco passos do começo e acha o próximo", () => {
    const steps = stepsWith(["empresa", "cursos", "canal"]).steps;
    expect(CORE).toEqual(["empresa", "polos", "equipe", "canal", "agente"]);
    expect(coreDone(steps)).toBe(2);
    expect(nextCore(steps)).toBe("polos");
    expect(nextCore(stepsWith(CORE).steps)).toBeNull();
  });
  it("o guia de cada perfil só traz telas que o menu mostra a ele", () => {
    const toOf = (u) => guideFor(u, {}).map((g) => g.to);
    expect(toOf(USERS.consultor)).toEqual(["/tickets", "/crm", "/crm/tarefas", "/crm/propostas", "/meu-desempenho"]);
    expect(toOf(USERS.tutor)).toEqual(["/tickets", "/meus-alunos", "/analise-academica", "/estatisticas/tutoria"]);
    // relacionamento não vê o funil nem as propostas
    expect(toOf(USERS.relacionamento)).toEqual(["/tickets", "/crm/tarefas", "/quickAnswers"]);
    // um módulo fora do plano some do guia
    expect(guideFor(USERS.tutor, { modules: ["campanhas"] }).map((g) => g.to)).toEqual(["/tickets"]);
  });
});

describe("chave ui_v2_boasvindas", () => {
  it("desligada (ou sem o campo): a tela de sempre, com o título de sempre, idêntica", async () => {
    for (const uiV2 of [undefined, null, {}, { boasvindas: false }, { menu: true }]) {
      mount(<Entry />, { uiV2 });
      await waitFor(() => expect(screen.getByRole("heading", { name: "Comece aqui" })).toBeTruthy());
      expect(screen.queryByTestId("welcome-v2")).toBeNull();
      cleanup();
    }
  });
  it("ligada (ou pela chave geral): as Boas-vindas novas", async () => {
    for (const uiV2 of [{ boasvindas: true }, { all: true }]) {
      mount(<Entry />, { uiV2 });
      await waitFor(() => expect(screen.getByTestId("welcome-v2")).toBeTruthy());
      expect(screen.getByRole("heading", { name: "Boas-vindas à Rede Exemplo" })).toBeTruthy();
      cleanup();
    }
  });
  it("o endereço /boas-vindas com a chave desligada volta ao início; ligada, abre", async () => {
    mount(<WelcomeRoute />, { uiV2: { boasvindas: false }, user: USERS.consultor, path: "/boas-vindas" });
    await waitFor(() => expect(screen.getByTestId("home")).toBeTruthy());
    cleanup();
    mount(<WelcomeRoute />, { uiV2: { boasvindas: true }, user: USERS.consultor, path: "/boas-vindas" });
    await waitFor(() => expect(screen.getByTestId("welcome-v2")).toBeTruthy());
  });
});

describe("boas-vindas da gestão", () => {
  const open = (opts) => mount(<Welcome />, { uiV2: { boasvindas: true }, ...opts });

  it("mostra o progresso 'N de 5', os cinco passos e o primeiro que falta já aberto", async () => {
    open();
    await waitFor(() => expect(screen.getByTestId("welcome-progress").textContent).toBe("2 de 5"));
    expect(screen.getByRole("progressbar").getAttribute("aria-valuenow")).toBe("40");
    expect([...document.querySelectorAll("section[aria-label='Primeiros passos'] [data-step]")].map((n) => n.getAttribute("data-step"))).toEqual(CORE);
    // os feitos aparecem riscados e com a contagem; o próximo vem aberto com o botão certo
    expect(step("empresa").getAttribute("data-done")).toBe("true");
    expect(within(step("empresa")).getByText("Empresa e marca").className).toMatch(/struck/);
    expect(within(step("empresa")).getByText("Feito")).toBeTruthy();
    expect(within(step("equipe")).getByText("Próximo passo")).toBeTruthy();
    expect(within(step("equipe")).getByRole("link", { name: /Abrir Usuários/ }).getAttribute("href")).toBe("/configuracoes?secao=usuarios");
    expect(within(step("canal")).queryByRole("link")).toBeNull();
  });

  it("cada passo abre e fecha (aria-expanded) e o botão leva à tela certa", async () => {
    open();
    await waitFor(() => expect(step("canal")).toBeTruthy());
    const head = within(step("canal")).getByRole("button", { name: /Conectar um número ou canal/ });
    expect(head.getAttribute("aria-expanded")).toBe("false");
    fireEvent.click(head);
    expect(head.getAttribute("aria-expanded")).toBe("true");
    expect(within(step("canal")).getByRole("link", { name: /Abrir Conexões/ }).getAttribute("href")).toBe("/connections");
    fireEvent.click(head);
    expect(within(step("canal")).queryByRole("link")).toBeNull();
    // the link to a screen of the settings opens that screen
    fireEvent.click(within(step("equipe")).getByRole("link", { name: /Abrir Usuários/ }));
    await waitFor(() => expect(screen.getByTestId("settings")).toBeTruthy());
  });

  it("o progresso acompanha a volta de resolver um passo, sem recarregar", async () => {
    open();
    await waitFor(() => expect(screen.getByTestId("welcome-progress").textContent).toBe("2 de 5"));
    server = stepsWith(["empresa", "polos", "equipe"]);
    act(() => { window.dispatchEvent(new Event("focus")); });
    await waitFor(() => expect(screen.getByTestId("welcome-progress").textContent).toBe("3 de 5"));
    expect(step("equipe").getAttribute("data-done")).toBe("true");
    expect(within(step("canal")).getByText("Próximo passo")).toBeTruthy();
  });

  it("tudo feito: mensagem de pronto com o atalho para as conversas", async () => {
    server = stepsWith(CORE);
    open();
    await waitFor(() => expect(screen.getByTestId("welcome-progress").textContent).toBe("5 de 5"));
    expect(screen.getByRole("heading", { name: "Tudo pronto para começar" })).toBeTruthy();
    expect(screen.getByRole("link", { name: /Abrir as conversas/ }).getAttribute("href")).toBe("/tickets");
  });

  it("os outros passos ficam em 'Depois', recolhidos até pedir", async () => {
    open();
    await waitFor(() => expect(step("equipe")).toBeTruthy());
    expect(step("cursos")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /Ver os outros 7 passos/ }));
    expect(step("cursos")).toBeTruthy();
    expect(within(step("cursos")).getByRole("link", { name: /Abrir Cursos/ }).getAttribute("href")).toBe("/configuracoes?secao=cursos");
    expect(screen.getByRole("button", { name: /Esconder os outros passos/ }).getAttribute("aria-expanded")).toBe("true");
  });

  it("a coordenação vê os passos, mas o da empresa só a administração abre", async () => {
    server = stepsWith([]);
    open({ user: USERS.coordenacao });
    await waitFor(() => expect(step("empresa")).toBeTruthy());
    // the first step that is missing opens by itself
    expect(within(step("empresa")).getByText(/Quem resolve é a administração/)).toBeTruthy();
    expect(within(step("empresa")).queryByRole("link")).toBeNull();
  });

  it("carregando mostra o esqueleto; erro oferece tentar de novo", async () => {
    let release;
    api.get.mockImplementation(() => new Promise((r) => { release = () => r({ data: server }); }));
    open();
    expect(screen.getByTestId("welcome-loading")).toBeTruthy();
    release();
    await waitFor(() => expect(screen.getByTestId("welcome-v2")).toBeTruthy());
    cleanup();
    api.get.mockImplementation(() => Promise.reject(new Error("falhou")));
    open();
    await waitFor(() => expect(screen.getByText("Não foi possível carregar os primeiros passos.")).toBeTruthy());
    api.get.mockImplementation(() => Promise.resolve({ data: server }));
    fireEvent.click(screen.getByRole("button", { name: "Tentar de novo" }));
    await waitFor(() => expect(screen.getByTestId("welcome-v2")).toBeTruthy());
  });

  it("o bloco de ajuda mostra o contato do suporte da empresa, ou diz onde cadastrar (só a administração)", async () => {
    open({ company: { supportEmail: "suporte@exemplo.test", supportPhone: "(11) 3333-4444" } });
    await waitFor(() => expect(screen.getByRole("complementary", { name: "Ajuda" })).toBeTruthy());
    expect(screen.getByRole("link", { name: "suporte@exemplo.test" }).getAttribute("href")).toBe("mailto:suporte@exemplo.test");
    expect(screen.getByText(/\(11\) 3333-4444/)).toBeTruthy();
    cleanup();
    open();
    await waitFor(() => expect(screen.getByText(/Cadastre o contato do suporte em Configurações/)).toBeTruthy());
    cleanup();
    open({ user: USERS.coordenacao });
    await waitFor(() => expect(screen.getByText("Fale com a administração da sua equipe.")).toBeTruthy());
  });
});

describe("boas-vindas de quem não é da gestão", () => {
  it("vê um guia curto do próprio trabalho, sem chamar a rota dos passos de configuração e sem passo de gestão", async () => {
    mount(<Welcome />, { uiV2: { boasvindas: true }, user: USERS.consultor, path: "/boas-vindas" });
    await waitFor(() => expect(screen.getByRole("region", { name: "Seu trabalho" })).toBeTruthy());
    expect(api.get).not.toHaveBeenCalled();
    const links = within(screen.getByRole("region", { name: "Seu trabalho" })).getAllByRole("link").map((a) => a.getAttribute("href"));
    expect(links).toEqual(["/tickets", "/crm", "/crm/tarefas", "/crm/propostas", "/meu-desempenho"]);
    expect(screen.queryByTestId("welcome-progress")).toBeNull();
    expect(document.querySelector("[data-step]")).toBeNull();
  });
  it("o tutor vê o guia da tutoria", async () => {
    mount(<Welcome />, { uiV2: { boasvindas: true }, user: USERS.tutor, path: "/boas-vindas" });
    await waitFor(() => expect(screen.getByRole("region", { name: "Seu trabalho" })).toBeTruthy());
    expect(within(screen.getByRole("region", { name: "Seu trabalho" })).getByText("Meus alunos")).toBeTruthy();
    expect(screen.queryByText("Funil de captação")).toBeNull();
  });
});

describe("item do menu para quem não é da gestão", () => {
  const toOf = (user, welcomeGuide) => flatMenu(buildMenu({ user, whatsApps: [], company: {}, welcomeGuide })).filter((i) => i.id === "comece-aqui").map((i) => i.to);
  it("com a chave ligada o consultor ganha 'Comece aqui' para /boas-vindas; desligada, nada muda", () => {
    expect(toOf(USERS.consultor, true)).toEqual(["/boas-vindas"]);
    expect(toOf(USERS.consultor, false)).toEqual([]);
    expect(toOf(USERS.tutor, true)).toEqual(["/boas-vindas"]);
    // a gestão segue com o item de sempre (para /comece-aqui, quando há passos), e não ganha um segundo
    expect(toOf(USERS.admin, true)).toEqual([]);
  });
});

describe("Boas-vindas: código SIAA dos polos", () => {
  it("mostra o aviso quando o servidor manda a contagem, e nada sem pendência", async () => {
    server = { ...stepsWith(["empresa", "polos"]), siaaMissing: 2 };
    mount(<Welcome />);
    await screen.findByText("Falta o código SIAA de 2 polos");
    expect(screen.getByText("Informar os códigos").closest("a").getAttribute("href")).toBe("/configuracoes?secao=boletos");
    cleanup();
    server = { ...stepsWith(["empresa", "polos"]), siaaMissing: 0 };
    mount(<Welcome />);
    await screen.findByTestId("welcome-progress");
    expect(screen.queryByText(/Falta o código SIAA/)).toBeNull();
  });
});
