import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import fs from "fs";

// "Planos e preços" do painel de revenda (só o dono da revenda). Dados de exemplo.
vi.mock("../services/api", () => ({ default: { get: vi.fn(), post: vi.fn(), put: vi.fn(), delete: vi.fn() } }));
vi.mock("../errors/toastError", () => ({ default: vi.fn() }));
vi.mock("react-toastify", () => ({ toast: { success: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() } }));
vi.mock("../components/ConfirmDialog", () => ({ confirmDialog: vi.fn(() => Promise.resolve(true)) }));

import api from "../services/api";
import PlanPricing, { parseValue } from "../pages/SettingsHub/PlanPricing";

const plan = (id, name, extra = {}) => ({ id, name, saved: false, updatedAt: null, monthly: 497, setup: 997, extraUser: 59, users: 3, polos: 1, qr: 1, official: 0, aiCredits: 1500, ...extra });
const DATA = { plans: [plan("captacao", "Captação"), plan("gestao", "Gestão Completa", { extraUser: null, users: null, polos: null, qr: null, official: null, aiCredits: null })], changes: [{ planId: "captacao", field: "monthly", from: "450", to: "497", at: "2026-12-07T12:00:00Z", by: "Dono Exemplo" }] };

beforeEach(() => { api.get.mockImplementation(() => Promise.resolve({ data: DATA })); api.put.mockImplementation(() => Promise.resolve({ data: DATA })); });
afterEach(() => { cleanup(); vi.clearAllMocks(); });

describe("Planos e preços", () => {
  it("lê reais com vírgula; vazio é sob medida; lixo não passa", () => {
    expect(parseValue("1.097,50", true)).toBe(1097.5);
    expect(parseValue("497", true)).toBe(497);
    expect(parseValue("3", false)).toBe(3);
    expect(parseValue("", true)).toBeNull();
    for (const bad of ["abc", "-1", "10,005"]) expect(parseValue(bad, true), bad).toBeNaN();
    expect(parseValue("1,5", false)).toBeNaN();
  });

  it("mostra os planos e quem mudou; salvar manda todos os campos do plano", async () => {
    render(<PlanPricing />);
    const box = await screen.findByRole("group", { name: "Captação" });
    expect(within(box).getByLabelText("Mensalidade (R$)").value).toBe("497,00");
    expect(screen.getByText(/Dono Exemplo/)).toBeTruthy();
    fireEvent.change(within(box).getByLabelText("Mensalidade (R$)"), { target: { value: "549,90" } });
    fireEvent.click(within(box).getByText("Salvar"));
    await waitFor(() => expect(api.put).toHaveBeenCalledWith("/revenda/planos/captacao", { monthly: 549.9, setup: 997, extraUser: 59, users: 3, polos: 1, qr: 1, official: 0, aiCredits: 1500 }));
  });

  it("valor inválido não é enviado; vazio só vale na Gestão Completa", async () => {
    render(<PlanPricing />);
    const box = await screen.findByRole("group", { name: "Captação" });
    fireEvent.change(within(box).getByLabelText("Usuários"), { target: { value: "" } });
    expect(within(box).getByText("Salvar").closest("button").disabled).toBe(true);
    const full = screen.getByRole("group", { name: "Gestão Completa" });
    expect(within(full).getByLabelText("Usuários").value).toBe("");
    expect(within(full).getByText("Salvar").closest("button").disabled).toBe(true);
    fireEvent.change(within(full).getByLabelText("Implantação (R$)"), { target: { value: "4.500,00" } });
    expect(within(full).getByText("Salvar").closest("button").disabled).toBe(false);
  });

  it("quem não é o dono da revenda não vê o bloco", async () => {
    api.get.mockImplementation(() => Promise.reject({ response: { status: 403 } }));
    const { container } = render(<PlanPricing />);
    await waitFor(() => expect(api.get).toHaveBeenCalled());
    await waitFor(() => expect(container.textContent).toBe(""));
  });

  it("fica em Clientes da revenda, atrás da chave das Configurações novas", () => {
    const src = fs.readFileSync("src/pages/SettingsHub/index.js", "utf8");
    expect(src).toContain('{current.id === "revenda" && system && uiV2 && <PlanPricing />}');
  });
});

describe("aplicar o plano aos clientes (R2)", () => {
  it("só aparece em plano salvo, pede confirmação e vira pedido para os clientes do plano", async () => {
    const saved = { ...DATA, plans: [plan("captacao", "Captação", { saved: true }), plan("polo", "Polo")] };
    api.get.mockImplementation(() => Promise.resolve({ data: saved }));
    api.post.mockResolvedValue({ data: { pedidos: 2, aviso: "Pedidos registrados para 2 cliente(s)" } });
    render(<PlanPricing />);
    const box = await screen.findByRole("group", { name: "Captação" });
    expect(within(screen.getByRole("group", { name: "Polo" })).queryByText("Aplicar aos clientes deste plano")).toBeNull();
    fireEvent.click(within(box).getByText("Aplicar aos clientes deste plano"));
    await waitFor(() => expect(api.post).toHaveBeenCalledWith("/revenda/planos/captacao/aplicar"));
  });
});
