import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { ThemeProvider, createTheme } from "@material-ui/core/styles";

// /crm/retencao: o indicador de carregamento não pode ficar dentro de um parágrafo (aviso validateDOMNesting do React). Dados fictícios.
vi.mock("../services/api", () => ({ default: { get: vi.fn(() => new Promise(() => {})), post: vi.fn(), put: vi.fn() } }));
vi.mock("../errors/toastError", () => ({ default: vi.fn() }));
vi.mock("react-toastify", () => ({ toast: { success: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() } }));

import Today from "../pages/Retention/Today";

const theme = createTheme({ palette: { cards: { background: "#ffffff" } }, borderRadius: { small: 8 }, scrollbarStyles: {} });
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

describe("retenção, carregando", () => {
  it("o indicador de carregamento não fica dentro de um <p> e o React não avisa", () => {
    const errors = vi.spyOn(console, "error").mockImplementation(() => {});
    render(<ThemeProvider theme={theme}><MemoryRouter><Today onChanged={() => {}} /></MemoryRouter></ThemeProvider>);
    const bar = document.querySelector(".MuiCircularProgress-root");
    expect(bar).toBeTruthy();
    expect(bar.closest("p")).toBeNull();
    expect(errors.mock.calls.map((c) => String(c[0])).filter((m) => /validateDOMNesting/.test(m))).toEqual([]);
    expect(screen.queryByText(/Não foi possível carregar a lista/)).toBeNull();
  });
});
