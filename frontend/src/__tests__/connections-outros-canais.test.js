import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { ThemeProvider, createTheme } from "@material-ui/core/styles";

// "Outros canais" e "Adicionar WhatsApp" chamavam a mesma função: quem procurava Telegram ou Messenger caía no formulário de WhatsApp por QR Code.
// Agora "Adicionar WhatsApp" abre o canal WhatsApp e "Outros canais" abre o formulário já em outro canal (dados fictícios).
const seen = { last: null };
vi.mock("../components/WhatsAppModal", () => ({ default: (props) => { seen.last = props; return null; } }));
vi.mock("../services/api", () => ({ default: { get: vi.fn(() => Promise.resolve({ data: [] })), post: vi.fn(), put: vi.fn(), delete: vi.fn() } }));
vi.mock("../services/socket-io", () => ({ default: () => ({ on: vi.fn(), disconnect: vi.fn() }) }));
vi.mock("../errors/toastError", () => ({ default: vi.fn() }));
vi.mock("react-toastify", () => ({ toast: { success: vi.fn(), info: vi.fn(), warn: vi.fn(), warning: vi.fn(), error: vi.fn() } }));
vi.mock("../components/QrcodeModal", () => ({ default: () => null }));
vi.mock("../components/HistoryChoiceDialog", () => ({ default: () => null, historyChoiceText: () => "" }));
vi.mock("../components/InstagramHealth", () => ({ default: () => null }));
vi.mock("../components/InstagramModeration", () => ({ default: () => null }));
vi.mock("../pages/Connections/InstagramDialog", () => ({ default: () => null }));
vi.mock("../pages/Connections/MyNumberDialog", () => ({ default: () => null }));

import { AuthContext } from "../context/Auth/AuthContext";
import { WhatsAppsContext } from "../context/WhatsApp/WhatsAppsContext";
import Connections from "../pages/Connections";

afterEach(() => { cleanup(); vi.clearAllMocks(); seen.last = null; });

const theme = createTheme({ sizing: { appBar: 64 }, scrollbarStyles: {}, borderRadius: { small: 8, table: 8 }, border: { divider: "1px solid" }, palette: { cards: { background: "white" } } });
const mount = () => render(
  <ThemeProvider theme={theme}><AuthContext.Provider value={{ user: { id: 1, profile: "admin", role: "admin" } }}><WhatsAppsContext.Provider value={{ whatsApps: [], loading: false }}><MemoryRouter><Connections /></MemoryRouter></WhatsAppsContext.Provider></AuthContext.Provider></ThemeProvider>
);

describe("Conexões: os dois cartões abrem coisas diferentes", () => {
  it("\"Adicionar WhatsApp\" abre o formulário sem trocar o canal (WhatsApp)", () => {
    mount();
    expect(seen.last.open).toBe(false);
    fireEvent.click(screen.getByText("Adicionar WhatsApp"));
    expect(seen.last.open).toBe(true);
    expect(seen.last.initialChannel).toBeUndefined();
  });

  it("\"Outros canais\" abre o formulário já em outro canal, nunca no WhatsApp por QR Code", () => {
    mount();
    fireEvent.click(screen.getByText("Outros canais"));
    expect(seen.last.open).toBe(true);
    expect(seen.last.initialChannel).toBe("whatsapp_cloud");
    expect(seen.last.initialChannel).not.toBe("whatsapp");
  });

  it("fechar o formulário esquece a escolha: o próximo \"Adicionar WhatsApp\" volta ao WhatsApp", () => {
    mount();
    fireEvent.click(screen.getByText("Outros canais"));
    seen.last.onClose();
    fireEvent.click(screen.getByText("Adicionar WhatsApp"));
    expect(seen.last.open).toBe(true);
    expect(seen.last.initialChannel).toBeUndefined();
  });
});
