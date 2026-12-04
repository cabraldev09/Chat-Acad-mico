import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";

import RelacaoSiaaImport from "../pages/Billets/RelacaoSiaaImport";

afterEach(() => cleanup());

// fictitious spreadsheets of the QA (Shared/qa/boletos_fixtures)
const DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), "fixtures", "siaa");
const fileOf = name => new File([fs.readFileSync(path.join(DIR, name))], name);

const POLOS = [
  { id: 1, name: "ALFA", siaaCode: "1893" },
  { id: 2, name: "BETA", siaaCode: "1959" },
  { id: 3, name: "GAMA", siaaCode: "2085" },
  { id: 4, name: "DELTA", siaaCode: "" }
];

describe("tela da importação das relações do SIAA (vários polos)", () => {
  it("lista os polos com o código, marca os que têm planilha e importa só os selecionados, sem arquivo e sem CPF", async () => {
    const onImport = vi.fn(async () => ({ errors: [{ line: 2, code: "ERR_RGM_OTHER_POLO" }] }));
    const onSaveSelection = vi.fn(async () => {});
    render(<RelacaoSiaaImport polos={POLOS} semester="2026/2" onImport={onImport} onSaveSelection={onSaveSelection} />);

    // every polo of the client, with its SIAA code; the one without code cannot be selected
    expect(within(screen.getByTestId("polo-1")).getByText("1893")).toBeTruthy();
    expect(within(screen.getByTestId("polo-4")).getByText(/sem código SIAA/)).toBeTruthy();
    expect(within(screen.getByTestId("polo-4")).getByRole("checkbox").disabled).toBe(true);

    // three spreadsheets at once
    fireEvent.change(screen.getByTestId("siaa-files"), { target: { files: [fileOf("WACDREL19-1_04122026-090000.xlsx"), fileOf("WACDREL19-2_04122026-091500.xlsx"), fileOf("WACDREL19-3_04122026-093000.xlsx")] } });
    await waitFor(() => expect(within(screen.getByTestId("polo-3")).getByText(/planilha carregada/)).toBeTruthy());
    expect(within(screen.getByTestId("polo-1")).getByText("11")).toBeTruthy();

    // selects ALFA and GAMA; BETA stays out
    fireEvent.click(within(screen.getByTestId("polo-1")).getByRole("checkbox"));
    fireEvent.click(within(screen.getByTestId("polo-3")).getByRole("checkbox"));
    const go = screen.getByRole("button", { name: /Importar 2 polo/ });
    fireEvent.click(go);
    await waitFor(() => expect(onImport).toHaveBeenCalledTimes(2));

    expect(onSaveSelection).toHaveBeenCalledWith([1, 3]);
    expect(onImport.mock.calls.map(c => c[0].poloId)).toEqual([1, 3]);
    onImport.mock.calls.forEach(([arg]) => {
      expect(Object.keys(arg.body).sort()).toEqual(["fileSha256", "rows", "semester", "siaaCode"]);
      const text = JSON.stringify(arg);
      expect(text).not.toMatch(/cpf|01234567891|1234567891/i);
      expect(arg.body).not.toBeInstanceOf(Blob);
    });
    // the line the server refused shows as the line of the spreadsheet (index 0 + 2 -> the first student, line 4 of the ALFA)
    await waitFor(() => expect(within(screen.getByTestId("polo-1")).getByText(/1 linha\(s\) recusada\(s\): linha 4/)).toBeTruthy());
  });

  it("planilhas de polos que não são do cliente: aviso, e nada é enviado", async () => {
    const onImport = vi.fn(async () => ({}));
    render(<RelacaoSiaaImport polos={[{ id: 1, name: "ALFA", siaaCode: "1893" }]} semester="2026/2" onImport={onImport} />);
    fireEvent.change(screen.getByTestId("siaa-files"), { target: { files: [fileOf("WACDREL19-8_04122026-110000.xlsx"), fileOf("WACDREL19-3_04122026-093000.xlsx")] } });
    await waitFor(() => expect(screen.getByTestId("siaa-notices")).toBeTruthy());
    const notices = screen.getByTestId("siaa-notices").textContent;
    expect(notices).toMatch(/não é deste cliente/);
    expect(screen.getByRole("button", { name: /Importar 0 polo/ }).disabled).toBe(true);
    expect(onImport).not.toHaveBeenCalled();
  });
});
