import React from "react";
import fs from "fs";
import { fileURLToPath } from "url";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { Route, Router, Switch } from "react-router-dom";
import { createMemoryHistory } from "history";
import { ThemeProvider } from "@material-ui/core/styles";
import createAppTheme from "../theme";

// Estatísticas num lugar só (T06, ui_v2_stats ligada por padrão): os itens do alto por perfil, os endereços antigos caindo no item e na
// seção certos, os estados (carregando, erro), as tabelas que viram cartões no celular e nenhuma cor solta. Dados fictícios.
vi.mock("../services/api", () => ({ default: { get: vi.fn(), post: vi.fn(), put: vi.fn() } }));
vi.mock("../services/socket-io", () => ({ default: () => ({ on: vi.fn(), off: vi.fn(), emit: vi.fn(), disconnect: vi.fn() }) }));
vi.mock("../errors/toastError", () => ({ default: vi.fn() }));
vi.mock("../config", () => ({ getBackendUrl: () => "http://api.test" }));

import api from "../services/api";
import { AuthContext } from "../context/Auth/AuthContext";
import { CompanyContext } from "../context/Company/CompanyContext";
import { StatsNav, statsItems, statsItemOf, hubSections } from "../components/StatsHub";
import StatsV2 from "../pages/Statistics/StatsV2";
import Statistics from "../pages/Statistics";
import SiteStats from "../pages/Statistics/SiteStats";
import MyPerformance from "../pages/MyPerformance";
import { FoldCard, StatTable } from "../components/analytics/StatsPage";

if (!globalThis.ResizeObserver) globalThis.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} };
if (!Element.prototype.scrollIntoView) Element.prototype.scrollIntoView = () => {};
const theme = createAppTheme("light");
const ADMIN = { id: 1, name: "Admin Exemplo", profile: "admin", role: "admin" };
const COORD = { id: 2, name: "Coord Exemplo", profile: "user", role: "coordenacao", coordArea: "comercial" };
const TUTOR = { id: 3, name: "Tutor Exemplo", profile: "user", role: "tutor" };
const CONSULTOR = { id: 4, name: "Consultor Exemplo", profile: "user", role: "consultor" };

const metrics = (over) => ({ enrollments: 0, conversion: null, feePaid: 0, monthlyContracted: 0, firstContactMinutes: null, newLeads: 0, ...over });
const TEAM = {
  consultants: [
    { user: { id: 7, name: "Ana Exemplo", poloIds: [1] }, metrics: metrics({ enrollments: 3, conversion: 30, feePaid: 300 }), series: [{ day: "2026-11-02", enrollments: 1, feePaid: 100, attendances: 4 }] },
    { user: { id: 8, name: "Bruno Exemplo", poloIds: [2] }, metrics: metrics({ enrollments: 5, conversion: 25, feePaid: 1250.5 }), series: [{ day: "2026-11-10", enrollments: 5, feePaid: 1250.5, attendances: 9 }] },
  ],
  totals: { newLeads: 40, enrollments: 8, conversion: 26.7, feePaid: 1550.5, monthlyContracted: 1750, firstContactMinutes: 20, leadsWorked: 30, proposalsSent: 6, tasksOverdue: 2 },
  previous: { totals: { newLeads: 50, enrollments: 4, conversion: 20, feePaid: 1000, monthlyContracted: 1750, firstContactMinutes: 25, leadsWorked: 20, proposalsSent: 3, tasksOverdue: 1 }, polos: [] },
  polos: [
    { poloId: 1, name: "Polo Centro", consultants: 1, totals: { enrollments: 3, feePaid: 300, conversion: 30 } },
    { poloId: 2, name: "Polo Norte", consultants: 1, totals: { enrollments: 5, feePaid: 1250.5, conversion: 25 } },
  ],
};
let team;
beforeEach(() => {
  window.localStorage.clear();
  team = () => Promise.resolve({ data: TEAM });
  api.get.mockImplementation((url) => {
    if (url === "/analytics/team") return team();
    if (url === "/analytics/reading-coaching") return Promise.resolve({ data: { consultants: [] } });
    return new Promise(() => {});
  });
});
afterEach(() => { cleanup(); vi.clearAllMocks(); });

const mount = (ui, { user = ADMIN, at = "/estatisticas", uiV2 } = {}) => {
  const history = createMemoryHistory({ initialEntries: [at] });
  const view = render(
    <ThemeProvider theme={theme}>
      <AuthContext.Provider value={{ user }}>
        <CompanyContext.Provider value={{ company: uiV2 ? { uiV2 } : {}, loaded: true, reload: () => Promise.resolve() }}>
          <Router history={history}>
            <Switch>
              <Route exact path="/estatisticas/tutoria" render={() => <div>tela da tutoria</div>} />
              <Route exact path="/meu-desempenho" render={() => <div>tela do meu desempenho</div>} />
              <Route path="/" render={() => ui} />
            </Switch>
          </Router>
        </CompanyContext.Provider>
      </AuthContext.Provider>
    </ThemeProvider>
  );
  return { ...view, history };
};
const navItems = () => within(screen.getByTestId("subnav")).getAllByRole("button").map((b) => b.textContent);

describe("itens de Estatísticas por perfil", () => {
  it("administração vê os seis; coordenação, todos menos Site; tutor e consultor não veem a barra", () => {
    expect(statsItems(ADMIN).map((i) => i.label)).toEqual(["Visão geral", "Comercial", "Atendimento", "Captação", "Tutoria", "Site"]);
    expect(statsItems(COORD).map((i) => i.key)).toEqual(["geral", "comercial", "atendimento", "captacao", "tutoria"]);
    expect(statsItems(TUTOR).map((i) => i.key)).toEqual(["tutoria"]);
    expect(statsItems(CONSULTOR)).toEqual([]);
  });

  it("os mesmos endereços que cada perfil já via (as 11 entradas de antes cabem nos itens)", () => {
    const old = hubSections(ADMIN)[0].items.map((i) => i.to);
    expect(old).toHaveLength(11);
    const keys = new Set(statsItems(ADMIN).map((i) => i.key));
    old.forEach((to) => { const [path, q] = to.split("?"); expect(keys.has(statsItemOf(path, q ? `?${q}` : ""))).toBe(true); });
  });

  it("endereços antigos caem no item certo", () => {
    expect(statsItemOf("/reports", "")).toBe("atendimento");
    expect(statsItemOf("/estatisticas", "?aba=consultores")).toBe("comercial");
    expect(statsItemOf("/estatisticas", "?aba=disparos")).toBe("comercial");
    expect(statsItemOf("/estatisticas", "?aba=mais")).toBe("geral");
    expect(statsItemOf("/estatisticas", "?aba=geral")).toBe("geral");
    expect(statsItemOf("/estatisticas/captacao/", "")).toBe("captacao");
    expect(statsItemOf("/estatisticas/site", "")).toBe("site");
  });

  it("a barra marca o item da página e leva ao endereço do item", () => {
    const { history } = mount(<StatsNav />, { at: "/reports" });
    expect(navItems()).toHaveLength(6);
    expect(screen.getByRole("button", { name: "Atendimento" }).getAttribute("aria-current")).toBe("page");
    fireEvent.click(screen.getByRole("button", { name: "Comercial" }));
    expect(`${history.location.pathname}${history.location.search}`).toBe("/estatisticas?aba=comercial");
  });

  it("coordenação não vê Site; tutor e consultor ficam sem barra", () => {
    mount(<StatsNav />, { user: COORD });
    expect(navItems()).not.toContain("Site");
    cleanup();
    mount(<StatsNav />, { user: TUTOR });
    expect(screen.queryByTestId("subnav")).toBeNull();
    cleanup();
    mount(<StatsNav />, { user: CONSULTOR });
    expect(screen.queryByTestId("subnav")).toBeNull();
  });
});

describe("Visão geral e Comercial", () => {
  it("Visão geral: seis números com a comparação, o gráfico e os rankings em tabela que vira cartão", async () => {
    mount(<StatsV2 />);
    expect(screen.getByRole("heading", { level: 1, name: "Estatísticas" })).toBeTruthy();
    await screen.findByText("+100%");
    expect(document.querySelectorAll(".ui-stat-tile")).toHaveLength(6);
    const table = screen.getByRole("table", { name: /consultores/i });
    expect(table.classList.contains("pk-stack")).toBe(true);
    within(table).getAllByRole("row").slice(1).forEach((row) => {
      const cells = row.querySelectorAll("td");
      expect(cells[0].getAttribute("data-main")).toBe("1");
      Array.from(cells).slice(1).forEach((td) => expect(td.getAttribute("data-label")).toBeTruthy());
    });
    // "Mais relatórios" são seções que abrem e fecham, não abas
    const fold = screen.getAllByRole("button", { expanded: false })[0];
    expect(fold).toBeTruthy();
  });

  it("?aba=mais abre a primeira seção de Mais relatórios", async () => {
    mount(<StatsV2 />, { at: "/estatisticas?aba=mais" });
    await waitFor(() => expect(document.querySelector("#secao-resultado .ui-fold__head").getAttribute("aria-expanded")).toBe("true"));
  });

  it("?aba=consultores abre o Comercial com a seção Consultores aberta e as outras fechadas", async () => {
    mount(<StatsV2 />, { at: "/estatisticas?aba=consultores" });
    expect(screen.getByRole("heading", { level: 1, name: "Comercial" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Comercial" }).getAttribute("aria-current")).toBe("page");
    await waitFor(() => expect(document.querySelector("#secao-consultores .ui-fold__head").getAttribute("aria-expanded")).toBe("true"));
    expect(document.querySelector("#secao-funil .ui-fold__head").getAttribute("aria-expanded")).toBe("false");
    expect(api.get).toHaveBeenCalledWith("/analytics/team", { params: expect.objectContaining({ compare: 1 }) });
  });

  it("o item Comercial (?aba=comercial) abre no alto, com todas as seções fechadas", () => {
    mount(<StatsV2 />, { at: "/estatisticas?aba=comercial" });
    expect(screen.getByRole("heading", { level: 1, name: "Comercial" })).toBeTruthy();
    document.querySelectorAll(".ui-fold__head").forEach((b) => expect(b.getAttribute("aria-expanded")).toBe("false"));
  });

  it("?aba=funil, polos, treinamento e disparos também caem no Comercial", () => {
    ["funil", "polos", "treinamento", "disparos"].forEach((aba) => {
      mount(<StatsV2 />, { at: `/estatisticas?aba=${aba}` });
      expect(screen.getByRole("heading", { level: 1, name: "Comercial" })).toBeTruthy();
      expect(document.querySelector(`#secao-${aba}`)).toBeTruthy();
      cleanup();
    });
  });

  it("carregando mostra o esqueleto; erro mostra a mensagem com Tentar de novo", async () => {
    team = () => new Promise(() => {});
    mount(<StatsV2 />);
    expect(document.querySelectorAll('.ui-stat-tile[aria-busy="true"]').length).toBe(6);
    cleanup();
    team = () => Promise.reject(new Error("fora do ar"));
    mount(<StatsV2 />, { at: "/estatisticas?aba=comercial" });
    expect(await screen.findByText(/Não foi possível carregar os números do comercial/)).toBeTruthy();
    expect(screen.getByRole("button", { name: /Tentar de novo/ })).toBeTruthy();
  });

  it("tutor vai para a Tutoria e consultor para Meu desempenho", () => {
    mount(<StatsV2 />, { user: TUTOR });
    expect(screen.getByText("tela da tutoria")).toBeTruthy();
    cleanup();
    mount(<StatsV2 />, { user: CONSULTOR });
    expect(screen.getByText("tela do meu desempenho")).toBeTruthy();
  });
});

describe("a chave ui_v2_stats", () => {
  it("ligada por padrão: Estatísticas abre a tela nova", () => {
    mount(<Statistics />);
    expect(screen.getByTestId("subnav")).toBeTruthy();
    expect(document.querySelector(".stats-hub")).toBeNull();
  });

  it("desligada: a tela de sempre, com a barra de antes", () => {
    mount(<Statistics />, { uiV2: { stats: false } });
    expect(screen.queryByTestId("subnav")).toBeNull();
    expect(document.querySelector(".stats-hub")).toBeTruthy();
  });
});

describe("Site", () => {
  it("a origem das visitas é uma tabela que vira cartão; erro com Tentar de novo", async () => {
    api.get.mockImplementation((url) => {
      if (url === "/site/stats") return Promise.resolve({ data: { days: 30, totals: { visit: 120, demo_click: 9, demo_sent: 3, rate: 2.5 }, sources: [{ source: "google", visit: 100, demo_click: 8, demo_sent: 2 }] } });
      if (url === "/site/demo-requests") return Promise.resolve({ data: { rows: [], open: 0 } });
      return new Promise(() => {});
    });
    mount(<SiteStats />, { at: "/estatisticas/site" });
    const table = await screen.findByRole("table", { name: "Visitas por origem" });
    expect(table.classList.contains("pk-stack")).toBe(true);
    expect(within(table).getByText("google").getAttribute("data-main")).toBe("1");
    expect(screen.getByRole("button", { name: "Site" }).getAttribute("aria-current")).toBe("page");
    cleanup();
    api.get.mockImplementation((url) => (url === "/site/stats" ? Promise.reject(new Error("x")) : new Promise(() => {})));
    mount(<SiteStats />, { at: "/estatisticas/site" });
    expect(await screen.findByText("Não foi possível carregar os números do site.")).toBeTruthy();
  });
});

describe("Meu desempenho", () => {
  const ME = {
    results: { now: { enrollments: 4, attendances: 20, peopleContacted: 15, leadsWorked: 12, proposalsSent: 3, gradesSent: 2, messagesSent: 90 }, before: { enrollments: 2, attendances: 20, peopleContacted: 10, leadsWorked: 6, proposalsSent: 3, messagesSent: 60 } },
    targets: {}, leads: { stages: [{ id: 1, name: "Novo", n: 3 }], open: 3, waiting: 1, stale: 0 }, insights: [], series: [{ day: "2026-11-02", enrollments: 1, attendances: 5 }],
    goals: [{ id: 1, title: "Meta de novembro", daysLeft: 10, mine: { done: 4, target: 10, pct: 40, missing: 6, pace: 0.6 } }],
    metrics: { pendingReply: 0 }, focus: { conversations: [], tasks: [], followUps: [] }, tips: [], process: { conversations: 0, steps: [] },
  };
  it("a meta no alto, o funil dele e o que treinar; sem a barra da gestão", async () => {
    api.get.mockImplementation((url) => (url === "/analytics/me/overview" ? Promise.resolve({ data: ME }) : new Promise(() => {})));
    mount(<MyPerformance />, { user: CONSULTOR, at: "/desempenho" });
    expect(await screen.findByText("Meta de novembro")).toBeTruthy();
    const sections = Array.from(document.querySelectorAll(".ui-section-card")).map((s) => s.id).filter(Boolean);
    expect(sections.slice(0, 4)).toEqual(["goal", "days", "funnel", "train"]);
    expect(sections).toContain("train");
    expect(screen.getAllByText("+100%").length).toBe(2);
    expect(screen.getAllByText("+50%").length).toBe(2);
    expect(screen.queryByTestId("subnav")).toBeNull();
  });

  it("carregando e erro", async () => {
    api.get.mockImplementation(() => new Promise(() => {}));
    mount(<MyPerformance />, { user: CONSULTOR, at: "/desempenho" });
    expect(document.querySelectorAll('.ui-stat-tile[aria-busy="true"]').length).toBe(3);
    cleanup();
    api.get.mockImplementation(() => Promise.reject(new Error("x")));
    mount(<MyPerformance />, { user: CONSULTOR, at: "/desempenho" });
    expect(await screen.findByText("Não foi possível carregar o seu desempenho agora.")).toBeTruthy();
    expect(screen.getByRole("button", { name: /Tentar de novo/ })).toBeTruthy();
  });
});

describe("peças do kit", () => {
  it("FoldCard só desenha o conteúdo depois de aberto", () => {
    render(<FoldCard id="x" title="Seção">conteúdo</FoldCard>);
    expect(screen.queryByText("conteúdo")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /Seção/ }));
    expect(screen.getByText("conteúdo")).toBeTruthy();
  });

  it("StatTable: a linha clicável abre pelo teclado", () => {
    const onRow = vi.fn();
    render(<StatTable label="Tabela" cols={[{ key: "a", label: "A" }, { key: "b", label: "B", right: true }]} rows={[{ key: 1, a: "um", b: "2" }]} onRow={onRow} rowLabel={(r) => `Abrir ${r.a}`} />);
    fireEvent.keyDown(screen.getByRole("row", { name: "Abrir um" }), { key: "Enter" });
    expect(onRow).toHaveBeenCalledTimes(1);
  });

  it("nenhuma cor solta (hex) nas telas de estatística", () => {
    const files = [
      "../pages/Statistics/StatsV2.js", "../pages/Statistics/blocks.js", "../pages/Statistics/SiteStats.js", "../pages/Reports/index.js", "../pages/Reports/MyDay.js",
      "../components/analytics/StatsPage.js", "../components/analytics/commercial.js", "../components/analytics/process.js", "../components/analytics/Management.js",
      "../components/analytics/attendanceShared.js", "../components/analytics/tutoring.js", "../components/analytics/ReadingCoaching.js", "../components/StatsHub/index.js",
    ];
    files.forEach((f) => {
      const src = fs.readFileSync(fileURLToPath(new URL(f, import.meta.url)), "utf8");
      expect({ file: f, hex: src.match(/#[0-9a-fA-F]{3,8}\b/g) }).toEqual({ file: f, hex: null });
    });
  });
});

describe("linhas clicáveis das estatísticas", () => {
  it("toda linha de tabela com clique também abre pelo teclado", async () => {
    const fs = await import("fs");
    const path = await import("path");
    const { fileURLToPath } = await import("url");
    const here = path.dirname(fileURLToPath(import.meta.url));
    for (const f of ["../pages/Statistics/blocks.js", "../components/analytics/ReadingCoaching.js", "../components/analytics/StatsPage.js"]) {
      const src = fs.readFileSync(path.resolve(here, f), "utf8");
      const rows = src.match(/<tr [^>]*onClick[^>]*>/g) || [];
      rows.forEach((tr) => expect(tr).toMatch(/tabIndex/));
    }
  });
});
