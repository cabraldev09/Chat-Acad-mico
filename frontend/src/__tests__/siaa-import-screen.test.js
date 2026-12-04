import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";

vi.mock("../services/api", () => ({ default: { get: vi.fn(), post: vi.fn(), put: vi.fn() } }));
vi.mock("../errors/toastError", () => ({ default: vi.fn() }));

import api from "../services/api";
import RelacaoSiaaImport from "../pages/Billets/RelacaoSiaaImport";

afterEach(() => { cleanup(); vi.clearAllMocks(); });

// fictitious spreadsheets of the QA (Shared/qa/boletos_fixtures); the server answers as in Shared/tecnologia/contrato_importacao_boletos.md
const DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), "fixtures", "siaa");
const fileOf = name => new File([fs.readFileSync(path.join(DIR, name))], path.basename(name));

const POLOS = [
  { id: 1, name: "ALFA", siaaCode: "1893", selected: false, imported: null },
  { id: 2, name: "BETA", siaaCode: "1959", selected: false, imported: null },
  { id: 3, name: "GAMA", siaaCode: "2085", selected: false, imported: null },
  { id: 4, name: "DELTA", siaaCode: "", selected: false, imported: null }
];

// a little server: GET the polos of the month, PUT the complete list of the marked ones, POST one relation
const server = () => {
  let polos = POLOS.map(p => ({ ...p }));
  api.get.mockImplementation(url => (url === "/billets/months/2027-03/polos" ? Promise.resolve({ data: { month: "2027-03", term: "2026/2", polos } }) : Promise.reject(new Error(url))));
  api.put.mockImplementation((url, body) => {
    polos = polos.map(p => ({ ...p, selected: body.poloIds.map(String).includes(String(p.id)) }));
    return Promise.resolve({ data: { month: "2027-03", term: "2026/2", polos } });
  });
  api.post.mockImplementation((url, body) => Promise.resolve({ data: { read: body.rows.length, errors: [{ line: body.rows[0].line, code: "rgm_repetido" }], warnings: [] } }));
};

describe("tela dos polos do mês e da importação das relações do SIAA", () => {
  it("lista os polos com o código, grava a marcação no servidor e importa só os marcados, sem arquivo e sem CPF", async () => {
    server();
    render(<RelacaoSiaaImport month="2027-03" canEdit />);
    await waitFor(() => expect(screen.getByTestId("polo-1")).toBeTruthy());
    expect(within(screen.getByTestId("polo-1")).getByText("1893")).toBeTruthy();
    expect(within(screen.getByTestId("polo-4")).getByText(/sem código do SIAA/)).toBeTruthy();
    expect(within(screen.getByTestId("polo-4")).getByRole("checkbox").disabled).toBe(true);

    // marks ALFA and GAMA: the server keeps the complete list each time
    fireEvent.click(within(screen.getByTestId("polo-1")).getByRole("checkbox"));
    await waitFor(() => expect(api.put).toHaveBeenLastCalledWith("/billets/months/2027-03/selection", { poloIds: [1] }));
    await waitFor(() => expect(within(screen.getByTestId("polo-1")).getByRole("checkbox").checked).toBe(true));
    fireEvent.click(within(screen.getByTestId("polo-3")).getByRole("checkbox"));
    await waitFor(() => expect(api.put).toHaveBeenLastCalledWith("/billets/months/2027-03/selection", { poloIds: [1, 3] }));
    await waitFor(() => expect(within(screen.getByTestId("polo-3")).getByRole("checkbox").checked).toBe(true));

    // three spreadsheets at once: BETA is loaded but its polo is not marked
    fireEvent.change(screen.getByTestId("siaa-files"), { target: { files: [fileOf("WACDREL19-1_04122026-090000.xlsx"), fileOf("WACDREL19-2_04122026-091500.xlsx"), fileOf("WACDREL19-3_04122026-093000.xlsx")] } });
    await waitFor(() => expect(within(screen.getByTestId("polo-3")).getByText(/planilha carregada/)).toBeTruthy());
    expect(within(screen.getByTestId("polo-2")).getByText(/polo não marcado/)).toBeTruthy();
    expect(screen.getByTestId("siaa-notices").textContent).toMatch(/BETA não está marcado/);

    fireEvent.click(screen.getByRole("button", { name: /Importar 2 polo/ }));
    await waitFor(() => expect(api.post).toHaveBeenCalledTimes(2));
    expect(api.post.mock.calls.map(c => c[0])).toEqual(["/billets/cycles/2027-03/1/statuses", "/billets/cycles/2027-03/3/statuses"]);
    api.post.mock.calls.forEach(([, body]) => {
      expect(Object.keys(body).sort()).toEqual(["fileSha256", "rows", "siaaCode", "term"]);
      body.rows.forEach(r => expect(Object.keys(r).sort()).toEqual(["email", "line", "name", "phone", "rgm", "statusCode", "statusText"]));
      expect(JSON.stringify(body)).not.toMatch(/cpf|01234567891|1234567891/i);
    });
    // the line the server refused is the line of the spreadsheet (the ALFA's first student is line 4)
    await waitFor(() => expect(within(screen.getByTestId("polo-1")).getByText(/1 linha\(s\) recusada\(s\): 4/)).toBeTruthy());
  });

  it("a coordenação só vê: sem caixas, sem escolher planilhas, sem importar", async () => {
    server();
    render(<RelacaoSiaaImport month="2027-03" canEdit={false} />);
    await waitFor(() => expect(screen.getByTestId("polo-1")).toBeTruthy());
    expect(screen.queryAllByRole("checkbox")).toHaveLength(0);
    expect(screen.queryByTestId("siaa-files")).toBeNull();
    expect(screen.queryByRole("button", { name: /Importar/ })).toBeNull();
  });

  it("planilha de polo que não é do cliente: aviso, e nada é enviado", async () => {
    server();
    render(<RelacaoSiaaImport month="2027-03" canEdit />);
    await waitFor(() => expect(screen.getByTestId("polo-1")).toBeTruthy());
    fireEvent.change(screen.getByTestId("siaa-files"), { target: { files: [fileOf("polos_cliente/outro_cliente/WACDREL19-20_04122026-141500.xlsx")] } });
    await waitFor(() => expect(screen.getByTestId("siaa-notices").textContent).toMatch(/não é deste cliente/));
    expect(screen.getByTestId("siaa-notices").textContent).not.toMatch(/9999/);
    expect(screen.getByRole("button", { name: /Importar 0 polo/ }).disabled).toBe(true);
    expect(api.post).not.toHaveBeenCalled();
  });
});
