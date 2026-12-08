import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { ThemeProvider, createTheme } from "@material-ui/core/styles";

// Polos e equipes: as universidades que o polo atende, escolhidas no formulário do polo e salvas junto. Dados de exemplo.
vi.mock("../services/api", () => ({ default: { get: vi.fn(), post: vi.fn(), put: vi.fn(), delete: vi.fn() } }));
vi.mock("../services/socket-io", () => ({ default: () => ({ on: vi.fn(), off: vi.fn(), disconnect: vi.fn(), emit: vi.fn() }) }));
vi.mock("../errors/toastError", () => ({ default: vi.fn() }));
vi.mock("react-toastify", () => ({ toast: { success: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() } }));
vi.mock("../components/ConfirmDialog", () => ({ confirmDialog: vi.fn(() => Promise.resolve(true)) }));
vi.mock("../components/ImportWizard", () => ({ default: () => null }));
vi.mock("../utils/fetchAllUsers", () => ({ fetchAllUsersPage: () => Promise.resolve({ data: { users: [] } }) }));

import api from "../services/api";
import { AuthContext } from "../context/Auth/AuthContext";
import Polos from "../pages/Polos";

const theme = createTheme({ sizing: { appBar: 64 }, scrollbarStyles: {}, borderRadius: { small: 8, table: 8 }, border: { divider: "1px solid #ddd" }, palette: { cards: { background: "#fff" } } });
const wrap = () => render(
  <ThemeProvider theme={theme}><AuthContext.Provider value={{ user: { id: 1, profile: "admin", role: "admin" } }}><MemoryRouter><Polos /></MemoryRouter></AuthContext.Provider></ThemeProvider>
);
const POLOS = [{ id: 3, name: "Polo Centro", active: true, members: [] }];
const UNIS = [
  { id: 10, name: "Universidade Padrão", isDefault: true, active: true },
  { id: 20, name: "Universidade Dois", shortName: "UD", isDefault: false, active: true },
];

beforeEach(() => {
  api.get.mockImplementation((url) => {
    if (url === "/polos") return Promise.resolve({ data: POLOS });
    if (url === "/institutions") return Promise.resolve({ data: UNIS });
    if (url === "/polos/3/institutions") return Promise.resolve({ data: { poloId: 3, institutionIds: [10] } });
    if (url === "/polos/3/coverage") return Promise.resolve({ data: [] });
    return Promise.resolve({ data: {} });
  });
  api.put.mockImplementation((url) => Promise.resolve({ data: url === "/polos/3" ? POLOS[0] : {} }));
  api.post.mockImplementation(() => Promise.resolve({ data: { id: 7 } }));
});
afterEach(() => { cleanup(); vi.clearAllMocks(); });

const openEdit = async () => {
  wrap();
  fireEvent.click(await screen.findByRole("button", { name: "Editar" }));
  const dialog = await screen.findByRole("dialog");
  await waitFor(() => expect(within(dialog).getByText("Universidade Padrão")).toBeTruthy());
  return dialog;
};

describe("universidades que o polo atende", () => {
  it("mostra as salvas e salva a nova escolha junto com o polo", async () => {
    const dialog = await openEdit();
    const input = within(dialog).getByLabelText("Universidades que o polo atende");
    fireEvent.mouseDown(input);
    fireEvent.click(await screen.findByRole("option", { name: "UD" }));
    fireEvent.click(within(dialog).getByRole("button", { name: "Salvar" }));
    await waitFor(() => expect(api.put).toHaveBeenCalledWith("/polos/3/institutions", { institutionIds: [10, 20] }));
    expect(api.put).toHaveBeenCalledWith("/polos/3", expect.any(Object));
  });

  it("sem nenhuma universidade o Salvar fica desligado", async () => {
    const dialog = await openEdit();
    const chip = within(dialog).getByText("Universidade Padrão").closest(".MuiChip-root");
    fireEvent.click(chip.querySelector(".MuiChip-deleteIcon"));
    expect(within(dialog).getByText("Escolha pelo menos uma.")).toBeTruthy();
    expect(within(dialog).getByRole("button", { name: "Salvar" }).disabled).toBe(true);
  });

  it("polo novo começa com a universidade padrão", async () => {
    wrap();
    fireEvent.click(await screen.findByRole("button", { name: "Novo polo" }));
    const dialog = await screen.findByRole("dialog");
    await waitFor(() => expect(within(dialog).getByText("Universidade Padrão")).toBeTruthy());
    fireEvent.change(within(dialog).getByText("Nome do polo").closest(".MuiFormControl-root").querySelector("input"), { target: { value: "Polo Norte" } });
    fireEvent.click(within(dialog).getByRole("button", { name: "Salvar" }));
    await waitFor(() => expect(api.put).toHaveBeenCalledWith("/polos/7/institutions", { institutionIds: [10] }));
  });
});
