import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { ThemeProvider } from "@material-ui/core/styles";

vi.mock("../services/api", () => ({ default: { get: vi.fn(), post: vi.fn(), put: vi.fn(), delete: vi.fn() } }));
vi.mock("../services/socket-io", () => ({ default: () => ({ on: vi.fn(), off: vi.fn(), disconnect: vi.fn() }) }));
vi.mock("../errors/toastError", () => ({ default: vi.fn() }));
vi.mock("react-toastify", () => ({ toast: { info: vi.fn(), success: vi.fn(), error: vi.fn(), warn: vi.fn() } }));
vi.mock("../utils/fetchAllUsers", () => ({ fetchAllUsers: vi.fn(() => Promise.resolve([])) }));
vi.mock("../hooks/useUniversities", () => ({ useUniversities: () => [], universityFilters: () => [] }));
vi.mock("../components/RelationMenu", () => ({ default: () => null }));
vi.mock("../components/ContactModal", () => ({ default: ({ open }) => (open ? <div role="dialog">formulário do contato</div> : null) }));
vi.mock("../components/QuickAnswersModal", () => ({ default: ({ open }) => (open ? <div role="dialog">formulário da resposta</div> : null) }));

import api from "../services/api";
import createAppTheme from "../theme";
import { AuthContext } from "../context/Auth/AuthContext";
import Contacts from "../pages/Contacts";
import QuickAnswers from "../pages/QuickAnswers";
import Tasks from "../pages/CRM/Tasks";
import Campaigns from "../pages/Campaigns";

const admin = { id: 1, name: "Admin Teste", profile: "admin", role: "admin", queues: [] };
const consultor = { id: 7, name: "Consultor Teste", profile: "user", role: "consultor", queues: [] };

const page = (node, user = admin) => render(
  <MemoryRouter>
    <ThemeProvider theme={createAppTheme("light")}>
      <AuthContext.Provider value={{ user }}>{node}</AuthContext.Provider>
    </ThemeProvider>
  </MemoryRouter>
);

const never = () => new Promise(() => {});
// one url fails once and then answers `ok`; every other url answers `other`
const failOnce = (match, ok, other = []) => {
  let failed = false;
  return (url) => {
    if (match(url)) {
      if (!failed) { failed = true; return Promise.reject(new Error("rede")); }
      return Promise.resolve({ data: ok });
    }
    return Promise.resolve({ data: other });
  };
};

beforeEach(() => {
  api.get.mockReset();
  try { window.localStorage.removeItem("tasks:view"); } catch (e) { /* private window */ }
});
afterEach(() => { cleanup(); });

describe("Contatos: carregando, erro e vazio", () => {
  it("mostra o esqueleto enquanto carrega", async () => {
    api.get.mockImplementation(never);
    const { container } = page(<Contacts />);
    await waitFor(() => expect(container.querySelector(".MuiSkeleton-root")).toBeTruthy());
    expect(screen.queryByText("Nenhum contato ainda.")).toBeNull();
  });

  it("a falha diz que não carregou e tentar de novo traz a lista vazia com a ação principal", async () => {
    api.get.mockImplementation(failOnce((u) => u === "/contacts/", { contacts: [], hasMore: false, count: 0 }));
    page(<Contacts />);
    await waitFor(() => expect(screen.getByRole("alert").textContent).toContain("Não foi possível carregar os contatos."));
    expect(screen.queryByText("Nenhum contato ainda.")).toBeNull();
    fireEvent.click(screen.getByText("Tentar de novo"));
    await waitFor(() => expect(screen.getByText("Nenhum contato ainda.")).toBeTruthy());
    expect(api.get).toHaveBeenCalledTimes(2);
    expect(screen.getAllByText("Adicionar Contato").length).toBe(2);
  });
});

describe("Respostas rápidas: carregando, erro e vazio", () => {
  it("mostra os cartões em esqueleto enquanto carrega", () => {
    api.get.mockImplementation(never);
    page(<QuickAnswers />);
    expect(screen.getByLabelText("Carregando as respostas rápidas")).toBeTruthy();
  });

  it("a falha oferece tentar de novo e a lista vazia oferece criar a primeira", async () => {
    api.get.mockImplementation(failOnce((u) => u === "/quickAnswers/", { quickAnswers: [], hasMore: false }));
    page(<QuickAnswers />);
    await waitFor(() => expect(screen.getByRole("alert").textContent).toContain("Não foi possível carregar as respostas rápidas."), { timeout: 3000 });
    fireEvent.click(screen.getByText("Tentar de novo"));
    await waitFor(() => expect(screen.getByText("Nenhuma resposta rápida ainda.")).toBeTruthy(), { timeout: 3000 });
    const buttons = screen.getAllByText("Adicionar Resposta Rápida");
    fireEvent.click(buttons[buttons.length - 1]);
    expect(screen.getByRole("dialog").textContent).toBe("formulário da resposta");
  });
});

describe("Tarefas: carregando, erro e vazio", () => {
  const isList = (url, config) => url === "/lead-tasks" && config && config.params && config.params.status !== "routine";

  it("mostra o esqueleto das tarefas enquanto carrega", () => {
    api.get.mockImplementation((url, config) => (isList(url, config) ? never() : Promise.resolve({ data: [] })));
    page(<Tasks />, consultor);
    expect(screen.getByLabelText("Carregando as tarefas")).toBeTruthy();
    expect(screen.queryByText(/Carregando as tarefas\.\.\./)).toBeNull();
  });

  it("a falha oferece tentar de novo e a lista vazia diz o que fazer", async () => {
    let failed = false;
    api.get.mockImplementation((url, config) => {
      if (isList(url, config)) {
        if (!failed) { failed = true; return Promise.reject(new Error("rede")); }
        return Promise.resolve({ data: [] });
      }
      return Promise.resolve({ data: url === "/lead-tasks/counts" ? {} : [] });
    });
    page(<Tasks />, consultor);
    await waitFor(() => expect(screen.getByRole("alert").textContent).toContain("Não foi possível carregar as tarefas"));
    fireEvent.click(screen.getByText("Tentar de novo"));
    await waitFor(() => expect(screen.getByText(/Tudo em dia por aqui/)).toBeTruthy());
    expect(screen.getByText("Abrir o CRM")).toBeTruthy();
  });
});

describe("Campanhas: carregando, erro e vazio", () => {
  it("mostra o esqueleto enquanto carrega", () => {
    api.get.mockImplementation((url) => (url === "/campaigns" ? never() : Promise.resolve({ data: [] })));
    page(<Campaigns />);
    expect(screen.getByLabelText("Carregando")).toBeTruthy();
  });

  it("a falha oferece tentar de novo e a lista vazia oferece criar a primeira campanha", async () => {
    api.get.mockImplementation(failOnce((u) => u === "/campaigns", []));
    page(<Campaigns />);
    await waitFor(() => expect(screen.getByRole("alert").textContent).toContain("Não foi possível carregar."));
    fireEvent.click(screen.getByText("Tentar de novo"));
    await waitFor(() => expect(screen.getByText(/Nenhuma campanha ainda/)).toBeTruthy());
    expect(screen.getAllByText("Nova campanha").length).toBe(2);
  });
});
