import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";

vi.mock("../services/api", () => ({ default: { get: vi.fn(), post: vi.fn(), put: vi.fn() } }));
vi.mock("../services/socket-io", () => ({ default: () => ({ on: vi.fn(), emit: vi.fn(), disconnect: vi.fn() }) }));
vi.mock("../errors/toastError", () => ({ default: vi.fn() }));
import api from "../services/api";
import Overview from "../pages/Statistics/Overview";
import { DetailBlocks } from "../components/analytics/ConsultantDetail";
import { presetDates, weeklySeries, deltaOf, rankingOf } from "../pages/Statistics/overviewModel";

const metrics = (over) => ({ enrollments: 0, conversion: null, feePaid: 0, monthlyContracted: 0, monthlyEstimated: 0, firstContactMinutes: null, newLeads: 0, ...over });
const team = {
  consultants: [
    { user: { id: 7, name: "Ana Souza", poloIds: [1] }, metrics: metrics({ enrollments: 3, conversion: 30, feePaid: 300, monthlyContracted: 750, monthlyEstimated: 1, firstContactMinutes: 12 }),
      series: [{ day: "2026-11-02", enrollments: 1, feePaid: 100 }, { day: "2026-11-04", enrollments: 2, feePaid: 200 }] },
    { user: { id: 8, name: "Bruno Lima", poloIds: [2] }, metrics: metrics({ enrollments: 5, conversion: 25, feePaid: 1250.5, monthlyContracted: 1000, firstContactMinutes: 30 }),
      series: [{ day: "2026-11-10", enrollments: 5, feePaid: 1250.5 }] },
  ],
  totals: { newLeads: 40, enrollments: 8, conversion: 26.7, feePaid: 1550.5, monthlyContracted: 1750, monthlyEstimated: 1, firstContactMinutes: 20 },
  previous: { totals: { newLeads: 50, enrollments: 4, conversion: 20, feePaid: 1000, monthlyContracted: 1750, firstContactMinutes: 25 }, polos: [] },
  polos: [
    { poloId: 1, name: "Polo Centro", consultants: 1, totals: { enrollments: 3, feePaid: 300, conversion: 30 } },
    { poloId: 2, name: "Polo Norte", consultants: 1, totals: { enrollments: 5, feePaid: 1250.5, conversion: 25 } },
  ],
};

// the chart measures its box (jsdom has no layout)
if (!globalThis.ResizeObserver) globalThis.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} };
afterEach(() => { cleanup(); vi.clearAllMocks(); });

const mount = () => {
  api.get.mockImplementation((path) => {
    if (path === "/analytics/team") return Promise.resolve({ data: team });
    if (path === "/analytics/reading-coaching") return Promise.resolve({ data: { consultants: [{ userId: 7, evaluated: 4, notes: { tecnica: { avg: 8 }, persuasao: { avg: 7 }, negociacao: { avg: 7 }, ortografia: { avg: 9 }, agilidade: { avg: 6 } } }] } });
    if (path === "/analytics/definitions") return Promise.resolve({ data: { kpis: [] } });
    return new Promise(() => {});
  });
  return render(<MemoryRouter><Overview filter={{ preset: "month", poloId: null }} today="2026-11-20" /></MemoryRouter>);
};

describe("visão geral enxuta das estatísticas", () => {
  it("seis números com a comparação, dinheiro em reais e o aviso de estimado", async () => {
    mount();
    const tiles = await screen.findByRole("list", { name: "Números do período" });
    await waitFor(() => expect(within(tiles).getAllByRole("listitem")).toHaveLength(6));
    expect(within(tiles).getByText("Leads novos")).toBeTruthy();
    expect(within(tiles).getByText("Taxa paga")).toBeTruthy();
    expect(within(tiles).getByText("R$ 1.550,50")).toBeTruthy();
    expect(within(tiles).getByText("+100%")).toBeTruthy();
    expect(within(tiles).getByText(/1 estimada/)).toBeTruthy();
    expect(api.get).toHaveBeenCalledWith("/analytics/team", { params: expect.objectContaining({ range: "custom", from: "2026-11-01", to: "2026-11-20", compare: 1 }) });
  });

  it("o ranking tem seis colunas e o clique na linha abre o consultor", async () => {
    mount();
    const table = await screen.findByRole("table", { name: "Ranking dos consultores" });
    const heads = within(table).getAllByRole("columnheader").map((h) => h.textContent);
    expect(heads).toEqual(["Consultor", "Matrículas", "Conversão", "Taxa paga", "Mensalidade", "1ª resposta", "Nota da IA"]);
    const rows = within(table).getAllByRole("row").slice(1);
    expect(rows[0].textContent).toContain("Bruno Lima");
    await waitFor(() => expect(rows[1].textContent).toContain("7,4"));
    fireEvent.click(rows[1]);
    await waitFor(() => expect(api.get).toHaveBeenCalledWith("/analytics/consultant/7", expect.anything()));
  });

  it("o filtro de polo mostra só os consultores e os números daquele polo", async () => {
    api.get.mockImplementation((path) => (path === "/analytics/team" ? Promise.resolve({ data: team }) : Promise.resolve({ data: { consultants: [], kpis: [] } })));
    render(<MemoryRouter><Overview filter={{ preset: "month", poloId: 1 }} today="2026-11-20" /></MemoryRouter>);
    const table = await screen.findByRole("table", { name: "Ranking dos consultores" });
    expect(within(table).queryByText("Bruno Lima")).toBeNull();
    expect(within(screen.getByRole("list", { name: "Números do período" })).getByText("R$ 300,00")).toBeTruthy();
  });

  it("erro ao carregar mostra o aviso com tentar de novo", async () => {
    api.get.mockImplementation(() => Promise.reject(new Error("falhou")));
    render(<MemoryRouter><Overview filter={{ preset: "month", poloId: null }} today="2026-11-20" /></MemoryRouter>);
    expect(await screen.findByRole("button", { name: /Tentar de novo/ })).toBeTruthy();
  });
});

describe("contas da visão geral", () => {
  it("períodos", () => {
    expect(presetDates("month", "2026-11-20")).toEqual({ from: "2026-11-01", to: "2026-11-20" });
    expect(presetDates("lastMonth", "2026-03-10")).toEqual({ from: "2026-02-01", to: "2026-02-28" });
    expect(presetDates("lastMonth", "2026-01-10")).toEqual({ from: "2025-12-01", to: "2025-12-31" });
    expect(presetDates("d90", "2026-11-20")).toEqual({ from: "2026-08-23", to: "2026-11-20" });
  });

  it("semanas começam na segunda e somam o dinheiro sem erro de centavo", () => {
    expect(weeklySeries([{ series: [{ day: "2026-11-02", enrollments: 1, feePaid: 0.1 }, { day: "2026-11-08", enrollments: 1, feePaid: 0.2 }, { day: "2026-11-09", enrollments: 2, feePaid: 5 }] }]))
      .toEqual([{ week: "2026-11-02", label: "02/11", enrollments: 2, feePaid: 0.3 }, { week: "2026-11-09", label: "09/11", enrollments: 2, feePaid: 5 }]);
  });

  it("comparação: % para quantidade, pontos para taxa, nada sem base", () => {
    expect(deltaOf(8, 4)).toBe(100);
    expect(deltaOf(26.7, 20, true)).toBe(6.7);
    expect(deltaOf(5, 0)).toBe(null);
    expect(deltaOf(5, null)).toBe(null);
    expect(rankingOf(team.consultants, null).map((r) => r.id)).toEqual([8, 7]);
  });
});

describe("detalhe do consultor em quatro blocos", () => {
  const data = {
    metrics: metrics({ enrollments: 2, feePaid: 200, feePayments: 2, monthlyContracted: 500, monthlyEstimated: 1, proposalsSent: 4, proposalsViewed: 3, firstContactMinutes: 9 }),
    goals: [{ id: 1, title: "Meta de novembro", mine: { done: 2, target: 10 } }],
    detail: {
      funnel: { teamSize: 3, worst: { stageId: 2, name: "Proposta", lost: 4, lossRate: 67 }, stages: [
        { stageId: 1, name: "Contato", type: "open", entered: 10, teamEntered: 8, lost: 1, lossRate: 10, teamLossRate: 12, worst: false, reasons: [] },
        { stageId: 2, name: "Proposta", type: "open", entered: 6, teamEntered: 5, lost: 4, lossRate: 67, teamLossRate: 30, worst: true, reasons: [{ reason: "Preço / mensalidade", n: 3 }] },
        { stageId: 9, name: "Perdido", type: "lost", entered: 5, teamEntered: 4, lost: 0, lossRate: null, teamLossRate: null, worst: false },
      ] },
      process: { replyMedianMin: 14, replyWithinSlaPct: 80, processAvg: 72.5, conversations: 10, steps: [{ key: "grade", label: "Grade", skipped: 3 }] },
      coaching: { evaluated: 5, followUp: { pct: 40, n: 5 }, improve: [{ code: "tratar_objecao", label: "Tratar a objeção", how: "Pergunte o motivo.", n: 3 }],
        byStage: { lost: [{ stage: "Proposta", n: 3, reasons: [{ reason: "Preço / mensalidade", n: 3 }] }], won: [{ stage: "Documentação", n: 2 }], wonPattern: [{ key: "sentProposal", label: "Enviou a proposta", pct: 100, n: 2 }] } },
    },
  };

  it("resultado, funil com a pior etapa marcada, como trabalha e o que treinar", () => {
    const { container } = render(<MemoryRouter><DetailBlocks data={data} /></MemoryRouter>);
    expect(screen.getByText("R$ 200,00")).toBeTruthy();
    expect(screen.getByText("2 de 10")).toBeTruthy();
    expect(screen.getByText(/Onde mais perde: Proposta \(4 leads, 67% dos que entraram\)/)).toBeTruthy();
    expect(container.querySelectorAll('[data-worst="1"]')).toHaveLength(1);
    expect(screen.queryByText("Perdido")).toBeNull();
    expect(screen.getByText("72,5%")).toBeTruthy();
    expect(screen.getByText(/Etapas que mais pula: Grade \(3 de 10\)/)).toBeTruthy();
    expect(screen.getByText("Tratar a objeção (3)")).toBeTruthy();
    expect(screen.getByText("Pergunte o motivo.")).toBeTruthy();
    expect(screen.getByText("Documentação (2)")).toBeTruthy();
  });

  it("sem conversa avaliada, o bloco de treino diz isso em vez de inventar", () => {
    render(<MemoryRouter><DetailBlocks data={{ ...data, detail: { ...data.detail, coaching: null } }} blocks={["train"]} /></MemoryRouter>);
    expect(screen.getByText("Nenhuma conversa avaliada no período.")).toBeTruthy();
  });
});
