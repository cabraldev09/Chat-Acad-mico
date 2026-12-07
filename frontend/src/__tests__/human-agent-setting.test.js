import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { ThemeProvider, createTheme } from "@material-ui/core/styles";

vi.mock("../services/api", () => ({ default: { get: vi.fn(), post: vi.fn(), put: vi.fn(), delete: vi.fn() } }));
vi.mock("../errors/toastError", () => ({ default: vi.fn() }));
vi.mock("react-toastify", () => ({ toast: { success: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() } }));

import api from "../services/api";
import Operations from "../pages/SettingsHub/Operations";

afterEach(() => { cleanup(); vi.clearAllMocks(); });
const wrap = (node) => render(<ThemeProvider theme={createTheme({ sizing: { appBar: 64 }, scrollbarStyles: {}, borderRadius: { small: 8 } })}><MemoryRouter>{node}</MemoryRouter></ThemeProvider>);

describe("Configurações, Modelos: resposta humana até 7 dias (HUMAN_AGENT)", () => {
  it("começa desligada, explica a aprovação da Meta e salva ao ligar", async () => {
    const config = { outbound_allow_templates: "false", outbound_meta_human_agent: "false" };
    api.get.mockResolvedValue({ data: config });
    api.put.mockImplementation((url, body) => Promise.resolve({ data: { ...config, ...body } }));
    wrap(<Operations part="modelos" />);
    await waitFor(() => expect(screen.getByText("Instagram e Messenger: resposta humana até 7 dias")).toBeTruthy());
    expect(screen.getByText(/depois que a Meta aprovar/)).toBeTruthy();
    expect(screen.getByText("Desligada (padrão)")).toBeTruthy();
    fireEvent.click(screen.getByRole("checkbox", { name: "Desligada (padrão)" }));
    await waitFor(() => expect(api.put).toHaveBeenCalledWith("/operations/config", { outbound_meta_human_agent: "true" }));
    await waitFor(() => expect(screen.getByText("Ligada")).toBeTruthy());
  });

  it("quem não vê a chave (não é administrador) não vê o cartão", async () => {
    api.get.mockResolvedValue({ data: { outbound_allow_templates: "false" } });
    wrap(<Operations part="modelos" />);
    await waitFor(() => expect(screen.getByText("Envio com modelos aprovados")).toBeTruthy());
    expect(screen.queryByText(/resposta humana até 7 dias/)).toBeNull();
  });
});
