import { beforeEach, describe, expect, it, vi } from "vitest";
import fs from "node:fs";
import path from "node:path";

// ESP-021 2C: the slips on the QR number of each tutor, the rules without a database (simulated clock, fixed random)
const settings: Record<string, string> = {};
vi.mock("../../src/database", () => ({ default: { query: vi.fn(), getDialect: () => "postgres", transaction: vi.fn() } }));
vi.mock("../../src/services/CommercialServices/Detect", () => ({}));
vi.mock("../../src/helpers/AppSettings", () => ({
  getSetting: async (k: string, d = "") => (k in settings ? settings[k] : d),
  setSetting: async (k: string, v: string) => { settings[k] = v; }
}));
vi.mock("../../src/services/BilletServices/Batch", async importOriginal => ({ ...(await importOriginal<any>()), openBatchesChanged: vi.fn(async () => undefined) }));

import { cleanPace, DEFAULT_PACE, variantProblem, saveQrVariants, fillVariant, DRAFT_VARIANTS, variantsHash } from "../../src/services/BilletServices/QrSettings";
import { gapMs, nextWindowStart, inWindow, gateOf, pastDeadline, optOutPause, noAckPause, estimateOf, dailyCap } from "../../src/services/BilletServices/QrRules";
import { routeOf } from "../../src/services/BilletServices/QrChannel";
import { planOf, contentHashOf } from "../../src/services/BilletServices/Batch";
import { PROVIDER_METHODS } from "../../src/providers/WhatsApp/whatsappProvider";

const TZ = "America/Sao_Paulo";
const read = (p: string) => fs.readFileSync(path.resolve(__dirname, "../..", p), "utf8");
beforeEach(() => { Object.keys(settings).forEach(k => delete settings[k]); });

describe("ritmo do QR (item 4): limites, intervalo e horário", () => {
  it("o padrão é 45–120 s, 60 por dia, 15 por hora, pausa em 3 falhas, seg–sex 9h–18h", () => {
    expect(DEFAULT_PACE).toMatchObject({ gapMinS: 45, gapMaxS: 120, dailyLimit: 60, hourlyLimit: 15, pauseAfterFailures: 3, days: [1, 2, 3, 4, 5], start: "09:00", end: "18:00" });
  });
  it("recusa intervalo de 20 s, mínimo ≥ máximo e valores fora dos limites (critério 59)", () => {
    expect(() => cleanPace({ gapMinS: 20 })).toThrow("ERR_BILLET_QR_GAP");
    expect(() => cleanPace({ gapMinS: 120, gapMaxS: 120 })).toThrow("ERR_BILLET_QR_GAP");
    expect(() => cleanPace({ gapMaxS: 601 })).toThrow("ERR_BILLET_QR_GAP");
    expect(() => cleanPace({ dailyLimit: 151 })).toThrow("ERR_BILLET_QR_DAILY");
    expect(() => cleanPace({ hourlyLimit: 4 })).toThrow("ERR_BILLET_QR_HOURLY");
    expect(() => cleanPace({ pauseAfterFailures: 1 })).toThrow("ERR_BILLET_QR_FAILURES");
    expect(() => cleanPace({ days: [] })).toThrow("ERR_BILLET_QR_HOURS");
    expect(() => cleanPace({ start: "18:00", end: "09:00" })).toThrow("ERR_BILLET_QR_HOURS");
    expect(cleanPace({ gapMinS: 30, gapMaxS: 600, dailyLimit: 10 })).toMatchObject({ gapMinS: 30, gapMaxS: 600, dailyLimit: 10 });
  });
  it("10 intervalos com o aleatório fixado ficam entre 45 e 120 s, nunca abaixo de 45 (critério 59)", () => {
    const seq = [0, 0.1, 0.25, 0.5, 0.75, 0.9, 1, 0.33, 0.66, 0.05];
    const gaps = seq.map(r => gapMs(DEFAULT_PACE, 1000, () => r));
    gaps.forEach(g => { expect(g).toBeGreaterThanOrEqual(45000); expect(g).toBeLessThanOrEqual(120000); });
    expect(gaps[0]).toBe(45000);
    expect(gaps[6]).toBe(120000);
    expect(gapMs(DEFAULT_PACE, 1000, () => -5)).toBe(45000);
  });
  it("na fila às 18h01 de sexta → sai segunda às 9h; nada no sábado nem no domingo (critério 62)", () => {
    const friday1801 = new Date("2027-03-05T21:01:00Z");
    expect(inWindow(friday1801, DEFAULT_PACE, TZ)).toBe(false);
    expect(nextWindowStart(friday1801, DEFAULT_PACE, TZ).toISOString()).toBe("2027-03-08T12:00:00.000Z");
    expect(inWindow(new Date("2027-03-06T15:00:00Z"), DEFAULT_PACE, TZ)).toBe(false);
    expect(inWindow(new Date("2027-03-07T15:00:00Z"), DEFAULT_PACE, TZ)).toBe(false);
    expect(nextWindowStart(new Date("2027-03-06T15:00:00Z"), DEFAULT_PACE, TZ).toISOString()).toBe("2027-03-08T12:00:00.000Z");
    const monday10 = new Date("2027-03-08T13:00:00Z");
    expect(inWindow(monday10, DEFAULT_PACE, TZ)).toBe(true);
    expect(nextWindowStart(monday10, DEFAULT_PACE, TZ)).toBe(monday10);
  });
  it("limite diário: o menor entre o ajuste e o aquecimento do número; campanhas contam junto (critério 61)", () => {
    const now = new Date("2027-03-08T13:00:00Z");
    expect(dailyCap(60, 40)).toBe(40);
    const counts = { sentLastHour: 0, oldestInHour: null, coldLimit: 40 };
    expect(gateOf(now, DEFAULT_PACE, TZ, { ...counts, sentToday: 39 }).ok).toBe(true);
    const stop = gateOf(now, DEFAULT_PACE, TZ, { ...counts, sentToday: 40 });
    expect(stop).toMatchObject({ ok: false, why: "limite_diario" });
    // retoma no próximo horário válido: terça às 9h
    expect((stop as any).until.toISOString()).toBe("2027-03-09T12:00:00.000Z");
  });
  it("teto por hora: 15 numa mesma hora; a próxima só uma hora depois da mais antiga (critério 74)", () => {
    const now = new Date("2027-03-08T13:30:00Z");
    const oldest = new Date("2027-03-08T12:50:00Z");
    const g = gateOf(now, DEFAULT_PACE, TZ, { sentToday: 15, sentLastHour: 15, oldestInHour: oldest, coldLimit: 150 });
    expect(g).toMatchObject({ ok: false, why: "limite_hora" });
    expect((g as any).until.toISOString()).toBe("2027-03-08T13:50:00.000Z");
  });
  it("prazo: o boleto mensal ainda na fila depois do dia V não sai (critério 68)", () => {
    expect(pastDeadline("2027-03-10", new Date("2027-03-11T02:59:00Z"), TZ)).toBe(false);
    expect(pastDeadline("2027-03-10", new Date("2027-03-11T03:00:00Z"), TZ)).toBe(true);
  });
  it("estimativa: 200 alunos com limite 60 → 4 dias úteis, com aviso quando passa de V−1 (critério 68)", () => {
    const e = estimateOf(200, 60, "2027-03-05", "2027-03-10", DEFAULT_PACE);
    // sexta, segunda, terça, quarta
    expect(e).toEqual({ days: 4, finish: "2027-03-10", late: true });
    expect(estimateOf(200, 60, "2027-03-01", "2027-03-10", DEFAULT_PACE)).toEqual({ days: 4, finish: "2027-03-04", late: false });
  });
  it("pausa por SAIR/PARAR: 2 no dia ou mais de 5% do enviado; por falta de entrega: 5 seguidos depois de 2 h (critério 74)", () => {
    expect(optOutPause(1, 40)).toBe(false);
    expect(optOutPause(2, 100)).toBe(true);
    expect(optOutPause(1, 10)).toBe(true);
    const now = new Date("2027-03-08T18:00:00Z");
    const old = (h: number, delivered = false) => ({ sentAt: new Date(now.getTime() - h * 3600000), deliveredAt: delivered ? now : null });
    expect(noAckPause([old(2), old(2.1), old(2.2), old(2.3), old(2.4)], now)).toBe(true);
    expect(noAckPause([old(2), old(2.1), old(2.2, true), old(2.3), old(2.4)], now)).toBe(false);
    expect(noAckPause([old(1), old(2.1), old(2.2), old(2.3), old(2.4)], now)).toBe(false);
    expect(noAckPause([old(2), old(2.1), old(2.2), old(2.3)], now)).toBe(false);
  });
});

describe("variantes do texto (item 3, critério 65)", () => {
  it("recusa 8 ou mais dígitos seguidos, primeira linha de cobrança, caractere invisível e variável desconhecida", () => {
    expect(variantProblem("Olá, {{nome}}\nLinha 12345678")).toBe("numero_longo");
    expect(variantProblem("Boleto em atraso, {{nome}}\nsegue")).toBe("primeira_linha");
    expect(variantProblem("Olá​ {{nome}}")).toBe("caractere_invisivel");
    expect(variantProblem("Olá, {{cpf}}")).toBe("variavel");
    expect(variantProblem("")).toBe("tamanho");
    DRAFT_VARIANTS.forEach(v => expect(variantProblem(v)).toBeNull());
  });
  it("aceita de 3 a 5; o rascunho diz que veio do tutor e pede para conferir o beneficiário (C-08)", async () => {
    await expect(saveQrVariants(DRAFT_VARIANTS.slice(0, 2))).rejects.toThrow("ERR_BILLET_QR_VARIANTS_COUNT");
    await expect(saveQrVariants([...DRAFT_VARIANTS, "Olá {{nome}} 123456789"])).rejects.toThrow("ERR_BILLET_QR_VARIANT");
    expect(await saveQrVariants(DRAFT_VARIANTS)).toHaveLength(3);
    DRAFT_VARIANTS.forEach(v => { expect(v).toMatch(/tutor/); expect(v).toMatch(/benefici[aá]rio/); });
  });
  it("preenche só as variáveis conhecidas", () => {
    expect(fillVariant("Oi {{nome}}, {{mes}}: {{valor}} até {{vencimento}} ({{polo}})", { nome: "Ana", mes: "março de 2027", valor: "R$ 10,00", vencimento: "10/03/2027", polo: "Centro" }))
      .toBe("Oi Ana, março de 2027: R$ 10,00 até 10/03/2027 (Centro)");
  });
});

describe("canal de cada aluno (itens 1 e 2): só o número QR do próprio tutor", () => {
  const s = { responsibleUserId: 7 } as any;
  const c = { contactId: 3, phone: "5569999990001" };
  const tutor = { id: 7, whatsappId: 11 } as any;
  const conn = { id: 11, channel: "whatsapp", ownerId: 7, status: "CONNECTED", pairedAt: null, pairedNumber: "5569000000011" } as any;
  it("os casos de \"sem canal\" (critérios 56 e 71)", () => {
    expect(routeOf({ responsibleUserId: null } as any, c, undefined, undefined, false, true).noChannel).toBe("sem_tutor");
    expect(routeOf(s, c, { id: 7, whatsappId: null } as any, undefined, false, true).noChannel).toBe("tutor_sem_numero");
    expect(routeOf(s, c, tutor, { ...conn, ownerId: null }, false, true).noChannel).toBe("numero_nao_e_do_tutor");
    expect(routeOf(s, c, tutor, { ...conn, ownerId: 99 }, false, true).noChannel).toBe("numero_nao_e_do_tutor");
    expect(routeOf(s, c, tutor, { ...conn, channel: "whatsapp_cloud" }, false, true).noChannel).toBe("numero_nao_e_do_tutor");
    expect(routeOf(s, c, tutor, { ...conn, status: "DISCONNECTED" }, false, true).noChannel).toBe("numero_desconectado");
    expect(routeOf(s, c, tutor, conn, true, true).noChannel).toBe("numero_pausado");
    expect(routeOf(s, c, tutor, conn, false, false).noChannel).toBe("sem_conversa");
    expect(routeOf(s, c, tutor, conn, false, true)).toEqual({ tutorId: 7, whatsappId: 11, contactId: 3, noChannel: null });
  });
  const b = { id: 1, fileSha256: "aa", pdfAmountCents: 19900, pdfDueDate: "2027-03-10" } as any;
  const optIn = { id: 5, whatsappOptInAt: new Date(), whatsappOptInRevokedAt: null, whatsappOptInSource: "matricula" } as any;
  const contact = { contactId: 3, phone: "5569999990001", email: "a@exemplo.com", talkedBefore: true, optOut: false };
  const ok = { tutorId: 7, whatsappId: 11, contactId: 3, noChannel: null };
  it("no QR nunca vai pelo número oficial nem pela confirmação; sem canal fica só com e-mail", () => {
    expect(planOf(b, optIn, contact, true, "qr_tutor", ok)).toMatchObject({ whatsapp: "qr", tutorId: 7, senderId: 11, noChannel: null });
    const none = planOf(b, optIn, { ...contact, talkedBefore: false }, true, "qr_tutor", { ...ok, noChannel: "sem_conversa" });
    expect(none.whatsapp).toBeNull();
    expect(none.noChannel).toBe("sem_conversa");
    expect(none.email).toBe("a@exemplo.com");
    expect(planOf(b, { ...optIn, whatsappOptInAt: null }, contact, true, "qr_tutor", ok).whatsapp).toBeNull();
  });
  it("o hash muda com o tutor, o número e as variantes (C-02, B-24, critérios 65 e 71)", () => {
    const item = planOf(b, optIn, contact, true, "qr_tutor", ok);
    const t = { name: null, version: null };
    const qr = { channel: "qr_tutor" as const, variants: variantsHash(DRAFT_VARIANTS) };
    const h = contentHashOf("mensal", 1, t, [item], qr);
    expect(contentHashOf("mensal", 1, t, [{ ...item, tutorId: 8 }], qr)).not.toBe(h);
    expect(contentHashOf("mensal", 1, t, [{ ...item, senderId: 12 }], qr)).not.toBe(h);
    expect(contentHashOf("mensal", 1, t, [item], { ...qr, variants: variantsHash([...DRAFT_VARIANTS].reverse()) })).not.toBe(h);
    expect(contentHashOf("mensal", 1, t, [item], { channel: "oficial", variants: null })).not.toBe(h);
  });
});

describe("segurança do boleto na conversa (C-01, C-04, R-01 a R-03)", () => {
  it("\"apagar para mim\" existe no QR e chama delete(false), nunca delete(true) (critério 76)", () => {
    expect(PROVIDER_METHODS.wwebjs).toContain("deleteForMe");
    const src = read("src/providers/WhatsApp/Implementations/wwebjs.ts");
    const fn = src.slice(src.indexOf("const deleteForMe = async"), src.indexOf("const editMessage = async"));
    expect(fn).toMatch(/message\.delete\(false\)/);
    expect(fn).not.toMatch(/delete\(true\)/);
  });
  it("encaminhar e baixar de novo a mídia de um boleto são recusados no serviço, para todos os papéis (critério 77)", () => {
    const src = read("src/services/MessageServices/MessageActions.ts");
    expect(src.match(/ERR_BILLET_NO_FORWARD/g)?.length).toBe(2);
    expect(src).toMatch(/ERR_BILLET_MEDIA_ROUTE/);
  });
  it("o PDF da conversa abre só pela rota autenticada, com acesso à conversa; tutor, consultor, acadêmico e relacionamento recebem 403 (critério 75, atualizado pela ESP-024 D.2 e S-4)", () => {
    const routes = read("src/routes/messageRoutes.ts");
    expect(routes).toMatch(/messageRoutes\.get\("\/messages\/:messageId\/billet-pdf", isAuth, accessLogger\("messages\/billet-pdf"\), canReadMessage, messagePdf\)/);
    const ctl = read("src/controllers/BilletController.ts");
    const fn = ctl.slice(ctl.indexOf("export const messagePdf"));
    // only the administrator and the coordination (of the polo) open it: every other role, the tutor included, is refused
    expect(fn).toMatch(/!\["admin", "coordenacao"\]\.includes\(roleOf\(req\.user as any\)\)\) throw new AppError\("ERR_NO_PERMISSION", 403\)/);
  });
  it("o eco do envio não grava a mídia na pasta pública e o contexto da IA não lê o boleto (critérios 20 e 70)", () => {
    const h = read("src/handlers/handleWhatsappEvents.ts");
    expect(h.indexOf("billetEchoOf")).toBeLessThan(h.indexOf("const filename = await saveMediaFile(mediaPayload)"));
    expect(read("src/services/AiServices/RunAiAgent.ts")).toMatch(/financeBilletId: null/);
  });
  it("o envio usa uma cópia temporária fora da pasta pública, apagada no fim (C-01)", () => {
    const q = read("src/services/BilletServices/QrQueue.ts");
    expect(q).toMatch(/fs\.mkdtempSync\(path\.join\(os\.tmpdir\(\), "boleto-qr-"\)\)/);
    expect(q).toMatch(/finally \{\s*fs\.rmSync\(dir, \{ recursive: true, force: true \}\);/);
    expect(q).not.toMatch(/PUBLIC_DIR/);
  });
});
