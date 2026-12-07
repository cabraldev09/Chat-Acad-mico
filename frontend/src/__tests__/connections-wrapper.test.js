import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { ThemeProvider, createTheme } from "@material-ui/core/styles";

vi.mock("../services/api", () => ({ default: { get: vi.fn(() => Promise.resolve({ data: [] })), post: vi.fn(), put: vi.fn(), delete: vi.fn() } }));
vi.mock("../services/socket-io", () => ({ default: () => ({ on: vi.fn(), disconnect: vi.fn() }) }));
vi.mock("../hooks/useUiV2", () => ({ default: vi.fn() }));
vi.mock("../pages/Connections/v2/ConnectionsV2", () => ({ default: () => <div data-testid="tela-nova" /> }));
vi.mock("../components/WhatsAppModal", () => ({ default: () => null }));
vi.mock("../components/QrcodeModal", () => ({ default: () => null }));
vi.mock("../components/HistoryChoiceDialog", () => ({ default: () => null, historyChoiceText: () => "" }));
vi.mock("../components/InstagramHealth", () => ({ default: () => null }));
vi.mock("../components/InstagramModeration", () => ({ default: () => null }));
vi.mock("../pages/Connections/InstagramDialog", () => ({ default: () => null }));
vi.mock("../pages/Connections/MyNumberDialog", () => ({ default: () => null }));

import useUiV2 from "../hooks/useUiV2";
import Connections from "../pages/Connections";
import { AuthContext } from "../context/Auth/AuthContext";
import { WhatsAppsContext } from "../context/WhatsApp/WhatsAppsContext";

// O envoltório de Conexões: a chave ui_v2_conexoes escolhe a tela, e a janelinha do login do Instagram só avisa e fecha
const theme = createTheme({ sizing: { appBar: 64 }, scrollbarStyles: {}, borderRadius: { small: 8, table: 8 }, border: { divider: "1px solid" }, palette: { cards: { background: "transparent" } } });
const mount = (whatsApps = []) => render(
  <ThemeProvider theme={theme}><AuthContext.Provider value={{ user: { id: 1, profile: "admin", role: "admin" } }}><WhatsAppsContext.Provider value={{ whatsApps, loading: false }}><MemoryRouter><Connections /></MemoryRouter></WhatsAppsContext.Provider></AuthContext.Provider></ThemeProvider>
);

const popupWindow = (name) => {
  const opener = { postMessage: vi.fn() };
  window.history.pushState({}, "", "/connections?instagram=ok");
  window.name = name;
  Object.defineProperty(window, "opener", { configurable: true, writable: true, value: opener });
  return { opener, close: vi.spyOn(window, "close").mockImplementation(() => undefined) };
};

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  window.name = "";
  Object.defineProperty(window, "opener", { configurable: true, writable: true, value: null });
  window.history.pushState({}, "", "/");
});

describe("Conexões: a chave e a janelinha do Instagram", () => {
  it("chave desligada: a tela de sempre; ligada: a nova", () => {
    useUiV2.mockReturnValue(false);
    mount();
    expect(screen.getByText("Adicionar WhatsApp")).toBeTruthy();
    expect(screen.queryByTestId("tela-nova")).toBeNull();
    cleanup();
    useUiV2.mockReturnValue(true);
    mount();
    expect(screen.getByTestId("tela-nova")).toBeTruthy();
    expect(useUiV2).toHaveBeenCalledWith("conexoes");
  });

  it("na janelinha aberta pela tela nova: devolve o resultado à mesma origem e fecha", async () => {
    useUiV2.mockReturnValue(true);
    const { opener, close } = popupWindow("cx-instagram-login");
    mount();
    expect(screen.getByRole("status").textContent).toContain("Você já pode fechar esta janela");
    await waitFor(() => expect(close).toHaveBeenCalled());
    expect(opener.postMessage).toHaveBeenCalledWith({ source: "cx-instagram", result: "ok", motivo: "" }, window.location.origin);
  });

  it("outra janela com o mesmo endereço (sem o nome da janelinha) mostra a tela e não fecha", () => {
    useUiV2.mockReturnValue(true);
    const { opener, close } = popupWindow("outra-aba");
    mount();
    expect(screen.getByTestId("tela-nova")).toBeTruthy();
    expect(opener.postMessage).not.toHaveBeenCalled();
    expect(close).not.toHaveBeenCalled();
  });

  it("tela de sempre: desconectada de propósito mostra quem e quando, com Conectar (não \"Tentar novamente\")", () => {
    useUiV2.mockReturnValue(false);
    mount([{ id: 6, name: "Oficial Exemplo", channel: "whatsapp_cloud", status: "DISCONNECTED", updatedAt: "2027-03-10T12:30:00.000Z", disconnectedAt: "2027-03-10T12:30:00.000Z", disconnectedByName: "Pessoa Exemplo" }]);
    expect(screen.getByText(/Desconectada por Pessoa Exemplo em 10\/03 às/)).toBeTruthy();
    expect(screen.getByRole("button", { name: "Conectar" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Tentar novamente" })).toBeNull();
  });
});
