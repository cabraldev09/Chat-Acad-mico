import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
vi.mock("../services/api", () => ({ default: { get: vi.fn(), post: vi.fn(), put: vi.fn() } }));
vi.mock("react-toastify", () => ({ toast: { info: vi.fn(), success: vi.fn(), error: vi.fn() } }));
vi.mock("../pages/CRM/EnrollDialog", () => ({ default: () => null }));
vi.mock("../pages/CRM/ProposalStudio", () => ({ default: () => null }));
vi.mock("../components/Copilot/Settings", () => ({ default: () => null }));
import api from "../services/api";
import { toast } from "react-toastify";
import Copilot from "../components/Copilot";

const view = extra => ({ enabled: true, hasLead: true, steps: [{ key: "course", label: "Curso de interesse", done: false }], current: "course", aiAvailable: true, aiNote: "", canManage: false, ...extra });

afterEach(() => { cleanup(); vi.clearAllMocks(); });
describe("botão Sugerir resposta do copiloto", () => {
  it("numa conversa não assumida fica habilitado, assume a conversa e pede a sugestão", async () => {
    api.get.mockResolvedValue({ data: view() });
    api.post.mockImplementation(path => Promise.resolve({ data: path.endsWith("/suggest-reply") ? { text: "Qual curso te interessa?", id: null } : {} }));
    render(<Copilot ticket={{ id: 7, status: "pending", userId: null, aiActive: false }} />);
    const button = await screen.findByRole("button", { name: "Assumir e sugerir" });
    expect(button.disabled).toBe(false);
    fireEvent.click(button);
    await waitFor(() => expect(api.post).toHaveBeenCalledWith("/tickets/7/suggest-reply", {}));
    expect(api.post.mock.calls[0][0]).toBe("/tickets/7/claim");
  });

  it("com a IA atendendo oferece tirar da IA antes de sugerir", async () => {
    api.get.mockResolvedValue({ data: view() });
    api.post.mockResolvedValue({ data: {} });
    render(<Copilot ticket={{ id: 8, status: "pending", userId: null, aiActive: true }} />);
    fireEvent.click(await screen.findByRole("button", { name: "Tirar da IA e sugerir" }));
    await waitFor(() => expect(api.post).toHaveBeenCalledWith("/tickets/8/ai", { active: false }));
  });

  it("mostra o motivo do servidor embaixo do botão e no clique, sem pedir a sugestão", async () => {
    const note = "Falta a chave de API da IA. O administrador cadastra em Agentes de IA.";
    api.get.mockResolvedValue({ data: view({ aiAvailable: false, aiNote: note }) });
    render(<Copilot ticket={{ id: 9, status: "open", userId: 1, aiActive: false }} />);
    expect(await screen.findByText(note)).toBeTruthy();
    const button = screen.getByRole("button", { name: "Sugerir resposta" });
    expect(button.disabled).toBe(false);
    fireEvent.click(button);
    await waitFor(() => expect(toast.info).toHaveBeenCalledWith(note));
    expect(api.post).not.toHaveBeenCalled();
  });
});
