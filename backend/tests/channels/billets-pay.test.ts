import fs from "fs";
import path from "path";
import { describe, expect, it, vi } from "vitest";

vi.mock("../../src/database", () => ({ default: { transaction: vi.fn(), query: vi.fn(), getDialect: () => "postgres", models: {} } }));
vi.mock("../../src/models/Billet", () => ({ default: {} }));
vi.mock("../../src/models/BilletPayment", () => ({ default: {} }));
vi.mock("../../src/models/BilletEvent", () => ({ default: {} }));
vi.mock("../../src/models/BilletSend", () => ({ default: {} }));
vi.mock("../../src/models/BilletAccessLog", () => ({ default: {} }));
vi.mock("../../src/models/User", () => ({ default: {} }));
vi.mock("../../src/models/Setting", () => ({ default: {} }));
vi.mock("../../src/services/BilletServices/Batch", () => ({ approverUsers: vi.fn(async () => []), billetsChanged: vi.fn(async () => undefined) }));
vi.mock("../../src/helpers/AppSettings", () => ({ getSetting: vi.fn(async (_k: string, f = "") => f), setSetting: vi.fn() }));

import { paidDayOf, reasonOf } from "../../src/services/BilletServices/Pay";
import { blockReason } from "../../src/services/BilletServices/StatusRules";

// ESP-024 C.4 (PR 1b): the pieces of the manual actions that need no database
const NOW = new Date("2027-03-12T15:00:00Z");
const fail = (fn: () => unknown) => { try { fn(); } catch (e: any) { return e.message; } return null; };

describe("motivo e data da baixa manual", () => {
  it("o motivo é obrigatório (5 a 300 caracteres, espaços acertados) e nunca tem CPF", () => {
    expect(reasonOf("  Pagamento   conferido no banco ")).toBe("Pagamento conferido no banco");
    for (const bad of [undefined, null, "", "    ", "oi", "x".repeat(301)]) expect(fail(() => reasonOf(bad)), String(bad)).toBe("ERR_BILLET_REASON");
    for (const withCpf of ["Pago, CPF 123.456.789-09", "cpf 12345678909 conferido", "12345678909 foi o pago", "Pago (123 456 789 09) ok"]) expect(fail(() => reasonOf(withCpf)), withCpf).toBe("ERR_BILLET_REASON_CPF");
    // an amount or a date is not a CPF
    expect(reasonOf("Pago R$ 199,00 em 05/03/2027 no balcão")).toContain("199,00");
  });
  it("a data do pagamento: hoje por padrão, um dia real, nunca no futuro", () => {
    expect(paidDayOf(undefined, "2027-03-12")).toBe("2027-03-12");
    expect(paidDayOf("", "2027-03-12")).toBe("2027-03-12");
    expect(paidDayOf("2027-03-12", "2027-03-12")).toBe("2027-03-12");
    expect(paidDayOf("2026-12-31", "2027-03-12")).toBe("2026-12-31");
    for (const bad of ["2027-03-13", "2027-02-30", "12/03/2027", "2027-3-1", "amanhã", "1999-12-31"]) expect(fail(() => paidDayOf(bad, "2027-03-12")), bad).toBe("ERR_BILLET_PAID_DAY");
  });
});

describe("o que impede o envio e o lembrete (C.4)", () => {
  const f = (over: any = {}) => ({ payStatus: "nao_verificado", paidInformedUntil: null, holdAt: null, canceledAt: null, supersededById: null, ...over });
  it("cancelado, substituído, pago, pago informado vigente e em análise impedem; o resto não", () => {
    expect(blockReason(f(), NOW)).toBeNull();
    expect(blockReason(f({ canceledAt: "2027-03-01T00:00:00Z" }), NOW)).toBe("boleto_cancelado");
    expect(blockReason(f({ supersededById: 9 }), NOW)).toBe("boleto_cancelado");
    expect(blockReason(f({ payStatus: "pago" }), NOW)).toBe("baixa_registrada");
    expect(blockReason(f({ payStatus: "pago_informado", paidInformedUntil: "2027-03-20T00:00:00Z" }), NOW)).toBe("pago_informado");
    expect(blockReason(f({ holdAt: "2027-03-01T00:00:00Z" }), NOW)).toBe("em_analise");
  });
  it("o pago informado vencido não impede mais, e desfazer a baixa (voltar a nao_verificado) reabilita", () => {
    expect(blockReason(f({ payStatus: "pago_informado", paidInformedUntil: "2027-03-12T14:00:00Z" }), NOW)).toBeNull();
    expect(blockReason(f({ payStatus: "pago" }), NOW)).not.toBeNull();
    expect(blockReason(f({ payStatus: "nao_verificado", paidAt: null }), NOW)).toBeNull();
  });
  it("o lote, a leitura do lote e o momento do envio usam a mesma regra", () => {
    const root = path.resolve(__dirname, "../..");
    const read = (rel: string) => fs.readFileSync(path.join(root, rel), "utf8");
    expect(read("src/services/BilletServices/Batch.ts")).toMatch(/!blockReason\(b, now\)\)\.map\(b =>/);
    expect(read("src/services/BilletServices/Batch.ts")).toMatch(/!held\.has\(b\.id\) && !blockReason\(b, now\)/);
    const q = read("src/services/BilletServices/QrQueue.ts");
    expect(q).toMatch(/const stopped = blockReason\(billet, new Date\(\)\);\n\s+if \(stopped\) \{\n\s+await finish\(row, "cancelado", stopped\);/);
    // before the opt-out and the channel are looked at, and after the file is known to exist
    expect(q.indexOf("const stopped = blockReason")).toBeGreaterThan(q.indexOf('await finish(row, "falhou", "sem_pdf")'));
    expect(q.indexOf("const stopped = blockReason")).toBeLessThan(q.indexOf("everything checked again at the moment of the send"));
  });
});

describe("as ações de pagamento nas rotas", () => {
  it("cada ação de pagamento é do administrador, a do aluno que diz que pagou é do leitor (coordenação e administrador, conferido no controlador) e a trilha é do administrador", () => {
    const routes = fs.readFileSync(path.resolve(__dirname, "../../src/routes/billetRoutes.ts"), "utf8");
    for (const act of ["payment", "payment/undo", "paid-informed", "hold", "hold/release", "cancel"]) expect(routes).toMatch(new RegExp(`r\\.post\\("/billets/items/:id/${act.replace("/", "\\/")}", isAuth, billetsArea, isSystemAdmin,`));
    expect(routes).toMatch(/r\.post\("\/billets\/items\/:id\/claim", isAuth, billetsArea, billetReader, Billets\.claim\)/);
    expect(routes).toMatch(/r\.get\("\/billets\/items\/:id\/events", isAuth, billetsArea, isSystemAdmin,/);
    const ctl = fs.readFileSync(path.resolve(__dirname, "../../src/controllers/BilletController.ts"), "utf8");
    const claim = ctl.slice(ctl.indexOf("export const claim"), ctl.indexOf("export const events"));
    expect(claim).toMatch(/!\["admin", "coordenacao"\]\.includes\(roleOf\(req\.user as any\)\)\) throw new AppError\("ERR_NO_PERMISSION", 403\)/);
    expect(claim.indexOf("ERR_NO_PERMISSION")).toBeLessThan(claim.indexOf("billetFrom(req)"));
  });
});
