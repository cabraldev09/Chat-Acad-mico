import { createHash } from "crypto";
import { beforeEach, describe, expect, it, vi } from "vitest";

const settings: Record<string, string> = {};
const secrets: Record<string, string> = {};
const rows: any[] = [];
const leads: Record<number, any> = {};

vi.mock("../../src/database", () => ({ default: { query: vi.fn(), getDialect: () => "postgres" } }));
vi.mock("../../src/helpers/AppSettings", () => ({
  getSetting: vi.fn(async (k: string, fallback: string) => (k in settings ? settings[k] : fallback)),
  setSetting: vi.fn(async (k: string, v: string) => { settings[k] = v; })
}));
vi.mock("../../src/helpers/SecretSettings", () => ({
  getSecretSetting: vi.fn(async (k: string, fallback = "") => secrets[k] || fallback),
  setSecretSetting: vi.fn(async (k: string, v: string) => { secrets[k] = v; })
}));
vi.mock("../../src/helpers/TransactionContext", () => ({ afterCommit: vi.fn() }));
vi.mock("../../src/models/Lead", () => ({ default: { findByPk: vi.fn(async (id: number) => leads[id] || null) } }));
vi.mock("../../src/models/Payment", () => ({ default: { findAll: vi.fn(async () => [{ id: 3, status: "paid", amount: "99.90", paidAmount: "89.90", paidAt: new Date() }]) } }));
vi.mock("../../src/models/Whatsapp", () => ({ default: { findAll: vi.fn(async () => []) } }));
vi.mock("../../src/models/MetaConversionEvent", () => ({
  default: {
    findOne: vi.fn(async ({ where }: any) => rows.find(r => r.eventId === where.eventId) || null),
    create: vi.fn(async (v: any) => {
      if (rows.some(r => r.eventId === v.eventId)) { const e: any = new Error("dup"); e.name = "SequelizeUniqueConstraintError"; throw e; }
      const row = { id: rows.length + 1, ...v };
      rows.push(row);
      return row;
    })
  }
}));

import {
  backoffMs, buildConversionEvent, capiReady, eventIdFor, fbcOf, metaEmail, metaPhone, queueConversion, queueWebsiteLead, sha256
} from "../../src/services/MarketingServices/MetaConversions";

const hex = (v: string) => createHash("sha256").update(v).digest("hex");
const base = { eventName: "Purchase" as const, eventId: "enroll-7", eventTime: new Date("2026-12-01T12:00:00Z"), ctwaClid: "ARAkLkA8rmlFeiCktEJQ-QTwRiyYHAFDLMNDBH0CD3qpjd0HR4irJ6LEkR7JwFF4XvnO2E4Nx0-eM-GABDLOPaOdRMv-_zfUQ2a" };

describe("evento da API de Conversões", () => {
  it("monta a compra com ctwa_clid, canal do WhatsApp, valor em reais e event_id", () => {
    const e = buildConversionEvent({ ...base, consent: false, value: 89.9, phone: "(69) 99999-0000" });
    expect(e).toMatchObject({
      event_name: "Purchase", event_id: "enroll-7", event_time: 1796126400, action_source: "business_messaging", messaging_channel: "whatsapp",
      user_data: { ctwa_clid: base.ctwaClid }, custom_data: { currency: "BRL", value: 89.9 }
    });
  });

  it("sem consentimento, nem telefone nem e-mail vão, nem como hash", () => {
    const e = buildConversionEvent({ ...base, consent: false, phone: "69999990000", email: "Ana@Exemplo.com" });
    expect(e.user_data.ph).toBeUndefined();
    expect(e.user_data.em).toBeUndefined();
    expect(JSON.stringify(e)).not.toMatch(/99999|exemplo/i);
  });

  it("com consentimento, telefone e e-mail vão só como SHA-256 do valor normalizado", () => {
    const e = buildConversionEvent({ ...base, consent: true, phone: "(69) 99999-0000", email: "  Ana@Exemplo.COM " });
    expect(e.user_data.ph).toEqual([hex("5569999990000")]);
    expect(e.user_data.em).toEqual([hex("ana@exemplo.com")]);
    expect(JSON.stringify(e)).not.toMatch(/99999-0000|5569999990000|exemplo/i);
  });

  it("normaliza telefone e e-mail antes do hash", () => {
    expect(metaPhone("+55 (69) 99999-0000")).toBe("5569999990000");
    expect(metaPhone("123")).toBeNull();
    expect(metaEmail(" X@Y.COM ")).toBe("x@y.com");
    expect(metaEmail("sem-arroba")).toBeNull();
    expect(sha256("abc")).toBe(hex("abc"));
  });

  it("o evento de lead não leva valor", () => {
    const e = buildConversionEvent({ ...base, eventName: "Lead", eventId: "lead-7", consent: false });
    expect(e.custom_data).toBeUndefined();
    expect(eventIdFor("Lead", 7)).toBe("lead-7");
    expect(eventIdFor("Purchase", 7)).toBe("enroll-7");
  });

  it("espera mais a cada falha, até 6 horas", () => {
    expect(backoffMs(1)).toBe(60000);
    expect(backoffMs(2)).toBe(240000);
    expect(backoffMs(20)).toBe(6 * 3600000);
  });
});

describe("fila", () => {
  beforeEach(() => {
    rows.length = 0;
    Object.keys(settings).forEach(k => delete settings[k]);
    Object.keys(secrets).forEach(k => delete secrets[k]);
    leads[7] = { id: 7, phone: "5569999990000", email: "ana@exemplo.com", consentAt: new Date(), ctwaClid: base.ctwaClid };
    leads[8] = { id: 8, phone: "5569999990001", email: null, consentAt: null, ctwaClid: null };
  });

  it("desligado, ou sem o código ou o token, nada entra na fila", async () => {
    expect(await queueConversion("Purchase", 7)).toBeNull();
    settings.meta_capi_enabled = "true";
    settings.meta_capi_dataset_id = "123456789";
    expect(capiReady({ enabled: true, datasetId: "123456789", token: "" })).toBe(false);
    expect(await queueConversion("Purchase", 7)).toBeNull();
    expect(rows).toHaveLength(0);
  });

  it("ligado: uma única compra por lead, com o valor pago, mesmo chamada duas vezes", async () => {
    settings.meta_capi_enabled = "true";
    settings.meta_capi_dataset_id = "123456789";
    secrets.meta_capi_token = "EAAB-token-de-teste-123456";
    const first = await queueConversion("Purchase", 7);
    const second = await queueConversion("Purchase", 7);
    expect(rows).toHaveLength(1);
    expect(second).toBe(first);
    const payload = JSON.parse(rows[0].payload);
    expect(payload.event_id).toBe("enroll-7");
    expect(payload.custom_data.value).toBe(89.9);
    expect(rows[0].payload).not.toContain("5569999990000");
  });

  it("lead que não veio de anúncio (sem ctwa_clid) não gera evento", async () => {
    settings.meta_capi_enabled = "true";
    settings.meta_capi_dataset_id = "123456789";
    secrets.meta_capi_token = "EAAB-token-de-teste-123456";
    expect(await queueConversion("Purchase", 8)).toBeNull();
    expect(rows).toHaveLength(0);
  });
});

describe("lead dos formulários do site (action_source website)", () => {
  const on = () => {
    settings.meta_capi_enabled = "true";
    settings.meta_capi_dataset_id = "123456789";
    secrets.meta_capi_token = "EAAB-token-de-teste-123456";
  };
  const page = { sourceUrl: "https://app.exemplo.test/p/polo-centro", userAgent: "Mozilla/5.0 (iPhone) Safari/604.1" };

  beforeEach(() => {
    rows.length = 0;
    Object.keys(settings).forEach(k => delete settings[k]);
    Object.keys(secrets).forEach(k => delete secrets[k]);
    leads[20] = { id: 20, phone: "5569999990020", email: "bia@exemplo.com", consentAt: new Date(), ctwaClid: null, fbclid: "IwAR0abc123" };
    leads[21] = { id: 21, phone: "5569999990021", email: null, consentAt: null, ctwaClid: null, fbclid: "IwAR0abc123" };
    leads[22] = { id: 22, phone: "5569999990022", email: null, consentAt: new Date(), ctwaClid: null, fbclid: null };
  });

  it("monta o evento do site: action_source website, endereço da página, fbc e navegador, sem ctwa nem canal de mensagem", () => {
    const e = buildConversionEvent({
      eventName: "Lead", eventId: "lead-20", eventTime: new Date("2026-12-01T12:00:00Z"), source: "website", sourceUrl: page.sourceUrl,
      userAgent: page.userAgent, fbc: "fb.1.1796126400000.IwAR0abc123", phone: "5569999990020", consent: true
    });
    expect(e).toMatchObject({ event_name: "Lead", event_id: "lead-20", action_source: "website", event_source_url: page.sourceUrl });
    expect(e.user_data).toMatchObject({ fbc: "fb.1.1796126400000.IwAR0abc123", client_user_agent: page.userAgent, ph: [hex("5569999990020")] });
    expect(e.messaging_channel).toBeUndefined();
    expect(e.user_data.ctwa_clid).toBeUndefined();
    expect(e.user_data.client_ip_address).toBeUndefined();
    expect(fbcOf("IwAR0abc123", 1796126400000)).toBe("fb.1.1796126400000.IwAR0abc123");
    expect(fbcOf(null, 1)).toBeNull();
  });

  it("CAPI ligada e consentimento: entra um Lead do site com fbc e o endereço da página", async () => {
    on();
    const row = await queueWebsiteLead(20, page);
    expect(row).toBeTruthy();
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ eventId: "lead-20", eventName: "Lead", leadId: 20, status: "pending" });
    const payload = JSON.parse(rows[0].payload);
    expect(payload.action_source).toBe("website");
    expect(payload.event_source_url).toBe(page.sourceUrl);
    expect(payload.user_data.fbc).toMatch(/^fb\.1\.\d{13}\.IwAR0abc123$/);
    expect(payload.user_data.client_user_agent).toBe(page.userAgent);
    expect(payload.user_data.ph).toEqual([hex("5569999990020")]);
    expect(rows[0].payload).not.toContain("5569999990020");
    expect(rows[0].payload).not.toContain("exemplo.com\"");
  });

  it("sem fbclid ainda vai, com o telefone em hash, sem fbc", async () => {
    on();
    await queueWebsiteLead(22, page);
    const payload = JSON.parse(rows[0].payload);
    expect(payload.user_data.fbc).toBeUndefined();
    expect(payload.user_data.ph).toEqual([hex("5569999990022")]);
  });

  it("sem consentimento, ou com a CAPI desligada, nada entra na fila", async () => {
    expect(await queueWebsiteLead(20, page)).toBeNull();
    on();
    expect(await queueWebsiteLead(21, page)).toBeNull();
    expect(rows).toHaveLength(0);
  });

  it("nunca duplica: o mesmo lead de novo, ou um lead que já teve o evento do anúncio, fica com um só", async () => {
    on();
    const first = await queueWebsiteLead(20, page);
    const second = await queueWebsiteLead(20, { ...page, sourceUrl: "https://app.exemplo.test/curso/11-pedagogia" });
    expect(second).toBe(first);
    leads[7] = { id: 7, phone: "5569999990000", email: null, consentAt: new Date(), ctwaClid: base.ctwaClid, fbclid: "IwAR0x" };
    await queueConversion("Lead", 7);
    await queueWebsiteLead(7, page);
    expect(rows.map(r => r.eventId)).toEqual(["lead-20", "lead-7"]);
    expect(JSON.parse(rows[1].payload).action_source).toBe("business_messaging");
  });

  it("o caminho do anúncio (ctwa) continua igual", async () => {
    on();
    leads[7] = { id: 7, phone: "5569999990000", email: null, consentAt: null, ctwaClid: base.ctwaClid, fbclid: "IwAR0x" };
    await queueConversion("Lead", 7);
    const payload = JSON.parse(rows[0].payload);
    expect(payload).toMatchObject({ action_source: "business_messaging", messaging_channel: "whatsapp", user_data: { ctwa_clid: base.ctwaClid } });
    expect(payload.event_source_url).toBeUndefined();
    expect(payload.user_data.fbc).toBeUndefined();
  });
});
