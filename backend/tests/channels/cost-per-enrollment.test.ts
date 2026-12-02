import { describe, expect, it, vi } from "vitest";

vi.mock("../../src/database", () => ({ default: { query: vi.fn(), getDialect: () => "postgres" } }));
vi.mock("../../src/helpers/AppSettings", () => ({ getSetting: vi.fn(async (_k: string, fallback: string) => fallback), setSetting: vi.fn() }));

import {
  CpeLead,
  NO_POLO,
  channelOfSource,
  computeCostPerEnrollment,
  periodOf,
  rowOf,
  splitCents,
  splitSpend
} from "../../src/services/MarketingServices/CostPerEnrollment";
import { adOfCloudReferral, adOfSocialReferral, adPatch } from "../../src/services/MarketingServices/AdReferral";

const META = "Meta Ads (Instagram e Facebook)";
const lead = (id: number, poloId: number | null, source = "Instagram", month = "2026-10", campaign: string | null = null): CpeLead =>
  ({ id, poloId, source, campaign, month, inPeriod: true });
const polos = [{ id: 1, name: "Polo A" }, { id: 2, name: "Polo B" }];

describe("divisão do gasto sem polo", () => {
  it("divide pela proporção dos leads novos de cada polo no canal e no mês", () => {
    const leads = [lead(1, 1), lead(2, 1), lead(3, 1), lead(4, 2), lead(5, 2), lead(6, 2, "Google")];
    const pieces = splitSpend({ id: 1, month: "2026-10", source: META, campaign: null, poloId: null, amount: 1000 }, leads);
    expect(pieces.map(p => [p.poloId, p.amount])).toEqual([[1, 600], [2, 400]]);
  });

  it("os centavos fecham exatamente o valor lançado", () => {
    const leads = [lead(1, 1), lead(2, 2), lead(3, 3)];
    const pieces = splitSpend({ id: 1, month: "2026-10", source: META, campaign: null, poloId: null, amount: 100 }, leads);
    expect(pieces.reduce((t, p) => t + Math.round(p.amount * 100), 0)).toBe(10000);
    expect(pieces.map(p => p.amount).sort()).toEqual([33.33, 33.33, 33.34]);
    expect(splitCents(10, [["a", 1], ["b", 1], ["c", 1]])).toEqual([["a", 4], ["b", 3], ["c", 3]]);
  });

  it("gasto com polo fica todo no polo; leads de outro mês não entram na divisão", () => {
    expect(splitSpend({ id: 1, month: "2026-10", source: META, campaign: null, poloId: 2, amount: 300 }, [lead(1, 1)])).toEqual([
      { channel: META, campaign: null, poloId: 2, amount: 300 }
    ]);
    const pieces = splitSpend({ id: 1, month: "2026-10", source: META, campaign: null, poloId: null, amount: 90 }, [lead(1, 1), lead(2, 2, "Instagram", "2026-09")]);
    expect(pieces.map(p => [p.poloId, p.amount])).toEqual([[1, 90]]);
  });

  it("canal sem leads fica em Sem polo", () => {
    const pieces = splitSpend({ id: 1, month: "2026-10", source: "Panfletos e outdoor", campaign: null, poloId: null, amount: 250 }, [lead(1, 1)]);
    expect(pieces).toEqual([{ channel: "Panfletos e outdoor", campaign: null, poloId: null, amount: 250 }]);
    const r = computeCostPerEnrollment({ leads: [lead(1, 1)], enrollments: [], spends: [{ id: 1, month: "2026-10", source: "Panfletos e outdoor", campaign: null, poloId: null, amount: 250 }], costs: [], polos });
    expect(r.byPolo.find(p => p.key === "none")).toMatchObject({ name: NO_POLO, adSpend: 250, leads: 0 });
  });

  it("gasto de campanha divide pelos leads da campanha", () => {
    const leads = [lead(1, 1, "Anúncio no WhatsApp", "2026-10", "Vestibular"), lead(2, 2), lead(3, 2)];
    const pieces = splitSpend({ id: 1, month: "2026-10", source: META, campaign: "Vestibular", poloId: null, amount: 500 }, leads);
    expect(pieces.map(p => [p.poloId, p.amount])).toEqual([[1, 500]]);
  });
});

describe("linhas do custo por matrícula", () => {
  it("sem matrícula não mostra custo por matrícula (nunca infinito)", () => {
    const r = rowOf("x", "X", 10, 0, 50000, 0);
    expect(r.costPerEnrollment).toBeNull();
    expect(r.totalCostPerEnrollment).toBeNull();
    expect(r.costPerLead).toBe(50);
    expect(r.conversion).toBe(0);
  });

  it("sem gasto mostra só leads e matrículas", () => {
    const r = rowOf("x", "X", 4, 1, 0, 0);
    expect(r).toMatchObject({ leads: 4, enrollments: 1, conversion: 25, adSpend: 0, costPerLead: null, costPerEnrollment: null, totalCostPerEnrollment: null });
  });

  it("por polo, canal, campanha e total, com os custos do sistema", () => {
    const leads = [lead(1, 1), lead(2, 1), lead(3, 1), lead(4, 2, "Facebook"), lead(5, 2, "WhatsApp", "2026-10", "Vestibular")];
    const r = computeCostPerEnrollment({
      leads,
      enrollments: [{ leadId: 1, poloId: 1, source: "Instagram", campaign: null }, { leadId: 4, poloId: 2, source: "Facebook", campaign: null }],
      spends: [
        { id: 1, month: "2026-10", source: META, campaign: null, poloId: null, amount: 1000 },
        { id: 2, month: "2026-10", source: META, campaign: null, poloId: 2, amount: 300 }
      ],
      costs: [{ leadId: 1, poloId: 1, source: "Instagram", campaign: null, brl: 5.4 }],
      polos
    });
    // Meta: 3 leads no polo A e 1 no polo B (o do WhatsApp não é do canal)
    expect(r.byPolo.find(p => p.key === "1")).toMatchObject({ name: "Polo A", leads: 3, enrollments: 1, adSpend: 750, costPerEnrollment: 750, systemCost: 5.4, totalCostPerEnrollment: 755.4 });
    expect(r.byPolo.find(p => p.key === "2")).toMatchObject({ name: "Polo B", leads: 2, enrollments: 1, adSpend: 550, costPerEnrollment: 550 });
    expect(r.total).toMatchObject({ leads: 5, enrollments: 2, adSpend: 1300, costPerEnrollment: 650, systemCost: 5.4, totalCost: 1305.4, totalCostPerEnrollment: 652.7 });
    expect(r.byChannel.find(c => c.key === META)).toMatchObject({ leads: 4, enrollments: 2, adSpend: 1300 });
    expect(r.byChannel.find(c => c.key === "WhatsApp")).toMatchObject({ leads: 1, adSpend: 0, costPerLead: null });
    expect(r.byCampaign).toEqual([expect.objectContaining({ key: "Vestibular", leads: 1, enrollments: 0, costPerEnrollment: null })]);
  });

  it("a coordenação vê só os seus polos, com a mesma parte da divisão", () => {
    const leads = [lead(1, 1), lead(2, 2), lead(3, 2), lead(4, 2)];
    const r = computeCostPerEnrollment({ leads, enrollments: [], spends: [{ id: 1, month: "2026-10", source: META, campaign: null, poloId: null, amount: 400 }], costs: [], polos, onlyPolos: [1] });
    expect(r.byPolo.map(p => [p.key, p.adSpend, p.leads])).toEqual([["1", 100, 1]]);
    expect(r.total).toMatchObject({ leads: 1, adSpend: 100 });
  });

  it("origem do lead vira canal: anúncio no WhatsApp é Meta Ads", () => {
    expect(channelOfSource("Anúncio no WhatsApp")).toBe(META);
    expect(channelOfSource("Google")).toBe("Google Ads");
    expect(channelOfSource("Indicação")).toBe("Indicação");
    expect(channelOfSource("")).toBe("Outro");
  });

  it("período: meses inteiros do gasto, no máximo 24 meses", () => {
    const p = periodOf({ from: "2026-10-15", to: "2026-11-03" }, "2026-12-02");
    expect(p).toMatchObject({ fromMonth: "2026-10", toMonth: "2026-11" });
    expect(periodOf({ from: "2026-11-03", to: "2026-10-15" }, "2026-12-02")).toBeNull();
    expect(periodOf({ from: "2024-01-01", to: "2026-10-15" }, "2026-12-02")).toBeNull();
    expect(periodOf({}, "2026-12-02")).toMatchObject({ from: "2026-12-01", to: "2026-12-02" });
  });
});

describe("anúncio que trouxe o lead", () => {
  const referral = { source_url: "https://fb.me/abc", source_id: "123", source_type: "ad", headline: "Vestibular 2027", body: "Inscreva-se", ctwa_clid: "CLID1" };

  it("lê o referral do WhatsApp e do Instagram", () => {
    expect(adOfCloudReferral(referral)).toEqual({ sourceId: "123", headline: "Vestibular 2027", sourceUrl: "https://fb.me/abc", sourceType: "ad", ctwaClid: "CLID1" });
    expect(adOfCloudReferral({ source_url: "javascript:alert(1)" })).toBeNull();
    expect(adOfCloudReferral(null)).toBeNull();
    expect(adOfSocialReferral({ ref: "x", source: "SHORTLINK" })).toBeNull();
    expect(adOfSocialReferral({ ad_id: "99", source: "ADS", ads_context_data: { ad_title: "Pós" } })).toMatchObject({ sourceId: "99", headline: "Pós" });
  });

  it("o primeiro anúncio vale; origem genérica vira Anúncio no WhatsApp; UTM só quando vazio", () => {
    const ad = adOfCloudReferral(referral)!;
    const p = adPatch({ source: "WhatsApp", utmSource: null as any, utmMedium: null as any, utmCampaign: null as any }, ad, "whatsapp_cloud")!;
    expect(p).toMatchObject({ source: "Anúncio no WhatsApp", utmSource: "meta", utmMedium: "anuncio_whatsapp", utmCampaign: "Vestibular 2027", adSourceId: "123", ctwaClid: "CLID1" });
    expect(adPatch({ source: "WhatsApp", adAt: new Date() }, ad, "whatsapp_cloud")).toBeNull();
    const kept = adPatch({ source: "Indicação", utmSource: "google", utmMedium: "cpc", utmCampaign: "Outra" }, ad, "whatsapp_cloud")!;
    expect(kept.source).toBeUndefined();
    expect(kept.utmSource).toBeUndefined();
    expect(kept.utmCampaign).toBeUndefined();
  });
});
