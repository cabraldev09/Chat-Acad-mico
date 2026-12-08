import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { ThemeProvider, createTheme } from "@material-ui/core/styles";

vi.mock("../services/api", () => ({ default: { get: vi.fn(() => Promise.resolve({ data: {} })), post: vi.fn(), put: vi.fn(), delete: vi.fn() } }));
vi.mock("react-toastify", () => ({ toast: { info: vi.fn(), success: vi.fn(), error: vi.fn() } }));
vi.mock("../components/TransferTicketModal", () => ({ default: () => null }));
vi.mock("../components/TicketTagsDialog", () => ({ default: () => null }));
vi.mock("../components/ScheduleMessageDialog", () => ({ default: () => null }));
vi.mock("../components/ConfirmationModal", () => ({ default: () => null }));
vi.mock("../components/ContactDrawer", () => ({ prettyNumber: (n) => n }));

import { AuthContext } from "../context/Auth/AuthContext";
import ChatHeader from "../components/chat/ChatHeader";

// the bar measures its own width (ResizeObserver): the test decides that width
let barWidth = 1200;
beforeEach(() => {
  window.ResizeObserver = class {
    constructor(cb) { this.cb = cb; }
    observe() { this.cb([{ contentRect: { width: barWidth } }]); }
    disconnect() {}
  };
});
afterEach(() => { cleanup(); delete window.ResizeObserver; });

const theme = createTheme({ sizing: { appBar: 64 } });
const contact = { id: 3, name: "Júlia Albuquerque de Souza", number: "5511999990000" };
const ticket = { id: 9, status: "open", userId: 1, user: { id: 1, name: "Ana Paula" }, contact, whatsapp: { channel: "whatsapp" }, tags: [] };
const mount = (width) => {
  barWidth = width;
  return render(
    <ThemeProvider theme={theme}>
      <AuthContext.Provider value={{ user: { id: 1, profile: "consultor", name: "Ana Paula" } }}>
        <MemoryRouter><ChatHeader contact={contact} ticket={ticket} onOpenInfo={vi.fn()} onToggleSearch={vi.fn()} /></MemoryRouter>
      </AuthContext.Provider>
    </ThemeProvider>
  );
};
const inBar = (name) => screen.queryByRole("button", { name });

describe("barra da conversa aberta", () => {
  it("no celular: o nome do contato inteiro, só a ação principal e o menu na barra", () => {
    mount(390);
    expect(screen.getByText("Júlia Albuquerque de Souza")).toBeTruthy();
    expect(inBar("Finalizar atendimento")).toBeTruthy();
    expect(inBar("Mais ações da conversa")).toBeTruthy();
    expect(inBar("Devolver à fila")).toBeNull();
    expect(inBar("IA qualificar o lead")).toBeNull();
    expect(inBar("Buscar na conversa")).toBeNull();
    // the attendant in short: first name only, no "Atendente:" prefix
    expect(screen.getByText(/com Ana/)).toBeTruthy();
    expect(screen.queryByText(/Atendente:/)).toBeNull();
  });

  it("no celular: devolver, IA e buscar ficam no menu Mais ações", () => {
    mount(390);
    fireEvent.click(inBar("Mais ações da conversa"));
    expect(screen.getByRole("menuitem", { name: /Devolver à fila/ })).toBeTruthy();
    expect(screen.getByRole("menuitem", { name: /IA qualificar/ })).toBeTruthy();
    expect(screen.getByRole("menuitem", { name: /Buscar na conversa/ })).toBeTruthy();
  });

  it("no computador: os botões com rótulo continuam na barra", () => {
    mount(1200);
    expect(inBar("Devolver à fila")).toBeTruthy();
    expect(inBar("IA qualificar o lead")).toBeTruthy();
    expect(inBar("Finalizar atendimento")).toBeTruthy();
    expect(inBar("Buscar na conversa")).toBeTruthy();
    expect(screen.getByText("Finalizar atendimento")).toBeTruthy();
  });
});

describe("K10: resumir, marcar como respondida e pesquisa ao finalizar", () => {
  const mountWith = (t, width = 1200) => {
    barWidth = width;
    return render(
      <ThemeProvider theme={theme}>
        <AuthContext.Provider value={{ user: { id: 1, profile: "consultor", name: "Ana Paula" } }}>
          <MemoryRouter><ChatHeader contact={contact} ticket={t} onOpenInfo={vi.fn()} onToggleSearch={vi.fn()} /></MemoryRouter>
        </AuthContext.Provider>
      </ThemeProvider>
    );
  };

  it("o resumo da IA aparece no balão e vira nota interna com um clique", async () => {
    const api = (await import("../services/api")).default;
    const { toast } = await import("react-toastify");
    api.post.mockImplementation((url) => {
      if (url === "/tickets/9/copilot/brief") return Promise.resolve({ data: { brief: { resumo: "Quer Pedagogia EAD e pediu a grade.", interesse: "Pedagogia", pendencias: ["Enviar a grade"], objecoes: [], proximoPasso: "Mandar a grade hoje" } } });
      return Promise.resolve({ data: {} });
    });
    mountWith(ticket);
    fireEvent.click(inBar("Resumir a conversa"));
    fireEvent.click(await screen.findByRole("button", { name: /Resumir com IA/ }));
    expect(await screen.findByText("Quer Pedagogia EAD e pediu a grade.")).toBeTruthy();
    expect(screen.getByText("Enviar a grade")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /Salvar como nota interna/ }));
    await vi.waitFor(() => expect(api.post).toHaveBeenCalledWith("/tickets/9/notes", { body: expect.stringContaining("Resumo da IA: Quer Pedagogia EAD e pediu a grade.") }));
    const body = api.post.mock.calls.find((c) => c[0] === "/tickets/9/notes")[1].body;
    expect(body).toContain("Pendências: Enviar a grade");
    expect(body).toContain("Próximo passo: Mandar a grade hoje");
    await vi.waitFor(() => expect(toast.success).toHaveBeenCalledWith("Resumo salvo como nota interna. Só a equipe vê."));
  });

  it("o resumo da IA também existe na tutoria, sem o resumo do agente comercial", async () => {
    const api = (await import("../services/api")).default;
    api.get.mockClear();
    mountWith({ ...ticket, segment: "onboarding" });
    fireEvent.click(inBar("Resumir a conversa"));
    expect(await screen.findByRole("button", { name: /Resumir com IA/ })).toBeTruthy();
    expect(api.get).not.toHaveBeenCalledWith("/tickets/9/ai-summary");
  });

  it("Marcar como respondida só aparece quando a última mensagem é do cliente e ainda não foi marcada", () => {
    const mine = mountWith({ ...ticket, lastMessageId: "m1", lastMessageFromMe: true });
    fireEvent.click(inBar("Mais ações da conversa"));
    expect(screen.queryByRole("menuitem", { name: /Marcar como respondida/ })).toBeNull();
    mine.unmount();
    const done = mountWith({ ...ticket, lastMessageId: "m2", lastMessageFromMe: false, replyDismissedMessageId: "m2" });
    fireEvent.click(inBar("Mais ações da conversa"));
    expect(screen.queryByRole("menuitem", { name: /Marcar como respondida/ })).toBeNull();
    done.unmount();
    mountWith({ ...ticket, lastMessageId: "m3", lastMessageFromMe: false });
    fireEvent.click(inBar("Mais ações da conversa"));
    expect(screen.getByRole("menuitem", { name: /Marcar como respondida/ })).toBeTruthy();
  });

  it("Marcar como respondida chama o reply-dismiss da conversa", async () => {
    const api = (await import("../services/api")).default;
    api.post.mockImplementation(() => Promise.resolve({ data: {} }));
    mountWith({ ...ticket, lastMessageId: "m4", lastMessageFromMe: false });
    fireEvent.click(inBar("Mais ações da conversa"));
    fireEvent.click(screen.getByRole("menuitem", { name: /Marcar como respondida/ }));
    await vi.waitFor(() => expect(api.post).toHaveBeenCalledWith("/tickets/9/reply-dismiss"));
  });

  it("ao finalizar, o aviso diz quando a pesquisa de satisfação foi enviada", async () => {
    const api = (await import("../services/api")).default;
    const { toast } = await import("react-toastify");
    api.put.mockImplementation(() => Promise.resolve({ data: { id: 9, status: "closed", npsSent: true } }));
    mountWith(ticket);
    fireEvent.click(inBar("Finalizar atendimento"));
    await vi.waitFor(() => expect(toast.success).toHaveBeenCalledWith("Atendimento finalizado. A pesquisa de satisfação foi enviada ao contato."));
  });
});
