import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { ThemeProvider } from "@material-ui/core/styles";

vi.mock("../services/api", () => ({ default: { get: vi.fn(), post: vi.fn(), put: vi.fn(), delete: vi.fn() } }));
vi.mock("../services/socket-io", () => ({ default: () => ({ on: vi.fn(), off: vi.fn(), disconnect: vi.fn() }) }));
vi.mock("react-toastify", () => ({ toast: { info: vi.fn(), success: vi.fn(), error: vi.fn() } }));
// one row = one RelationMenu: counting its draws counts the rows drawn
const rowDraws = vi.fn();
vi.mock("../components/RelationMenu", () => ({ default: ({ contact }) => { rowDraws(contact.id); return null; } }));
vi.mock("../components/ContactModal", () => ({ default: ({ open }) => (open ? <div role="dialog">formulário do contato</div> : null) }));

import api from "../services/api";
import createAppTheme from "../theme";
import { AuthContext } from "../context/Auth/AuthContext";
import Contacts from "../pages/Contacts";

const people = Array.from({ length: 150 }, (_, i) => ({ id: i + 1, name: `Contato Fictício ${i + 1}`, number: `5599900000${String(i).padStart(3, "0")}` }));
const user = { id: 1, name: "Admin Teste", profile: "admin", role: "admin" };

const page = () => render(
  <MemoryRouter>
    <ThemeProvider theme={createAppTheme("light")}>
      <AuthContext.Provider value={{ user }}>
        <Contacts />
      </AuthContext.Provider>
    </ThemeProvider>
  </MemoryRouter>
);

beforeEach(() => {
  rowDraws.mockClear();
  api.get.mockReset();
  api.get.mockImplementation((url, { params }) => Promise.resolve({
    data: { contacts: people.filter((c) => c.name.toLowerCase().includes(params.searchParam || "")), hasMore: false, count: 150 },
  }));
});
afterEach(() => { cleanup(); vi.useRealTimers(); });

describe("Contatos rápidos no celular, com o mesmo comportamento", () => {
  it("abrir o formulário não redesenha as 150 linhas", async () => {
    page();
    await waitFor(() => expect(rowDraws).toHaveBeenCalledTimes(150));
    rowDraws.mockClear();
    fireEvent.click(screen.getByText("Adicionar Contato"));
    expect(screen.getByRole("dialog").textContent).toBe("formulário do contato");
    expect(rowDraws).not.toHaveBeenCalled();
  });

  it("digitar não redesenha a lista; a busca vai ao servidor 400 ms depois da última tecla, como antes", async () => {
    page();
    await waitFor(() => expect(rowDraws).toHaveBeenCalledTimes(150));
    expect(api.get).toHaveBeenCalledTimes(1);
    rowDraws.mockClear();
    vi.useFakeTimers();
    const box = screen.getByPlaceholderText("Pesquisar...");
    fireEvent.change(box, { target: { value: "Contato" } });
    fireEvent.change(box, { target: { value: "Contato Fictício 12" } });
    expect(box.value).toBe("contato fictício 12"); // em minúsculas, como antes
    expect(rowDraws).not.toHaveBeenCalled();
    act(() => { vi.advanceTimersByTime(399); });
    expect(api.get).toHaveBeenCalledTimes(1);
    act(() => { vi.advanceTimersByTime(1); }); // a caixa entrega o texto à lista
    act(() => { vi.advanceTimersByTime(0); }); // e a lista pede na hora
    expect(api.get).toHaveBeenCalledTimes(2);
    expect(api.get.mock.calls[1][1].params).toEqual({ searchParam: "contato fictício 12", pageNumber: 1 });
    vi.useRealTimers();
    await waitFor(() => expect(screen.getByText("Contato Fictício 120")).toBeTruthy());
    expect(screen.queryByText("Contato Fictício 3")).toBeNull();
  });

  it("duas teclas com 300 ms entre elas fazem um pedido só (cada tecla reinicia a espera)", async () => {
    page();
    await waitFor(() => expect(rowDraws).toHaveBeenCalledTimes(150));
    vi.useFakeTimers();
    const box = screen.getByPlaceholderText("Pesquisar...");
    fireEvent.change(box, { target: { value: "f" } });
    act(() => { vi.advanceTimersByTime(300); });
    fireEvent.change(box, { target: { value: "fi" } });
    act(() => { vi.advanceTimersByTime(300); });
    expect(api.get).toHaveBeenCalledTimes(1);
    act(() => { vi.advanceTimersByTime(100); });
    act(() => { vi.advanceTimersByTime(0); });
    expect(api.get).toHaveBeenCalledTimes(2);
    expect(api.get.mock.calls[1][1].params.searchParam).toBe("fi");
    vi.useRealTimers();
  });

  it("uma busca nova cancela o pedido anterior que ainda não voltou", async () => {
    page();
    await waitFor(() => expect(rowDraws).toHaveBeenCalledTimes(150));
    const signals = [];
    api.get.mockImplementation((url, { params, signal }) => {
      signals.push(signal);
      return new Promise((resolve) => setTimeout(() => resolve({ data: { contacts: people.filter((c) => c.name.toLowerCase().includes(params.searchParam || "")), hasMore: false, count: 150 } }), 600));
    });
    const box = screen.getByPlaceholderText("Pesquisar...");
    fireEvent.change(box, { target: { value: "fictício 1" } });
    await waitFor(() => expect(signals.length).toBe(1), { timeout: 1500 });
    expect(signals[0].aborted).toBe(false);
    fireEvent.change(box, { target: { value: "fictício 2" } });
    await waitFor(() => expect(signals.length).toBe(2), { timeout: 1500 });
    expect(signals[0].aborted).toBe(true);
    expect(signals[1].aborted).toBe(false);
  });

  it("limpar a busca por fora (depois de excluir) limpa a caixa", async () => {
    api.delete.mockResolvedValue({});
    page();
    await waitFor(() => expect(rowDraws).toHaveBeenCalledTimes(150));
    const box = screen.getByPlaceholderText("Pesquisar...");
    fireEvent.change(box, { target: { value: "fictício 1" } });
    await waitFor(() => expect(api.get).toHaveBeenCalledTimes(2), { timeout: 1500 });
    fireEvent.click(screen.getAllByLabelText("Excluir")[0]);
    fireEvent.click(within(await screen.findByRole("dialog")).getAllByRole("button").pop()); // o botão de confirmar
    await waitFor(() => expect(api.delete).toHaveBeenCalledWith("/contacts/1"));
    await waitFor(() => expect(box.value).toBe(""));
  });
});
