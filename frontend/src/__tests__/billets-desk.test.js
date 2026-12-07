import React from "react";
import { afterEach, describe, expect, it, vi, beforeEach } from "vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import fs from "fs";

vi.mock("../services/api", () => ({ default: { get: vi.fn(), post: vi.fn(), put: vi.fn(), delete: vi.fn() } }));
vi.mock("../errors/toastError", () => ({ default: vi.fn() }));
vi.mock("react-toastify", () => ({ toast: { success: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() } }));

import api from "../services/api";
import BilletDeskPanel from "../components/BilletDeskPanel";
import { AuthContext } from "../context/Auth/AuthContext";

afterEach(cleanup);

const wrap = (user, ui) => <AuthContext.Provider value={{ user }}>{ui}</AuthContext.Provider>;

describe("Boleto do aluno (secretaria)", () => {
  beforeEach(() => { api.get.mockReset(); api.post.mockReset(); });

  it("quem não é secretaria não vê o painel e nem consulta o servidor", async () => {
    render(wrap({ id: 1, billetDesk: false }, <BilletDeskPanel ticketId={5} />));
    expect(screen.queryByTestId("billet-desk-panel")).toBeNull();
    expect(api.get).not.toHaveBeenCalled();
  });

  it("a secretaria vê a situação, sem valor e sem PDF", async () => {
    api.get.mockResolvedValue({ data: { ticketId: 5, slip: { month: "2027-03", situation: "vencido_sem_confirmacao", overdueSince: "2027-03-05" }, channel: { mode: "sem_canal", reason: "polo_sem_numero_oficial" }, canSend: false, canAskTutor: true } });
    render(wrap({ id: 1, billetDesk: true }, <BilletDeskPanel ticketId={5} />));
    await waitFor(() => expect(screen.getByTestId("billet-desk-panel")).toBeTruthy());
    expect(screen.getByText("Vencido")).toBeTruthy();
    expect(screen.getByText(/Venceu em 05\/03\/2027/)).toBeTruthy();
    expect(screen.getByText(/Sem canal/)).toBeTruthy();
    expect(screen.getByText("Pedir ao tutor que envie")).toBeTruthy();
    expect(screen.queryByText(/R\$/)).toBeNull();
    expect(screen.queryByText(/PDF/)).toBeNull();
  });

  it("conversa que não é de aluno (404): nada aparece", async () => {
    api.get.mockRejectedValue({ response: { status: 404 } });
    render(wrap({ id: 1, billetDesk: true }, <BilletDeskPanel ticketId={5} />));
    await waitFor(() => expect(api.get).toHaveBeenCalled());
    expect(screen.queryByTestId("billet-desk-panel")).toBeNull();
  });

  it("o interruptor da secretaria só existe para o administrador, ao editar", () => {
    const src = fs.readFileSync("src/components/UserModal/index.js", "utf8");
    expect(src).toMatch(/isStrictAdmin\(loggedInUser\) && Boolean\(userId\) && !isSelf[\s\S]{0,400}Secretaria dos boletos/);
    expect(src).toMatch(/isStrictAdmin\(loggedInUser\) && userId && values\.billetDesk !== undefined/);
  });
});
