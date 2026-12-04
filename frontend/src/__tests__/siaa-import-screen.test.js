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
const server = (marked = []) => {
  let polos = POLOS.map(p => ({ ...p, selected: marked.includes(p.id) }));
  api.get.mockImplementation(url => (url === "/billets/months/2027-03/polos" ? Promise.resolve({ data: { month: "2027-03", term: "2026/2", polos } }) : Promise.reject(new Error(url))));
  api.put.mockImplementation((url, body) => {
    polos = polos.map(p => ({ ...p, selected: body.poloIds.map(String).includes(String(p.id)) }));
    return Promise.resolve({ data: { month: "2027-03", term: "2026/2", polos } });
  });
  api.post.mockImplementation((url, body) => Promise.resolve({ data: { read: body.rows.length, errors: [{ line: body.rows[0].line, code: "rgm_repetido" }], warnings: [] } }));
};

describe("tela dos polos do mês e da importação das relações do SIAA", () => {
  it("usa a marcação do servidor: lista os polos com o código e importa só os marcados, sem arquivo e sem CPF", async () => {
    server([1, 3]); // ALFA and GAMA marked in MonthPolos
    render(<RelacaoSiaaImport month="2027-03" canEdit />);
    await waitFor(() => expect(screen.getByTestId("polo-1")).toBeTruthy());
    expect(within(screen.getByTestId("polo-1")).getByText("1893")).toBeTruthy();
    expect(screen.getByTestId("marcado-1").textContent).toBe("sim");
    expect(screen.getByTestId("marcado-2").textContent).toBe("não");
    expect(within(screen.getByTestId("polo-4")).getByText(/sem código do SIAA/)).toBeTruthy();
    expect(screen.queryAllByRole("checkbox")).toHaveLength(0); // the marks are made in MonthPolos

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

  it("QA-B02: \"planilha carregada\" só nos polos marcados, e continua depois da importação", async () => {
    server([1, 3]);
    // the server keeps what was imported, as GET /billets/months/:month/polos answers after the import
    const imported = {};
    const baseGet = api.get.getMockImplementation();
    api.post.mockImplementation((url, body) => { imported[url.split("/")[4]] = { term: body.term, fileSha256: body.fileSha256 }; return Promise.resolve({ data: { read: body.rows.length, errors: [], warnings: [] } }); });
    api.get.mockImplementation(url => baseGet(url).then(r => ({ data: { ...r.data, polos: r.data.polos.map(p => ({ ...p, imported: imported[p.id] || null })) } })));
    render(<RelacaoSiaaImport month="2027-03" canEdit />);
    await waitFor(() => expect(screen.getByTestId("polo-1")).toBeTruthy());
    fireEvent.change(screen.getByTestId("siaa-files"), { target: { files: [fileOf("WACDREL19-1_04122026-090000.xlsx"), fileOf("WACDREL19-2_04122026-091500.xlsx"), fileOf("WACDREL19-3_04122026-093000.xlsx")] } });
    await waitFor(() => expect(screen.getByTestId("planilha-1").textContent).toMatch(/^planilha carregada/));
    expect(screen.getByTestId("planilha-3").textContent).toMatch(/^planilha carregada/);
    // the polo not marked: its spreadsheet was read, but it does not count as loaded
    expect(screen.getByTestId("planilha-2").textContent).not.toMatch(/planilha carregada/);
    expect(screen.getByTestId("planilha-2").textContent).toMatch(/polo não marcado: a planilha não será importada/);

    fireEvent.click(screen.getByRole("button", { name: /Importar 2 polo/ }));
    await waitFor(() => expect(within(screen.getByTestId("polo-1")).getByText(/importado: /)).toBeTruthy());
    // after the import the spreadsheets chosen are gone, but the imported polos keep "planilha 2026/2 carregada" (as the list of the polos)
    await waitFor(() => expect(screen.getByTestId("planilha-1").textContent).toBe("planilha 2026/2 carregada"));
    expect(screen.getByTestId("planilha-3").textContent).toBe("planilha 2026/2 carregada");
    expect(screen.getByTestId("planilha-2").textContent).toBe("sem planilha");
    expect(within(screen.getByTestId("polo-1")).getByText("sim (2026/2)")).toBeTruthy();
  });

  it("a coordenação só vê: os polos e as marcas, sem escolher planilhas, sem importar", async () => {
    server([1]);
    render(<RelacaoSiaaImport month="2027-03" canEdit={false} />);
    await waitFor(() => expect(screen.getByTestId("polo-1")).toBeTruthy());
    expect(screen.getByTestId("marcado-1").textContent).toBe("sim");
    expect(screen.queryByTestId("siaa-files")).toBeNull();
    expect(screen.queryByRole("button", { name: /Importar/ })).toBeNull();
  });

  it("planilha de polo que não é do cliente: aviso, e nada é enviado", async () => {
    server([1, 2, 3]);
    render(<RelacaoSiaaImport month="2027-03" canEdit />);
    await waitFor(() => expect(screen.getByTestId("polo-1")).toBeTruthy());
    fireEvent.change(screen.getByTestId("siaa-files"), { target: { files: [fileOf("polos_cliente/outro_cliente/WACDREL19-20_04122026-141500.xlsx")] } });
    await waitFor(() => expect(screen.getByTestId("siaa-notices").textContent).toMatch(/não é deste cliente/));
    expect(screen.getByTestId("siaa-notices").textContent).not.toMatch(/9999/);
    expect(screen.getByRole("button", { name: /Importar 0 polo/ }).disabled).toBe(true);
    expect(api.post).not.toHaveBeenCalled();
  });
});

describe("recusa do servidor", () => {
  it("polo desmarcado depois que a tela abriu: 400 ERR_BILLET_POLO_NOT_SELECTED vira uma mensagem clara, e a tela lê as marcas de novo", async () => {
    server([1]);
    api.post.mockImplementation(() => Promise.reject({ response: { status: 400, data: { error: "ERR_BILLET_POLO_NOT_SELECTED" } } }));
    render(<RelacaoSiaaImport month="2027-03" canEdit />);
    await waitFor(() => expect(screen.getByTestId("polo-1")).toBeTruthy());
    fireEvent.change(screen.getByTestId("siaa-files"), { target: { files: [fileOf("WACDREL19-1_04122026-090000.xlsx")] } });
    await waitFor(() => expect(screen.getByRole("button", { name: /Importar 1 polo/ }).disabled).toBe(false));
    const reads = api.get.mock.calls.length;
    fireEvent.click(screen.getByRole("button", { name: /Importar 1 polo/ }));
    await waitFor(() => expect(within(screen.getByTestId("polo-1")).getByText(/não importado: Este polo não está marcado para o envio deste mês/)).toBeTruthy());
    expect(screen.getByTestId("polo-1").textContent).not.toMatch(/ERR_/);
    expect(api.get.mock.calls.length).toBeGreaterThan(reads);
  });
});

describe("marcação salva em MonthPolos", () => {
  it("o cartão lê de novo as marcas quando elas mudam (reloadKey)", async () => {
    server([]);
    const { rerender } = render(<RelacaoSiaaImport month="2027-03" canEdit reloadKey={0} />);
    await waitFor(() => expect(screen.getByTestId("marcado-1").textContent).toBe("não"));
    await api.put("/billets/months/2027-03/selection", { poloIds: [1] });
    rerender(<RelacaoSiaaImport month="2027-03" canEdit reloadKey={1} />);
    await waitFor(() => expect(screen.getByTestId("marcado-1").textContent).toBe("sim"));
  });
});
