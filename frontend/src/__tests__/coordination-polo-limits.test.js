import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { ThemeProvider, createTheme } from "@material-ui/core/styles";

vi.mock("../services/api", () => ({ default: { get: vi.fn(), post: vi.fn(), put: vi.fn(), delete: vi.fn() } }));
vi.mock("../errors/toastError", () => ({ default: vi.fn() }));
vi.mock("react-toastify", () => ({ toast: { success: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() } }));
vi.mock("../components/ConfirmDialog", () => ({ confirmDialog: vi.fn(() => Promise.resolve(true)) }));
// the options of the CRM (example data only)
vi.mock("../pages/CRM/shared", () => ({
  useCrmOptions: () => ({
    options: { sources: [] }, courses: [], tags: [], pipelines: [{ id: 1, name: "Funil", active: true, isDefault: true }],
    stages: [{ id: 11, name: "Novo", type: "open" }, { id: 12, name: "Contato", type: "open" }],
    users: [{ id: 5, name: "Consultora do Polo A" }, { id: 6, name: "Consultor do Polo B" }],
  }),
}));

import api from "../services/api";
import { AuthContext } from "../context/Auth/AuthContext";
import Automations from "../pages/CRM/Automations";
import CopilotSettings from "../components/Copilot/Settings";

afterEach(() => { cleanup(); vi.clearAllMocks(); });

const theme = createTheme({ sizing: { appBar: 64 }, scrollbarStyles: {}, borderRadius: { small: 8 } });
const COORD = { id: 3, profile: "user", role: "coordenacao", queues: [] };
const ADMIN = { id: 1, profile: "admin", role: "admin", queues: [] };
const POLOS = [
  { id: 101, name: "Polo A", active: true, members: [{ userId: 3, user: { id: 3 } }, { userId: 5, user: { id: 5 } }] },
  { id: 102, name: "Polo B", active: true, members: [{ userId: 6, user: { id: 6 } }] },
];
const mount = (user, node) => render(<ThemeProvider theme={theme}><AuthContext.Provider value={{ user }}><MemoryRouter>{node}</MemoryRouter></AuthContext.Provider></ThemeProvider>);
const gets = (url) => {
  if (url === "/crm/stage-automations") return Promise.resolve({ data: { stages: [{ id: 11, name: "Novo", type: "open", position: 0 }], automations: [] } });
  if (url === "/flows") return Promise.resolve({ data: [] });
  if (url === "/polos") return Promise.resolve({ data: POLOS });
  if (url === "/copilot/settings") return Promise.resolve({ data: { enabled: true, aiEnabled: false, steps: [{ id: "s1", label: "Primeiro contato", text: "" }] } });
  return Promise.reject(new Error(`não esperado: ${url}`));
};
// the select of Material UI under a label (its button opens the list)
const selectOf = (label) => screen.getAllByText(label, { selector: "label" })[0].closest(".MuiFormControl-root").querySelector("[aria-haspopup='listbox']");
const optionsOf = async (label) => {
  fireEvent.mouseDown(selectOf(label));
  const list = await screen.findByRole("listbox");
  const names = within(list).getAllByRole("option").map((o) => o.textContent);
  fireEvent.keyDown(list, { key: "Escape" });
  return names;
};

describe("G-03: gatilhos do funil da coordenação", () => {
  it("a coordenação escolhe só os seus polos, o polo é obrigatório e \"passar para\" mostra só a equipe do polo", async () => {
    api.get.mockImplementation(gets);
    mount(COORD, <Automations />);
    fireEvent.click(await screen.findByRole("button", { name: "Adicionar gatilho" }));
    await screen.findByText("Só para leads (o polo é obrigatório)");
    expect(await optionsOf("Do polo")).toEqual(["Polo A"]);
    expect(screen.getByRole("button", { name: "Salvar" }).disabled).toBe(true);

    fireEvent.mouseDown(selectOf("Do polo"));
    fireEvent.click(within(await screen.findByRole("listbox")).getByText("Polo A"));
    await waitFor(() => expect(screen.getByRole("button", { name: "Salvar" }).disabled).toBe(false));

    fireEvent.mouseDown(selectOf("O que fazer"));
    fireEvent.click(within(await screen.findByRole("listbox")).getByText("Mudar o responsável"));
    expect(await optionsOf("Novo responsável")).toEqual(["O próximo do rodízio", "Consultora do Polo A"]);
  });

  it("o administrador continua com todos os polos, \"Qualquer polo\" e todas as pessoas", async () => {
    api.get.mockImplementation(gets);
    mount(ADMIN, <Automations />);
    fireEvent.click(await screen.findByRole("button", { name: "Adicionar gatilho" }));
    await screen.findByText("Só para leads (opcional)");
    expect(await optionsOf("Do polo")).toEqual(["Qualquer polo", "Polo A", "Polo B"]);
    expect(screen.getByRole("button", { name: "Salvar" }).disabled).toBe(false);
    fireEvent.mouseDown(selectOf("O que fazer"));
    fireEvent.click(within(await screen.findByRole("listbox")).getByText("Mudar o responsável"));
    expect(await optionsOf("Novo responsável")).toEqual(["O próximo do rodízio", "Consultora do Polo A", "Consultor do Polo B"]);
  });
});

describe("G-08: processo do copiloto", () => {
  it("a coordenação lê, mas não salva: vale para todos os polos", async () => {
    api.get.mockImplementation(gets);
    mount(COORD, <CopilotSettings processOnly />);
    await screen.findByTestId("copilot-readonly");
    expect(screen.getByRole("button", { name: /Salvar alterações/ }).disabled).toBe(true);
  });

  it("o administrador salva", async () => {
    api.get.mockImplementation(gets);
    mount(ADMIN, <CopilotSettings processOnly />);
    await screen.findByRole("button", { name: /Salvar alterações/ });
    expect(screen.queryByTestId("copilot-readonly")).toBeNull();
    expect(screen.getByRole("button", { name: /Salvar alterações/ }).disabled).toBe(false);
  });
});
