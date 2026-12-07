import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { ThemeProvider, createTheme } from "@material-ui/core/styles";

vi.mock("../services/api", () => ({ default: { get: vi.fn(), post: vi.fn(), put: vi.fn(), delete: vi.fn() } }));
vi.mock("../errors/toastError", () => ({ default: vi.fn() }));
vi.mock("react-toastify", () => ({ toast: { success: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() } }));

import api from "../services/api";
import InstagramModeration from "../components/InstagramModeration";

afterEach(() => { cleanup(); vi.clearAllMocks(); });
const wrap = (node) => render(<ThemeProvider theme={createTheme({})}>{node}</ThemeProvider>);
const conn = { id: 4, name: "Instagram do polo" };

describe("moderação dos comentários do Instagram", () => {
  it("carregando, depois desligada; ao ligar mostra os tipos de dado e salva", async () => {
    let answer;
    api.get.mockReturnValue(new Promise((r) => { answer = r; }));
    api.put.mockImplementation((url, body) => Promise.resolve({ data: body }));
    const onClose = vi.fn();
    wrap(<InstagramModeration whatsApp={conn} onClose={onClose} />);
    expect(screen.getByText("Carregando...")).toBeTruthy();
    answer({ data: { enabled: false, phone: true, cpf: true, email: true, words: "" } });
    await waitFor(() => expect(screen.getByText("Desligada")).toBeTruthy());
    expect(screen.queryByText("CPF")).toBeNull();
    fireEvent.click(screen.getByRole("checkbox", { name: "Desligada" }));
    expect(screen.getByText("CPF")).toBeTruthy();
    fireEvent.click(screen.getByText("Salvar"));
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(api.put).toHaveBeenCalledWith("/channels/4/instagram/moderation", expect.objectContaining({ enabled: true, phone: true, cpf: true, email: true }));
  });

  it("erro ao carregar: diz o que houve e deixa tentar de novo", async () => {
    api.get.mockRejectedValueOnce(new Error("x")).mockResolvedValueOnce({ data: { enabled: true, phone: true, cpf: false, email: true, words: "golpe" } });
    wrap(<InstagramModeration whatsApp={conn} onClose={vi.fn()} />);
    await waitFor(() => expect(screen.getByText(/Não foi possível carregar/)).toBeTruthy());
    fireEvent.click(screen.getByText("Tentar de novo"));
    await waitFor(() => expect(screen.getByText("Ligada")).toBeTruthy());
    expect(screen.getByDisplayValue("golpe")).toBeTruthy();
  });
});
