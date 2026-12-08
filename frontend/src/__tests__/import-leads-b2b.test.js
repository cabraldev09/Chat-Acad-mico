import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { ThemeProvider } from "@material-ui/core/styles";

vi.mock("../services/api", () => ({ default: { get: vi.fn(), post: vi.fn() } }));
vi.mock("../errors/toastError", () => ({ default: vi.fn() }));
vi.mock("react-toastify", () => ({ toast: { info: vi.fn(), success: vi.fn(), error: vi.fn(), warn: vi.fn() } }));

import api from "../services/api";
import createAppTheme from "../theme";
import { AuthContext } from "../context/Auth/AuthContext";
import ImportDialog, { buildItems, guessColumn, splitRows } from "../pages/CRM/ImportDialog";

const admin = { id: 1, name: "Admin", profile: "admin", role: "admin" };
const consultor = { id: 7, name: "Consultor", profile: "user", role: "consultor" };
const FIELDS = [
  { id: 1, code: "instituicao", name: "Instituição", type: "text", active: true },
  { id: 2, code: "cargo", name: "Cargo", type: "text", active: true },
  { id: 3, code: "antigo", name: "Antigo", type: "text", active: false },
];
const PIPELINES = [{ id: 1, name: "Graduação", active: true, isDefault: true }, { id: 5, name: "Mantenedores", active: true, isDefault: false }];
const CSV = "nome;telefone;instituicao;Cargo;coluna estranha\nAna Souza;(11) 99999-0000;Rede Saber;Diretora;x";

const open = (user = admin) => render(
  <ThemeProvider theme={createAppTheme("light")}>
    <AuthContext.Provider value={{ user }}>
      <ImportDialog open onClose={() => {}} onDone={() => {}} />
    </AuthContext.Provider>
  </ThemeProvider>
);
const answer = (fields = FIELDS, pipelines = PIPELINES) => (url) => {
  if (url === "/crm/lead-fields") return Promise.resolve({ data: fields });
  if (url === "/crm/pipelines") return Promise.resolve({ data: pipelines });
  return Promise.resolve({ data: [] });
};

beforeEach(() => { api.get.mockReset(); api.post.mockReset(); });
afterEach(cleanup);

describe("leitura da planilha", () => {
  it("reconhece os cabeçalhos dos campos próprios pelo código ou pelo nome", () => {
    expect(guessColumn("instituicao", FIELDS)).toBe("cf:instituicao");
    expect(guessColumn("Cargo", FIELDS)).toBe("cf:cargo");
    expect(guessColumn("telefone", FIELDS)).toBe("phone");
    expect(guessColumn("antigo", FIELDS)).toBe("");
    expect(guessColumn("coluna estranha", FIELDS)).toBe("");
  });

  it("monta as linhas com os campos próprios em customFields", () => {
    const { headers, rows } = splitRows(CSV);
    expect(headers).toEqual(["nome", "telefone", "instituicao", "Cargo", "coluna estranha"]);
    const map = headers.map((h) => guessColumn(h, FIELDS));
    expect(buildItems(rows, map)).toEqual([{ name: "Ana Souza", phone: "(11) 99999-0000", customFields: { instituicao: "Rede Saber", cargo: "Diretora" } }]);
  });

  it("sem cabeçalho vale a ordem nome; telefone; email; curso", () => {
    const { headers, rows } = splitRows("Bia;11988887777;bia@x.com;Direito");
    expect(headers).toBeNull();
    expect(buildItems(rows, ["name", "phone", "email", "course"])).toEqual([{ name: "Bia", phone: "11988887777", email: "bia@x.com", course: "Direito" }]);
  });
});

describe("janela de importação", () => {
  it("gestão: mapeia coluna para campo próprio, escolhe funil e base legal e envia tudo", async () => {
    api.get.mockImplementation(answer());
    api.post.mockResolvedValue({ data: { created: 1, updated: 0, skipped: 0, errors: [], consent: { recorded: 1, kept: 0, optOut: 0 } } });
    open();
    await screen.findByLabelText("Funil");
    fireEvent.change(screen.getByPlaceholderText(/nome;telefone/), { target: { value: CSV } });
    // the strange column can be sent to a custom field by hand
    fireEvent.change(await screen.findByLabelText("Coluna coluna estranha"), { target: { value: "cf:cargo" } });
    fireEvent.change(screen.getByLabelText("Coluna Cargo"), { target: { value: "" } });
    fireEvent.change(screen.getByLabelText("Funil"), { target: { value: "5" } });
    fireEvent.change(screen.getByLabelText("Base legal para campanhas"), { target: { value: "legitimo_interesse" } });
    fireEvent.click(screen.getByRole("button", { name: "Importar" }));
    await waitFor(() => expect(api.post).toHaveBeenCalled());
    const [url, body] = api.post.mock.calls[0];
    expect(url).toBe("/leads/import");
    expect(body).toEqual({
      items: [{ name: "Ana Souza", phone: "(11) 99999-0000", customFields: { instituicao: "Rede Saber", cargo: "x" } }],
      pipelineId: 5,
      legalBasis: "legitimo_interesse",
    });
    expect(await screen.findByText(/1 com base legal registrada/)).toBeTruthy();
  });

  it("consultor não vê a base legal e não a envia", async () => {
    api.get.mockImplementation(answer(FIELDS, [PIPELINES[0]]));
    api.post.mockResolvedValue({ data: { created: 1, updated: 0, skipped: 0, errors: [] } });
    open(consultor);
    fireEvent.change(screen.getByPlaceholderText(/nome;telefone/), { target: { value: CSV } });
    await screen.findByLabelText("Coluna instituicao");
    expect(screen.queryByLabelText("Base legal para campanhas")).toBeNull();
    // a single funnel: nothing to choose
    expect(screen.queryByLabelText("Funil")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Importar" }));
    await waitFor(() => expect(api.post).toHaveBeenCalled());
    expect(api.post.mock.calls[0][1].legalBasis).toBeUndefined();
  });

  it("os campos próprios que não carregam: aviso com tentar de novo, e a importação continua possível", async () => {
    api.get.mockImplementation((url) => (url === "/crm/lead-fields" ? Promise.reject(new Error("falhou")) : Promise.resolve({ data: [] })));
    open();
    expect(await screen.findByText(/Não foi possível carregar os campos próprios/)).toBeTruthy();
    api.get.mockImplementation(answer());
    fireEvent.click(screen.getByRole("button", { name: "Tentar de novo" }));
    await waitFor(() => expect(screen.queryByText(/Não foi possível carregar os campos próprios/)).toBeNull());
  });
});
