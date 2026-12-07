import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";

vi.mock("../services/api", () => ({ default: { get: vi.fn(), put: vi.fn() } }));
vi.mock("../services/socket-io", () => ({ default: () => ({ on: vi.fn(), disconnect: vi.fn() }) }));
vi.mock("../errors/toastError", () => ({ default: vi.fn() }));
vi.mock("qrcode.react", () => ({ default: ({ value }) => <div data-testid="qr-code">{String(value).length}</div> }));

import api from "../services/api";
import QrInline from "../pages/Connections/v2/QrInline";

// o QR na janela do cadastro, só pela consulta de reserva (sem aviso ao vivo): dados fictícios
const LIDO = "QR Code lido; carregando as conversas do WhatsApp Web (pode levar alguns minutos).";
let answer;
const wait = async (ms) => { await act(async () => { vi.advanceTimersByTime(ms); await Promise.resolve(); await Promise.resolve(); }); };

beforeEach(() => {
  vi.useFakeTimers();
  api.get.mockImplementation(() => Promise.resolve({ data: answer }));
  api.put.mockResolvedValue({ data: {} });
});
afterEach(() => { cleanup(); vi.useRealTimers(); vi.clearAllMocks(); });

describe("QR Code dentro da janela", () => {
  it("segue consultando enquanto abre, tira o QR quando é lido e só para ao conectar", async () => {
    const onConnected = vi.fn();
    answer = { status: "OPENING", qrcode: "" };
    render(<QrInline whatsAppId={9} onConnected={onConnected} />);
    await wait(0);
    expect(screen.getByRole("status").textContent).toContain("Gerando o QR Code");
    answer = { status: "qrcode", qrcode: "2@ficticio" };
    await wait(3000);
    expect(screen.getByTestId("qr-code")).toBeTruthy();                 // o primeiro OPENING não encerrou a consulta
    answer = { status: "OPENING", qrcode: "", statusNote: LIDO };
    await wait(3000);
    expect(screen.queryByTestId("qr-code")).toBeNull();
    expect(screen.getByRole("status").textContent).toContain("QR Code lido");
    await wait(90000);
    expect(screen.queryByRole("button", { name: "Tentar de novo" })).toBeNull();   // reiniciar agora faria ler tudo de novo
    answer = { status: "CONNECTED", qrcode: "" };
    await wait(3000);
    expect(screen.getByRole("status").textContent).toContain("Conectado");
    expect(onConnected).toHaveBeenCalledTimes(1);
    const calls = api.get.mock.calls.length;
    await wait(30000);
    expect(api.get.mock.calls.length).toBe(calls);
    expect(api.put).not.toHaveBeenCalled();
  });

  it("quando o servidor desiste, mostra o motivo e \"Tentar de novo\" volta a consultar", async () => {
    answer = { status: "DISCONNECTED", qrcode: "", statusNote: "Parou de tentar depois de 5 tentativas." };
    render(<QrInline whatsAppId={9} />);
    await wait(0);
    expect(screen.getByRole("alert").textContent).toContain("Parou de tentar");
    const calls = api.get.mock.calls.length;
    await wait(9000);
    expect(api.get.mock.calls.length).toBe(calls);
    answer = { status: "qrcode", qrcode: "2@novo" };
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Tentar de novo" })); });
    await wait(0);
    expect(api.put).toHaveBeenCalledWith("/whatsappsession/9", undefined);
    expect(screen.getByTestId("qr-code")).toBeTruthy();
  });
});
