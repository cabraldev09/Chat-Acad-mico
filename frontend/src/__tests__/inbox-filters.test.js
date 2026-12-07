import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { ThemeProvider, createTheme } from "@material-ui/core/styles";

// Filtros novos da caixa (ESP-025, T04, C1), atrás da chave ui_v2_caixa. Dados fictícios.
const sockets = vi.hoisted(() => []);
const lists = vi.hoisted(() => []);
vi.mock("../services/api", () => ({ default: { get: vi.fn(), post: vi.fn(), put: vi.fn(), delete: vi.fn() } }));
vi.mock("../errors/toastError", () => ({ default: vi.fn() }));
vi.mock("react-toastify", () => ({ toast: { success: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() } }));
vi.mock("../services/socket-io", () => ({
  default: () => {
    const handlers = {};
    const s = { on: vi.fn((ev, fn) => { (handlers[ev] = handlers[ev] || []).push(fn); }), off: vi.fn(), emit: vi.fn(), disconnect: vi.fn(), fire: (ev, d) => (handlers[ev] || []).forEach((fn) => fn(d)) };
    sockets.push(s);
    return s;
  },
}));
vi.mock("../components/TicketListItem", () => ({ default: ({ ticket }) => <div data-testid="row">{ticket.contact.name}</div> }));
vi.mock("../components/NewTicketModal", () => ({ default: () => null }));
vi.mock("../components/CommunitiesList", () => ({ default: () => null }));
vi.mock("../pages/Affiliates/shared", () => ({ fetchAllUsers: () => Promise.resolve([]) }));

import api from "../services/api";
import { AuthContext } from "../context/Auth/AuthContext";
import { CompanyContext } from "../context/Company/CompanyContext";
import { WhatsAppsContext } from "../context/WhatsApp/WhatsAppsContext";
import TicketsManager from "../components/TicketsManager";
import TicketsList from "../components/TicketsList";
import { EMPTY_FILTERS, channelCounters, channelsOf, clearKey, datesOf, orderTickets, paramsOf, quickChips, summaryOf } from "../components/TicketsManager/inboxFilters";

const t = (id, name, extra = {}) => ({ id, status: "open", unreadMessages: 0, isGroup: false, contact: { id, name, number: `55119000000${id}` }, userId: 1, queueId: null, whatsappId: 1, lastMessageAt: `2027-02-0${id}T10:00:00Z`, updatedAt: `2027-02-0${id}T10:00:00Z`, lastMessageFromMe: false, ...extra });
const CONNECTIONS = [{ id: 1, name: "Número do polo", channel: "whatsapp_cloud", status: "CONNECTED" }, { id: 2, name: "Instagram do polo", channel: "instagram", status: "CONNECTED" }];
let tickets = [];
beforeEach(() => {
  sockets.length = 0;
  tickets = [t(1, "Pessoa Um"), t(2, "Pessoa Dois"), t(3, "Pessoa Três")];
  api.get.mockImplementation((url) => {
    if (url === "/tickets") return Promise.resolve({ data: { tickets, count: tickets.length, hasMore: false } });
    if (url === "/tickets/counts") return Promise.resolve({ data: { open: 3, pending: 0, queue: 0, unread: 0, groupUnread: 0 } });
    if (url === "/whatsapp") return Promise.resolve({ data: CONNECTIONS });
    return Promise.resolve({ data: [] });
  });
});
afterEach(() => { cleanup(); vi.clearAllMocks(); vi.useRealTimers(); });

const theme = createTheme({ scrollbarStyles: {} });
const wrap = (ui, uiV2) => (
  <ThemeProvider theme={theme}>
    <AuthContext.Provider value={{ user: { id: 1, name: "Eu", profile: "admin", role: "admin", queues: [] } }}>
      <CompanyContext.Provider value={{ company: { uiV2 }, loaded: true, reload: () => Promise.resolve() }}>
        <WhatsAppsContext.Provider value={{ whatsApps: CONNECTIONS }}><MemoryRouter>{ui}</MemoryRouter></WhatsAppsContext.Provider>
      </CompanyContext.Provider>
    </AuthContext.Provider>
  </ThemeProvider>
);
const listCalls = () => api.get.mock.calls.filter(([u]) => u === "/tickets").map(([, o]) => o.params);
const countCalls = () => api.get.mock.calls.filter(([u]) => u === "/tickets/counts").map(([, o]) => o.params);
const KEYS = ["channel", "window24", "lastFrom", "lastTo", "order"];
const openPanel = async () => { fireEvent.click(screen.getByRole("button", { name: /^Filtros/ })); await waitFor(() => expect(screen.getByRole("button", { name: "Fechar os filtros" })).toBeTruthy()); };
const group = (name) => screen.getByRole("group", { name });

describe("filtros da caixa: regras puras", () => {
  it("manda só o que foi escolhido; os períodos viram datas no fuso da empresa", () => {
    expect(paramsOf(EMPTY_FILTERS, "2027-02-12")).toEqual({});
    expect(paramsOf({ ...EMPTY_FILTERS, channel: "instagram", window24: "closed", order: "waiting" }, "2027-02-12")).toEqual({ channel: "instagram", window24: "closed", order: "waiting" });
    expect(datesOf({ period: "today" }, "2027-02-12")).toEqual({ lastFrom: "2027-02-12" });
    expect(datesOf({ period: "7d" }, "2027-02-12")).toEqual({ lastFrom: "2027-02-06" });
    expect(datesOf({ period: "30d" }, "2027-03-01")).toEqual({ lastFrom: "2027-01-31" });
    expect(datesOf({ period: "custom", lastFrom: "2027-02-01", lastTo: "" }, "2027-02-12")).toEqual({ lastFrom: "2027-02-01" });
    expect(datesOf({ period: "custom", lastFrom: "", lastTo: "" }, "2027-02-12")).toEqual({});
  });
  it("resume os filtros ligados e remove um de cada vez", () => {
    const f = { ...EMPTY_FILTERS, channel: "whatsapp_cloud", period: "custom", lastFrom: "2027-02-01", lastTo: "2027-02-10", order: "oldest" };
    expect(summaryOf(f).map((i) => i.label)).toEqual(["Canal: WhatsApp oficial", "Última mensagem: de 01/02/2027 até 10/02/2027", "Ordem: mais antigas"]);
    expect(clearKey(f, "period")).toMatchObject({ period: "", lastFrom: "", lastTo: "", channel: "whatsapp_cloud" });
    expect(summaryOf({ ...EMPTY_FILTERS, period: "custom" })).toEqual([]);
  });
  it("os canais são os que a empresa tem; a ordem na tela é a do servidor, com os fixados na frente", () => {
    expect(channelsOf([{ channel: "instagram" }, { channel: "whatsapp_cloud" }, { channel: "instagram" }, {}])).toEqual(["whatsapp", "whatsapp_cloud", "instagram"]);
    const list = [t(3, "c", { lastMessageFromMe: false }), t(1, "a", { lastMessageFromMe: true }), t(2, "b", { pinned: true })];
    expect(orderTickets(list, "oldest").map((x) => x.id)).toEqual([2, 1, 3]);
    expect(orderTickets(list, "waiting").map((x) => x.id)).toEqual([2, 3, 1]);
    expect(orderTickets(list, "")).toBe(list);
  });
});

describe("painel de filtros da caixa", () => {
  it("chave desligada: o painel é o de sempre e nenhum parâmetro novo vai ao servidor", async () => {
    for (const uiV2 of [undefined, {}, { caixa: false }, { menu: true }]) {
      render(wrap(<TicketsManager />, uiV2));
      await waitFor(() => expect(listCalls().length).toBeGreaterThan(0));
      await openPanel();
      for (const name of ["Canal", "Janela de 24 h", "Última mensagem", "Ordem"]) expect(screen.queryByRole("group", { name })).toBeNull();
      for (const p of listCalls()) for (const k of KEYS) expect(p[k]).toBeUndefined();
      cleanup();
      api.get.mockClear();
    }
  });

  it("chave ligada: escolher canal, janela, período e ordem filtra a lista e as contagens, mostra as etiquetas e Limpar volta tudo", async () => {
    render(wrap(<TicketsManager />, { caixa: true }));
    await waitFor(() => expect(listCalls().length).toBeGreaterThan(0));
    await openPanel();
    fireEvent.click(within(group("Canal")).getByRole("button", { name: "Instagram" }));
    fireEvent.click(within(group("Janela de 24 h")).getByRole("button", { name: "Fechada" }));
    fireEvent.click(within(group("Última mensagem")).getByRole("button", { name: "Hoje" }));
    fireEvent.click(within(group("Ordem")).getByRole("button", { name: "Esperando há mais tempo" }));
    await waitFor(() => expect(listCalls().slice(-1)[0]).toMatchObject({ channel: "instagram", window24: "closed", order: "waiting" }));
    expect(listCalls().slice(-1)[0].lastFrom).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    await waitFor(() => expect(countCalls().slice(-1)[0]).toMatchObject({ channel: "instagram", window24: "closed" }), { timeout: 3000 });
    // with the panel open the rest of the page is hidden from reading: close it to see the strip
    fireEvent.click(screen.getByRole("button", { name: "Fechar os filtros" }));
    await waitFor(() => expect(screen.queryByRole("button", { name: "Fechar os filtros" })).toBeNull());
    // the active filters, removable one by one
    expect(screen.getByRole("button", { name: "Remover o filtro Canal: Instagram" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Filtros (4 ativos)" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Limpar tudo" }));
    await waitFor(() => { const last = listCalls().slice(-1)[0]; for (const k of KEYS) expect(last[k]).toBeUndefined(); });
    expect(screen.queryByRole("group", { name: "Filtros ativos" })).toBeNull();
  });

  it("período à mão: as duas datas vão ao servidor", async () => {
    render(wrap(<TicketsManager />, { caixa: true }));
    await waitFor(() => expect(listCalls().length).toBeGreaterThan(0));
    await openPanel();
    fireEvent.click(within(group("Última mensagem")).getByRole("button", { name: "Período" }));
    fireEvent.change(screen.getByLabelText("Última mensagem a partir de"), { target: { value: "2027-02-01" } });
    fireEvent.change(screen.getByLabelText("Última mensagem até"), { target: { value: "2027-02-10" } });
    await waitFor(() => expect(listCalls().slice(-1)[0]).toMatchObject({ lastFrom: "2027-02-01", lastTo: "2027-02-10" }));
  });
});

describe("lista com filtros e eventos ao vivo", () => {
  const mountList = (extra) => render(wrap(<TicketsList everything showAll selectedQueueIds={QUEUES} extra={extra} />, { caixa: true }));
  const QUEUES = [];
  const rows = () => screen.queryAllByTestId("row").map((n) => n.textContent);
  const fire = (ticket) => act(() => { sockets.forEach((s) => s.fire("appMessage", { action: "create", ticket, message: { id: "m" }, contact: ticket.contact })); });

  it("sem filtro, uma conversa nova entra na lista na hora (como sempre)", async () => {
    mountList(undefined);
    await waitFor(() => expect(rows().length).toBe(3));
    fire(t(9, "Pessoa Nova", { lastMessageAt: "2027-02-09T10:00:00Z" }));
    expect(rows()).toContain("Pessoa Nova");
  });

  it("com filtro, uma conversa de fora não é acrescentada sozinha: o servidor é perguntado de novo, uma vez", async () => {
    const extra = { channel: "instagram" };
    mountList(extra);
    await waitFor(() => expect(rows().length).toBe(3));
    const before = listCalls().length;
    fire(t(9, "Pessoa Nova"));
    fire(t(9, "Pessoa Nova"));
    fire(t(8, "Outra Pessoa"));
    expect(rows()).not.toContain("Pessoa Nova");
    await waitFor(() => expect(listCalls().length).toBe(before + 1), { timeout: 4000 });
    expect(listCalls().slice(-1)[0]).toMatchObject(extra);
    await new Promise((r) => setTimeout(r, 1800));
    expect(listCalls().length).toBe(before + 1);
  }, 12000);

  it("a ordem escolhida vale na tela", async () => {
    tickets = [t(3, "Pessoa Três"), t(1, "Pessoa Um", { lastMessageFromMe: true }), t(2, "Pessoa Dois")];
    mountList({ order: "oldest" });
    await waitFor(() => expect(rows()).toEqual(["Pessoa Um", "Pessoa Dois", "Pessoa Três"]));
    cleanup();
    mountList({ order: "waiting" });
    await waitFor(() => expect(rows()).toEqual(["Pessoa Dois", "Pessoa Três", "Pessoa Um"]));
  });
});

describe("atalhos por situação e contagem por canal (C2)", () => {
  const COUNTS = { open: 3, pending: 0, queue: 0, unread: 0, groupUnread: 0, shortcuts: { ia: 2, erro: 1, agendadas: 0 }, channels: { whatsapp_cloud: 2, instagram: 1, telegram: 0 } };
  const serve = () => {
    const base = api.get.getMockImplementation();
    api.get.mockImplementation((url, options) => (url === "/tickets/counts" ? Promise.resolve({ data: COUNTS }) : base(url, options)));
  };
  const everythingCalls = () => listCalls().filter((p) => p.historical === "all" && !p.groups);

  it("regras: só aparece quem tem conversa, ou o que está escolhido", () => {
    expect(quickChips({ ia: 2, erro: 0 }, "").map((c) => c.key)).toEqual(["ia"]);
    expect(quickChips({}, "erro")).toEqual([{ key: "erro", label: "Com erro", count: 0 }]);
    expect(channelCounters({ instagram: 3 }, ["whatsapp_cloud", "instagram"], "").map((c) => c.key)).toEqual(["instagram"]);
    expect(channelCounters({}, ["instagram"], "instagram")[0].count).toBe(0);
  });

  it("chave desligada: nem atalhos, nem canais, nem pedido novo ao servidor", async () => {
    serve();
    render(wrap(<TicketsManager />, {}));
    await waitFor(() => expect(countCalls().length).toBeGreaterThan(0), { timeout: 3000 });
    expect(countCalls().every((p) => !("atalhos" in p))).toBe(true);
    expect(screen.queryByRole("button", { name: /Com IA/ })).toBeNull();
    expect(screen.queryByRole("group", { name: "Conversas por canal" })).toBeNull();
  });

  it("chave ligada: o atalho filtra Todas, com o número ao lado; outro filtro de situação tira o atalho", async () => {
    serve();
    render(wrap(<TicketsManager />, { caixa: true }));
    const ia = await screen.findByRole("button", { name: /Com IA\s*2/ }, { timeout: 3000 });
    expect(screen.queryByRole("button", { name: /Agendadas/ })).toBeNull();
    expect(countCalls().some((p) => p.atalhos === "everything")).toBe(true);
    fireEvent.click(ia);
    await waitFor(() => expect(everythingCalls().some((p) => p.quick === "ia")).toBe(true));
    expect(ia.getAttribute("aria-pressed")).toBe("true");
    expect(screen.getByRole("button", { name: /^Todas/ }).getAttribute("aria-pressed")).toBe("false");
    // as listas de Atendendo e Aguardando não levam o atalho
    expect(listCalls().filter((p) => p.status).every((p) => !p.quick)).toBe(true);
    api.get.mockClear();
    fireEvent.click(screen.getByRole("button", { name: /^Atendendo/ }));
    expect(ia.getAttribute("aria-pressed")).toBe("false");
    await waitFor(() => expect(countCalls().some((p) => p.atalhos === "open")).toBe(true), { timeout: 3000 });
  });

  it("chave ligada: a contagem por canal é um filtro de um toque", async () => {
    serve();
    render(wrap(<TicketsManager />, { caixa: true }));
    const group = await screen.findByRole("group", { name: "Conversas por canal" });
    const instagram = await within(group).findByRole("button", { name: /Instagram\s*1/ }, { timeout: 3000 });
    fireEvent.click(instagram);
    await waitFor(() => expect(listCalls().some((p) => p.channel === "instagram")).toBe(true));
    expect(instagram.getAttribute("aria-pressed")).toBe("true");
    fireEvent.click(instagram);
    expect(instagram.getAttribute("aria-pressed")).toBe("false");
  });
});
