import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { ThemeProvider, createTheme } from "@material-ui/core/styles";

vi.mock("../services/api", () => ({ default: { get: vi.fn(), put: vi.fn(), post: vi.fn() } }));
vi.mock("../errors/toastError", () => ({ default: vi.fn() }));

import api from "../services/api";
import ResellerBilling from "../pages/SettingsHub/ResellerBilling";

// A taxa da plataforma é a de cada cliente (PLATFORM_FEE_PCT, hoje 7,82): a tela não pode escrever um percentual que o servidor não informou
afterEach(() => { cleanup(); vi.clearAllMocks(); });

const client = { cliente: "escola-exemplo", polos: 2, taxasPagas: 3, valorTaxasPagas: 450, viaSplit: 23.46, aFaturar: 11.73, estornos: 0, configurado: true, mensalidade: 200, total: 211.73, situacao: "a faturar", ambienteRespondeu: true, wallet: { situacao: "sem_wallet" } };

describe("cobrança da revenda: nenhum percentual fixo na tela", () => {
  it("fala em taxa da plataforma, sem \"5%\" nem outro número de taxa", async () => {
    api.get.mockImplementation((url) => Promise.resolve({ data: url === "/revenda/apuracao" ? { cobrancaLigada: true, clientes: [client] } : { ligado: false, assunto: "Fatura em atraso", corpo: "Texto de exemplo", suporte: "", campos: [], padrao: {}, exemplo: { assunto: "Exemplo", corpo: "Exemplo" } } }));
    render(<ThemeProvider theme={createTheme({ sizing: { appBar: 64 }, scrollbarStyles: {}, borderRadius: { small: 8 } })}><ResellerBilling /></ThemeProvider>);
    await screen.findByText("escola-exemplo");
    const text = document.body.textContent;
    expect(text).not.toMatch(/\d+([.,]\d+)?\s?%/);
    expect(text).toContain("Taxa por repasse");
    expect(text).toContain("Taxa a faturar");
    expect(text).toContain("sem Wallet ID: a taxa da plataforma vai para a fatura");
    expect(text).toContain("a taxa da plataforma que não veio pelo repasse");
  });
});
