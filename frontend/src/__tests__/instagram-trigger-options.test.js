import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { ThemeProvider, createTheme } from "@material-ui/core/styles";

vi.mock("../services/api", () => ({ default: { get: vi.fn(), post: vi.fn(), put: vi.fn(), delete: vi.fn() } }));
vi.mock("../errors/toastError", () => ({ default: vi.fn() }));
vi.mock("../utils/fetchAllUsers", () => ({ fetchAllUsersPage: () => Promise.resolve({ data: { users: [] } }) }));
vi.mock("react-toastify", () => ({ toast: { success: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() } }));

import api from "../services/api";
import Triggers from "../pages/Chatbot/Triggers";

afterEach(() => { cleanup(); vi.clearAllMocks(); });

// the catalog as the backend sends it (FlowServices/Events.ts), only the Instagram comment event
const EVENT = {
  key: "instagram.comment", label: "Comentário em post", group: "Instagram", available: true, flowOptional: true,
  filters: [
    { key: "keywords", label: "Palavras no comentário", kind: "keywords" },
    { key: "matchMode", label: "Como a palavra aparece", kind: "choice", defaultValue: "word", options: [{ value: "word", label: "Palavra inteira, em qualquer parte" }, { value: "exact", label: "Frase exata (o comentário inteiro)" }] },
    { key: "dmText", label: "Mensagem privada (direct)", kind: "textarea" },
    { key: "dmLinks", label: "Botões de link", kind: "links" },
    { key: "requireFollow", label: "Exigir seguir o perfil", kind: "choice", defaultValue: "no", options: [{ value: "no", label: "Não" }, { value: "yes", label: "Sim: só entrega os botões e o fluxo para quem segue" }] },
    { key: "followText", label: "Pedido para seguir", kind: "textarea", showWhen: { key: "requireFollow", values: ["yes"] } },
  ],
};
const trigger = (config) => ({ id: 1, name: "Bolsa no post", active: true, event: "instagram.comment", eventLabel: "Comentário em post", config, flowId: null, flowName: null, runCount: 2 });

const mount = (config, runs = []) => {
  api.get.mockImplementation((url) => {
    if (url === "/automation-triggers") return Promise.resolve({ data: [trigger(config)] });
    if (url === "/automation-events") return Promise.resolve({ data: [EVENT] });
    if (url === "/automation-triggers/1/comment-runs") return Promise.resolve({ data: runs });
    return Promise.resolve({ data: [] });
  });
  return render(<ThemeProvider theme={createTheme({ border: { divider: "1px solid #ddd" } })}><Triggers flows={[]} /></ThemeProvider>);
};

describe("gatilho de comentário: tipo de palavra, exigir follow e botões", () => {
  it("desligado por padrão: sem pedido para seguir; palavra inteira", async () => {
    mount({ keywords: "bolsa" });
    await waitFor(() => expect(screen.getByText("Bolsa no post")).toBeTruthy());
    fireEvent.click(screen.getByLabelText("Editar"));
    await waitFor(() => expect(screen.getByText("Palavra inteira, em qualquer parte")).toBeTruthy());
    expect(screen.getByText("Não")).toBeTruthy();
    expect(screen.queryByLabelText(/Pedido para seguir/)).toBeNull();
    expect(screen.getByLabelText("Nome do botão 1")).toBeTruthy();
  });

  it("exigindo follow, mostra o texto do pedido; a execução mostra que pedimos", async () => {
    mount({ keywords: "bolsa", matchMode: "exact", requireFollow: "yes", followText: "Siga e toque em Já sigo" }, [{ id: 3, username: "pessoa", text: "bolsa", publicStatus: "sent", dmStatus: "sent", followAsked: true, flowStarted: false, createdAt: "2026-12-01T10:00:00Z" }]);
    await waitFor(() => expect(screen.getByText("Bolsa no post")).toBeTruthy());
    fireEvent.click(screen.getByLabelText("Editar"));
    await waitFor(() => expect(screen.getByDisplayValue("Siga e toque em Já sigo")).toBeTruthy());
    expect(screen.getByText("Frase exata (o comentário inteiro)")).toBeTruthy();
    fireEvent.click(screen.getByText("Cancelar"));
    fireEvent.click(screen.getByLabelText("Execuções"));
    await waitFor(() => expect(screen.getByText("Pedimos para seguir o perfil")).toBeTruthy());
  });
});
