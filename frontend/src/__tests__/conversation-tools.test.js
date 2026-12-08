import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { ThemeProvider, createTheme } from "@material-ui/core/styles";

vi.mock("../services/api", () => ({ default: { get: vi.fn(() => Promise.resolve({ data: {} })), post: vi.fn(), put: vi.fn(), delete: vi.fn() } }));
vi.mock("react-toastify", () => ({ toast: { info: vi.fn(), success: vi.fn(), error: vi.fn() } }));
vi.mock("../errors/toastError", () => ({ default: vi.fn() }));
vi.mock("../components/ConfirmDialog", () => ({ confirmDialog: vi.fn(() => Promise.resolve(true)) }));
vi.mock("../components/TransferTicketModal", () => ({ default: () => null }));
vi.mock("../components/TicketTagsDialog", () => ({ default: () => null }));
vi.mock("../components/ScheduleMessageDialog", () => ({ default: () => null }));
vi.mock("../components/ConfirmationModal", () => ({ default: () => null }));
vi.mock("../components/ContactDrawer", () => ({ prettyNumber: (n) => n }));

import api from "../services/api";
import { toast } from "react-toastify";
import toastError from "../errors/toastError";
import { confirmDialog } from "../components/ConfirmDialog";
import { AuthContext } from "../context/Auth/AuthContext";
import FailedRetry from "../components/MessagesList/FailedRetry";
import ChatHeader from "../components/chat/ChatHeader";
import QuickAnswersModal from "../components/QuickAnswersModal";
import { QUICK_MEDIA_MAX, fileOfQuickAnswer, quickAnswerBody, quickMediaProblem } from "../utils/quickAnswerMedia";

const theme = createTheme({ sizing: { appBar: 64 } });
beforeEach(() => {
  vi.clearAllMocks();
  window.ResizeObserver = class {
    constructor(cb) { this.cb = cb; }
    observe() { this.cb([{ contentRect: { width: 1200 } }]); }
    disconnect() {}
  };
});
afterEach(() => { cleanup(); delete window.ResizeObserver; });

describe("Tentar de novo na mensagem com falha", () => {
  const failed = { id: "wamid.1", fromMe: true, ack: -1, failReason: "Passaram mais de 24 horas desde a última mensagem da pessoa. Envie um modelo aprovado para reabrir a conversa." };

  it("mostra o motivo em português e reenvia com um clique", async () => {
    api.post.mockResolvedValue({ status: 200, data: { id: 5, status: "sent" } });
    render(<ThemeProvider theme={theme}><FailedRetry message={failed} /></ThemeProvider>);
    expect(screen.getByText(/Envie um modelo aprovado/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /Tentar de novo/ }));
    await vi.waitFor(() => expect(api.post).toHaveBeenCalledWith("/messages/wamid.1/retry"));
    await vi.waitFor(() => expect(toast.success).toHaveBeenCalledWith("Mensagem enviada de novo."));
    expect(screen.queryByRole("button", { name: /Tentar de novo/ })).toBeNull();
  });

  it("recusa do servidor (fora das 24 horas) aparece traduzida e o botão continua", async () => {
    api.post.mockRejectedValue({ response: { status: 409, data: { error: "ERR_RETRY_USE_TEMPLATE" } } });
    render(<ThemeProvider theme={theme}><FailedRetry message={failed} /></ThemeProvider>);
    fireEvent.click(screen.getByRole("button", { name: /Tentar de novo/ }));
    await vi.waitFor(() => expect(toastError).toHaveBeenCalled());
    expect(screen.getByRole("button", { name: /Tentar de novo/ })).toBeTruthy();
  });

  it("não aparece em mensagem entregue nem do contato", () => {
    const { container } = render(<ThemeProvider theme={theme}><FailedRetry message={{ ...failed, ack: 2 }} /><FailedRetry message={{ ...failed, fromMe: false }} /></ThemeProvider>);
    expect(container.textContent).toBe("");
  });
});

describe("Bloquear contato no menu da conversa", () => {
  const contact = { id: 3, name: "Número de spam", number: "5511999990000" };
  const mount = (ticket, user = { id: 1, profile: "user", role: "consultor", name: "Ana" }) => render(
    <ThemeProvider theme={theme}>
      <AuthContext.Provider value={{ user }}>
        <MemoryRouter><ChatHeader contact={contact} ticket={ticket} onOpenInfo={vi.fn()} onToggleSearch={vi.fn()} /></MemoryRouter>
      </AuthContext.Provider>
    </ThemeProvider>
  );
  const ticket = { id: 9, status: "open", userId: 1, user: { id: 1, name: "Ana" }, contact, whatsapp: { channel: "whatsapp" }, tags: [] };

  it("o atendente da conversa bloqueia depois de confirmar", async () => {
    api.put.mockResolvedValue({ data: { id: 3, blockedAt: "2026-12-08T10:00:00Z" } });
    mount(ticket);
    fireEvent.click(screen.getByRole("button", { name: "Mais ações da conversa" }));
    fireEvent.click(screen.getByRole("menuitem", { name: /Bloquear contato/ }));
    await vi.waitFor(() => expect(confirmDialog).toHaveBeenCalledWith(expect.objectContaining({ confirmText: "Bloquear", tone: "danger" })));
    await vi.waitFor(() => expect(api.put).toHaveBeenCalledWith("/contacts/3/block"));
  });

  it("cancelar a confirmação não bloqueia", async () => {
    confirmDialog.mockResolvedValueOnce(false);
    mount(ticket);
    fireEvent.click(screen.getByRole("button", { name: "Mais ações da conversa" }));
    fireEvent.click(screen.getByRole("menuitem", { name: /Bloquear contato/ }));
    await vi.waitFor(() => expect(confirmDialog).toHaveBeenCalled());
    expect(api.put).not.toHaveBeenCalled();
  });

  it("não aparece para quem não atende a conversa nem em grupo; a coordenação vê", () => {
    const other = mount({ ...ticket, userId: 7, user: { id: 7, name: "Bia" } });
    fireEvent.click(screen.getByRole("button", { name: "Mais ações da conversa" }));
    expect(screen.queryByRole("menuitem", { name: /Bloquear contato/ })).toBeNull();
    other.unmount();
    const group = mount({ ...ticket, isGroup: true });
    fireEvent.click(screen.getByRole("button", { name: "Mais ações da conversa" }));
    expect(screen.queryByRole("menuitem", { name: /Bloquear contato/ })).toBeNull();
    group.unmount();
    mount({ ...ticket, userId: 7 }, { id: 2, profile: "user", role: "coordenacao", name: "Coord" });
    fireEvent.click(screen.getByRole("button", { name: "Mais ações da conversa" }));
    expect(screen.getByRole("menuitem", { name: /Bloquear contato/ })).toBeTruthy();
  });

  it("contato já bloqueado: o menu oferece desbloquear, sem confirmação", async () => {
    api.put.mockResolvedValue({ data: {} });
    mount({ ...ticket, contact: { ...contact, blockedAt: "2026-12-01T10:00:00Z" } });
    fireEvent.click(screen.getByRole("button", { name: "Mais ações da conversa" }));
    fireEvent.click(screen.getByRole("menuitem", { name: /Desbloquear contato/ }));
    await vi.waitFor(() => expect(api.put).toHaveBeenCalledWith("/contacts/3/unblock"));
    expect(confirmDialog).not.toHaveBeenCalled();
  });
});

describe("Resposta rápida com arquivo", () => {
  it("confere tamanho e tipo antes de enviar", () => {
    expect(quickMediaProblem({ size: 1000, type: "image/png" })).toBeNull();
    expect(quickMediaProblem({ size: 1000, type: "application/pdf" })).toBeNull();
    expect(quickMediaProblem({ size: QUICK_MEDIA_MAX + 1, type: "video/mp4" })).toMatch(/16 MB/);
    expect(quickMediaProblem({ size: 10, type: "application/zip" })).toMatch(/imagem, um áudio, um vídeo ou um PDF/);
  });

  it("sem arquivo vai o mesmo JSON de antes; com arquivo vai um formulário; remover avisa o servidor", () => {
    const values = { shortcut: "edital", message: "Segue o edital" };
    expect(quickAnswerBody(values, null, false)).toBe(values);
    const file = new File(["%PDF-1.7"], "edital.pdf", { type: "application/pdf" });
    const form = quickAnswerBody(values, file, false);
    expect(form.get("shortcut")).toBe("edital");
    expect(form.get("media").name).toBe("edital.pdf");
    expect(quickAnswerBody(values, null, true).get("removeMedia")).toBe("1");
  });

  it("no cadastro, o arquivo escolhido vai junto ao salvar", async () => {
    api.post.mockResolvedValue({ data: { id: 1 } });
    render(<ThemeProvider theme={theme}><QuickAnswersModal open onClose={vi.fn()} /></ThemeProvider>);
    fireEvent.change(document.querySelector('input[name="shortcut"]'), { target: { value: "edital" } });
    fireEvent.change(document.querySelector('textarea[name="message"]'), { target: { value: "Segue o edital do vestibular" } });
    const file = new File(["%PDF-1.7"], "edital.pdf", { type: "application/pdf" });
    fireEvent.change(screen.getByLabelText("Arquivo da resposta rápida"), { target: { files: [file] } });
    expect(screen.getByText("edital.pdf")).toBeTruthy();
    expect(screen.getByRole("button", { name: /Trocar arquivo/ })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /Adicionar|Salvar/ }));
    await vi.waitFor(() => expect(api.post).toHaveBeenCalled(), { timeout: 3000 });
    const [url, body] = api.post.mock.calls[0];
    expect(url).toBe("/quickAnswers");
    expect(body).toBeInstanceOf(FormData);
    expect(body.get("media").name).toBe("edital.pdf");
  });

  it("arquivo grande demais é recusado na hora", () => {
    render(<ThemeProvider theme={theme}><QuickAnswersModal open onClose={vi.fn()} /></ThemeProvider>);
    const big = new File(["x"], "video.mp4", { type: "video/mp4" });
    Object.defineProperty(big, "size", { value: QUICK_MEDIA_MAX + 1 });
    fireEvent.change(screen.getByLabelText("Arquivo da resposta rápida"), { target: { files: [big] } });
    expect(toast.error).toHaveBeenCalledWith("O arquivo passa de 16 MB. Escolha um arquivo menor.");
    expect(screen.getByRole("button", { name: /Anexar arquivo/ })).toBeTruthy();
  });

  it("ao inserir com /, o arquivo da resposta vem do servidor com o nome e o tipo guardados", async () => {
    api.get.mockResolvedValue({ data: new Blob(["%PDF-1.7"], { type: "application/pdf" }) });
    const file = await fileOfQuickAnswer(api, { id: 4, mediaName: "edital.pdf", mediaType: "application/pdf" });
    expect(api.get).toHaveBeenCalledWith("/quickAnswers/4/media", { responseType: "blob" });
    expect(file.name).toBe("edital.pdf");
    expect(file.type).toBe("application/pdf");
  });
});
