import { describe, expect, it, vi } from "vitest";

vi.mock("../../src/database", () => ({ default: { query: async () => [] } }));
vi.mock("../../src/models/ResellerBilling", () => ({ default: {} }));
vi.mock("../../src/models/ResellerInvoice", () => ({ default: {} }));
vi.mock("../../src/models/User", () => ({ default: {} }));

import { billingOn, daysLate, dueDateOf, invoiceTotal, monthlyFee, previousMonth } from "../../src/services/ResellerServices/Billing";
import { monthBounds } from "../../src/services/ResellerServices/Statement";

describe("fatura mensal dos clientes da revenda (ESP-018)", () => {
  it("mensalidade = valor por polo × o maior entre os polos e o mínimo", () => {
    expect(monthlyFee({ valorPorPolo: 100, minimoPolos: 2 }, 0)).toBe(200);
    expect(monthlyFee({ valorPorPolo: 100, minimoPolos: 2 }, 5)).toBe(500);
    expect(monthlyFee({ valorPorPolo: 89.9, minimoPolos: 1 }, 3)).toBe(269.7);
    expect(monthlyFee(null, 5)).toBe(0);
  });
  it("total = mensalidade + 5% a faturar − créditos dos estornos, nunca negativo", () => {
    expect(invoiceTotal(200, 7.5, 2.5)).toBe(205);
    expect(invoiceTotal(0, 1, 5)).toBe(0);
  });
  it("a fatura do mês vence no dia do cliente no mês seguinte", () => {
    expect(dueDateOf("2026-12", 10)).toBe("2027-01-10");
    expect(dueDateOf("2027-01", 31)).toBe("2027-02-28");
    expect(dueDateOf("2027-01", 0)).toBe("2027-02-10");
  });
  it("dias de atraso, mês anterior e limites do mês", () => {
    expect(daysLate("2027-01-10", new Date("2027-01-10T12:00:00Z"))).toBeLessThanOrEqual(0);
    expect(daysLate("2027-01-10", new Date("2027-01-26T12:00:00Z"))).toBe(15);
    expect(daysLate(null)).toBe(0);
    expect(previousMonth(new Date("2027-01-03T00:00:00Z"))).toBe("2026-12");
    expect(monthBounds("2026-12")).toEqual({ from: new Date("2026-12-01T00:00:00Z"), to: new Date("2027-01-01T00:00:00Z") });
    expect(() => monthBounds("2026-13")).toThrow();
  });
  it("desligada sem RESELLER_BILLING=on (a operação de hoje não gera fatura nenhuma)", () => {
    const old = { ...process.env };
    delete process.env.RESELLER_BILLING;
    expect(billingOn()).toBe(false);
    process.env.RESELLER_BILLING = "on";
    process.env.RESELLER_PANEL_DIR = "/tmp/x";
    expect(billingOn()).toBe(true);
    process.env = old;
  });
});
