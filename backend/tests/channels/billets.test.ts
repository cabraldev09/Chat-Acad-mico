import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";

// ESP-021 (Boletos): the rules that decide what is accepted, what is checked, who receives and what the owner approves, without a database.
const settings: Record<string, string> = {};
vi.mock("../../src/database", () => ({ default: { query: vi.fn(), getDialect: () => "postgres", transaction: vi.fn() } }));
vi.mock("../../src/services/CommercialServices/Detect", () => ({}));
vi.mock("../../src/helpers/AppSettings", () => ({
  getSetting: async (k: string, d = "") => (k in settings ? settings[k] : d),
  setSetting: async (k: string, v: string) => { settings[k] = v; }
}));

import { pdfProblem, readBillet, textOfPdf, normRgm, centsOf, isoOf, rgmOfFileName, checkBillet, MAX_PDF_BYTES } from "../../src/services/BilletServices/Parse";
import { DEFAULT_PARSE_RULES, assertApproverAccount, approverEmails } from "../../src/services/BilletServices/Settings";
import { planOf, contentHashOf } from "../../src/services/BilletServices/Batch";
import { templateProblem, variablesProblem, fillBilletVariables, billetFileName, bodyHashOf, BILLET_TEMPLATE_DRAFTS } from "../../src/services/BilletServices/Templates";
import { simplePdf } from "../../src/services/BilletServices/SamplePdf";
import { templatePayload } from "../../src/channels/meta";
import { billetScopeAllows } from "../../src/services/OutboundServices/Deliver";
import { SAMPLE_BILLET_PDF } from "../../src/services/CampaignServices/Templates";

const require = createRequire(import.meta.url);
const audit = require("../../scripts/audit-routes.js");

beforeEach(() => { Object.keys(settings).forEach(k => delete settings[k]); });

describe("PDF aceito (Parte 1, segurança)", () => {
  it("recusa vazio, grande, o que não é PDF e PDF com JavaScript, anexo ou ação", () => {
    expect(pdfProblem(Buffer.alloc(0))).toBe("arquivo vazio");
    expect(pdfProblem(Buffer.concat([Buffer.from("%PDF-1.4\n"), Buffer.alloc(MAX_PDF_BYTES)]))).toBe("maior que 2 MB");
    expect(pdfProblem(Buffer.from("PK\u0003\u0004 zip"))).toBe("não é um PDF");
    for (const name of ["JavaScript", "JS", "EmbeddedFile", "Launch", "RichMedia", "XFA"]) {
      expect(pdfProblem(Buffer.from(`%PDF-1.4\n1 0 obj<</S/${name}>>endobj`))).toMatch(/JavaScript, anexo/);
    }
    expect(pdfProblem(simplePdf(["Boleto"]))).toBeNull();
    expect(pdfProblem(SAMPLE_BILLET_PDF)).toBeNull();
  });
});

describe("leitura do boleto: três layouts sintéticos e um sem texto", () => {
  const layouts: Array<[string, string[]]> = [
    ["layout A (rótulos com dois pontos)", ["Instituicao de Ensino Ficticia", "RGM: 1234567-8", "Vencimento: 10/02/2027", "Valor do documento: R$ 1.234,56"]],
    ["layout B (Matrícula nº e Valor cobrado)", ["Mensalidade 02/2027", "Matricula n. 12345678", "Valor cobrado R$ 199,90", "Vencimento 15/02/2027"]],
    ["layout C (RA e Valor a pagar, ordem trocada)", ["Valor a pagar 89,00", "Vencimento - 05/03/2027", "RA 98.765.432"]]
  ];
  const expected = [
    { rgm: "12345678", amountCents: 123456, dueDate: "2027-02-10" },
    { rgm: "12345678", amountCents: 19990, dueDate: "2027-02-15" },
    { rgm: "98765432", amountCents: 8900, dueDate: "2027-03-05" }
  ];
  layouts.forEach(([name, lines], i) => {
    it(name, async () => {
      const text = await textOfPdf(simplePdf(lines));
      expect(readBillet(text, DEFAULT_PARSE_RULES)).toEqual(expected[i]);
    });
  });
  it("PDF sem texto (imagem): nada lido, vai para conferir", async () => {
    const text = await textOfPdf(simplePdf([], { drawOnly: true }));
    const reading = readBillet(text, DEFAULT_PARSE_RULES);
    expect(reading).toEqual({ rgm: null, amountCents: null, dueDate: null });
    expect(checkBillet({ reading, cycleMonth: "2027-02", cyclePoloId: 1, duplicate: false, owner: null }).status).toBe("conferir");
  });
  it("valores e datas: só formato brasileiro e data real", () => {
    expect(centsOf("1.234,56")).toBe(123456);
    expect(centsOf("1234,5")).toBeNull();
    expect(isoOf("31/02/2027")).toBeNull();
    expect(isoOf("28/02/2027")).toBe("2027-02-28");
    expect(normRgm(" 12.345-6 ")).toBe("123456");
    expect(rgmOfFileName("pasta/12345678.pdf")).toBe("12345678");
    expect(rgmOfFileName("boleto final.pdf")).toBeNull();
  });
});

describe("conferência do boleto (Parte 1, item 6)", () => {
  const reading = { rgm: "123", amountCents: 19900, dueDate: "2027-02-10" };
  const owner = { id: 7, poloId: 1, active: true };
  const base = { reading, cycleMonth: "2027-02", cyclePoloId: 1, duplicate: false, owner };
  it("ok só com tudo certo", () => { expect(checkBillet(base)).toEqual({ status: "ok", reason: null }); });
  it("bloqueia o PDF repetido, de outro polo ou de outro aluno", () => {
    expect(checkBillet({ ...base, duplicate: true }).status).toBe("bloqueado");
    expect(checkBillet({ ...base, owner: { ...owner, poloId: 2 } }).status).toBe("bloqueado");
    expect(checkBillet({ ...base, fileOwnerId: 8 }).status).toBe("bloqueado");
    // the duplicate wins over everything else
    expect(checkBillet({ ...base, duplicate: true, owner: null }).reason).toMatch(/repetido/);
  });
  it("manda conferir: campo faltando, RGM sem aluno, aluno não ativo, valor zerado, vencimento fora", () => {
    expect(checkBillet({ ...base, reading: { ...reading, dueDate: null } }).reason).toMatch(/vencimento/);
    expect(checkBillet({ ...base, owner: null }).status).toBe("conferir");
    expect(checkBillet({ ...base, owner: { ...owner, active: false } }).reason).toMatch(/ativos/);
    expect(checkBillet({ ...base, reading: { ...reading, dueDate: "2027-03-10" } }).status).toBe("ok");
    expect(checkBillet({ ...base, reading: { ...reading, dueDate: "2027-04-10" } }).status).toBe("conferir");
    expect(checkBillet({ ...base, reading: { ...reading, dueDate: "2027-01-31" } }).status).toBe("conferir");
  });
});

describe("plano de envio de cada aluno (D3) e o conteúdo aprovado", () => {
  const b = { id: 1, fileSha256: "aa", pdfAmountCents: 19900, pdfDueDate: "2027-02-10" } as any;
  const optIn = { id: 5, whatsappOptInAt: new Date(), whatsappOptInRevokedAt: null, whatsappOptInSource: "matricula" } as any;
  const noOptIn = { id: 5, whatsappOptInAt: null, whatsappOptInRevokedAt: null, whatsappOptInSource: null } as any;
  const contact = { contactId: 1, phone: "5569999999999", email: "a@exemplo.com", talkedBefore: true, optOut: false };
  it("WhatsApp só com opt-in, sem opt-out e com número; número que nunca conversou pede a confirmação antes", () => {
    expect(planOf(b, optIn, contact, true).whatsapp).toBe("whatsapp");
    expect(planOf(b, optIn, { ...contact, talkedBefore: false }, true).whatsapp).toBe("confirmacao");
    expect(planOf(b, noOptIn, contact, true).whatsapp).toBeNull();
    expect(planOf(b, { ...optIn, whatsappOptInRevokedAt: new Date() }, contact, true).whatsapp).toBeNull();
    expect(planOf(b, optIn, { ...contact, optOut: true }, true).whatsapp).toBeNull();
  });
  it("e-mail só com o e-mail do CRM configurado; sem canal fica de fora com o motivo", () => {
    expect(planOf(b, noOptIn, contact, true).email).toBe("a@exemplo.com");
    const out = planOf(b, noOptIn, contact, false);
    expect(out.email).toBeNull();
    expect(out.reason).toMatch(/sem opt-in/);
  });
  it("o hash muda com o valor, o destino, a origem do opt-in e o modelo; não muda com a ordem", () => {
    const items = [planOf(b, optIn, contact, true), planOf({ ...b, id: 2, fileSha256: "bb" }, optIn, contact, true)];
    const t = { name: "boleto_mensalidade_v1", version: "v1" };
    const h = contentHashOf("mensal", 1, t, items);
    expect(contentHashOf("mensal", 1, t, [...items].reverse())).toBe(h);
    expect(contentHashOf("mensal", 1, t, [{ ...items[0], amountCents: 1 }, items[1]])).not.toBe(h);
    expect(contentHashOf("mensal", 1, t, [{ ...items[0], phone: "5569888888888" }, items[1]])).not.toBe(h);
    expect(contentHashOf("mensal", 1, t, [{ ...items[0], optInSource: "admin" }, items[1]])).not.toBe(h);
    expect(contentHashOf("mensal", 1, { ...t, version: "v2" }, items)).not.toBe(h);
    expect(contentHashOf("mensal", 1, t, [{ ...items[0], sha: "cc" }, items[1]])).not.toBe(h);
  });
});

describe("modelos dos boletos (3A, 3C) e variáveis (O-04)", () => {
  const body = BILLET_TEMPLATE_DRAFTS.mensal.body;
  const t = { name: "boleto_mensalidade_v1", language: "pt_BR", category: "UTILITY", body, params: 5, headerFormat: "DOCUMENT" };
  const sub = [{ name: t.name, bodyHash: bodyHashOf(body), approvedText: body }];
  it("aceita só o modelo aprovado, Utilidade, 5 variáveis, PDF no cabeçalho e enviado pelo CRM com o texto aprovado", () => {
    expect(templateProblem("mensal", t, sub)).toBeNull();
    expect(templateProblem("mensal", undefined, sub)).toMatch(/não está aprovado/);
    expect(templateProblem("mensal", { ...t, category: "MARKETING" }, sub)).toMatch(/MARKETING/);
    expect(templateProblem("mensal", { ...t, params: 6 }, sub)).toMatch(/variável/);
    expect(templateProblem("mensal", { ...t, headerFormat: null }, sub)).toMatch(/cabeçalho/);
    expect(templateProblem("mensal", t, [])).toMatch(/submissão/);
    expect(templateProblem("mensal", { ...t, body: `${body} x` }, sub)).toMatch(/submissão/);
    expect(templateProblem("mensal", t, [{ ...sub[0], approvedText: "" }])).toMatch(/texto aprovado/);
    expect(templateProblem("confirmacao", { ...t, params: 1, headerFormat: "DOCUMENT" }, sub)).toMatch(/não leva cabeçalho/);
  });
  it("as variáveis seguem o padrão; fora dele o envio é recusado", () => {
    const { params } = fillBilletVariables({ name: "Ana Maria Souza", month: "2027-01", amountCents: 19900, dueDate: "2027-01-10", polo: "Centro" });
    expect(params).toEqual(["Ana", "janeiro/2027", "R$ 199,00", "10/01/2027", "Centro"]);
    expect(variablesProblem(params, ["Centro"])).toBeNull();
    expect(variablesProblem(params, ["Norte"])).toMatch(/polo/);
    expect(variablesProblem(["Ana\nx", ...params.slice(1)], ["Centro"])).toMatch(/quebra de linha/);
    expect(variablesProblem(["12345678901", ...params.slice(1)], ["Centro"])).toMatch(/8 ou mais dígitos/);
    expect(variablesProblem([params[0], params[1], "199", params[3], params[4]], ["Centro"])).toMatch(/valor/);
  });
  it("o nome do PDF não leva nome, RGM nem CPF", () => {
    expect(billetFileName("2027-03")).toBe("boleto-marco-2027.pdf");
  });
  it("sem cabeçalho, o envio de modelo é igual ao de antes; com documento, o cabeçalho vem primeiro", () => {
    expect(templatePayload({ name: "x", language: "pt_BR", params: ["a"] })).toEqual({ name: "x", language: { code: "pt_BR" }, components: [{ type: "body", parameters: [{ type: "text", text: "a" }] }] });
    expect(templatePayload({ name: "x", language: "", params: [] })).toEqual({ name: "x", language: { code: "pt_BR" }, components: [] });
    const withDoc = templatePayload({ name: "x", language: "pt_BR", params: ["a"], header: { type: "document", mediaId: "m1", filename: "boleto-marco-2027.pdf" } });
    expect(withDoc.components[0]).toEqual({ type: "header", parameters: [{ type: "document", document: { id: "m1", filename: "boleto-marco-2027.pdf" } }] });
  });
});

describe("escopo dos boletos no envio (3A): só os modelos salvos, só com a chave ligada", () => {
  it("libera só com allowScope billets, a chave ligada e o nome salvo", async () => {
    const tpl = { name: "boleto_mensalidade_v1", language: "pt_BR", params: [] };
    expect(await billetScopeAllows({ allowScope: "billets", template: tpl } as any)).toBe(false);
    settings.billets_templates_enabled = "true";
    expect(await billetScopeAllows({ allowScope: "billets", template: tpl } as any)).toBe(false);
    settings.billet_templates = JSON.stringify({ mensal: { name: "boleto_mensalidade_v1" } });
    expect(await billetScopeAllows({ allowScope: "billets", template: tpl } as any)).toBe(true);
    expect(await billetScopeAllows({ allowScope: null, template: tpl } as any)).toBe(false);
    expect(await billetScopeAllows({ allowScope: "billets", template: { ...tpl, name: "promo_marketing" } } as any)).toBe(false);
  });
});

describe("aprovadores (Parte 2): conta de aprovador só por aprovador", () => {
  const prev = process.env.BILLET_APPROVER_EMAILS;
  beforeEach(() => { process.env.BILLET_APPROVER_EMAILS = "dono@exemplo.com, Outro@Exemplo.com"; });
  afterEach(() => { process.env.BILLET_APPROVER_EMAILS = prev; });
  it("lê a lista do ambiente", () => { expect(approverEmails()).toEqual(["dono@exemplo.com", "outro@exemplo.com"]); });
  it("um administrador comum não cria nem edita a conta de um aprovador; o sistema e outro aprovador podem", () => {
    expect(() => assertApproverAccount("dono@exemplo.com", "admin@exemplo.com")).toThrow();
    expect(() => assertApproverAccount("DONO@exemplo.com", null)).toThrow();
    expect(() => assertApproverAccount("dono@exemplo.com", "outro@exemplo.com")).not.toThrow();
    expect(() => assertApproverAccount("dono@exemplo.com", undefined)).not.toThrow();
    expect(() => assertApproverAccount("consultor@exemplo.com", "admin@exemplo.com")).not.toThrow();
  });
});

describe("rotas dos boletos: só o administrador altera; a coordenação só lê", () => {
  const file = path.resolve(__dirname, "../../src/routes/billetRoutes.ts");
  const rows = audit.routesOf(fs.readFileSync(file, "utf8"), "billetRoutes.ts");
  const src = fs.readFileSync(file, "utf8").split("\n").filter(l => /^r\.(get|post|put|delete)\(/.test(l));
  it("toda rota que altera tem isSystemAdmin, menos a decisão (billetApprover); nenhuma usa isAdmin ou isManager", () => {
    expect(rows.length).toBe(src.length);
    for (const line of src) {
      expect(line).not.toMatch(/\bisAdmin\b|\bisManager\b/);
      if (/^r\.get\(/.test(line)) continue;
      if (/\/decision"/.test(line)) expect(line).toMatch(/billetApprover/);
      // "the student says they paid" (ESP-024 C.4): the coordination of the polo and the administrator, only a warning that changes nothing
      else if (/\/items\/:id\/claim"/.test(line)) expect(line).toMatch(/billetReader, Billets\.claim/);
      // the desk (ESP-024 6a): only asks the tutor to send; the permission is read from the database on every request
      else if (/\/billets\/desk\/tickets\/:ticketId\/ask-tutor"/.test(line)) expect(line).toMatch(/billetDesk, canReadTicket/);
      // "Pedir nova 2ª via" (ESP-024 B.9, 4b): the coordination of the polo and the administrator (the controller checks the role, billetFrom the
      // polo); it only records a request, nothing goes to the student
      else if (/\/items\/:id\/refresh-request"/.test(line)) expect(line).toMatch(/billetReader, Billets\.refreshRequest/);
      else expect(line).toMatch(/isSystemAdmin/);
    }
  });
  it("a área fica atrás da chave (billetsArea) e as configurações não", () => {
    for (const line of src) {
      if (/"\/billets/.test(line)) expect(line).toMatch(/billetsArea/);
      if (/"\/billet-settings/.test(line)) expect(line).not.toMatch(/billetsArea/);
    }
  });
  it("criar e remover modelos da Meta é só do administrador (3C)", () => {
    const extra = fs.readFileSync(path.resolve(__dirname, "../../src/routes/extraRoutes.ts"), "utf8").split("\n");
    const writes = extra.filter(l => /^r\.(post|delete)\("\/meta\/templates/.test(l));
    expect(writes.length).toBe(3);
    writes.forEach(l => expect(l).toMatch(/isSystemAdmin/));
  });
});

describe("regra do RGM: palavra inteira", () => {
  it("não confunde 'para 2027' com RA", () => {
    expect(readBillet("Pague para 20270210 no banco", DEFAULT_PARSE_RULES).rgm).toBeNull();
    expect(readBillet("RA: 2027-0210", DEFAULT_PARSE_RULES).rgm).toBe("20270210");
  });
});

import { keysProblem, splitStatus, siaaPhone } from "../../src/services/BilletServices/Relation";
import { statusMatches, activeStatuses } from "../../src/services/BilletServices/Settings";

describe("relação do SIAA (WACDREL19): o que o servidor confere de novo", () => {
  it("só as chaves da lista: cpf (ou qualquer outra) recusa o corpo inteiro, dizendo só o nome da chave", () => {
    const ok = { siaaCode: "1893", term: "2026/2", fileSha256: "a".repeat(64), rows: [{ line: 4, rgm: "900001", name: "X", phone: "", email: "", statusCode: "0", statusText: "Em Curso" }] };
    expect(keysProblem(ok)).toBeNull();
    expect(keysProblem({ ...ok, replace: true })).toBeNull();
    expect(keysProblem({ ...ok, rows: [{ ...ok.rows[0], cpf: "01234567891" }] })).toBe("cpf");
    expect(keysProblem({ ...ok, cpfs: [] })).toBe("cpfs");
    expect(keysProblem({ ...ok, rows: [{ ...ok.rows[0], grupo: "x" }] })).toBe("grupo");
    expect(keysProblem([])).toBe("corpo");
  });
  it("situação: '0 - Em Curso' vira código e texto; sem o padrão, só texto", () => {
    expect(splitStatus("0 - Em Curso")).toEqual({ code: "0", text: "Em Curso" });
    expect(splitStatus("3 -  Trancado ")).toEqual({ code: "3", text: "Trancado" });
    expect(splitStatus("Formado")).toEqual({ code: "", text: "Formado" });
    expect(splitStatus("")).toEqual({ code: "", text: "" });
  });
  it("celular: +55 com 10 ou 11 dígitos, + com 12 ou 13 começando com 55; o resto é inválido, sem palpite", () => {
    expect(siaaPhone("69999990000")).toEqual({ phone: "+5569999990000", invalid: false });
    expect(siaaPhone("69999990000.0")).toEqual({ phone: "+5569999990000", invalid: false });
    expect(siaaPhone("6.999999E+10")).toEqual({ phone: "+5569999990000", invalid: false });
    expect(siaaPhone("2190000023")).toEqual({ phone: "+552190000023", invalid: false });
    expect(siaaPhone("5511900000009")).toEqual({ phone: "+5511900000009", invalid: false });
    expect(siaaPhone("+55 11 90000-0001")).toEqual({ phone: "+5511900000001", invalid: false });
    expect(siaaPhone("999990000").invalid).toBe(true);
    expect(siaaPhone("").invalid).toBe(true);
    expect(siaaPhone("4411900000009").invalid).toBe(true);
  });
  it("ativo pelo padrão: só o código 0 (Em Curso); a lista aceita código, texto ou os dois", async () => {
    expect(await activeStatuses()).toEqual(["0"]);
    expect(statusMatches(["0"], "0", "Em Curso")).toBe(true);
    expect(statusMatches(["0"], "3", "Trancado")).toBe(false);
    expect(statusMatches(["0"], "", "Formado")).toBe(false);
    expect(statusMatches(["em curso"], "0", "Em Curso")).toBe(true);
    expect(statusMatches(["0 - Em Curso"], "0", "Em Curso")).toBe(true);
    expect(statusMatches([], "0", "Em Curso")).toBe(false);
  });
  it("a rota da importação não recebe arquivo (sem multer nem upload)", () => {
    const line = fs.readFileSync(path.resolve(__dirname, "../../src/routes/billetRoutes.ts"), "utf8").split("\n").find(l => l.includes('"/billets/cycles/:month/:poloId/statuses"'))!;
    expect(line).toBeTruthy();
    expect(line).not.toMatch(/multer|Upload|upload|\.array\(|\.single\(/);
  });
});
