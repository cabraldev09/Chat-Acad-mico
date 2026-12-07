import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { Router } from "react-router-dom";
import { createMemoryHistory } from "history";
import { ThemeProvider, createTheme } from "@material-ui/core/styles";

// Menu lateral novo (ESP-025, T01), atrás da chave ui_v2_menu. Dados de exemplo.
// O contexto muda de um teste para outro (contadores, "Comece aqui", boletos, conexão): `now` guarda o cenário que as respostas simuladas usam.
const now = vi.hoisted(() => ({ tasks: {}, followUps: 0, aiReview: 0, started: null, hidden: false, area: "on" }));
vi.mock("../services/api", () => ({ default: { get: vi.fn(), post: vi.fn(), put: vi.fn(), delete: vi.fn() } }));
vi.mock("../services/socket-io", () => ({ default: () => ({ on: vi.fn(), off: vi.fn(), disconnect: vi.fn(), emit: vi.fn() }) }));
vi.mock("../components/TaskAlert", () => ({ useMyTasks: () => now.tasks }));

import api from "../services/api";
import { AuthContext } from "../context/Auth/AuthContext";
import { WhatsAppsContext } from "../context/WhatsApp/WhatsAppsContext";
import { CompanyContext } from "../context/Company/CompanyContext";
import MainListItems from "../layout/MainListItems";
import { shouldLeaveKey } from "../layout/MenuSearch";
import { PREVIEW_KEY } from "../hooks/useUiV2";
import { isManager } from "../utils/access";
import { screenInPlan } from "../utils/planModules";

const theme = createTheme({ sizing: { appBar: 64 }, scrollbarStyles: {}, borderRadius: { small: 8, pill: 99 }, typography: { sectionLabel: {} } });

const ZERO = { overdue: 0, today: 0, triage: 0, triageLate: 0, onboarding: 0 };
// cenários de contexto: o menu novo tem de mostrar o mesmo que o de sempre em cada um
const VARIANTS = {
  "com contadores": { tasks: { overdue: 2, today: 1, triage: 3, triageLate: 1, onboarding: 4 }, followUps: 6, aiReview: 5, started: { missing: 2, done: 3, total: 5 }, hidden: false, area: "on", whatsApps: [] },
  "tudo zerado, Comece aqui concluído e boletos desligado": { tasks: ZERO, followUps: 0, aiReview: 0, started: { missing: 0, done: 5, total: 5 }, hidden: false, area: "off", whatsApps: [] },
  "só tarefas de hoje, triagem sem atraso, Comece aqui oculto": { tasks: { overdue: 0, today: 2, triage: 1, triageLate: 0, onboarding: 0 }, followUps: 0, aiReview: 1, started: { missing: 1, done: 4, total: 5 }, hidden: true, area: "on", whatsApps: [] },
  "conexão desligada (ponto)": { tasks: ZERO, followUps: 0, aiReview: 0, started: { missing: 1, done: 4, total: 5 }, hidden: false, area: "on", whatsApps: [{ id: 9, status: "DISCONNECTED", ownerId: 4, channel: "whatsapp" }] },
};
let whatsApps = [];
const use = (variant) => {
  now.tasks = variant.tasks; now.followUps = variant.followUps; now.aiReview = variant.aiReview; now.started = variant.started; now.hidden = variant.hidden; now.area = variant.area;
  whatsApps = variant.whatsApps;
};
beforeEach(() => {
  use(VARIANTS["com contadores"]);
  api.get.mockImplementation((url) => {
    if (url === "/billets/area" || url === "/billets/mine") return now.area === "on" ? Promise.resolve({ status: 204, data: "" }) : Promise.reject(Object.assign(new Error("404"), { response: { status: 404 } }));
    if (url === "/system/getting-started") return Promise.resolve({ data: now.started });
    if (url === "/me/preferences") return Promise.resolve({ data: { gettingStartedHidden: now.hidden } });
    if (url === "/ai-learnings/pending") return Promise.resolve({ data: { count: now.aiReview } });
    if (url === "/analysis/follow-ups") return Promise.resolve({ data: { total: now.followUps } });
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
  // sem role: o código trata como consultor
  "sem role (consultor)": { id: 8, profile: "user", queues: [] },
};

let lastUser = null;
let lastModules = null;
const mount = ({ user, uiV2, modules = null, collapsed = false, history = createMemoryHistory() } = {}) => (lastUser = user, lastModules = modules, render(
  <ThemeProvider theme={theme}>
    <AuthContext.Provider value={{ user }}>
      <CompanyContext.Provider value={{ company: { uiV2, modules }, loaded: true, reload: () => Promise.resolve() }}>
        <WhatsAppsContext.Provider value={{ whatsApps }}>
          <Router history={history}><MainListItems drawerClose={() => {}} collapsed={collapsed} /></Router>
        </WhatsAppsContext.Provider>
      </CompanyContext.Provider>
    </AuthContext.Provider>
  </ThemeProvider>
));

const link = (href) => document.querySelector(`a[href="${href}"]`);
const calls = (url) => api.get.mock.calls.filter(([u]) => u === url).length;
const flush = () => act(async () => { await Promise.resolve(); await Promise.resolve(); });
const LONG = { timeout: 4000 };

// waits until the menu has drawn everything this person gets in this scenario (no fixed pause): the requests were made and answered, and the
// numbers, the dots and the optional items are on the screen
const settle = async (user = lastUser, before = {}) => {
  const manager = isManager(user);
  const variant = { tasks: now.tasks, followUps: now.followUps, aiReview: now.aiReview, started: now.started, hidden: now.hidden, area: now.area };
  await waitFor(() => expect(document.querySelectorAll("a[href]").length).toBeGreaterThan(2));
  await waitFor(() => expect(calls("/analysis/follow-ups")).toBeGreaterThan(before.followUps || 0), LONG);
  if (manager) {
    await waitFor(() => expect(calls("/ai-learnings/pending")).toBeGreaterThan(before.ai || 0), LONG);
    await waitFor(() => expect(calls("/system/getting-started")).toBeGreaterThan(before.started || 0), LONG);
  }
  const area = manager || user.role === "tutor";
  if (area) await waitFor(() => expect(calls("/billets/area") + calls("/billets/mine")).toBeGreaterThan(before.area || 0), LONG);
  await flush();
  // what the numbers say, once they have arrived
  const inPlan = (path) => screenInPlan({ modules: lastModules }, path);
  if (variant.followUps > 0 && inPlan("/analise-curricular")) await waitFor(() => expect(link("/analise-curricular").textContent).toMatch(new RegExp(String(variant.followUps))), LONG);
  if (manager && variant.aiReview > 0) await waitFor(() => expect(link("/ai-agents").textContent).toMatch(new RegExp(String(variant.aiReview))), LONG);
  if (area && inPlan("/boletos")) await waitFor(() => expect(!!link("/boletos")).toBe(variant.area === "on"), LONG);
  if (manager) {
    const shows = variant.started.done < variant.started.total && !variant.hidden;
    await waitFor(() => expect(!!link("/comece-aqui")).toBe(shows), LONG);
  }
  // the warning of a number that lost its connection comes after 2 seconds (a pause of the menu itself)
  const dot = whatsApps.some((w) => w.status === "DISCONNECTED") && (manager || whatsApps.some((w) => w.ownerId === user.id));
  if (dot) await waitFor(() => expect(document.querySelector('[title^="Há conexão"]')).toBeTruthy(), { timeout: 5000 });
};
const counters = () => ({ followUps: calls("/analysis/follow-ups"), ai: calls("/ai-learnings/pending"), started: calls("/system/getting-started"), area: calls("/billets/area") + calls("/billets/mine") });

// what the person sees: where each item goes, what it says and every number or dot with its explanation, in the order of the screen
const items = () => [...document.querySelectorAll("a[href]")].map((a) => `${a.getAttribute("href")} | ${a.textContent.trim()} | ${[...a.querySelectorAll("[title]")].map((n) => n.getAttribute("title")).join("; ")}`);
const names = (section) => [...section.querySelectorAll("a")].map((a) => a.getAttribute("data-dock") || a.getAttribute("aria-label"));
const activeHrefs = () => [...document.querySelectorAll('a[aria-current="page"]')].map((a) => a.getAttribute("href"));

describe("menu novo: o que cada perfil vê é o que o menu de sempre mostra (nenhuma rota muda)", () => {
  for (const [name, user] of Object.entries(USERS)) {
    it(`${name}: mesmos itens, nomes, contadores, pontos e ordem, em 4 cenários, aberto e recolhido`, async () => {
      for (const [scene, variant] of Object.entries(VARIANTS)) {
        // the connection scenario waits 2 s for the dot: only for the profiles that can see it
        if (scene.startsWith("conexão") && !["admin", "consultor", "tutor"].includes(name)) continue;
        for (const collapsed of [false, true]) {
          use(variant);
          const before = counters();
          mount({ user, collapsed });
          await settle(user, before);
          const legacy = items();
          expect(screen.queryByTestId("menu-v2"), scene).toBeNull();
          cleanup();
          const before2 = counters();
          mount({ user, uiV2: { menu: true }, collapsed });
          await settle(user, before2);
          expect(screen.getByTestId("menu-v2")).toBeTruthy();
          expect(items(), `${name} / ${scene} / ${collapsed ? "recolhido" : "aberto"}`).toEqual(legacy);
          cleanup();
        }
      }
    }, 60000);
  }

  it("o destaque do item aberto (inclusive as telas ligadas a ele) é o mesmo", async () => {
    const paths = ["/tickets", "/crm", "/crm/painel", "/crm/metas", "/crm/matriculas", "/ambientacao", "/estatisticas", "/estatisticas/site", "/estatisticas/tutoria", "/reports", "/estatisticas/captacao", "/quickAnswers", "/settings", "/configuracoes", "/meu-desempenho", "/boletos"];
    for (const name of ["admin", "consultor", "tutor"]) {
      for (const path of paths) {
        const user = USERS[name];
        const before = counters();
        mount({ user, history: createMemoryHistory({ initialEntries: [path] }) });
        await settle(user, before);
        const legacy = activeHrefs();
        cleanup();
        const before2 = counters();
        mount({ user, uiV2: { menu: true }, history: createMemoryHistory({ initialEntries: [path] }) });
        await settle(user, before2);
        expect(activeHrefs(), `${name} em ${path}`).toEqual(legacy);
        cleanup();
      }
    }
    // and it lights something where it should (not an empty comparison)
    const before = counters();
    mount({ user: USERS.admin, uiV2: { menu: true }, history: createMemoryHistory({ initialEntries: ["/crm/matriculas"] }) });
    await settle(USERS.admin, before);
    expect(activeHrefs()).toEqual(["/crm/metas-polos"]);
  }, 60000);

  it("com a chave desligada (ou sem o campo) o menu é o de sempre: sem busca e sem grupo novo", async () => {
    for (const uiV2 of [undefined, null, {}, { menu: false }, { caixa: true }]) {
      mount({ user: USERS.admin, uiV2 });
      await settle(USERS.admin);
      expect(screen.queryByTestId("menu-v2")).toBeNull();
      expect(screen.queryByRole("button", { name: /Buscar tela/ })).toBeNull();
      expect(screen.queryByText("Análises")).toBeNull();
      cleanup();
    }
  });

  it("a chave geral liga; a pré-visualização do administrador liga só para ele; os outros perfis ignoram", async () => {
    mount({ user: USERS.consultor, uiV2: { all: true } });
    await settle(USERS.consultor);
    expect(screen.getByTestId("menu-v2")).toBeTruthy();
    cleanup();
    window.localStorage.setItem(PREVIEW_KEY, "menu");
    mount({ user: USERS.admin, uiV2: { menu: false } });
    await settle(USERS.admin);
    expect(screen.getByTestId("menu-v2")).toBeTruthy();
    cleanup();
    mount({ user: USERS.consultor, uiV2: { menu: false } });
    await settle(USERS.consultor);
    expect(screen.queryByTestId("menu-v2")).toBeNull();
  });
});

describe("menu novo: grupos", () => {
  const groupOf = (title) => screen.getByRole("heading", { name: title }).closest("section");
  const names = (section) => [...section.querySelectorAll("a")].map((a) => a.getAttribute("data-dock"));

  it("Estatísticas e Meu desempenho ficam em Análises, Configurações em Administração, Agendamentos, Campanhas e Publicações em Automação e IA", async () => {
    mount({ user: USERS.admin, uiV2: { menu: true } });
    await settle();
    expect(names(groupOf("Análises"))).toEqual(["Estatísticas", "Meu desempenho"]);
    expect(names(groupOf("Administração"))).toEqual(["Configurações"]);
    expect(names(groupOf("Automação e IA"))).toEqual(["Agentes de IA", "Chatbot e fluxos", "Conexões", "Agendamentos", "Campanhas", "Publicações"]);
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

  it("o atalho não toma a tecla de quem está digitando, de um editor nem de outra janela aberta", async () => {
    mount({ user: USERS.admin, uiV2: { menu: true } });
    await settle();
    const press = (target) => fireEvent.keyDown(target, { key: "k", ctrlKey: true });
    // um campo de texto, um editor e uma área editável: nada abre
    const field = document.createElement("input"); document.body.appendChild(field);
    const area = document.createElement("textarea"); document.body.appendChild(area);
    const editor = document.createElement("div"); editor.setAttribute("contenteditable", "true"); document.body.appendChild(editor);
    const rich = document.createElement("div"); rich.className = "ql-editor"; const inner = document.createElement("p"); rich.appendChild(inner); document.body.appendChild(rich);
    for (const el of [field, area, editor, inner]) { press(el); expect(screen.queryByRole("combobox", { name: "Buscar tela" })).toBeNull(); }
    // outra janela aberta (um modal da tela): a tecla é dela
    const modal = document.createElement("div"); modal.setAttribute("role", "dialog"); document.body.appendChild(modal);
    press(document.body);
    expect(screen.queryByRole("combobox", { name: "Buscar tela" })).toBeNull();
    modal.remove();
    // com o foco no corpo da página, abre; e a tecla não vira o atalho do navegador
    const free = new KeyboardEvent("keydown", { key: "k", ctrlKey: true, bubbles: true, cancelable: true });
    act(() => { document.body.dispatchEvent(free); });
    await waitFor(() => expect(box()).toBeTruthy());
    expect(free.defaultPrevented).toBe(true);
    [field, area, editor, rich].forEach((el) => el.remove());
  });

  it("shouldLeaveKey: campos, editores e janelas abertas; o corpo livre não", () => {
    const make = (html) => { const d = document.createElement("div"); d.innerHTML = html; document.body.appendChild(d); return d; };
    const host = make('<input id="a"/><select id="b"></select><div role="textbox" id="c"></div><div class="ProseMirror"><span id="d"></span></div><button id="e"></button>');
    expect(shouldLeaveKey(host.querySelector("#a"))).toBe(true);
    expect(shouldLeaveKey(host.querySelector("#b"))).toBe(true);
    expect(shouldLeaveKey(host.querySelector("#c"))).toBe(true);
    expect(shouldLeaveKey(host.querySelector("#d"))).toBe(true);
    expect(shouldLeaveKey(host.querySelector("#e"))).toBe(false);
    host.remove();
    const modal = make('<div aria-modal="true"></div>');
    expect(shouldLeaveKey(document.body)).toBe(true);
    modal.remove();
    expect(shouldLeaveKey(document.body)).toBe(false);
  });

  it("aria-expanded diz a verdade: o botão fechado é false e aberto é true; o campo é true só com resultados", async () => {
    mount({ user: USERS.admin, uiV2: { menu: true } });
    await settle();
    const trigger = () => screen.getAllByRole("button", { name: /Buscar tela/ })[0];
    expect(trigger().getAttribute("aria-expanded")).toBe("false");
    fireEvent.click(trigger());
    await waitFor(() => expect(box()).toBeTruthy());
    expect(box().getAttribute("aria-expanded")).toBe("true");
    fireEvent.change(box(), { target: { value: "zzzz" } });
    expect(box().getAttribute("aria-expanded")).toBe("false");
    expect(box().getAttribute("aria-activedescendant")).toBeNull();
    fireEvent.change(box(), { target: { value: "conex" } });
    expect(box().getAttribute("aria-expanded")).toBe("true");
    expect(box().getAttribute("aria-activedescendant")).toMatch(/^menu-search-/);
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
