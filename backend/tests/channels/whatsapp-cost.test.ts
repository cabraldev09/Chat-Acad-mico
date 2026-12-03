import { describe, expect, it, vi } from "vitest";

vi.mock("../../src/database", () => ({ default: { query: vi.fn(), getDialect: () => "postgres" } }));
vi.mock("../../src/helpers/AppSettings", () => ({ getSetting: vi.fn(async (_k: string, fallback: string) => fallback), setSetting: vi.fn() }));

import { NO_POLO, whatsappCostOf } from "../../src/services/MarketingServices/CostPerEnrollment";

const polos = [{ id: 1, name: "Polo A" }, { id: 2, name: "Polo B" }];
const base = {
  numbers: [{ id: 10, name: "Oficial A" }, { id: 11, name: "Oficial B" }],
  freeLeft: new Map([[10, 990]]),
  freePerNumber: 1000,
  polos,
  rate: 5
};
const deliveries = [
  { whatsappId: 10, poloId: 1, messages: 4, usd: 0.2 },
  { whatsappId: 10, poloId: 2, messages: 2, usd: 0.1 },
  { whatsappId: 10, poloId: null, messages: 1, usd: 0.04 }
];
const ads = [{ poloId: 1, n: 3 }, { poloId: null, n: 1 }];

describe("aba WhatsApp do custo por matrícula", () => {
  it("gasto da Meta em reais por polo e por número, respostas grátis restantes e conversas de anúncio", () => {
    const r = whatsappCostOf({ ...base, deliveries, ads });
    expect(r.brl).toBe(1.7);
    expect(r.messages).toBe(7);
    expect(r.fromAds).toBe(4);
    expect(r.byPolo.map(p => [p.name, p.messages, p.brl, p.fromAds])).toEqual([["Polo A", 4, 1, 3], ["Polo B", 2, 0.5, 0], [NO_POLO, 1, 0.2, 1]]);
    expect(r.byNumber.map(n => [n.name, n.messages, n.brl, n.freeAnswersLeft])).toEqual([["Oficial A", 7, 1.7, 990], ["Oficial B", 0, 0, 1000]]);
  });

  it("a coordenação vê só os seus polos e os números que enviaram para eles", () => {
    const r = whatsappCostOf({ ...base, deliveries, ads, onlyPolos: [2] });
    expect(r.brl).toBe(0.5);
    expect(r.fromAds).toBe(0);
    expect(r.byPolo.map(p => p.name)).toEqual(["Polo B"]);
    expect(r.byNumber.map(n => [n.name, n.messages])).toEqual([["Oficial A", 2]]);
  });

  it("sem envio e sem anúncio, tudo zerado e os números da administração com a cota cheia", () => {
    const r = whatsappCostOf({ ...base, freeLeft: new Map(), deliveries: [], ads: [] });
    expect([r.brl, r.messages, r.fromAds, r.byPolo.length]).toEqual([0, 0, 0, 0]);
    expect(r.byNumber.map(n => n.freeAnswersLeft)).toEqual([1000, 1000]);
  });
});
