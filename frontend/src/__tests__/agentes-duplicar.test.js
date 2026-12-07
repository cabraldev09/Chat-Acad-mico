import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { ThemeProvider } from "@material-ui/core/styles";

vi.mock("../services/api", () => ({ default: { get: vi.fn(), post: vi.fn(), put: vi.fn(), delete: vi.fn() } }));
vi.mock("../errors/toastError", () => ({ default: vi.fn() }));
vi.mock("react-toastify", () => ({ toast: { success: vi.fn(), info: vi.fn(), error: vi.fn() } }));
const answers = [];
vi.mock("../components/ConfirmDialog", () => ({ confirmDialog: vi.fn(() => Promise.resolve(answers.length ? answers.shift() : true)), default: () => null }));

import api from "../services/api";
import { toast } from "react-toastify";
import createAppTheme from "../theme";
import { AuthContext } from "../context/Auth/AuthContext";
import { CompanyContext } from "../context/Company/CompanyContext";
import AiAgents from "../pages/AiAgents";

// G1: duplicar agente (dados fictícios)
const AGENTS = [{ id: 3, name: "Agente Fictício", provider: "anthropic", model: "modelo-teste", active: true, whatsappIds: [] }];
const mount = (uiV2) => render(
  <MemoryRouter>
    <ThemeProvider theme={createAppTheme("light")}>
      <AuthContext.Provider value={{ user: { id: 1, name: "Admin", profile: "admin", role: "admin" } }}>
        <CompanyContext.Provider value={{ company: { uiV2 }, loaded: true, reload: () => Promise.resolve() }}>
          <AiAgents />
        </CompanyContext.Provider>
      </AuthContext.Provider>
    </ThemeProvider>
  </MemoryRouter>
);
beforeEach(() => {
  answers.length = 0;
  api.get.mockReset(); api.post.mockReset();
  api.get.mockImplementation((url) => Promise.resolve({ data: url === "/ai-agents" ? AGENTS : url === "/ai-handoff" ? { polos: [] } : [] }));
  api.post.mockResolvedValue({ data: { id: 9, name: "Agente Fictício (cópia)", active: false } });
});
afterEach(() => cleanup());

describe("G1: duplicar agente atrás da chave ui_v2_agentes", () => {
  it("sem a chave: nenhum botão de duplicar", async () => {
    mount({ agentes: false });
    await waitFor(() => expect(screen.getByText("Agente Fictício")).toBeTruthy());
    expect(screen.queryByTitle("Duplicar Agente Fictício")).toBeNull();
    expect(screen.queryByLabelText("Duplicar Agente Fictício")).toBeNull();
  });

  it("com a chave: pede confirmação, duplica e avisa que a cópia está desligada", async () => {
    mount({ agentes: true });
    await waitFor(() => expect(screen.getByText("Agente Fictício")).toBeTruthy());
    const button = screen.getByLabelText("Duplicar Agente Fictício");
    answers.push(false);
    fireEvent.click(button);
    await new Promise((r) => setTimeout(r, 20));
    expect(api.post).not.toHaveBeenCalled();
    answers.push(true);
    fireEvent.click(button);
    await waitFor(() => expect(api.post).toHaveBeenCalledWith("/ai-agents/3/duplicate"));
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith("Cópia criada: Agente Fictício (cópia). Ela está desligada."));
  });
});

describe("ligar agente sem número: avisa que responde em todos os números", () => {
  it("com a chave: pede confirmação para o agente sem número nem fila; com número, liga direto", async () => {
    const { confirmDialog } = await import("../components/ConfirmDialog");
    api.get.mockImplementation((url) => Promise.resolve({ data: url === "/ai-agents" ? [
      { id: 4, name: "Agente Geral", provider: "anthropic", model: "m", active: false, whatsappIds: [] },
      { id: 5, name: "Agente do Número", provider: "anthropic", model: "m", active: false, whatsappIds: [7] },
    ] : url === "/ai-handoff" ? { polos: [] } : [] }));
    api.put = vi.fn(() => Promise.resolve({ data: {} }));
    mount({ agentes: true });
    await waitFor(() => expect(screen.getByText("Agente Geral")).toBeTruthy());
    const switches = screen.getAllByLabelText("Ligar o agente");
    answers.push(false);
    fireEvent.click(switches[0]);
    await waitFor(() => expect(confirmDialog).toHaveBeenCalled());
    expect(confirmDialog.mock.calls.slice(-1)[0][0].message).toMatch("TODOS os números");
    await new Promise((r) => setTimeout(r, 20));
    expect(api.put).not.toHaveBeenCalled();
    const before = confirmDialog.mock.calls.length;
    fireEvent.click(switches[1]);
    await waitFor(() => expect(api.put).toHaveBeenCalledWith("/ai-agents/5", { active: true }));
    expect(confirmDialog.mock.calls.length).toBe(before);
  });

  it("o texto diz universidade e o agente geral mais antigo; agente que só acompanha liga sem aviso", async () => {
    const { confirmDialog } = await import("../components/ConfirmDialog");
    confirmDialog.mockClear();
    api.get.mockImplementation((url) => Promise.resolve({ data: url === "/ai-agents" ? [
      { id: 6, name: "Agente Observador", provider: "anthropic", model: "m", active: false, whatsappIds: [], persona: { mode: "acompanha" } },
      { id: 4, name: "Agente Geral", provider: "anthropic", model: "m", active: false, whatsappIds: [] },
    ] : url === "/ai-handoff" ? { polos: [] } : [] }));
    api.put = vi.fn(() => Promise.resolve({ data: {} }));
    mount({ agentes: true });
    await waitFor(() => expect(screen.getByText("Agente Observador")).toBeTruthy());
    const switches = screen.getAllByLabelText("Ligar o agente");
    fireEvent.click(switches[0]);
    await waitFor(() => expect(api.put).toHaveBeenCalledWith("/ai-agents/6", { active: true }));
    expect(confirmDialog).not.toHaveBeenCalled();
    answers.push(false);
    fireEvent.click(switches[1]);
    await waitFor(() => expect(confirmDialog).toHaveBeenCalled());
    const text = confirmDialog.mock.calls.slice(-1)[0][0].message;
    expect(text).toMatch("da universidade dele");
    expect(text).toMatch("o mais antigo continua respondendo");
  });

  it("sem a chave: liga como sempre, sem perguntar", async () => {
    const { confirmDialog } = await import("../components/ConfirmDialog");
    confirmDialog.mockClear();
    api.get.mockImplementation((url) => Promise.resolve({ data: url === "/ai-agents" ? [{ id: 4, name: "Agente Geral", provider: "anthropic", model: "m", active: false, whatsappIds: [] }] : url === "/ai-handoff" ? { polos: [] } : [] }));
    api.put = vi.fn(() => Promise.resolve({ data: {} }));
    mount({ agentes: false });
    await waitFor(() => expect(screen.getByText("Agente Geral")).toBeTruthy());
    fireEvent.click(screen.getByLabelText("Ligar o agente"));
    await waitFor(() => expect(api.put).toHaveBeenCalledWith("/ai-agents/4", { active: true }));
    expect(confirmDialog).not.toHaveBeenCalled();
  });
});
