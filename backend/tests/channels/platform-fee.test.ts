import { describe, expect, it } from "vitest";

import { feeAmount, platformFeeOf, splitWays } from "../../src/helpers/PlatformFee";

describe("taxa da plataforma (ESP-018)", () => {
  it("desligada sem PLATFORM_FEE_PCT (a operação do dono): nada muda", () => {
    expect(platformFeeOf({} as any)).toBeNull();
    expect(platformFeeOf({ PLATFORM_FEE_PCT: "" } as any)).toBeNull();
    expect(platformFeeOf({ PLATFORM_FEE_PCT: "0" } as any)).toBeNull();
    expect(platformFeeOf({ PLATFORM_FEE_PCT: "80", PLATFORM_PAYEE_CODE: "abc123" } as any)).toBeNull();
    expect(splitWays({ code: "CONSULTOR1", pct: 50 }, null)).toEqual([
      { repasses: [{ payeeCode: "CONSULTOR1", percentage: 5000 }], platformInSplit: false, consultantInSplit: true },
      { repasses: [], platformInSplit: false, consultantInSplit: false }
    ]);
  });
  it("consultor 50% e plataforma 5%: os dois recebedores no split, o resto fica com o cliente; se a Efí recusar, só o consultor; depois ninguém", () => {
    const fee = platformFeeOf({ PLATFORM_FEE_PCT: "5", PLATFORM_PAYEE_CODE: "DONO123456" } as any);
    expect(fee).toEqual({ pct: 5, payeeCode: "DONO123456" });
    const ways = splitWays({ code: "CONSULTOR1", pct: 50 }, fee);
    expect(ways[0]).toEqual({ repasses: [{ payeeCode: "CONSULTOR1", percentage: 5000 }, { payeeCode: "DONO123456", percentage: 500 }], platformInSplit: true, consultantInSplit: true });
    expect(ways.map(w => w.repasses.length)).toEqual([2, 1, 0]);
    expect(ways[1].platformInSplit).toBe(false);
  });
  it("a soma nunca passa de 100%: consultor com 100% fica com 95%", () => {
    const ways = splitWays({ code: "CONSULTOR1", pct: 100 }, { pct: 5, payeeCode: "DONO123456" });
    expect(ways[0].repasses.reduce((s, r) => s + r.percentage, 0)).toBe(10000);
    expect(ways[0].repasses[0].percentage).toBe(9500);
  });
  it("sem consultor com Wallet ID: só a plataforma; sem Wallet ID da plataforma: tudo a faturar", () => {
    expect(splitWays({ code: null, pct: 0 }, { pct: 5, payeeCode: "DONO123456" }).map(w => w.repasses)).toEqual([[{ payeeCode: "DONO123456", percentage: 500 }], []]);
    const noWallet = platformFeeOf({ PLATFORM_FEE_PCT: "5" } as any);
    expect(noWallet).toEqual({ pct: 5, payeeCode: "" });
    expect(splitWays(null, noWallet)).toEqual([{ repasses: [], platformInSplit: false, consultantInSplit: false }]);
  });
  it("7,82% (o padrão da plataforma): duas casas no split, centavos certos e a soma nunca passa de 100%", () => {
    const fee = platformFeeOf({ PLATFORM_FEE_PCT: "7,82", PLATFORM_PAYEE_CODE: "DONO123456" } as any);
    expect(fee).toEqual({ pct: 7.82, payeeCode: "DONO123456" });
    expect(platformFeeOf({ PLATFORM_FEE_PCT: "7.82", PLATFORM_PAYEE_CODE: "DONO123456" } as any)).toEqual(fee);
    const ways = splitWays({ code: "CONSULTOR1", pct: 100 }, fee);
    expect(ways[0].repasses).toEqual([{ payeeCode: "CONSULTOR1", percentage: 9218 }, { payeeCode: "DONO123456", percentage: 782 }]);
    expect(ways[0].repasses.reduce((s, r) => s + r.percentage, 0)).toBe(10000);
    expect(splitWays({ code: null, pct: 0 }, fee)[0].repasses).toEqual([{ payeeCode: "DONO123456", percentage: 782 }]);
    expect(feeAmount(150, 7.82)).toBe(11.73);
    expect(feeAmount(99.9, 7.82)).toBe(7.81);
    expect(feeAmount(200, 7.82)).toBe(15.64);
  });
  it("o valor dos 5% em centavos", () => {
    expect(feeAmount(150, 5)).toBe(7.5);
    expect(feeAmount(99.99, 5)).toBe(5);
    expect(feeAmount(200, 2.5)).toBe(5);
  });
});
