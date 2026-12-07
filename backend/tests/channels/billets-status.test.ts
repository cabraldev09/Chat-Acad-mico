import { describe, expect, it } from "vitest";

import { BilletFacts, PAID_INFORMED_DAYS, effectiveDueDate, effectivePayStatus, paymentCounts, situationOf, addDays } from "../../src/services/BilletServices/StatusRules";

// ESP-024 C.3 / B.4: the state of a slip. The calendar is given by the test. RULE OF GOLD: "pago" only with a recorded payment; "vencido" is the
// calendar alone and never says "did not pay".
const NOW = new Date("2027-03-12T15:00:00Z");
const TODAY = "2027-03-12"; // a Friday
const base = (over: Partial<BilletFacts> = {}): BilletFacts => ({ checkStatus: "ok", payStatus: "nao_verificado", paidInformedUntil: null, holdAt: null, canceledAt: null, dueDate: "2027-03-20", sent: false, ...over });
const sit = (over: Partial<BilletFacts> = {}, holidays: string[] = []) => situationOf(base(over), TODAY, NOW, holidays);

describe("situação do boleto (derivada, nunca inventa pago)", () => {
  it("do mais cedo ao mais tarde: aguardando → registrado → enviado", () => {
    expect(sit({ checkStatus: "conferir" })).toBe("aguardando");
    expect(sit({ checkStatus: "bloqueado" })).toBe("aguardando");
    expect(sit({ checkStatus: "sem_boleto", dueDate: null })).toBe("aguardando");
    expect(sit()).toBe("registrado");
    expect(sit({ sent: true })).toBe("enviado");
  });
  it("só vira pago com a baixa registrada (payStatus = pago); nenhum outro dado, nem enviado, nem vencido, nem o passar do tempo, vira pago", () => {
    expect(sit({ payStatus: "pago" })).toBe("pago");
    for (const over of [{ sent: true }, { dueDate: "2027-01-01", sent: true }, { dueDate: "2020-01-01" }, { payStatus: "nao_verificado", sent: true }]) {
      expect(sit(over)).not.toBe("pago");
    }
  });
  it("vencido é só o calendário: vencimento anterior a hoje, sem baixa → vencido_sem_confirmacao (conferido, enviado ou não); no dia do vencimento ainda não", () => {
    expect(sit({ dueDate: "2027-03-11", sent: true })).toBe("vencido_sem_confirmacao");
    expect(sit({ dueDate: "2027-03-11" })).toBe("vencido_sem_confirmacao");
    expect(sit({ dueDate: TODAY, sent: true })).toBe("enviado");
    // a slip that is not registered has no due date to count
    expect(sit({ checkStatus: "conferir", dueDate: "2027-03-01" })).toBe("aguardando");
  });
  it("pago e pago informado ganham do vencido; cancelado ganha de tudo; em análise ganha do vencido, não do pago", () => {
    const old = { dueDate: "2027-01-10", sent: true };
    expect(sit({ ...old, payStatus: "pago" })).toBe("pago");
    expect(sit({ ...old, payStatus: "pago_informado", paidInformedUntil: "2027-03-20T00:00:00Z" })).toBe("pago_informado");
    expect(sit({ ...old, holdAt: "2027-03-01T00:00:00Z" })).toBe("em_analise");
    expect(sit({ ...old, holdAt: "2027-03-01T00:00:00Z", payStatus: "pago" })).toBe("pago");
    expect(sit({ ...old, payStatus: "pago", canceledAt: "2027-03-02T00:00:00Z" })).toBe("cancelado");
  });
  it("pago informado vale 14 dias: depois volta a não verificado (e o vencimento volta a contar)", () => {
    expect(PAID_INFORMED_DAYS).toBe(14);
    const informed = { payStatus: "pago_informado", paidInformedUntil: "2027-03-12T14:00:00Z" };
    expect(effectivePayStatus(informed, NOW)).toBe("nao_verificado");
    expect(effectivePayStatus({ ...informed, paidInformedUntil: "2027-03-12T16:00:00Z" }, NOW)).toBe("pago_informado");
    expect(sit({ ...informed, dueDate: "2027-03-01", sent: true })).toBe("vencido_sem_confirmacao");
    expect(effectivePayStatus({ payStatus: "pago", paidInformedUntil: null }, NOW)).toBe("pago");
    expect(effectivePayStatus({ payStatus: null, paidInformedUntil: null }, NOW)).toBe("nao_verificado");
  });
});

describe("vencimento efetivo (B.5)", () => {
  it("sábado, domingo e feriado passam para o próximo dia útil; dia útil fica", () => {
    expect(effectiveDueDate("2027-03-13")).toBe("2027-03-15"); // saturday
    expect(effectiveDueDate("2027-03-14")).toBe("2027-03-15"); // sunday
    expect(effectiveDueDate("2027-03-12")).toBe("2027-03-12");
    expect(effectiveDueDate("2027-03-15", ["2027-03-15"])).toBe("2027-03-16");
    expect(effectiveDueDate("2027-03-12", ["2027-03-12", "2027-03-15"])).toBe("2027-03-16"); // friday holiday, then the weekend, then a holiday monday
    expect(effectiveDueDate(null)).toBeNull();
    expect(effectiveDueDate("x")).toBeNull();
    expect(addDays("2027-03-31", 1)).toBe("2027-04-01");
  });
  it("um vencimento de sábado ainda não venceu na sexta-feira seguinte... nem no domingo: vence na terça (efetivo segunda)", () => {
    const f = base({ dueDate: "2027-03-13", sent: true });
    expect(situationOf(f, "2027-03-15", NOW)).toBe("enviado");
    expect(situationOf(f, "2027-03-16", NOW)).toBe("vencido_sem_confirmacao");
    expect(situationOf(f, "2027-03-16", NOW, ["2027-03-15"])).toBe("enviado");
  });
});

describe("contagens por polo", () => {
  it("só os boletos que existem; pagoInformado não entra no valor pago; cancelado não entra no total", () => {
    const c = paymentCounts([
      { situation: "pago", amountCents: 10000, sent: true },
      { situation: "pago", amountCents: 5000, sent: false },
      { situation: "pago_informado", amountCents: 7000, sent: true },
      { situation: "enviado", amountCents: 20000, sent: true },
      { situation: "registrado", amountCents: 3000, sent: false },
      { situation: "vencido_sem_confirmacao", amountCents: 4000, sent: true },
      { situation: "em_analise", amountCents: 1000, sent: true },
      { situation: "cancelado", amountCents: 9000, sent: false },
      { situation: "aguardando", amountCents: null, sent: false }
    ]);
    expect(c).toEqual({ total: 9, enviados: 5, pagos: 2, pagoInformado: 1, pendentes: 2, vencidosSemConfirmacao: 1, emAnalise: 1, cancelados: 1, aguardando: 1, totalCents: 50000, paidCents: 15000 });
    expect(paymentCounts([]).total).toBe(0);
  });
});
