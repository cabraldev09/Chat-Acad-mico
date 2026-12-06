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
