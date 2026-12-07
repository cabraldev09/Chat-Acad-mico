import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { ThemeProvider, createTheme } from "@material-ui/core/styles";

// O formulário REAL de conexão (sem diálogo simulado), aberto como "Outros canais" o abre: já no WhatsApp oficial (dados fictícios).
vi.mock("../services/api", () => ({ default: { get: vi.fn(), post: vi.fn(), put: vi.fn(), delete: vi.fn() } }));
vi.mock("../errors/toastError", () => ({ default: vi.fn() }));
vi.mock("react-toastify", () => ({ toast: { success: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() } }));
vi.mock("../utils/fetchAllUsers", () => ({ fetchAllUsersPage: vi.fn(() => Promise.resolve({ data: { users: [] } })) }));
vi.mock("../components/QueueSelect", () => ({ default: () => null }));
vi.mock("../components/TimezoneSelect", () => ({ default: () => null }));

import api from "../services/api";
import { AuthContext } from "../context/Auth/AuthContext";
import WhatsAppModal from "../components/WhatsAppModal";

afterEach(() => { cleanup(); vi.clearAllMocks(); });

const CHANNELS = [
  { type: "whatsapp", label: "WhatsApp (QR Code)", fields: [] },
  { type: "whatsapp_cloud", label: "WhatsApp Cloud API (oficial)", fields: [{ key: "phoneNumberId", label: "ID do número oficial" }, { key: "accessToken", label: "Access Token", secret: true }], webhook: true },
  { type: "telegram", label: "Telegram (bot)", fields: [{ key: "botToken", label: "Bot Token", secret: true }] },
];
const theme = createTheme({ sizing: { appBar: 64 }, scrollbarStyles: {}, borderRadius: { small: 8 } });
const ADMIN = { id: 1, profile: "admin", role: "admin" };
const open = (props = {}) => render(
  <ThemeProvider theme={theme}><AuthContext.Provider value={{ user: ADMIN }}><WhatsAppModal open onClose={() => undefined} onCreated={() => undefined} {...props} /></AuthContext.Provider></ThemeProvider>
);

describe("WhatsAppModal real: o canal com que a conexão nova abre", () => {
  const mockApi = () => api.get.mockImplementation((url) => Promise.resolve({ data: url === "/channels" ? CHANNELS : [] }));

  it("sem canal inicial (Adicionar WhatsApp): abre no WhatsApp por QR Code, com o campo do código do telefone", async () => {
    mockApi();
    open();
    await waitFor(() => expect(screen.getAllByText("Número para conectar com código (opcional)").length).toBeGreaterThan(0));
    expect(screen.queryAllByText("ID do número oficial")).toHaveLength(0);
  });

  it("com initialChannel whatsapp_cloud (Outros canais): abre no WhatsApp oficial, com os campos dele e sem os do QR Code", async () => {
    mockApi();
    open({ initialChannel: "whatsapp_cloud" });
    await waitFor(() => expect(screen.getAllByText("ID do número oficial").length).toBeGreaterThan(0));
    expect(screen.getAllByText("Access Token").length).toBeGreaterThan(0);
    expect(screen.queryAllByText("Número para conectar com código (opcional)")).toHaveLength(0);
    // o seletor mostra o canal escolhido
    expect(screen.getByText("WhatsApp Cloud API (oficial)")).toBeTruthy();
  });

  it("initialChannel telegram: abre no Telegram", async () => {
    mockApi();
    open({ initialChannel: "telegram" });
    await waitFor(() => expect(screen.getAllByText("Bot Token").length).toBeGreaterThan(0));
    expect(screen.queryAllByText("ID do número oficial")).toHaveLength(0);
  });

  it("editar uma conexão que já existe ignora o canal inicial (o canal não muda depois de criado)", async () => {
    api.get.mockImplementation((url) => Promise.resolve({ data: url === "/channels" ? CHANNELS : url === "whatsapp/9" ? { id: 9, name: "Telegram Escola", channel: "telegram", config: "{}" } : [] }));
    open({ whatsAppId: 9, initialChannel: "whatsapp_cloud" });
    await waitFor(() => expect(screen.getAllByText("Bot Token").length).toBeGreaterThan(0));
    expect(screen.queryAllByText("ID do número oficial")).toHaveLength(0);
  });
});
