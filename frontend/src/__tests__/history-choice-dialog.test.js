import React from "react";
import { describe, expect, it, vi, afterEach } from "vitest";
import { render, fireEvent, screen, cleanup, waitFor } from "@testing-library/react";

vi.mock("../services/api", () => ({ default: { get: vi.fn(), put: vi.fn() } }));
vi.mock("react-toastify", () => ({ toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() } }));
vi.mock("../errors/toastError", () => ({ default: vi.fn() }));

import api from "../services/api";
import HistoryChoiceDialog, { historyChoiceText } from "../components/HistoryChoiceDialog";

afterEach(() => { cleanup(); vi.clearAllMocks(); });

const number = { id: 4, name: "WhatsApp da Ana", ownerId: 7, status: "CONNECTED", historyMode: null };

describe("escolha do histórico do WhatsApp por QR (ESP-016)", () => {
  it("abre em 'só mensagens novas', mostra o aviso de dados pessoais e salva sem trazer nada", async () => {
    api.put.mockResolvedValueOnce({ data: { choice: { mode: "none" }, text: "Só mensagens novas", started: false } });
    const onSaved = vi.fn();
    const onClose = vi.fn();
    render(<HistoryChoiceDialog open whatsapp={number} onClose={onClose} onSaved={onSaved} />);
    expect(screen.getByLabelText("Só mensagens novas", { exact: false }).checked).toBe(true);
    expect(screen.getByText(/Dados pessoais \(LGPD\)/)).toBeTruthy();
    expect(screen.queryByText(/A IA lê o histórico/)).toBeNull();
    fireEvent.click(screen.getByText("Confirmar"));
    await waitFor(() => expect(api.put).toHaveBeenCalledWith("/whatsapp/4/history-choice", { mode: "none" }));
    expect(onSaved).toHaveBeenCalled();
    expect(onClose).toHaveBeenCalled();
    expect(api.get).not.toHaveBeenCalled();
  });

  it("com 30 dias mostra quantas conversas o período tem e envia a escolha da IA", async () => {
    api.get.mockResolvedValue({ data: { connected: true, conversations: 12, estimatedTokens: 24000 } });
    api.put.mockResolvedValueOnce({ data: { choice: { mode: "days", days: 30, aiReading: true }, text: "Últimos 30 dias, a IA lê", started: true } });
    render(<HistoryChoiceDialog open whatsapp={number} onClose={() => undefined} />);
    fireEvent.click(screen.getByLabelText("Histórico dos últimos 30 dias"));
    await waitFor(() => expect(screen.getByText(/12 conversas com mensagens nos últimos 30 dias/)).toBeTruthy());
    expect(api.get).toHaveBeenCalledWith("/whatsapp/4/history-preview", { params: { days: 30 } });
    fireEvent.click(screen.getByLabelText(/A IA lê o histórico/));
    fireEvent.click(screen.getByText("Confirmar e trazer"));
    await waitFor(() => expect(api.put).toHaveBeenCalledWith("/whatsapp/4/history-choice", { mode: "days", days: 30, aiReading: true, startCopy: true }));
  });

  it("'Todo o histórico' traz todas as conversas do celular (0 dias) e abre marcado num número que já escolheu", async () => {
    api.get.mockResolvedValue({ data: { connected: true, conversations: 220, estimatedTokens: null } });
    api.put.mockResolvedValueOnce({ data: { choice: { mode: "days", days: 0, aiReading: false }, text: "Todo o histórico, sem leitura da IA", started: true } });
    render(<HistoryChoiceDialog open whatsapp={number} onClose={() => undefined} />);
    fireEvent.click(screen.getByLabelText("Todo o histórico", { exact: false }));
    await waitFor(() => expect(screen.getByText(/220 conversas com mensagens no celular/)).toBeTruthy());
    expect(api.get).toHaveBeenCalledWith("/whatsapp/4/history-preview", { params: { days: 0 } });
    fireEvent.click(screen.getByText("Confirmar e trazer"));
    await waitFor(() => expect(api.put).toHaveBeenCalledWith("/whatsapp/4/history-choice", { mode: "days", days: 0, aiReading: false, startCopy: true }));
    cleanup();
    render(<HistoryChoiceDialog open whatsapp={{ ...number, historyMode: "days", historyDays: 0 }} onClose={() => undefined} />);
    expect(screen.getByLabelText("Todo o histórico", { exact: false }).checked).toBe(true);
  });

  it("diz a escolha do número em uma frase", () => {
    expect(historyChoiceText({ historyMode: "days", historyDays: 0, historyAiReading: false })).toBe("Todo o histórico, sem leitura da IA");
    expect(historyChoiceText({})).toBe("Ainda não escolhido");
    expect(historyChoiceText({ historyMode: "none" })).toBe("Só mensagens novas");
    expect(historyChoiceText({ historyMode: "days", historyDays: 7, historyAiReading: false })).toBe("Últimos 7 dias, sem leitura da IA");
  });
});
