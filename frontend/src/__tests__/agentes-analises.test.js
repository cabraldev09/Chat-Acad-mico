import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";

vi.mock("../services/api", () => ({ default: { get: vi.fn() } }));
import api from "../services/api";
import AnalysesTab, { summaryOf } from "../pages/AiAgents/AnalysesTab";

// G2: análises do agente, com o que o sistema já registra (dados fictícios)
const USAGE = { conversations: 20, costUsd: 1.5, total: { calls: 64, input: 9000, output: 1000 }, activity: { messages: 41, crmActions: 6, handoffs: 5, tools: [{ tool: "salvar_lead", count: 9 }, { tool: "mover_etapa", count: 2 }, { tool: "fluxo_boleto", count: 1 }] }, perDay: [{ day: "2026-12-01", calls: 10 }, { day: "2026-12-02", calls: 30 }, { day: "2026-12-08", calls: 24 }] };
const CENTRAL = { week: { handedOver: 4, unanswered: 2 }, last30days: { errors: 3 } };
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
    // the period: messages, tools per name, CRM, tokens; an older server without the activity keeps the hand-overs of the week
    expect([s.messages, s.toolUses, s.crmActions, s.tokens]).toEqual([41, 12, 6, 10000]);
    expect(s.tools.map((x) => x.label)).toEqual(["Salvar os dados do lead", "Mover de etapa", "Fluxo boleto"]);
    expect(summaryOf({ conversations: 1 }, CENTRAL).handed).toBe(4);
  });

  it("mostra os números, as falhas em destaque com texto e pede só as rotas que já existem", async () => {
    render(<AnalysesTab agentId={7} />);
    await waitFor(() => expect(screen.getByText("Passagens à equipe")).toBeTruthy());
    expect(screen.queryByText(/Resolvidas sem pessoa/)).toBeNull();
    expect(screen.queryByText("%", { exact: false })).toBeNull();
    expect(screen.getByText("US$ 1,50")).toBeTruthy();
    expect(screen.getByText(/0,075 por conversa/)).toBeTruthy();
    expect(screen.getByText("A conversa foi para a equipe. Veja a chave e o saldo do provedor.")).toBeTruthy();
    expect(api.get.mock.calls.map((c) => c[0])).toEqual(["/ai-agents/7/usage", "/ai-agents/7/central"]);
    expect(api.get.mock.calls[0][1]).toEqual({ params: { days: 7 } });
    expect(screen.getByRole("img", { name: /Respostas da IA por dia da semana/ })).toBeTruthy();
    expect(screen.getByText("Mensagens enviadas")).toBeTruthy();
    expect(screen.getByText("Atividades no CRM")).toBeTruthy();
    expect(screen.getByText("Mover de etapa")).toBeTruthy();
    expect(screen.getByText(/10\.000 tokens/)).toBeTruthy();
  });

  it("troca o período para 30 dias", async () => {
    render(<AnalysesTab agentId={7} />);
    await waitFor(() => expect(screen.getByText("Passagens à equipe")).toBeTruthy());
    fireEvent.click(screen.getByRole("button", { name: "30 dias" }));
    await waitFor(() => expect(api.get.mock.calls.some((c) => c[0] === "/ai-agents/7/usage" && c[1].params.days === 30)).toBe(true));
    await waitFor(() => expect(screen.getByText(/Últimos 30 dias/)).toBeTruthy());
  });

  it("erro: avisa e tenta de novo", async () => {
    fail = true;
    render(<AnalysesTab agentId={7} />);
    expect((await screen.findByRole("alert")).textContent).toMatch("Não foi possível carregar as análises.");
    fail = false;
    fireEvent.click(screen.getByText("Tentar de novo"));
    await waitFor(() => expect(screen.getByText("Passagens à equipe")).toBeTruthy());
  });
});
