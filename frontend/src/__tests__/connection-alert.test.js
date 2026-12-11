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
    await session({ status: "OPENING", statusNote: NOTE, statusSince: ago(0), lastAttemptAt: ago(0), qrcode: "" });
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("uma nova tentativa não esconde nem adia o aviso: o texto diz há quanto tempo foi a última", async () => {
    await mount(number({ status: "OPENING" }));
    expect(screen.getByRole("alert").textContent).toContain("está abrindo há muito tempo há 27 min");
    await session({ status: "OPENING", lastAttemptAt: ago(2.8), statusNote: "Abrindo de novo (tentativa 2)." });
    const text = screen.getByRole("alert").textContent;
    expect(text).toContain("está abrindo há muito tempo (última tentativa há 2 min)");
    expect(text).not.toContain("há 27 min");
  });

  it("com o QR lido num número que já estava abrindo, o aviso sai: conta desde a leitura", async () => {
    await mount(number({ status: "OPENING" }));
    await session({ status: "OPENING", statusNote: NOTE, lastAttemptAt: ago(0), qrcode: "" });
    expect(screen.queryByRole("alert")).toBeNull();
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

  it("desconectada de propósito não é falha: nenhum aviso", async () => {
    await mount(number({ status: "DISCONNECTED", statusSince: ago(60), disconnectedAt: ago(60), disconnectedByName: "Pessoa Exemplo" }));
    expect(screen.queryByRole("alert")).toBeNull();
  });
});

describe("aviso com o QR já lido", () => {
  it("status ainda 'qrcode' mas a nota diz que o QR foi lido: sem aviso de espera pela leitura", async () => {
    await mount(number({ status: "qrcode", statusNote: NOTE, statusSince: ago(900), lastAttemptAt: ago(1) }));
    expect(screen.queryByRole("alert")).toBeNull();
  });
});
