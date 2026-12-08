import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { ThemeProvider } from "@material-ui/core/styles";

vi.mock("../services/api", () => ({ default: { get: vi.fn(), post: vi.fn(), put: vi.fn(), delete: vi.fn() } }));
vi.mock("../errors/toastError", () => ({ default: vi.fn() }));
vi.mock("react-toastify", () => ({ toast: { success: vi.fn(), info: vi.fn(), error: vi.fn() } }));
vi.mock("../components/ConfirmDialog", () => ({ confirmDialog: vi.fn(() => Promise.resolve(true)), default: () => null }));

import api from "../services/api";
import toastError from "../errors/toastError";
import createAppTheme from "../theme";
import ReadyToActivate from "../components/StarterPack/ReadyToActivate";

// "Pronto para ativar" (pacote pronto), dados fictícios
const PACK = {
  agents: [{ key: "secretaria_documentos", id: 11, name: "Secretaria e documentos", description: "Atende pedidos de documentos." }],
  flows: [{ key: "confirmacao-matricula", id: 21, name: "Confirmação de matrícula", description: "Boas-vindas.", trigger: "Matrícula confirmada" }],
};
const CONNECTIONS = [{ id: 7, name: "Número Fictício A", status: "CONNECTED" }, { id: 8, name: "Número Fictício B", status: "DISCONNECTED" }];
const mount = (kind, extra = {}) => render(
  <MemoryRouter>
    <ThemeProvider theme={createAppTheme("light")}>
      <ReadyToActivate kind={kind} {...extra} />
    </ThemeProvider>
  </MemoryRouter>
);

beforeEach(() => {
  api.get.mockReset(); api.post.mockReset(); toastError.mockReset();
  api.get.mockImplementation((url) => Promise.resolve({ data: url === "/starter-pack" ? PACK : url === "/whatsapp" ? CONNECTIONS : [] }));
  api.post.mockResolvedValue({ data: { ok: true } });
});
afterEach(() => cleanup());

describe("pronto para ativar", () => {
  it("mostra os agentes do pacote ainda não ativados", async () => {
    mount("agent");
    await waitFor(() => expect(screen.getByText("Pronto para ativar")).toBeTruthy());
    expect(screen.getByText("Secretaria e documentos")).toBeTruthy();
    expect(screen.queryByText("Confirmação de matrícula")).toBeNull();
  });

  it("nada para ativar: a seção não aparece", async () => {
    api.get.mockImplementation(() => Promise.resolve({ data: { agents: [], flows: [] } }));
    mount("agent");
    await new Promise((r) => setTimeout(r, 20));
    expect(screen.queryByText("Pronto para ativar")).toBeNull();
  });

  it("agente: a janela pede só os números (aceita mais de um) e ativa", async () => {
    const done = vi.fn();
    mount("agent", { onActivated: done });
    fireEvent.click(await screen.findByLabelText("Ativar Secretaria e documentos"));
    const dialog = await screen.findByRole("dialog");
    await waitFor(() => expect(within(dialog).getByText("Número Fictício A")).toBeTruthy());
    // only the numbers: no other field to fill
    expect(within(dialog).queryAllByRole("textbox")).toHaveLength(0);
    const boxes = within(dialog).getAllByRole("checkbox");
    expect(boxes).toHaveLength(2);
    const go = within(dialog).getByRole("button", { name: "Ativar" });
    expect(go.disabled).toBe(true);
    fireEvent.click(boxes[0]); fireEvent.click(boxes[1]);
    fireEvent.click(go);
    await waitFor(() => expect(api.post).toHaveBeenCalledWith("/ai-agents/11/activate", { whatsappIds: [7, 8] }));
    await waitFor(() => expect(done).toHaveBeenCalled());
  });

  it("automação: um número só, com o gatilho à vista", async () => {
    mount("flow");
    await waitFor(() => expect(screen.getByText("Gatilho: Matrícula confirmada")).toBeTruthy());
    fireEvent.click(screen.getByLabelText("Ativar Confirmação de matrícula"));
    const dialog = await screen.findByRole("dialog");
    await waitFor(() => expect(within(dialog).getAllByRole("radio")).toHaveLength(2));
    fireEvent.click(within(dialog).getAllByRole("radio")[1]);
    fireEvent.click(within(dialog).getByRole("button", { name: "Ativar" }));
    await waitFor(() => expect(api.post).toHaveBeenCalledWith("/flows/21/activate", { whatsappId: 8 }));
  });

  it("roteiro com erro: mostra o que corrigir e não fecha", async () => {
    api.post.mockRejectedValue({ response: { status: 422, data: { error: "ERR_FLOW_HAS_ERRORS", issues: [{ level: "error", text: "Mensagem: escreva o texto da mensagem." }, { level: "warning", text: "Aviso qualquer." }] } } });
    mount("flow");
    fireEvent.click(await screen.findByLabelText("Ativar Confirmação de matrícula"));
    const dialog = await screen.findByRole("dialog");
    await waitFor(() => expect(within(dialog).getAllByRole("radio")).toHaveLength(2));
    fireEvent.click(within(dialog).getAllByRole("radio")[0]);
    fireEvent.click(within(dialog).getByRole("button", { name: "Ativar" }));
    await waitFor(() => expect(within(dialog).getByText("Mensagem: escreva o texto da mensagem.")).toBeTruthy());
    expect(within(dialog).queryByText("Aviso qualquer.")).toBeNull();
    expect(toastError).toHaveBeenCalled();
  });

  it("sem número conectado: diz o que fazer", async () => {
    api.get.mockImplementation((url) => Promise.resolve({ data: url === "/starter-pack" ? PACK : [] }));
    mount("agent");
    fireEvent.click(await screen.findByLabelText("Ativar Secretaria e documentos"));
    await waitFor(() => expect(screen.getByText(/Nenhum número conectado ainda/)).toBeTruthy());
  });
});
