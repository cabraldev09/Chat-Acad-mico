import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import fs from "fs";

// Planos e uso (T12), atrás da chave ui_v2_config. Dados de exemplo.
vi.mock("../services/api", () => ({ default: { get: vi.fn(), post: vi.fn(), put: vi.fn(), delete: vi.fn() } }));
vi.mock("../errors/toastError", () => ({ default: vi.fn() }));
vi.mock("react-toastify", () => ({ toast: { success: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() } }));
vi.mock("../pages/SettingsHub/InstallPlan", () => ({ default: () => <div>áreas do plano</div> }));

import api from "../services/api";
import PlanUsageV2 from "../pages/SettingsHub/PlanUsageV2";

afterEach(() => { cleanup(); vi.clearAllMocks(); });

const VIEW = (extra = {}) => ({
  plan: { id: "polo", label: "Polo", status: "ativo", trialEndsAt: null, provisional: true },
  bars: [
    { key: "users", used: 12, limit: 15 },
    { key: "polos", used: 2, limit: null },
    { key: "qr", used: 3, limit: 3 },
    { key: "official", used: 0, limit: 0 },
  ],
  ai: { used: 1234, limit: 5000, monthUsd: 4.5, todayUsd: 0.25, dailyCapUsd: 6 },
  modules: [{ key: "boletos", on: true }],
  ...extra,
});
const serve = (data) => api.get.mockImplementation(() => Promise.resolve({ data }));

describe("Planos e uso", () => {
  it("uma barra por limite, com o uso real; sem limite e fora do plano ditos com todas as letras", async () => {
    serve(VIEW());
    render(<PlanUsageV2 />);
    await screen.findByText("Plano Polo");
    expect(api.get).toHaveBeenCalledWith("/company/plan-usage");
    expect(screen.getByText("12 de 15")).toBeTruthy();
    expect(screen.getByRole("progressbar", { name: "Usuários" }).getAttribute("aria-valuenow")).toBe("12");
    expect(screen.getByText("2 · sem limite")).toBeTruthy();
    expect(screen.queryByRole("progressbar", { name: "Polos" })).toBeNull();
    expect(screen.getByText("Não incluído no plano")).toBeTruthy();
    expect(screen.getByText("1.234 de 5.000")).toBeTruthy();
    expect(screen.getByText(/Perto do limite/)).toBeTruthy();
    expect(screen.getByText(/Limite atingido/)).toBeTruthy();
    expect(screen.getByText(/provisórios/)).toBeTruthy();
    expect(screen.getByText(/US\$ 4,50 neste mês/)).toBeTruthy();
    expect(screen.getByText("áreas do plano")).toBeTruthy();
  });

  it("a instalação do dono: Rede, sem limite", async () => {
    serve(VIEW({ plan: { id: "completo", label: "Rede", unlimited: true, status: "ativo", trialEndsAt: null, provisional: false } }));
    render(<PlanUsageV2 />);
    await screen.findByText("Plano Rede");
    expect(screen.getByText("Sem limite de plano.")).toBeTruthy();
  });

  it("falha ao carregar: dá para tentar de novo", async () => {
    api.get.mockImplementationOnce(() => Promise.reject(new Error("fora")));
    render(<PlanUsageV2 />);
    const retry = await screen.findByText(/Tentar de novo/i);
    serve(VIEW());
    fireEvent.click(retry);
    await waitFor(() => expect(screen.getByText("Plano Polo")).toBeTruthy());
  });

  it("nas Configurações: só o administrador; com a chave desligada, a página de sempre", () => {
    const groups = fs.readFileSync("src/pages/SettingsHub/groups.js", "utf8");
    expect(groups).toContain('const allowed = GROUPS.filter((g) => (!g.admin || admin) && (!g.system || system) && !(g.id === "revenda" && resellerMoved));');
    const page = fs.readFileSync("src/pages/SettingsHub/GroupPage.js", "utf8");
    expect(page).toContain('{id === "plano" && system && (uiV2 ? <PlanUsageV2 /> : <PlanUsage />)}');
  });
});
