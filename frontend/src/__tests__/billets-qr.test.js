import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { ThemeProvider, createTheme } from "@material-ui/core/styles";

vi.mock("../services/api", () => ({ default: { get: vi.fn(), post: vi.fn(), put: vi.fn(), delete: vi.fn() } }));
vi.mock("../errors/toastError", () => ({ default: vi.fn() }));
vi.mock("react-toastify", () => ({ toast: { success: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() } }));
vi.mock("../components/ConfirmDialog", () => ({ confirmDialog: vi.fn(() => Promise.resolve(true)), promptDialog: vi.fn(() => Promise.resolve("motivo do teste")) }));

import api from "../services/api";
import { AuthContext } from "../context/Auth/AuthContext";
import Billets from "../pages/Billets";
import { ChannelSelect, BatchPanel, Senders } from "../pages/Billets/Qr";
import BilletCard from "../components/BilletCard";

afterEach(() => { cleanup(); vi.clearAllMocks(); });

// ESP-021 2C: example data only (fictitious names)
const theme = createTheme({ sizing: { appBar: 64 }, scrollbarStyles: {}, borderRadius: { small: 8 } });
const wrap = (node, user = { id: 1, profile: "admin", role: "admin", queues: [] }) =>
  render(<ThemeProvider theme={theme}><AuthContext.Provider value={{ user }}><MemoryRouter>{node}</MemoryRouter></AuthContext.Provider></ThemeProvider>);

describe("tela do tutor (C-07)", () => {
  it("o tutor vê só os próprios alunos e o estado do envio, sem valor, vencimento, PDF ou telefone", async () => {
    api.get.mockImplementation((url) => {
      if (url === "/billets") return Promise.reject({ response: { status: 403, data: {} } });
      if (url === "/billets/mine") return Promise.resolve({ data: { number: { name: "Meu número", state: "ativo" }, students: [{ batchId: 1, studentId: 9, name: "Aluna Exemplo", month: "2027-03", monthName: "março de 2027", polo: "Polo Exemplo", state: "enviado", reason: null }] } });
      return Promise.reject(new Error(`não esperado: ${url}`));
    });
    wrap(<Billets />, { id: 7, profile: "user", role: "tutor", queues: [] });
    await waitFor(() => expect(screen.getByText("Aluna Exemplo")).toBeTruthy());
    expect(screen.getByText("Enviado")).toBeTruthy();
    expect(screen.getByText("Boletos dos meus alunos")).toBeTruthy();
    expect(document.body.textContent).not.toMatch(/R\$|Abrir PDF|Vencimento|5569/);
  });
});

describe("boleto na conversa (C-04, R-01)", () => {
  it("o tutor vê só a indicação, sem botão de PDF", () => {
    wrap(<BilletCard message={{ id: "M1", financeBilletId: 3 }} />, { id: 7, role: "tutor" });
    expect(screen.getByText("Boleto enviado pelo sistema")).toBeTruthy();
    expect(screen.queryByText("Abrir PDF")).toBeNull();
  });
  it("quem lê a conversa abre o PDF pela rota autenticada do boleto, nunca por link da mensagem", async () => {
    api.get.mockResolvedValue({ data: new Blob(["%PDF-"]) });
    const open = vi.spyOn(window, "open").mockReturnValue({ location: {}, close: vi.fn() });
    window.URL.createObjectURL = vi.fn(() => "blob:x");
    window.URL.revokeObjectURL = vi.fn();
    wrap(<BilletCard message={{ id: "M1", financeBilletId: 3 }} />, { id: 2, role: "consultor" });
    fireEvent.click(screen.getByText("Abrir PDF"));
    await waitFor(() => expect(api.get).toHaveBeenCalledWith("/messages/M1/billet-pdf", { responseType: "blob" }));
    open.mockRestore();
  });
  it("depois de V+7 mostra PDF removido", async () => {
    api.get.mockRejectedValue({ response: { status: 404, data: {} } });
    const open = vi.spyOn(window, "open").mockReturnValue(null);
    wrap(<BilletCard message={{ id: "M1", financeBilletId: 3 }} />);
    fireEvent.click(screen.getByText("Abrir PDF"));
    await waitFor(() => expect(screen.getByText("PDF removido")).toBeTruthy());
    open.mockRestore();
  });
});

describe("canal, painel e números (itens 2, 4 e 5)", () => {
  it("o canal oficial fica desligado quando o polo não tem número oficial", async () => {
    wrap(<ChannelSelect month="2027-03" polo={{ id: 1, name: "Polo Exemplo", channel: "qr_tutor", officialAvailable: false }} />);
    fireEvent.mouseDown(screen.getByRole("button", { name: /Canal do WhatsApp|Número do tutor/ }));
    const item = await screen.findByText(/Número oficial do polo/);
    expect(item.closest("li").getAttribute("aria-disabled")).toBe("true");
  });
  it("painel por tutor com a estimativa e o aviso de prazo; sem canal com o motivo", async () => {
    api.get.mockResolvedValue({ data: { started: false, tutors: [{ tutorId: 4, tutor: "Tutor Exemplo", whatsappId: 2, number: { state: "ativo" }, counts: { pendente: 200, enviado: 0, falhou: 0, sem_canal: 1, cancelado: 0 }, perDay: 60, estimate: { days: 4, finish: "2027-03-10", late: true } }], semCanal: [{ studentId: 9, name: "Aluna Exemplo", reason: "sem_conversa", reasonText: "sem conversa anterior com o número do tutor" }] } });
    wrap(<BatchPanel id={5} dueHint="10/03/2027" />);
    await waitFor(() => expect(screen.getByText("Tutor Exemplo")).toBeTruthy());
    expect(screen.getByText(/4 dia\(s\) útil\(eis\), até 10\/03\/2027/)).toBeTruthy();
    expect(screen.getByText(/terminam depois da véspera do vencimento/)).toBeTruthy();
    expect(screen.getByText(/Aluna Exemplo: sem conversa anterior/)).toBeTruthy();
  });
  it("número pausado: só o administrador retoma, com motivo", async () => {
    api.get.mockResolvedValue({ data: { senders: [{ whatsappId: 2, name: "Número", tutor: "Tutor Exemplo", state: "pausado", reasonText: "falhas seguidas de envio", waiting: 3 }] } });
    api.post.mockResolvedValue({ data: { senders: [{ whatsappId: 2, name: "Número", tutor: "Tutor Exemplo", state: "ativo", waiting: 3 }] } });
    wrap(<Senders />);
    await waitFor(() => expect(screen.getByText("Retomar")).toBeTruthy());
    fireEvent.click(screen.getByText("Retomar"));
    await waitFor(() => expect(api.post).toHaveBeenCalledWith("/billets/senders/2/resume", { note: "motivo do teste" }));
  });
});
