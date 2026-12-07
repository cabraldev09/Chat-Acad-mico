import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { ThemeProvider, createTheme } from "@material-ui/core/styles";

// Abrir uma conversa: as mensagens aparecem na hora, e a conversa só é marcada como lida depois de 300 ms com a pessoa nela (regra de sempre).
// Dados fictícios.
vi.mock("../services/socket-io", () => ({ default: () => ({ on: () => {}, off: () => {}, emit: () => {}, disconnect: () => {} }) }));
vi.mock("../services/api", () => ({ default: { get: vi.fn(), post: vi.fn(), put: vi.fn(), delete: vi.fn() } }));
const toastError = vi.hoisted(() => vi.fn());
vi.mock("../errors/toastError", () => ({ default: toastError }));

import api from "../services/api";
import MessagesList from "../components/MessagesList";
import { AuthContext } from "../context/Auth/AuthContext";
import { ReplyMessageProvider } from "../context/ReplyingMessage/ReplyingMessageContext";

if (!Element.prototype.scrollTo) Element.prototype.scrollTo = () => {};
afterEach(() => { cleanup(); vi.clearAllMocks(); vi.useRealTimers(); });

const at = (n) => new Date(Date.UTC(2026, 10, 26, 14, n)).toISOString();
const msg = (id, extra = {}) => ({ id: `m${id}`, ticketId: 9, fromMe: false, read: true, ack: 0, mediaType: "chat", body: `texto ${id}`, createdAt: at(id), contactId: 1, contact: { id: 1, name: "Pessoa Exemplo", number: "5511900000001" }, ...extra });
const theme = createTheme({ scrollbarStyles: {} });
const ui = (ticketId) => (
  <ThemeProvider theme={theme}><AuthContext.Provider value={{ user: { id: 1, name: "Eu", profile: "admin", queues: [] } }}><ReplyMessageProvider><MessagesList ticketId={ticketId} isGroup={false} channel="whatsapp" /></ReplyMessageProvider></AuthContext.Provider></ThemeProvider>
);
const calls = () => api.get.mock.calls.filter(([u]) => /^\/messages\/\d+$/.test(u)).map(([u, o]) => ({ url: u, ...o.params }));
const serve = (pages) => api.get.mockImplementation((url, opts) => {
  const m = url.match(/^\/messages\/(\d+)$/);
  if (!m) return Promise.resolve({ data: {} });
  const p = Number((opts && opts.params && opts.params.pageNumber) || 1);
  const page = pages[p] || { messages: [], hasMore: false };
  return Promise.resolve({ data: { messages: page.messages, hasMore: !!page.hasMore, count: page.messages.length } });
});

describe("abrir uma conversa", () => {
  // the answers come in microtasks: let them run without moving the clock
  const settle = () => act(async () => { for (let i = 0; i < 6; i += 1) await Promise.resolve(); });

  it("as mensagens aparecem na hora (sem esperar os 300 ms), com uma leitura que não marca nada como lida", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    serve({ 1: { messages: [msg(1), msg(2)] } });
    render(ui(9));
    await settle();
    // no time has passed: the page is already on the screen, and the only read so far is the one that marks nothing
    expect(screen.getByText("texto 2")).toBeTruthy();
    expect(calls()).toEqual([{ url: "/messages/9", pageNumber: 1, silent: 1 }]);
  });

  it("depois de 300 ms com a pessoa na conversa, a leitura de sempre (a que marca como lida) é feita uma vez", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    serve({ 1: { messages: [msg(1), msg(2)] } });
    render(ui(9));
    await settle();
    act(() => { vi.advanceTimersByTime(299); });
    await settle();
    expect(calls().filter((c) => !c.silent)).toEqual([]);
    act(() => { vi.advanceTimersByTime(1); });
    await settle();
    expect(calls().filter((c) => !c.silent)).toEqual([{ url: "/messages/9", pageNumber: 1 }]);
    act(() => { vi.advanceTimersByTime(2000); });
    await settle();
    expect(calls().filter((c) => !c.silent).length).toBe(1);
    // the same messages, nothing doubled
    expect(screen.getAllByText("texto 2")).toHaveLength(1);
  });

  it("quem só passa pela conversa (sai antes de 300 ms) não a marca como lida", async () => {
    serve({ 1: { messages: [msg(1)] } });
    const view = render(ui(9));
    await waitFor(() => expect(screen.getByText("texto 1")).toBeTruthy());
    view.rerender(ui(10));
    await new Promise((r) => setTimeout(r, 450));
    const marked = calls().filter((c) => !c.silent);
    // the conversation 9 was left before 300 ms: no read with the mark for it; only the one that stayed (10) is marked
    expect(marked.map((c) => c.url)).toEqual(["/messages/10"]);
    cleanup();
    api.get.mockClear();
    serve({ 1: { messages: [msg(1)] } });
    const quick = render(ui(9));
    await waitFor(() => expect(screen.getByText("texto 1")).toBeTruthy());
    quick.unmount();
    await new Promise((r) => setTimeout(r, 450));
    expect(calls().filter((c) => !c.silent)).toEqual([]);
  });

  it("a divisória dos não lidos vem da primeira leitura e não se repete", async () => {
    serve({ 1: { messages: [msg(1, { read: true }), msg(2, { read: false }), msg(3, { read: false })] } });
    render(ui(9));
    await waitFor(() => expect(screen.getByText(/2 mensagens? não lidas?/i)).toBeTruthy());
    await waitFor(() => expect(calls().filter((c) => !c.silent).length).toBe(1), { timeout: 1500 });
    expect(screen.getAllByText(/não lidas?/i)).toHaveLength(1);
  });

  it("página mais antiga: pedida ao rolar para o alto, sem espera, e entra na frente sem repetir", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    serve({ 1: { messages: [msg(21), msg(22)], hasMore: true }, 2: { messages: [msg(11), msg(12)], hasMore: false } });
    render(ui(9));
    await settle();
    expect(screen.getByText("texto 22")).toBeTruthy();
    fireEvent.scroll(document.getElementById("messagesList"), { target: { scrollTop: 0 } });
    await settle();
    // no time has passed (the old wait was 300 ms): the older page was asked and is already in front
    expect(calls().filter((c) => c.pageNumber === 2)).toEqual([{ url: "/messages/9", pageNumber: 2 }]);
    expect(screen.getByText("texto 11")).toBeTruthy();
    const order = [...document.querySelectorAll("[data-mid]")].map((n) => n.textContent);
    expect(order.findIndex((t) => t.includes("texto 11"))).toBeLessThan(order.findIndex((t) => t.includes("texto 21")));
  });

  it("rolar para uma página antiga antes dos 300 ms não cancela a marcação: continuando na conversa, marca uma vez", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    serve({ 1: { messages: [msg(21), msg(22)], hasMore: true }, 2: { messages: [msg(11), msg(12)], hasMore: true } });
    render(ui(9));
    await settle();
    act(() => { vi.advanceTimersByTime(100); });
    // before the 300 ms the person scrolls to the top: the older page comes (the page number changes)
    fireEvent.scroll(document.getElementById("messagesList"), { target: { scrollTop: 0 } });
    await settle();
    expect(screen.getByText("texto 11")).toBeTruthy();
    expect(calls().filter((c) => !c.silent && c.pageNumber === 1)).toEqual([]);
    act(() => { vi.advanceTimersByTime(199); });
    await settle();
    expect(calls().filter((c) => !c.silent && c.pageNumber === 1)).toEqual([]);
    act(() => { vi.advanceTimersByTime(1); });
    await settle();
    // 300 ms after opening, still on the conversation: marked, once
    expect(calls().filter((c) => !c.silent && c.pageNumber === 1)).toEqual([{ url: "/messages/9", pageNumber: 1 }]);
    act(() => { vi.advanceTimersByTime(5000); });
    await settle();
    expect(calls().filter((c) => !c.silent && c.pageNumber === 1).length).toBe(1);
    // nothing was doubled or lost by the read that marks
    expect(screen.getAllByText("texto 22")).toHaveLength(1);
    expect(screen.getByText("texto 11")).toBeTruthy();
  });

  it("rolar para uma página antiga e sair antes dos 300 ms: não marca", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    serve({ 1: { messages: [msg(21), msg(22)], hasMore: true }, 2: { messages: [msg(11)], hasMore: false } });
    const view = render(ui(9));
    await settle();
    act(() => { vi.advanceTimersByTime(100); });
    fireEvent.scroll(document.getElementById("messagesList"), { target: { scrollTop: 0 } });
    await settle();
    view.unmount();
    act(() => { vi.advanceTimersByTime(2000); });
    await settle();
    expect(calls().filter((c) => !c.silent && c.pageNumber === 1)).toEqual([]);
  });

  it("se a primeira leitura (que não marca) falhar, a que marca desenha a página", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    api.get.mockImplementation((url, opts) => (opts.params.silent ? Promise.reject(new Error("falhou")) : Promise.resolve({ data: { messages: [msg(1)], hasMore: false, count: 1 } })));
    render(ui(9));
    await settle();
    expect(toastError).toHaveBeenCalledTimes(1);
    expect(screen.queryByText("texto 1")).toBeNull();
    act(() => { vi.advanceTimersByTime(300); });
    await settle();
    expect(screen.getByText("texto 1")).toBeTruthy();
    expect(toastError).toHaveBeenCalledTimes(1);
  });

  it("trocar de conversa estando numa página antiga não pede essa página da conversa nova", async () => {
    serve({ 1: { messages: [msg(21), msg(22)], hasMore: true }, 2: { messages: [msg(11)], hasMore: true } });
    const view = render(ui(9));
    await waitFor(() => expect(screen.getByText("texto 22")).toBeTruthy());
    fireEvent.scroll(document.getElementById("messagesList"), { target: { scrollTop: 0 } });
    await waitFor(() => expect(screen.getByText("texto 11")).toBeTruthy());
    api.get.mockClear();
    view.rerender(ui(10));
    await waitFor(() => expect(calls().some((c) => c.url === "/messages/10" && c.pageNumber === 1)).toBe(true));
    await new Promise((r) => setTimeout(r, 50));
    expect(calls().filter((c) => c.url === "/messages/10" && c.pageNumber > 1)).toEqual([]);
  });

  it("erro na leitura: aviso uma vez, sem travar o carregando", async () => {
    api.get.mockImplementation(() => Promise.reject(new Error("falhou")));
    render(ui(9));
    await waitFor(() => expect(toastError).toHaveBeenCalled());
    await new Promise((r) => setTimeout(r, 450));
    // the second read (after 300 ms) fails quietly: the person was already told once
    expect(toastError).toHaveBeenCalledTimes(1);
  });

  it("o envio e a leitura de sempre seguem iguais: a mensagem digitada aparece na hora e a releitura periódica não marca como lida", async () => {
    serve({ 1: { messages: [msg(1)] } });
    render(ui(9));
    await waitFor(() => expect(screen.getByText("texto 1")).toBeTruthy());
    act(() => { window.dispatchEvent(new CustomEvent("pending-message", { detail: { ticketId: 9, key: "k1", body: "oi, tudo bem?" } })); });
    expect(screen.getByText("oi, tudo bem?")).toBeTruthy();
    act(() => { window.dispatchEvent(new CustomEvent("pending-message-drop", { detail: { key: "k1" } })); });
    await waitFor(() => expect(screen.queryByText("oi, tudo bem?")).toBeNull());
    // visibility: the re-read of the conversation is still the one that marks nothing
    document.dispatchEvent(new Event("visibilitychange"));
    await new Promise((r) => setTimeout(r, 30));
    const reread = calls().slice(-1)[0];
    expect(reread.silent).toBe(1);
  });
});
