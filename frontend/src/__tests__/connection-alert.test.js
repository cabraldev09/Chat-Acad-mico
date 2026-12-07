import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";

const handlers = vi.hoisted(() => ({}));
vi.mock("../services/api", () => ({ default: { get: vi.fn() } }));
vi.mock("../services/socket-io", () => ({ default: () => ({ on: (event, fn) => { (handlers[event] = handlers[event] || []).push(fn); }, disconnect: vi.fn() }) }));
vi.mock("../errors/toastError", () => ({ default: vi.fn() }));

import api from "../services/api";
import ConnectionAlert from "../components/ConnectionAlert";
import { AuthContext } from "../context/Auth/AuthContext";
import { WhatsAppsProvider } from "../context/WhatsApp/WhatsAppsContext";

// O aviso do topo sobre um número que caiu (dados fictícios): conta desde a última tentativa e sai do caminho quando o QR é lido
const ADMIN = { id: 1, profile: "admin", role: "admin" };
const ago = (min) => new Date(Date.now() - min * 60000).toISOString();
const NOTE = "QR Code lido; carregando as conversas do WhatsApp Web (pode levar alguns minutos).";
const number = (patch) => ({ id: 5, name: "Número Exemplo", channel: "whatsapp", status: "qrcode", statusSince: ago(27), statusNote: "", ...patch });
const mount = async (row) => {
  api.get.mockResolvedValue({ data: [row] });
  render(<AuthContext.Provider value={{ user: ADMIN, isAuth: true }}><WhatsAppsProvider><MemoryRouter><ConnectionAlert /></MemoryRouter></WhatsAppsProvider></AuthContext.Provider>);
  await waitFor(() => expect(api.get).toHaveBeenCalled());
  await act(async () => { await Promise.resolve(); });
};
const session = (patch) => act(async () => { (handlers.whatsappSession || []).forEach((fn) => fn({ action: "update", session: { id: 5, ...patch } })); });

beforeEach(() => { Object.keys(handlers).forEach((k) => delete handlers[k]); window.sessionStorage.clear(); });
afterEach(() => { cleanup(); vi.clearAllMocks(); });

describe("aviso de conexão caída", () => {
  it("o QR lido tira o aviso na hora", async () => {
    await mount(number());
    expect(screen.getByRole("alert").textContent).toContain("esperando a leitura do QR Code há 27 min");
    await session({ status: "OPENING", statusNote: NOTE, statusSince: ago(0), qrcode: "" });
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("uma nova tentativa zera a contagem: o tempo é o da última, não o do começo da queda", async () => {
    await mount(number({ status: "OPENING" }));
    expect(screen.getByRole("alert").textContent).toContain("está abrindo há muito tempo há 27 min");
    await session({ status: "OPENING", statusSince: ago(2), statusNote: "Abrindo de novo (tentativa 2)." });
    expect(screen.queryByRole("alert")).toBeNull();
    await session({ status: "OPENING", statusSince: ago(16.8) });
    expect(screen.getByRole("alert").textContent).toContain("há 16 min");
  });

  it("carregando há tempo demais depois do QR lido: diz que está carregando, sem pedir para ler de novo", async () => {
    await mount(number({ status: "OPENING", statusNote: NOTE, statusSince: ago(10) }));
    expect(screen.queryByRole("alert")).toBeNull();
    cleanup();
    await mount(number({ status: "OPENING", statusNote: NOTE, statusSince: ago(45) }));
    const text = screen.getByRole("alert").textContent;
    expect(text).toContain("está carregando as conversas há 45 min");
    expect(text).not.toContain("está abrindo há muito tempo");
    expect(text).not.toContain("O sistema tenta reabrir sozinho");
  });
});
