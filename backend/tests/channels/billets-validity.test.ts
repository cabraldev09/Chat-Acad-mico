import { describe, expect, it } from "vitest";

import { INVALID_REASONS, NOT_VERIFIED_LABEL, REASON_LABEL, VALID_LABEL, ValidityFacts, approvalReason, validityOf } from "../../src/services/BilletServices/ValidityRules";

// ESP-024 B.4 and B.5 (PR 4a): when a slip may go to the student. The calendar is given by the test (example data only).
const SHA = "a".repeat(64);
const NOW = new Date("2027-03-10T15:00:00Z");
const TODAY = "2027-03-10"; // a Wednesday
const valid = (over: Partial<ValidityFacts> = {}): ValidityFacts => ({
  checkStatus: "ok", payStatus: "nao_verificado", paidInformedUntil: null, holdAt: null, canceledAt: null, supersededById: null,
  dueDate: "2027-03-20", fileSha256: SHA, pdfPresent: true, studentActive: true, poloSelected: true,
  approvals: [{ status: "aprovado", approvedSha256: SHA }], optOut: false, optIn: true, numberUsed: true, withinHours: null, ...over
});
const check = (over: Partial<ValidityFacts> = {}, today = TODAY, now = NOW, holidays: string[] = []) => validityOf(valid(over), today, now, holidays);

describe("billetValidity: boleto válido (critério 8)", () => {
  it("conferido, em lote aprovado, vencimento efetivo ≥ hoje, aluno ativo, polo selecionado, PDF, opt-in e número usado → válido", () => {
    const v = check();
    expect(v.valid).toBe(true);
    expect(v.reasons).toEqual([]);
    expect(v.labels).toEqual([VALID_LABEL, NOT_VERIFIED_LABEL]);
  });
  it("lote enviando ou concluído também vale (o dono já aprovou aquele conteúdo)", () => {
    for (const status of ["enviando", "concluido"]) expect(check({ approvals: [{ status, approvedSha256: SHA }] }).valid).toBe(true);
  });
  it("no dia do vencimento ainda vale", () => {
    expect(check({ dueDate: TODAY }).valid).toBe(true);
  });
  it("a resposta é só estado: nenhum PDF, link ou valor (critério 94)", () => {
    expect(Object.keys(check()).sort()).toEqual(["effectiveDueDate", "labels", "paymentVerified", "reasons", "valid"]);
  });
});

describe("uma condição inválida por teste, cada uma bloqueia (critério 9)", () => {
  const cases: Array<[string, Partial<ValidityFacts>, string]> = [
    ["payStatus = pago", { payStatus: "pago" }, "baixa_registrada"],
    ["pago informado vigente", { payStatus: "pago_informado", paidInformedUntil: "2027-03-20T00:00:00Z" }, "pago_informado"],
    ["em análise (holdAt)", { holdAt: "2027-03-01T00:00:00Z" }, "em_analise"],
    ["cancelado (canceledAt)", { canceledAt: "2027-03-01T00:00:00Z" }, "cancelado"],
    ["checkStatus = bloqueado", { checkStatus: "bloqueado" }, "bloqueado"],
    ["sem_boleto", { checkStatus: "sem_boleto" }, "sem_boleto"],
    ["conferir ainda não confirmado", { checkStatus: "conferir" }, "nao_conferido"],
    ["boleto substituído", { supersededById: 99 }, "substituido"],
    ["PDF purgado ou ausente", { pdfPresent: false }, "sem_pdf"],
    ["aluno inativo", { studentActive: false }, "aluno_inativo"],
    ["aluno sem situação importada no mês", { studentActive: null }, "aluno_inativo"],
    ["polo não selecionado", { poloSelected: false }, "polo_nao_selecionado"],
    ["lote pausado", { approvals: [{ status: "pausado", approvedSha256: SHA }] }, "fora_de_lote_aprovado"],
    ["lote cancelado", { approvals: [{ status: "cancelado", approvedSha256: SHA }] }, "fora_de_lote_aprovado"],
    ["lote recusado", { approvals: [{ status: "recusado", approvedSha256: null }] }, "fora_de_lote_aprovado"],
    ["lote em rascunho", { approvals: [{ status: "rascunho", approvedSha256: null }] }, "fora_de_lote_aprovado"],
    ["lote aguardando aprovação", { approvals: [{ status: "aguardando", approvedSha256: null }] }, "fora_de_lote_aprovado"],
    ["boleto fora de lote", { approvals: [] }, "fora_de_lote_aprovado"],
    ["o aluno pediu para sair (optOut)", { optOut: true }, "opt_out"],
    ["sem opt-in registrado", { optIn: false }, "sem_opt_in"],
    ["número que o aluno nunca usou", { numberUsed: false }, "numero_nao_usado"],
    ["fora do horário comercial do número", { withinHours: false }, "fora_do_horario"]
  ];
  for (const [name, over, reason] of cases) {
    it(name, () => {
      const v = check(over);
      expect(v.valid).toBe(false);
      expect(v.reasons).toEqual([reason]);
      expect(v.labels).toEqual([REASON_LABEL[reason as keyof typeof REASON_LABEL]]);
      expect(v.labels).not.toContain(VALID_LABEL);
    });
  }
  it("pago informado que já passou dos 14 dias não bloqueia mais", () => {
    expect(check({ payStatus: "pago_informado", paidInformedUntil: "2027-03-09T00:00:00Z" }).valid).toBe(true);
  });
  it("horário não consultado (sem número escolhido) não bloqueia; dentro do horário também não", () => {
    expect(check({ withinHours: null }).valid).toBe(true);
    expect(check({ withinHours: true }).valid).toBe(true);
  });
  it("todas as condições que falham aparecem, não só a primeira", () => {
    const v = check({ payStatus: "pago", optIn: false, approvals: [] });
    expect(v.reasons).toEqual(["baixa_registrada", "fora_de_lote_aprovado", "sem_opt_in"]);
  });
  it("toda razão tem um texto para a tela", () => {
    for (const r of INVALID_REASONS) expect(REASON_LABEL[r]).toMatch(/\S/);
  });
});

describe("\"válido\" nunca sem pagamento não verificado (critério 10)", () => {
  it("todo boleto válido devolve paymentVerified = false e o rótulo ao lado", () => {
    for (const status of ["aprovado", "enviando", "concluido"]) {
      for (const dueDate of [TODAY, "2027-03-11", "2027-04-30"]) {
        const v = check({ dueDate, approvals: [{ status, approvedSha256: SHA }] });
        expect(v.valid).toBe(true);
        expect(v.paymentVerified).toBe(false);
        expect(v.labels).toEqual([VALID_LABEL, NOT_VERIFIED_LABEL]);
      }
    }
  });
  it("só a baixa registrada diz pagamento verificado (e aí o boleto não é válido para enviar)", () => {
    const v = check({ payStatus: "pago" });
    expect(v.paymentVerified).toBe(true);
    expect(v.valid).toBe(false);
  });
});

describe("vencido é só o calendário (critério 11)", () => {
  it("vencimento ontem (dia útil) → vencido (sem confirmação de pagamento), e o estado de pagamento não muda", () => {
    const facts = valid({ dueDate: "2027-03-09" });
    const v = validityOf(facts, TODAY, NOW);
    expect(v.valid).toBe(false);
    expect(v.reasons).toEqual(["vencido"]);
    expect(v.labels).toEqual(["vencido (sem confirmação de pagamento)"]);
    expect(v.paymentVerified).toBe(false);
    // the facts are read only: nothing says "did not pay"
    expect(facts.payStatus).toBe("nao_verificado");
  });
  it("sem vencimento lido não é vencido: é boleto a conferir", () => {
    expect(check({ dueDate: null }).reasons).toEqual(["nao_conferido"]);
  });
});

describe("reconferência entre o clique e a fila (critério 12)", () => {
  it("válido no clique; marcado pago ou vencido antes do envio → a mesma função recusa, com o motivo", () => {
    expect(check().valid).toBe(true);
    expect(check({ payStatus: "pago" }).reasons).toEqual(["baixa_registrada"]);
    // the same slip read again the next morning, after its due date
    expect(validityOf(valid({ dueDate: TODAY }), "2027-03-11", new Date("2027-03-11T12:00:00Z")).reasons).toEqual(["vencido"]);
  });
});

describe("dia não útil e feriados (critério 13, B.5)", () => {
  const DUE_SATURDAY = "2027-03-13";
  it("vencimento no sábado → o efetivo é a segunda; válido no sábado e no domingo; vencido na terça de manhã", () => {
    expect(check({ dueDate: DUE_SATURDAY }, "2027-03-13", new Date("2027-03-13T12:00:00Z")).effectiveDueDate).toBe("2027-03-15");
    expect(check({ dueDate: DUE_SATURDAY }, "2027-03-13", new Date("2027-03-13T12:00:00Z")).valid).toBe(true);
    expect(check({ dueDate: DUE_SATURDAY }, "2027-03-14", new Date("2027-03-14T12:00:00Z")).valid).toBe(true);
    expect(check({ dueDate: DUE_SATURDAY }, "2027-03-15", new Date("2027-03-15T12:00:00Z")).valid).toBe(true);
    expect(check({ dueDate: DUE_SATURDAY }, "2027-03-16", new Date("2027-03-16T11:00:00Z")).reasons).toEqual(["vencido"]);
  });
  it("feriado na segunda (lista billets_holidays) → o efetivo vira a terça", () => {
    const holidays = ["2027-03-15"];
    expect(check({ dueDate: DUE_SATURDAY }, "2027-03-16", new Date("2027-03-16T11:00:00Z"), holidays).effectiveDueDate).toBe("2027-03-16");
    expect(check({ dueDate: DUE_SATURDAY }, "2027-03-16", new Date("2027-03-16T11:00:00Z"), holidays).valid).toBe(true);
    expect(check({ dueDate: DUE_SATURDAY }, "2027-03-17", new Date("2027-03-17T11:00:00Z"), holidays).reasons).toEqual(["vencido"]);
  });
});

describe("S-2: o PDF de hoje tem de ser o que o aprovador viu (critério 83)", () => {
  it("o administrador anexa outro PDF depois da aprovação → inválido, aguardando o aprovador", () => {
    const v = check({ fileSha256: "b".repeat(64) });
    expect(v.valid).toBe(false);
    expect(v.reasons).toEqual(["aguardando_aprovador"]);
    expect(v.labels[0]).toMatch(/aguardando o aprovador/);
  });
  it("aprovação sem o SHA guardado (desconhecido) não vale: falha fechada", () => {
    expect(check({ approvals: [{ status: "concluido", approvedSha256: null }] }).reasons).toEqual(["aguardando_aprovador"]);
    expect(check({ fileSha256: null }).reasons).toEqual(["aguardando_aprovador"]);
  });
  it("volta a valer quando um lote aprovado viu o PDF novo (por exemplo, o lote da 2ª via)", () => {
    const novo = "c".repeat(64);
    expect(check({ fileSha256: novo, approvals: [{ status: "concluido", approvedSha256: SHA }, { status: "aprovado", approvedSha256: novo }] }).valid).toBe(true);
  });
  it("um lote não aprovado com o SHA certo não conta", () => {
    expect(approvalReason([{ status: "aguardando", approvedSha256: SHA }], SHA)).toBe("fora_de_lote_aprovado");
    expect(approvalReason([{ status: "pausado", approvedSha256: SHA }, { status: "aprovado", approvedSha256: "d".repeat(64) }], SHA)).toBe("aguardando_aprovador");
  });
});
