import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";

vi.mock("../services/api", () => ({ default: { get: vi.fn(), post: vi.fn(), put: vi.fn() } }));
vi.mock("../errors/toastError", () => ({ default: vi.fn() }));
vi.mock("react-toastify", () => ({ toast: { success: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() } }));
vi.mock("../components/ConfirmDialog", () => ({ confirmDialog: vi.fn(() => Promise.resolve(true)) }));

import api from "../services/api";
import CollectWindows from "../pages/Billets/CollectWindows";

afterEach(() => { cleanup(); vi.clearAllMocks(); });

// ESP-024 part E (example data only)
const win = { id: 7, poloId: 1, polo: "Polo Exemplo", startsAt: "2027-03-10T13:00:00Z", endsAt: "2027-03-10T14:30:00Z", status: "aguardando_aprovacao", statusNote: null, createdBy: { id: 3, name: "Ana Exemplo" }, alertCount: 1, emailFailed: 0 };
const detail = { ...win, log: [{ id: 1, kind: "janela_proxima", channel: "sino", recipient: "usuário 9", sentAt: "2027-03-10T12:45:00Z", result: "entregue", outcome: null, createdBy: { id: 3, name: "Ana Exemplo" } }, { id: 2, kind: "janela_proxima", channel: "email", recipient: "aprovador nº 2", sentAt: "2027-03-10T12:45:00Z", result: "falhou", outcome: "ERR_MAIL_SEND_FAILED", createdBy: { id: 3, name: "Ana Exemplo" } }] };
const settings = { enabled: false, leadMin: 15, waitMin: 10, max: 3, ttlMin: 30 };
const gets = (url) => {
  if (url === "/billets/windows") return Promise.resolve({ data: { settings, windows: [win] } });
  if (url === "/billets/windows/7") return Promise.resolve({ data: detail });
  return Promise.reject(new Error(`não esperado: ${url}`));
};

describe("ESP-024 PR 3b: janelas de coleta e aviso do 2º fator", () => {
  it("S-9: a tela mostra quem criou a janela e cada aviso, sem e-mail por extenso", async () => {
    api.get.mockImplementation(gets);
    render(<CollectWindows admin polos={[{ id: 1, name: "Polo Exemplo" }]} />);
    await screen.findByText(/Criada por Ana Exemplo/);
    fireEvent.click(screen.getByRole("button", { name: "Ver os avisos" }));
    const detailBox = await screen.findByTestId("janela-7");
    expect(within(detailBox).getByTestId("janela-criador").textContent).toBe("Criada por Ana Exemplo (usuário 3)");
    expect(within(detailBox).getByText("usuário 9")).toBeTruthy();
    expect(within(detailBox).getByText("aprovador nº 2")).toBeTruthy();
    expect(within(detailBox).getByText("não saiu")).toBeTruthy();
    expect(detailBox.textContent).not.toMatch(/@/);
  });

  it("o administrador liga os avisos, cria a janela pelo dia e pelas horas e marca a sessão como iniciada", async () => {
    api.get.mockImplementation(gets);
    api.put.mockResolvedValue({ data: { settings: { ...settings, enabled: true } } });
    api.post.mockResolvedValue({ data: win });
    render(<CollectWindows admin polos={[{ id: 1, name: "Polo Exemplo" }]} />);
    await screen.findByText(/Criada por Ana Exemplo/);
    fireEvent.click(screen.getByRole("checkbox"));
    await waitFor(() => expect(api.put).toHaveBeenCalledWith("/billets/windows/settings", { enabled: true }));
    const create = screen.getByRole("button", { name: "Criar janela" });
    expect(create.disabled).toBe(true);
    fireEvent.mouseDown(screen.getAllByText("Polo da janela", { selector: "label" })[0].closest(".MuiFormControl-root").querySelector("[aria-haspopup='listbox']"));
    fireEvent.click(within(await screen.findByRole("listbox")).getByText("Polo Exemplo"));
    await waitFor(() => expect(screen.getByRole("button", { name: "Criar janela" }).disabled).toBe(false));
    fireEvent.click(screen.getByRole("button", { name: "Criar janela" }));
    await waitFor(() => expect(api.post).toHaveBeenCalledWith("/billets/windows", expect.objectContaining({ poloId: 1, from: "10:00", to: "11:30" })));
    fireEvent.click(screen.getByRole("button", { name: "Sessão iniciada" }));
    await waitFor(() => expect(api.post).toHaveBeenCalledWith("/billets/windows/7/started"));
  });

  it("quem só lê (aprovador) não vê criar, ligar nem marcar sessão iniciada", async () => {
    api.get.mockImplementation(gets);
    render(<CollectWindows admin={false} polos={[]} />);
    await screen.findByText(/Criada por Ana Exemplo/);
    expect(screen.queryByRole("button", { name: "Criar janela" })).toBeNull();
    expect(screen.queryByRole("checkbox")).toBeNull();
    expect(screen.queryByRole("button", { name: "Sessão iniciada" })).toBeNull();
    expect(screen.getByRole("button", { name: "Ver os avisos" })).toBeTruthy();
  });

  it("falha ao carregar: aviso e botão de tentar de novo", async () => {
    api.get.mockRejectedValueOnce(new Error("rede")).mockImplementation(gets);
    render(<CollectWindows admin={false} polos={[]} />);
    await screen.findByText(/Não foi possível carregar as janelas/);
    fireEvent.click(screen.getByRole("button", { name: "Tentar de novo" }));
    await screen.findByText(/Criada por Ana Exemplo/);
  });
});
