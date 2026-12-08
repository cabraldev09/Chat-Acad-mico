import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { ThemeProvider } from "@material-ui/core/styles";

vi.mock("../services/api", () => ({ default: { get: vi.fn(), post: vi.fn(), put: vi.fn(), delete: vi.fn() } }));
vi.mock("../errors/toastError", () => ({ default: vi.fn() }));
vi.mock("react-toastify", () => ({ toast: { success: vi.fn(), info: vi.fn(), error: vi.fn() } }));

import api from "../services/api";
import createAppTheme from "../theme";
import KbTab, { FAQ_ACTIONS, FAQ_SECTORS, faqActionLabel } from "../pages/AiAgents/KbTab";

// Ação ao responder da pergunta frequente (dados fictícios)
const mount = () => render(<ThemeProvider theme={createAppTheme("light")}><KbTab agentId={3} initialMode={1} /></ThemeProvider>);
// the text fields of the form have no id: found by their label
const field = (label) => screen.getByText(label, { selector: "label" }).parentElement.querySelector("input, textarea");
const pick = async (label, option) => {
  fireEvent.mouseDown(screen.getByLabelText(label));
  fireEvent.click(await screen.findByRole("option", { name: option }));
};

beforeEach(() => {
  api.get.mockReset(); api.post.mockReset();
  api.get.mockImplementation((url) => Promise.resolve({ data: url === "/ai-agents/3/kb" ? [{ id: 5, kind: "faq", title: "Boleto atrasado", faqAction: "transferir", faqSector: "Financeiro", chunks: 1 }] : [] }));
  api.post.mockResolvedValue({ data: { id: 6 } });
});
afterEach(() => cleanup());

describe("pergunta frequente: ação ao responder", () => {
  it("tem as três ações e os quatro setores", () => {
    expect(FAQ_ACTIONS.map(([k]) => k)).toEqual(["responder", "transferir", "encerrar"]);
    expect(FAQ_SECTORS).toEqual(["Secretaria", "Financeiro", "Comercial", "Tutoria"]);
    expect(faqActionLabel({ faqAction: "transferir", faqSector: "Financeiro" })).toBe("Passa para Financeiro");
    expect(faqActionLabel({ faqAction: "transferir" })).toBe("Passa para a equipe");
    expect(faqActionLabel({ faqAction: "encerrar" })).toBe("Encerra o atendimento");
    expect(faqActionLabel({})).toBe("");
  });

  it("salva a ação e o setor escolhidos", async () => {
    mount();
    expect(await screen.findByText("Passa para Financeiro")).toBeTruthy();
    fireEvent.change(field("Pergunta"), { target: { value: "Segunda via do boleto" } });
    fireEvent.change(field("Resposta"), { target: { value: "Vou passar você para o financeiro." } });
    // setor só vale ao passar para a equipe
    expect(screen.getByLabelText("Setor").getAttribute("aria-disabled")).toBe("true");
    await pick("Ao responder", "Passar para a equipe");
    await pick("Setor", "Financeiro");
    fireEvent.click(screen.getByRole("button", { name: "Adicionar" }));
    await waitFor(() => expect(api.post).toHaveBeenCalled());
    expect(api.post.mock.calls[0][1]).toMatchObject({ kind: "faq", title: "Segunda via do boleto", faqAction: "transferir", faqSector: "Financeiro" });
  });

  it("sem escolher, responde e continua", async () => {
    mount();
    await screen.findByText("Boleto atrasado");
    fireEvent.change(field("Pergunta"), { target: { value: "Endereço" } });
    fireEvent.change(field("Resposta"), { target: { value: "Rua Fictícia, 10." } });
    fireEvent.click(screen.getByRole("button", { name: "Adicionar" }));
    await waitFor(() => expect(api.post).toHaveBeenCalled());
    expect(api.post.mock.calls[0][1]).toMatchObject({ faqAction: "responder", faqSector: "" });
  });
});
