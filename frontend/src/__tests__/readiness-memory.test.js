import React from "react";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it, vi, afterEach } from "vitest";
import { render, fireEvent, screen, cleanup, waitFor } from "@testing-library/react";

vi.mock("../services/api", () => ({ default: { get: vi.fn(), post: vi.fn() } }));
vi.mock("../errors/toastError", () => ({ default: vi.fn() }));
vi.mock("../components/ConfirmDialog", () => ({ confirmDialog: vi.fn() }));

import api from "../services/api";
import Readiness from "../pages/SettingsHub/Readiness";

afterEach(() => { cleanup(); vi.clearAllMocks(); });

const memory = { totalMb: 8192, availableMb: 4096, processMb: 300, limitedByContainer: true, perQrMb: 400, reserveMb: 1024, registered: 4, connected: 2, measured: false, measuredMb: null, estimatedMb: 800, perNumber: [{ id: 1, name: "WhatsApp de Ana", mb: null }], configuredMaxQr: 20, suggestedMaxQr: 17 };
const view = () => render(<MemoryRouter><Readiness /></MemoryRouter>);

describe("Prontidão: memória do servidor", () => {
  it("mostra a memória, a estimativa por número e o aviso de limite acima do sugerido", async () => {
    api.get.mockResolvedValueOnce({ data: { items: [], memory } });
    view();
    await waitFor(() => expect(screen.getByText("Memória do servidor")).toBeTruthy());
    expect(screen.getByText("8,0 GB")).toBeTruthy();
    expect(screen.getByText("estimativa de 400 MB por número")).toBeTruthy();
    expect(screen.getByText(/Limite de números QR configurado/).textContent).toContain("20");
    expect(screen.getByText(/Limite de números QR configurado/).textContent).toContain("17");
  });
  it("sem a leitura da memória, explica em vez de ficar em branco", async () => {
    api.get.mockResolvedValueOnce({ data: { items: [], memory: null } });
    view();
    await waitFor(() => expect(screen.getByText(/Não foi possível ler a memória/)).toBeTruthy());
  });
  it("falha ao carregar: mensagem e botão de tentar de novo", async () => {
    api.get.mockRejectedValueOnce(new Error("rede")).mockResolvedValueOnce({ data: { items: [], memory } });
    view();
    await waitFor(() => expect(screen.getByText(/Não foi possível conferir a prontidão/)).toBeTruthy());
    fireEvent.click(screen.getByText("Tentar de novo"));
    await waitFor(() => expect(screen.getByText("Memória do servidor")).toBeTruthy());
  });
});
