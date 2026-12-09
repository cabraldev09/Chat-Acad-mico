import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";

vi.mock("../services/api", () => ({ default: { get: vi.fn(), post: vi.fn() } }));
vi.mock("../errors/toastError", () => ({ default: vi.fn() }));
vi.mock("react-toastify", () => ({ toast: { success: vi.fn() } }));

import api from "../services/api";
import StageSuggestionBanner from "../pages/CRM/StageSuggestionBanner";

// a regra única do funil: a IA sugere e só muda se a pessoa confirmar (dados fictícios)
const suggestion = { kind: "stage", to: { id: 9, name: "Sem interesse", type: "lost" }, lostReason: "Preço", reason: "Disse que não vai continuar agora.", evidence: "vou deixar para o ano que vem", sourceLabel: "leitura da conversa" };
afterEach(() => { cleanup(); vi.clearAllMocks(); });

describe("faixa da sugestão da IA na ficha do lead", () => {
  it("sem sugestão não mostra nada", async () => {
    api.get.mockResolvedValue({ data: { suggestion: null } });
    const { container } = render(<StageSuggestionBanner leadId={1} onMove={vi.fn()} />);
    await waitFor(() => expect(api.get).toHaveBeenCalledWith("/leads/1/stage-suggestion"));
    expect(container.innerHTML).toBe("");
  });

  it("mostra o destino, o motivo e o trecho; Mover usa o caminho normal, com o motivo da perda", async () => {
    api.get.mockResolvedValue({ data: { suggestion } });
    const onMove = vi.fn(() => Promise.resolve());
    render(<StageSuggestionBanner leadId={1} onMove={onMove} />);
    expect(await screen.findByText(/Mover para “Sem interesse”/)).toBeTruthy();
    expect(screen.getByText(/Motivo: Preço/)).toBeTruthy();
    expect(screen.getByText("“vou deixar para o ano que vem”")).toBeTruthy();
    expect(screen.getByText(/Só muda se você confirmar/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Mover" }));
    await waitFor(() => expect(onMove).toHaveBeenCalledWith({ id: 9, name: "Sem interesse", type: "lost" }, { lostReason: "Preço", lostNote: "Disse que não vai continuar agora." }));
  });

  it("Ignorar some com a faixa", async () => {
    api.get.mockResolvedValue({ data: { suggestion } });
    api.post.mockResolvedValue({ data: {} });
    render(<StageSuggestionBanner leadId={1} onMove={vi.fn()} />);
    fireEvent.click(await screen.findByRole("button", { name: "Ignorar" }));
    await waitFor(() => expect(api.post).toHaveBeenCalledWith("/leads/1/stage-suggestion/dismiss"));
    await waitFor(() => expect(screen.queryByText(/Sugestão da IA/)).toBeNull());
  });

  it("não é lead: Tirar do funil chama a rota própria", async () => {
    api.get.mockResolvedValue({ data: { suggestion: { kind: "not_lead", reason: "Conversa de família.", sourceLabel: "leitura da conversa" } } });
    api.post.mockResolvedValue({ data: {} });
    const onChanged = vi.fn();
    render(<StageSuggestionBanner leadId={2} onMove={vi.fn()} onChanged={onChanged} />);
    fireEvent.click(await screen.findByRole("button", { name: "Tirar do funil" }));
    await waitFor(() => expect(api.post).toHaveBeenCalledWith("/leads/2/stage-suggestion/not-lead"));
    expect(onChanged).toHaveBeenCalled();
  });
});
