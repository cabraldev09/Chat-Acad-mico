import { describe, expect, it } from "vitest";

import { bucketOf, commissionOf, defaultPctOf, grossOf, pctOf, summarize, userSummary } from "../../src/helpers/CommissionRules";

describe("comissão da taxa de matrícula: situação", () => {
  it("paga com carteira ou repassada à mão: recebida; paga sem carteira: a receber", () => {
    expect(bucketOf({ status: "paid", recipientCode: "abc" })).toBe("received");
    expect(bucketOf({ status: "paid", recipientCode: null, commissionSettledAt: new Date() })).toBe("received");
    expect(bucketOf({ status: "paid", recipientCode: null, commissionSettledAt: null })).toBe("owed");
  });
  it("pendente ou agendada: aguardando; o resto: cancelada", () => {
    expect(bucketOf({ status: "pending" })).toBe("waiting");
    expect(bucketOf({ status: "scheduled" })).toBe("waiting");
    ["cancelled", "expired", "refunded", ""].forEach(s => expect(bucketOf({ status: s })).toBe("cancelled"));
  });
});

describe("comissão da taxa de matrícula: percentual e valor", () => {
  it("percentual das configurações entre 1 e 100, 100 quando vazio ou inválido", () => {
    expect(defaultPctOf("40")).toBe(40);
    expect(defaultPctOf("0")).toBe(100);
    expect(defaultPctOf("")).toBe(100);
    expect(defaultPctOf("abc")).toBe(100);
    expect(defaultPctOf("250")).toBe(100);
    expect(defaultPctOf("0.5")).toBe(1);
    expect(defaultPctOf("-5")).toBe(1);
  });
  it("o split da cobrança só vale quando foi para a carteira", () => {
    expect(pctOf({ status: "paid", splitPct: "30", recipientCode: "abc" }, 50)).toBe(30);
    expect(pctOf({ status: "paid", splitPct: "30", recipientCode: null }, 50)).toBe(50);
    expect(pctOf({ status: "paid", splitPct: null, recipientCode: "abc" }, 50)).toBe(50);
  });
  it("vale o valor pago, senão o cobrado; arredonda no centavo", () => {
    expect(grossOf({ status: "paid", paidAmount: "99.9", amount: 120 })).toBe(99.9);
    expect(grossOf({ status: "pending", paidAmount: null, amount: "120" })).toBe(120);
    expect(grossOf({ status: "pending" })).toBe(0);
    expect(commissionOf(99.9, 33)).toBe(32.97);
    expect(commissionOf(100, 100)).toBe(100);
  });
});

describe("comissão da taxa de matrícula: totais", () => {
  it("conta e soma cada situação", () => {
    const s = summarize([
      { bucket: "received", commission: 10.1 },
      { bucket: "received", commission: 20.2 },
      { bucket: "owed", commission: 5 },
      { bucket: "cancelled", commission: 7 }
    ]);
    expect(s).toEqual({ received: { count: 2, total: 30.3 }, owed: { count: 1, total: 5 }, waiting: { count: 0, total: 0 }, cancelled: { count: 1, total: 7 } });
  });
  it("o resumo da pessoa deixa as canceladas de fora e usa o split da carteira", () => {
    const out = userSummary([
      { status: "paid", recipientCode: "abc", splitPct: 50, paidAmount: 100 },
      { status: "paid", recipientCode: null, paidAmount: 80 },
      { status: "pending", amount: 60 },
      { status: "cancelled", amount: 999 }
    ], 25);
    expect(out).toEqual({ received: { count: 1, total: 50 }, owed: { count: 1, total: 20 }, waiting: { count: 1, total: 15 } });
  });
});
