import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter, Route, Switch } from "react-router-dom";

vi.mock("../services/api", () => ({ default: { get: vi.fn(), post: vi.fn(), put: vi.fn() } }));
vi.mock("../services/socket-io", () => ({ default: () => ({ on: vi.fn(), emit: vi.fn(), off: vi.fn(), disconnect: vi.fn() }) }));
vi.mock("../errors/toastError", () => ({ default: vi.fn() }));
vi.mock("../utils/saveBlob", () => ({ downloadFile: vi.fn(() => Promise.resolve(true)) }));
vi.mock("react-toastify", () => ({ toast: { success: vi.fn(), info: vi.fn(), error: vi.fn() } }));

import api from "../services/api";
import { downloadFile } from "../utils/saveBlob";
import { AuthContext } from "../context/Auth/AuthContext";
import { CompanyContext } from "../context/Company/CompanyContext";
import Painel from "../pages/Painel";
import { buildMenu } from "../layout/menuModel";
import { duration, levelOf, peakOf, periodDates } from "../pages/Painel/parts";

// T03 (painel): dados fictícios
const USERS = {
  admin: { id: 1, name: "Admin Teste", profile: "admin", role: "admin" },
  consultor: { id: 5, name: "Consultor Teste", profile: "user", role: "consultor" },
};
const heat = Array.from({ length: 7 }, () => Array.from({ length: 24 }, () => 0));
heat[2][14] = 3;
heat[4][9] = 1;
const ATT = {
  period: null, scope: "all", poloId: null,
  polos: [{ id: 3, name: "Polo Fictício A" }, { id: 4, name: "Polo Fictício B" }],
  totals: { started: 12, finished: 7, inProgress: 3, waiting: 2, avgReplySeconds: 540, avgStartSeconds: 1500, avgDurationSeconds: 7800 },
  perDay: [], replyByDay: [], heat,
  byQueue: [{ id: 1, name: "Fila Fictícia", started: 12, finished: 7, inProgress: 3, waiting: 2, avgReplySeconds: 540, avgStartSeconds: 1500, avgDurationSeconds: 7800 }],
  byUser: [{ id: 5, name: "Consultor Teste", started: 12, finished: 7, inProgress: 3, waiting: 2, avgReplySeconds: 540, avgStartSeconds: 1500, avgDurationSeconds: 7800 }],
  byConnection: [{ id: 1, name: "Número Fictício", channel: "whatsapp", started: 12 }],
  byChannel: [{ channel: "whatsapp", started: 12 }],
  live: [{ ticketId: 77, status: "pending", contactName: "Contato Fictício", queueName: "Fila Fictícia", userName: null, waitingSeconds: 300, durationSeconds: 300 }],
};
const ACT = {
  period: null, scope: "all", poloId: null, polos: [],
  totals: { total: 4, open: 1, done: 2, late: 1, avgDoneSeconds: 3600 },
  doneByDay: [], byUser: [{ id: 5, name: "Consultor Teste", total: 4, open: 1, done: 2, late: 1, avgDoneSeconds: 3600 }],
  byType: [{ type: "ligar", name: "Ligação", total: 4, open: 1, done: 2, late: 1, avgDoneSeconds: 3600 }],
};
// the server answers for the period asked (the screen checks it before showing the numbers)
const answer = (body) => (url, { params }) => Promise.resolve({ data: { ...body, period: { from: params.from, to: params.to }, poloId: params.poloId ? Number(params.poloId) : null } });
let fail = false;
beforeEach(() => {
  fail = false;
  api.get.mockReset();
  api.get.mockImplementation((url, opts) => {
    if (url === "/goals/semesters") return Promise.resolve({ data: [] });
    if (fail) return Promise.reject(new Error("fora do ar"));
    if (url === "/painel/atendimento") return answer(ATT)(url, opts);
    if (url === "/painel/atividades") return answer(ACT)(url, opts);
    return Promise.resolve({ data: {} });
  });
});
afterEach(() => { cleanup(); window.localStorage.clear(); });

const mount = ({ user = USERS.admin, uiV2 = { dashboard: true }, path = "/painel", company } = {}) => render(
  <MemoryRouter initialEntries={[path]}>
    <AuthContext.Provider value={{ user }}>
      <CompanyContext.Provider value={{ company: company || { uiV2 }, loaded: true, reload: () => Promise.resolve() }}>
        <Switch>
          <Route exact path="/painel" component={Painel} />
          <Route path="/" render={() => <div>tela de sempre</div>} />
        </Switch>
      </CompanyContext.Provider>
    </AuthContext.Provider>
  </MemoryRouter>
);
const calls = (url) => api.get.mock.calls.filter((c) => c[0] === url);

describe("painel (T03) atrás da chave ui_v2_dashboard", () => {
  it("com a chave desligada (ou sem o campo) a rota manda para a tela de sempre e nada é pedido", async () => {
    for (const uiV2 of [undefined, null, {}, { dashboard: false }, { menu: true }]) {
      mount({ company: { uiV2 } });
      expect(screen.queryByText("tela de sempre"), JSON.stringify(uiV2)).toBeTruthy();
      cleanup();
    }
    expect(calls("/painel/atendimento").length).toBe(0);
  });

  it("o item Painel só existe no menu com a chave, no alto de Análises, para todos os perfis", () => {
    for (const user of Object.values(USERS)) {
      const off = buildMenu({ user, whatsApps: [], company: {} });
      expect(off.flatMap((g) => g.items).some((i) => i.to === "/painel")).toBe(false);
      const on = buildMenu({ user, whatsApps: [], company: {}, dashboard: true });
      const analises = on.find((g) => g.id === "analises");
      expect(analises.items[0].to).toBe("/painel");
      expect(analises.items[0].label).toBe("Painel");
    }
  });

  it("mostra os números do período, o mapa de calor com o pico em texto e as conversas em andamento", async () => {
    mount();
    expect(screen.getByRole("heading", { name: "Painel" })).toBeTruthy();
    // skeleton first, then the numbers
    expect(document.querySelector('[data-stat="started"][aria-busy="true"]')).toBeTruthy();
    await waitFor(() => expect(document.querySelector('[data-stat="started"] .pn-stat-value').textContent).toBe("12"));
    expect(document.querySelector('[data-stat="reply"] .pn-stat-value').textContent).toBe("9 min");
    expect(document.querySelector('[data-stat="duration"] .pn-stat-value').textContent).toBe("2 h 10 min");
    // the three times are clock time, and the screen says so (nothing about business hours)
    for (const k of ["reply", "start", "duration"]) expect(document.querySelector(`[data-stat="${k}"] .pn-stat-hint`).textContent).toMatch("tempo corrido");
    expect(document.body.textContent).not.toMatch("horário de atendimento");
    expect(screen.getByText("Mais movimento: Terça, das 14h às 15h (3).")).toBeTruthy();
    expect(screen.getByLabelText("Terça, 14h: 3").getAttribute("data-level")).toBe("4");
    expect(screen.getByLabelText("Quinta, 09h: 1").getAttribute("data-level")).toBe("2");
    expect(screen.getByLabelText("Domingo, 00h: 0").getAttribute("data-level")).toBe("0");
    const live = document.querySelector('[data-block="live"]');
    expect(within(live).getByText("Contato Fictício")).toBeTruthy();
    expect(within(live).getByText("Aguardando")).toBeTruthy();
    expect(within(live).getByLabelText("Abrir a conversa #77").getAttribute("href")).toBe("/tickets/77");
  });

  it("trocar o polo pede de novo com o polo; a planilha é só do administrador e leva período, polo e aba", async () => {
    mount();
    await waitFor(() => expect(screen.getByLabelText("Polo")).toBeTruthy());
    const before = calls("/painel/atendimento").length;
    fireEvent.change(screen.getByLabelText("Polo"), { target: { value: "4" } });
    await waitFor(() => expect(calls("/painel/atendimento").length).toBe(before + 1));
    expect(calls("/painel/atendimento").slice(-1)[0][1].params.poloId).toBe("4");
    fireEvent.click(screen.getByText("Baixar planilha"));
    await waitFor(() => expect(downloadFile).toHaveBeenCalled());
    const [path, params] = downloadFile.mock.calls[0];
    expect(path).toBe("/painel/exportar.csv");
    expect(params).toMatchObject({ poloId: "4", aba: "atendimento", range: "custom" });
    cleanup();
    mount({ user: USERS.consultor });
    await waitFor(() => expect(document.querySelector('[data-stat="started"] .pn-stat-value')).toBeTruthy());
    expect(screen.queryByText("Baixar planilha")).toBeNull();
  });

  it("erro: cada bloco avisa e tenta de novo sem recarregar a página", async () => {
    fail = true;
    mount();
    await waitFor(() => expect(screen.getAllByRole("alert").length).toBeGreaterThan(0));
    const before = calls("/painel/atendimento").length;
    fail = false;
    fireEvent.click(screen.getAllByText("Tentar de novo")[0]);
    await waitFor(() => expect(calls("/painel/atendimento").length).toBe(before + 1));
    await waitFor(() => expect(document.querySelector('[data-stat="started"] .pn-stat-value').textContent).toBe("12"));
    expect(screen.queryAllByRole("alert").length).toBe(0);
  });

  it("vazio: sem conversas no período, cada bloco diz que não há nada", async () => {
    api.get.mockImplementation((url, opts) => (url === "/goals/semesters" ? Promise.resolve({ data: [] }) : answer({ ...ATT, totals: { started: 0, finished: 0, inProgress: 0, waiting: 0, avgReplySeconds: null, avgStartSeconds: null, avgDurationSeconds: null }, byQueue: [], byUser: [], byConnection: [], byChannel: [], live: [], heat: Array.from({ length: 7 }, () => Array(24).fill(0)) })(url, opts)));
    mount();
    await waitFor(() => expect(screen.getAllByText("Nada no período.").length).toBeGreaterThan(3));
    expect(screen.getByText("Nenhuma conversa aberta agora.")).toBeTruthy();
    expect(document.querySelector('[data-stat="reply"] .pn-stat-value').textContent).toBe("sem dado");
  });

  it("aba Atividades: pede as tarefas, mostra atrasadas com texto e troca quantidade por tempo", async () => {
    mount({ path: "/painel?aba=atividades" });
    await waitFor(() => expect(document.querySelector('[data-stat="act-total"] .pn-stat-value').textContent).toBe("4"));
    expect(calls("/painel/atividades").length).toBeGreaterThan(0);
    expect(calls("/painel/atendimento").length).toBe(0);
    expect(screen.getByRole("tab", { name: "Atividades" }).getAttribute("aria-selected")).toBe("true");
    const block = document.querySelector('[data-block="act-by-type"]');
    expect(within(block).getByText("4")).toBeTruthy();
    fireEvent.click(within(block).getByText("Tempo médio"));
    expect(within(block).getByText("1 h")).toBeTruthy();
    // the tabs answer to the arrows of the keyboard
    fireEvent.keyDown(screen.getByRole("tab", { name: "Atividades" }), { key: "ArrowLeft" });
    await waitFor(() => expect(screen.getByRole("tab", { name: "Atendimento" }).getAttribute("aria-selected")).toBe("true"));
  });
});

describe("painel: período", () => {
  it("hoje, 7, 15 e 30 dias contam o dia de hoje; o intervalo aceita as datas em qualquer ordem", () => {
    const now = new Date(2026, 11, 7, 15, 0);
    expect(periodDates({ kind: "today" }, now)).toEqual({ from: "2026-12-07", to: "2026-12-07" });
    expect(periodDates({ kind: "7" }, now)).toEqual({ from: "2026-12-01", to: "2026-12-07" });
    expect(periodDates({ kind: "15" }, now)).toEqual({ from: "2026-11-23", to: "2026-12-07" });
    expect(periodDates({ kind: "30" }, now)).toEqual({ from: "2026-11-08", to: "2026-12-07" });
    expect(periodDates({ kind: "custom", from: "2026-12-05", to: "2026-11-20" }, now)).toEqual({ from: "2026-11-20", to: "2026-12-05" });
  });

  it("trocar o período pede de novo com as datas; o intervalo mostra as duas datas", async () => {
    mount();
    await waitFor(() => expect(document.querySelector('[data-stat="started"] .pn-stat-value').textContent).toBe("12"));
    const first = calls("/painel/atendimento").slice(-1)[0][1].params;
    fireEvent.click(screen.getByRole("button", { name: "15 dias" }));
    await waitFor(() => expect(calls("/painel/atendimento").slice(-1)[0][1].params.from).not.toBe(first.from));
    expect(screen.getByRole("button", { name: "15 dias" }).getAttribute("aria-pressed")).toBe("true");
    fireEvent.click(screen.getByRole("button", { name: "Intervalo" }));
    fireEvent.change(screen.getByLabelText("De"), { target: { value: "2026-11-02" } });
    await waitFor(() => expect(calls("/painel/atendimento").slice(-1)[0][1].params.from).toBe("2026-11-02"));
    expect(screen.getByLabelText("Até")).toBeTruthy();
  });
});

describe("painel: contas pequenas", () => {
  it("tempo como as pessoas leem", () => {
    expect(duration(45)).toBe("45 s");
    expect(duration(540)).toBe("9 min");
    expect(duration(3600)).toBe("1 h");
    expect(duration(7800)).toBe("2 h 10 min");
    expect(duration(2 * 86400 + 3 * 3600)).toBe("2 d 3 h");
    expect(duration(null)).toBe(null);
  });

  it("o nível de cada quadrado é a parte da hora mais cheia; o pico é o maior", () => {
    expect(levelOf(0, 10)).toBe(0);
    expect(levelOf(1, 10)).toBe(1);
    expect(levelOf(10, 10)).toBe(4);
    expect(peakOf(heat)).toEqual({ day: 2, hour: 14, count: 3 });
    expect(peakOf([[0, 0]])).toBe(null);
  });
});
