import { describe, expect, it, vi } from "vitest";

vi.mock("../../src/database", () => ({ default: { query: vi.fn(), getDialect: () => "postgres" } }));
vi.mock("../../src/helpers/AppSettings", () => ({ getSetting: vi.fn(async (_k: string, fallback: string) => fallback), setSetting: vi.fn() }));

import { isFeePaid, monthlyFor, summarizeRevenue, FeePayment, EnrollmentRow, ProposalRow } from "../../src/services/AnalyticsServices/Revenue";
import { compareFunnel, FunnelStage } from "../../src/services/AnalyticsServices/ConsultantFunnel";
import { KPI_DEFINITIONS } from "../../src/services/AnalyticsServices/definitions";

const start = new Date("2026-11-01T04:00:00Z");
const end = new Date("2026-12-01T03:59:59Z");
const period = { start, end };
const pay = (over: Partial<FeePayment> = {}): FeePayment => ({ ownerId: 7, kind: "matricula", status: "paid", paidAt: "2026-11-10T15:00:00Z", amount: 100, paidAmount: null, ...over });
const prop = (over: Partial<ProposalRow> = {}): ProposalRow => ({ id: 1, leadId: 10, courseId: null, status: "sent", firstMonthly: 199.9, at: "2026-11-05T12:00:00Z", ...over });
const enr = (over: Partial<EnrollmentRow> = {}): EnrollmentRow => ({ userId: 7, leadId: 10, courseId: 3, main: true, ...over });

describe("taxa de matrícula paga", () => {
  it("conta a taxa paga dentro do período, pelo valor pago (senão o cobrado)", () => {
    expect(isFeePaid(pay(), start, end)).toBe(true);
    const r = summarizeRevenue([7], period, [pay({ paidAmount: 89.9, amount: 100 }), pay({ amount: 50 })], [], [], new Map());
    expect(r.get(7)).toMatchObject({ feePaid: 139.9, feePayments: 2 });
  });

  it("fora: não paga, cancelada, vencida, paga fora do período, sem data de pagamento e boleto que não é taxa", () => {
    const out = [
      pay({ status: "pending" }), pay({ status: "cancelled" }), pay({ status: "expired" }),
      pay({ paidAt: "2026-10-31T12:00:00Z" }), pay({ paidAt: "2026-12-02T12:00:00Z" }), pay({ paidAt: null }), pay({ kind: "billet" })
    ];
    out.forEach(p => expect(isFeePaid(p, start, end)).toBe(false));
    expect(summarizeRevenue([7], period, out, [], [], new Map()).get(7)).toMatchObject({ feePaid: 0, feePayments: 0 });
  });

  it("vai para o dono do lead e só para os consultores pedidos (a coordenação não soma quem não vê)", () => {
    const r = summarizeRevenue([7], period, [pay({ ownerId: 7 }), pay({ ownerId: 8, amount: 900 }), pay({ ownerId: null, amount: 300 })], [], [], new Map());
    expect([...r.keys()]).toEqual([7]);
    expect(r.get(7)!.feePaid).toBe(100);
  });

  it("soma centavo por centavo (sem erro de ponto flutuante)", () => {
    const r = summarizeRevenue([7], period, [pay({ amount: 0.1 }), pay({ amount: 0.2 })], [], [], new Map());
    expect(r.get(7)!.feePaid).toBe(0.3);
  });
});

describe("mensalidade contratada", () => {
  const fees = new Map([[3, 250], [4, 310]]);

  it("usa a 1ª mensalidade da última proposta aceita; sem aceita, a última enviada", () => {
    const list = [prop({ id: 1, status: "sent", firstMonthly: 150, at: "2026-11-09T00:00:00Z" }), prop({ id: 2, status: "accepted", firstMonthly: 180, at: "2026-11-01T00:00:00Z" })];
    expect(monthlyFor(enr(), list, fees)).toEqual({ value: 180, estimated: false });
    const sent = [prop({ id: 1, firstMonthly: 150, at: "2026-11-01T00:00:00Z" }), prop({ id: 2, firstMonthly: 170, at: "2026-11-08T00:00:00Z" })];
    expect(monthlyFor(enr(), sent, fees)).toEqual({ value: 170, estimated: false });
  });

  it("rascunho e recusada não contam; sem proposta, a mensalidade do curso marcada como estimada", () => {
    expect(monthlyFor(enr(), [prop({ status: "draft" }), prop({ id: 2, status: "declined" })], fees)).toEqual({ value: 250, estimated: true });
    expect(monthlyFor(enr(), [], fees)).toEqual({ value: 250, estimated: true });
    expect(monthlyFor(enr({ courseId: 99 }), [], fees)).toEqual({ value: 0, estimated: false });
  });

  it("o curso extra usa só a proposta daquele curso", () => {
    const list = [prop({ id: 1, courseId: null, firstMonthly: 150 }), prop({ id: 2, courseId: 4, firstMonthly: 280 })];
    expect(monthlyFor(enr({ courseId: 4, main: false }), list, fees)).toEqual({ value: 280, estimated: false });
    expect(monthlyFor(enr({ courseId: 4, main: false }), [prop({ courseId: null })], fees)).toEqual({ value: 310, estimated: true });
    // the main enrollment does not take the proposal of another course
    expect(monthlyFor(enr({ courseId: 3 }), [prop({ courseId: 4, firstMonthly: 280 })], fees)).toEqual({ value: 250, estimated: true });
  });

  it("cada matrícula conta uma vez e diz quantas foram estimadas", () => {
    const r = summarizeRevenue([7, 8], period, [], [enr(), enr({ leadId: 11, courseId: 4 }), enr({ userId: 8, leadId: 12, courseId: 3 })],
      [prop({ leadId: 10, firstMonthly: 199.9 })], fees);
    expect(r.get(7)).toMatchObject({ enrollments: 2, monthlyContracted: 509.9, monthlyEstimated: 1 });
    expect(r.get(8)).toMatchObject({ enrollments: 1, monthlyContracted: 250, monthlyEstimated: 1 });
  });
});

describe("definições dos novos indicadores", () => {
  it("taxa paga, mensalidade e leads novos têm definição curta em português", () => {
    ["feePaid", "monthlyContracted", "newLeads"].forEach(key => {
      const d = KPI_DEFINITIONS.find(k => k.key === key);
      expect(d, key).toBeTruthy();
      expect(d!.description.length).toBeLessThan(260);
    });
    expect(KPI_DEFINITIONS.find(k => k.key === "feePaid")!.unit).toBe("money");
  });
});

describe("funil do consultor comparado com a equipe", () => {
  const st = (stageId: number, name: string, entered: number, advanced: number, lost: number, type = "open", position = stageId): FunnelStage =>
    ({ stageId, name, type, position, entered, advanced, lost });

  it("perda por etapa, média da equipe por consultor e a etapa onde ele mais perde", () => {
    const mine = [st(1, "Contato", 10, 6, 2), st(2, "Proposta", 6, 2, 4), st(3, "Matriculado", 2, 0, 0, "won")];
    const team = [st(1, "Contato", 40, 30, 6), st(2, "Proposta", 30, 18, 8), st(3, "Matriculado", 18, 0, 0, "won")];
    const out = compareFunnel(mine, team, 4);
    expect(out.stages[1]).toMatchObject({ name: "Proposta", entered: 6, lost: 4, lossRate: 67, teamLossRate: 27, teamEntered: 7.5, teamLost: 2 });
    expect(out.worst).toMatchObject({ stageId: 2, name: "Proposta" });
    expect(out.stages[1].worst).toBe(true);
    expect(out.stages[0].worst).toBe(false);
    // closed stages have no loss rate
    expect(out.stages[2].lossRate).toBe(null);
  });

  it("sem perda nenhuma não aponta etapa", () => {
    const out = compareFunnel([st(1, "Contato", 3, 3, 0)], [st(1, "Contato", 3, 3, 0)], 1);
    expect(out.worst).toBe(null);
  });
});
