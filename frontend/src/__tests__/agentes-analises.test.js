import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";

vi.mock("../services/api", () => ({ default: { get: vi.fn() } }));
import api from "../services/api";
import AnalysesTab, { summaryOf } from "../pages/AiAgents/AnalysesTab";

// G2: análises do agente, com o que o sistema já registra (dados fictícios)
const USAGE = { conversations: 20, costUsd: 1.5, total: { calls: 64 }, perDay: [{ day: "2026-12-01", calls: 10 }, { day: "2026-12-02", calls: 30 }, { day: "2026-12-08", calls: 24 }] };
const CENTRAL = { week: { handedOver: 5, unanswered: 2 }, last30days: { errors: 3 } };
let fail = false;
beforeEach(() => {
  fail = false;
  api.get.mockReset();
  api.get.mockImplementation((url) => (fail ? Promise.reject(new Error("fora")) : Promise.resolve({ data: url.endsWith("/usage") ? USAGE : CENTRAL })));
});
afterEach(() => cleanup());

describe("G2: análises do agente", () => {
  it("contas: resolvidas sem pessoa, custo por conversa e respostas por dia da semana", () => {
    const s = summaryOf(USAGE, CENTRAL);
    expect([s.conversations, s.handed, s.errors30, s.calls]).toEqual([20, 5, 3, 64]);
    // no "solved with nobody": the hand-overs recorded do not cover every way a conversation reaches a person
    expect("solved" in s || "solvedRate" in s).toBe(false);
    expect(s.costPerConversation).toBeCloseTo(0.075);
    expect([s.byWeekday[2], s.byWeekday[3]]).toEqual([10 + 24, 30]); // 01/12 e 08/12 são terças, 02/12 é quarta
    expect(summaryOf({ conversations: 4, costUsd: null }, {}).costPerConversation).toBe(null);
  });

  it("mostra os números, as falhas em destaque com texto e pede só as rotas que já existem", async () => {
    render(<AnalysesTab agentId={7} />);
    await waitFor(() => expect(screen.getByText("Repasses registrados pelo agente")).toBeTruthy());
    expect(screen.queryByText(/Resolvidas sem pessoa/)).toBeNull();
    expect(screen.queryByText("%", { exact: false })).toBeNull();
    expect(screen.getByText("US$ 1,50")).toBeTruthy();
    expect(screen.getByText(/0,075 por conversa/)).toBeTruthy();
    expect(screen.getByText("A conversa foi para a equipe. Veja a chave e o saldo do provedor.")).toBeTruthy();
    expect(api.get.mock.calls.map((c) => c[0])).toEqual(["/ai-agents/7/usage", "/ai-agents/7/central"]);
    expect(screen.getByRole("img", { name: /Respostas da IA por dia da semana/ })).toBeTruthy();
  });

  it("erro: avisa e tenta de novo", async () => {
    fail = true;
    render(<AnalysesTab agentId={7} />);
    expect((await screen.findByRole("alert")).textContent).toMatch("Não foi possível carregar as análises.");
    fail = false;
    fireEvent.click(screen.getByText("Tentar de novo"));
    await waitFor(() => expect(screen.getByText("Repasses registrados pelo agente")).toBeTruthy());
  });
});
