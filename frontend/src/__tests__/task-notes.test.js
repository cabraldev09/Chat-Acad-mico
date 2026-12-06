import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { ThemeProvider, createTheme } from "@material-ui/core/styles";

vi.mock("../services/api", () => ({ default: { get: vi.fn(), post: vi.fn(), put: vi.fn(), delete: vi.fn() } }));
vi.mock("../services/socket-io", () => ({ default: () => ({ on: vi.fn(), disconnect: vi.fn() }) }));
vi.mock("../errors/toastError", () => ({ default: vi.fn() }));
vi.mock("react-toastify", () => ({ toast: { success: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() } }));
vi.mock("../utils/fetchAllUsers", () => ({ fetchAllUsers: vi.fn(() => Promise.resolve([])) }));

import api from "../services/api";
import { AuthContext } from "../context/Auth/AuthContext";
import { NextTaskLine, nextTaskText } from "../pages/CRM/CardKit";
import { NextTaskBar, QuickTask } from "../components/TicketNotes";
import { groupOpenTasks, isTodayRoutine } from "../pages/CRM/taskGroups";
import Tasks from "../pages/CRM/Tasks";

afterEach(() => { cleanup(); vi.clearAllMocks(); });

const theme = createTheme({ sizing: { appBar: 64 }, scrollbarStyles: {}, borderRadius: { small: 8 }, palette: { cards: { background: "#fff" }, accent: { main: "#0b4279" } }, border: { divider: "1px solid #ddd" } });
const wrap = (node, user = { id: 7, profile: "user", role: "consultor", queues: [] }) =>
  render(<ThemeProvider theme={theme}><AuthContext.Provider value={{ user }}><MemoryRouter>{node}</MemoryRouter></AuthContext.Provider></ThemeProvider>);
const inHours = (h) => new Date(Date.now() + h * 3600000).toISOString();

describe("cartão do CRM: a próxima tarefa com a anotação", () => {
  it("mostra o título e a anotação numa linha, com o texto inteiro no título", () => {
    wrap(<NextTaskLine lead={{ id: 1, name: "Maria", nextTask: { id: 5, title: "Mandar a proposta", note: "Ela pediu desconto", dueAt: inHours(2), priority: "normal" } }} />);
    const line = screen.getByLabelText("Próxima tarefa: Mandar a proposta · Ela pediu desconto");
    expect(line.getAttribute("title")).toBe("Mandar a proposta · Ela pediu desconto");
    expect(screen.queryByText(/Urgente/)).toBeNull();
  });
  it("tarefa de prioridade alta aparece como urgente", () => {
    wrap(<NextTaskLine lead={{ id: 1, name: "Maria", nextTask: { id: 5, title: "Ligar", note: null, dueAt: inHours(2), priority: "high" } }} />);
    expect(screen.getByText(/Urgente/)).toBeTruthy();
  });
  it("sem tarefa (ou cartão da fila) não mostra nada", () => {
    const { container } = wrap(<NextTaskLine lead={{ id: 1, name: "Maria" }} />);
    expect(container.textContent).toBe("");
    expect(nextTaskText(null)).toBe("");
  });
});

describe("conversa: barra da próxima tarefa", () => {
  const task = { id: 9, title: "Cobrar os documentos", note: "Falta o RG", dueAt: inHours(-2), priority: "normal" };
  it("mostra título, anotação e o atraso; Concluir fecha a tarefa", async () => {
    api.put.mockResolvedValue({ data: {} });
    const changed = vi.fn();
    window.addEventListener("tasks:changed", changed);
    wrap(<NextTaskBar leadId={3} tasks={[task]} />);
    const bar = screen.getByRole("region", { name: "Próxima tarefa" });
    expect(bar.textContent).toContain("Cobrar os documentos");
    expect(bar.textContent).toContain("Falta o RG");
    expect(bar.textContent).toContain("Atrasada");
    fireEvent.click(within(bar).getByLabelText("Concluir a tarefa"));
    await waitFor(() => expect(api.put).toHaveBeenCalledWith("/leads/3/tasks/9/done", { done: true }));
    await waitFor(() => expect(changed).toHaveBeenCalled());
    window.removeEventListener("tasks:changed", changed);
  });
  it("Adiar passa para um dia depois de agora quando está atrasada", async () => {
    api.put.mockResolvedValue({ data: {} });
    wrap(<NextTaskBar leadId={3} tasks={[task]} />);
    const before = Date.now();
    fireEvent.click(screen.getByLabelText("Adiar a tarefa para amanhã"));
    await waitFor(() => expect(api.put).toHaveBeenCalled());
    const [url, body] = api.put.mock.calls[0];
    expect(url).toBe("/leads/3/tasks/9");
    expect(new Date(body.dueAt).getTime()).toBeGreaterThanOrEqual(before + 86400000);
  });
  it("sem tarefa aberta, nada aparece", () => {
    const { container } = wrap(<NextTaskBar leadId={3} tasks={[]} />);
    expect(container.textContent).toBe("");
  });
  it("a tarefa rápida da conversa leva a anotação e a prioridade", async () => {
    api.post.mockResolvedValue({ data: {} });
    wrap(<QuickTask ticketId={4} leadId={3} onClose={() => undefined} />);
    fireEvent.change(screen.getByLabelText("Tarefa"), { target: { value: "Ligar de novo" } });
    fireEvent.change(screen.getByLabelText("Anotação"), { target: { value: "Depois das 18h" } });
    fireEvent.change(screen.getByLabelText("Prioridade"), { target: { value: "high" } });
    fireEvent.click(screen.getByText("Criar tarefa"));
    await waitFor(() => expect(api.post).toHaveBeenCalled());
    expect(api.post.mock.calls[0][0]).toBe("/leads/3/tasks");
    expect(api.post.mock.calls[0][1]).toMatchObject({ title: "Ligar de novo", note: "Depois das 18h", priority: "high", ticketId: 4 });
  });
});

describe("lista de tarefas: grupos fixos e rotina de hoje", () => {
  it("agrupa em atrasadas, hoje, próximos dias e sem data; prioridade e hora dentro de cada grupo", () => {
    const now = new Date(2026, 11, 4, 10, 0);
    const at = (d, h) => new Date(2026, 11, d, h, 0).toISOString();
    const groups = groupOpenTasks([
      { id: 1, dueAt: at(6, 9), priority: "high" },
      { id: 2, dueAt: at(4, 15), priority: "low" },
      { id: 3, dueAt: at(4, 16), priority: "high" },
      { id: 4, dueAt: at(3, 9), priority: "normal" },
      { id: 5, dueAt: null, priority: "normal" },
      { id: 6, dueAt: at(4, 12), priority: "normal" },
    ], now);
    expect(groups.map((g) => [g.label, g.items.map((t) => t.id)])).toEqual([["Atrasadas", [4]], ["Hoje", [3, 6, 2]], ["Próximos dias", [1]], ["Sem data", [5]]]);
    expect(isTodayRoutine({ kind: "routine", dueAt: at(4, 9) }, now)).toBe(true);
    expect(isTodayRoutine({ kind: "manual", dueAt: at(4, 9) }, now)).toBe(false);
  });
  it("a tela mostra os grupos com a contagem, a anotação em cada tarefa e a rotina de hoje no topo", async () => {
    const lead = { id: 3, name: "Ana Lima", phone: "", stage: null };
    api.get.mockImplementation((url, opts) => {
      if (url === "/lead-tasks/counts") return Promise.resolve({ data: { overdue: 1, today: 1, upcoming: 0, open: 2 } });
      if (opts && opts.params && opts.params.status === "routine") return Promise.resolve({ data: [{ id: 50, kind: "routine", title: "Conferir a fila da manhã", note: "Antes das 9h", dueAt: inHours(0.5), doneAt: null, priority: "normal" }] });
      return Promise.resolve({ data: [
        { id: 11, leadId: 3, lead, title: "Ligar", note: "Perguntar do ENEM", type: "ligar", dueAt: inHours(-3), priority: "normal" },
        { id: 12, leadId: 3, lead, title: "Mandar a proposta", note: null, type: "proposta", dueAt: inHours(72), priority: "high" },
      ] });
    });
    await act(async () => { wrap(<Tasks />); });
    await waitFor(() => expect(screen.getByText("Perguntar do ENEM")).toBeTruthy());
    const heads = screen.getAllByRole("heading", { level: 3 }).map((h) => h.textContent);
    expect(heads).toContain("Atrasadas1");
    expect(heads).toContain("Próximos dias1");
    expect(heads.some((h) => /^Rotina de hoje/.test(h))).toBe(true);
    expect(screen.getByRole("region", { name: "Rotina de hoje" }).textContent).toContain("Conferir a fila da manhã");
    api.put.mockResolvedValue({ data: {} });
    fireEvent.click(screen.getByLabelText("Concluir: Conferir a fila da manhã"));
    await waitFor(() => expect(api.put).toHaveBeenCalledWith("/lead-tasks/50/routine-done", { done: true }));
  });
});
