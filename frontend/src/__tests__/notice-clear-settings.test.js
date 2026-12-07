import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { Router } from "react-router-dom";
import { createMemoryHistory } from "history";

// Sino novo (T15): "Limpar lidas" e os ajustes por tipo de aviso. Dados de exemplo.
vi.mock("../services/api", () => ({ default: { get: vi.fn(), put: vi.fn() } }));
vi.mock("../services/socket-io", () => ({ default: () => ({ on: vi.fn(), disconnect: vi.fn() }) }));
vi.mock("react-toastify", () => ({ toast: { info: vi.fn(), warning: vi.fn(), error: vi.fn() } }));

import api from "../services/api";
import { CompanyContext } from "../context/Company/CompanyContext";
import { NoticeList, useNotices } from "../components/NotificationCenter";

afterEach(() => { cleanup(); vi.clearAllMocks(); });

const now = () => new Date().toISOString();
const SAMPLE = [
  { id: 1, kind: "proposal_viewed", level: "info", title: "Proposta aberta", createdAt: now(), readAt: null },
  { id: 2, kind: "task_assigned", level: "warning", title: "Nova tarefa: Ligar", createdAt: now(), readAt: now() },
];
const KINDS = [
  { kind: "proposal_viewed", label: "Propostas abertas", muted: false },
  { kind: "task_assigned", label: "Tarefas novas", muted: true },
];
const Center = () => { const notices = useNotices(); return <NoticeList notices={notices} />; };
const mount = () => render(
  <CompanyContext.Provider value={{ company: { uiV2: { menu: true } }, loaded: true, reload: () => Promise.resolve() }}>
    <Router history={createMemoryHistory()}><Center /></Router>
  </CompanyContext.Provider>
);
const serve = ({ kinds = KINDS, failPrefs = false } = {}) => api.get.mockImplementation((url) => {
  if (url === "/notifications/preferences") return failPrefs ? Promise.reject(new Error("rede")) : Promise.resolve({ data: { kinds } });
  return Promise.resolve({ data: { unread: 1, notifications: SAMPLE } });
});

describe("Limpar lidas", () => {
  it("tira do sino só os lidos e chama o servidor", async () => {
    serve();
    api.put.mockResolvedValue({ data: { cleared: 1 } });
    mount();
    await waitFor(() => expect(screen.getByText("Nova tarefa: Ligar")).toBeTruthy());
    fireEvent.click(screen.getByRole("button", { name: /Limpar lidas/ }));
    await waitFor(() => expect(api.put).toHaveBeenCalledWith("/notifications/clear"));
    expect(screen.queryByText("Nova tarefa: Ligar")).toBeNull();
    expect(screen.getByText("Proposta aberta")).toBeTruthy();
    // nothing read left: the button turns off
    expect(screen.getByRole("button", { name: /Limpar lidas/ }).disabled).toBe(true);
  });
});

describe("ajustes dos avisos", () => {
  it("lista os tipos com nome em português; desligar um salva e recarrega o sino", async () => {
    serve();
    api.put.mockImplementation((url, body) => Promise.resolve({ data: { kinds: KINDS.map((k) => ({ ...k, muted: body.muted.includes(k.kind) })) } }));
    mount();
    await waitFor(() => expect(screen.getByText("Proposta aberta")).toBeTruthy());
    fireEvent.click(screen.getByRole("button", { name: "Ajustes dos avisos" }));
    await waitFor(() => expect(screen.getByText("Propostas abertas")).toBeTruthy());
    expect(screen.getByText(/Avisos urgentes aparecem sempre/)).toBeTruthy();
    const proposals = screen.getByRole("switch", { name: "Propostas abertas" });
    const tasks = screen.getByRole("switch", { name: "Tarefas novas" });
    expect(proposals.checked).toBe(true);
    expect(tasks.checked).toBe(false);
    const loadsBefore = api.get.mock.calls.filter((c) => c[0] === "/notifications").length;
    fireEvent.click(proposals);
    await waitFor(() => expect(api.put).toHaveBeenCalledWith("/notifications/preferences", { muted: ["proposal_viewed", "task_assigned"] }));
    await waitFor(() => expect(screen.getByRole("switch", { name: "Propostas abertas" }).checked).toBe(false));
    await waitFor(() => expect(api.get.mock.calls.filter((c) => c[0] === "/notifications").length).toBe(loadsBefore + 1));
    // turning one back on
    fireEvent.click(screen.getByRole("switch", { name: "Tarefas novas" }));
    await waitFor(() => expect(api.put).toHaveBeenLastCalledWith("/notifications/preferences", { muted: ["proposal_viewed"] }));
    fireEvent.click(screen.getByRole("button", { name: /Voltar aos avisos/ }));
    expect(screen.getByRole("tablist", { name: "Avisos" })).toBeTruthy();
  });

  it("sem tipos ainda diz o que vai aparecer; erro oferece tentar de novo", async () => {
    serve({ kinds: [] });
    mount();
    await waitFor(() => expect(screen.getByText("Proposta aberta")).toBeTruthy());
    fireEvent.click(screen.getByRole("button", { name: "Ajustes dos avisos" }));
    await waitFor(() => expect(screen.getByText(/Você ainda não recebeu avisos/)).toBeTruthy());
    cleanup();
    serve({ failPrefs: true });
    mount();
    await waitFor(() => expect(screen.getByText("Proposta aberta")).toBeTruthy());
    fireEvent.click(screen.getByRole("button", { name: "Ajustes dos avisos" }));
    await waitFor(() => expect(screen.getByText("Não foi possível carregar os ajustes.")).toBeTruthy());
    serve();
    fireEvent.click(screen.getByRole("button", { name: "Tentar de novo" }));
    await waitFor(() => expect(screen.getByText("Propostas abertas")).toBeTruthy());
  });
});
