import { describe, expect, it } from "vitest";

import { fallbackPlans, planRepasses, poloPctOf, splitFits } from "../../src/helpers/FeeSplit";

// The split of the enrollment fee at Efí (docs: dev.efipay.com.br/docs/api-cobrancas/split-de-pagamento): several accounts per item,
// percentage in hundredths (2500 = 25%), the sum never above 100% (what is left stays with the account that issues the charge), never 0%
// and never two repasses to the same account in the same item.

describe("repasse da taxa de matrícula: consultor e polo", () => {
  it("consultor e polo com conta: um repasse para cada, em centésimos; o resto fica com a instituição", () => {
    const plan = planRepasses({ code: "CONSULTOR1", pct: 30 }, { code: "POLO000001", pct: 20 });
    expect(plan.repasses).toEqual([
      { payeeCode: "CONSULTOR1", percentage: 3000 },
      { payeeCode: "POLO000001", percentage: 2000 }
    ]);
    expect(plan).toMatchObject({ consultantPct: 30, poloPct: 20, capped: false });
  });

  it("sem conta do consultor, só o polo recebe a parte dele (a do consultor fica com a instituição)", () => {
    const plan = planRepasses({ code: null, pct: 30 }, { code: "POLO000001", pct: 20 });
    expect(plan.repasses).toEqual([{ payeeCode: "POLO000001", percentage: 2000 }]);
    expect(plan).toMatchObject({ consultantPct: 0, poloPct: 20 });
  });

  it("polo sem conta ou sem percentual: só o consultor, como antes", () => {
    expect(planRepasses({ code: "CONSULTOR1", pct: 100 }, { code: null, pct: 20 }).repasses).toEqual([{ payeeCode: "CONSULTOR1", percentage: 10000 }]);
    expect(planRepasses({ code: "CONSULTOR1", pct: 100 }, { code: "POLO000001", pct: 0 }).repasses).toEqual([{ payeeCode: "CONSULTOR1", percentage: 10000 }]);
    expect(planRepasses({ code: "CONSULTOR1", pct: 100 }, null).repasses).toEqual([{ payeeCode: "CONSULTOR1", percentage: 10000 }]);
  });

  it("ninguém com conta: nenhum repasse (a Efí não aceita repasse de 0%)", () => {
    expect(planRepasses({ code: null, pct: 100 }, { code: null, pct: 20 }).repasses).toEqual([]);
  });

  it("a soma nunca passa de 100% (a Efí recusaria a cobrança): a parte do polo é reduzida e o caso fica marcado", () => {
    const plan = planRepasses({ code: "CONSULTOR1", pct: 90 }, { code: "POLO000001", pct: 20 });
    expect(plan.repasses).toEqual([
      { payeeCode: "CONSULTOR1", percentage: 9000 },
      { payeeCode: "POLO000001", percentage: 1000 }
    ]);
    expect(plan).toMatchObject({ poloPct: 10, capped: true });
    const full = planRepasses({ code: "CONSULTOR1", pct: 100 }, { code: "POLO000001", pct: 20 });
    expect(full.repasses).toEqual([{ payeeCode: "CONSULTOR1", percentage: 10000 }]);
    expect(full).toMatchObject({ poloPct: 0, capped: true });
  });

  it("a mesma conta para o consultor e o polo vira um repasse só, com a soma (a Efí não aceita dois para a mesma conta)", () => {
    const plan = planRepasses({ code: "MESMACONTA", pct: 30 }, { code: "mesmaconta", pct: 20 });
    expect(plan.repasses).toEqual([{ payeeCode: "MESMACONTA", percentage: 5000 }]);
  });

  it("código inválido conta como sem conta", () => {
    expect(planRepasses({ code: "x y", pct: 30 }, { code: "ab", pct: 20 }).repasses).toEqual([]);
  });
});

describe("repasse da taxa de matrícula: quando a Efí recusa um Wallet ID", () => {
  it("tenta sem o polo, depois sem o consultor, por fim sem repasse", () => {
    const plan = planRepasses({ code: "CONSULTOR1", pct: 30 }, { code: "POLO000001", pct: 20 });
    expect(fallbackPlans(plan).map(p => p.repasses.map(r => r.payeeCode))).toEqual([["CONSULTOR1"], ["POLO000001"], []]);
  });
  it("com um repasse só, a única saída é sem repasse", () => {
    expect(fallbackPlans(planRepasses({ code: "CONSULTOR1", pct: 30 }, null)).map(p => p.repasses.length)).toEqual([0]);
  });
});

describe("percentual do polo e a soma com o consultor", () => {
  it("percentual do polo de 0 a 99, inteiro", () => {
    expect(poloPctOf("20")).toBe(20);
    expect(poloPctOf("")).toBe(0);
    expect(poloPctOf("abc")).toBe(0);
    expect(poloPctOf("12.6")).toBe(13);
    expect(poloPctOf("-3")).toBe(0);
    expect(poloPctOf("150")).toBe(99);
  });
  it("consultor e polo juntos cabem em 100%", () => {
    expect(splitFits(80, 20)).toBe(true);
    expect(splitFits(100, 0)).toBe(true);
    expect(splitFits(100, 1)).toBe(false);
  });
});

// ESP-018 junto com o repasse ao polo: a taxa da plataforma (a revenda) entra no mesmo split da taxa de matrícula. A plataforma reserva a
// porcentagem dela, o consultor fica com o que sobra da dele, e o polo com o que sobra depois dos dois. Quando a Efí recusa um Wallet ID,
// sai primeiro a plataforma (a taxa vira "a faturar"), depois o polo, depois o consultor, por fim ninguém.
describe("repasse da taxa de matrícula: consultor, polo e plataforma", () => {
  const platform = { code: "PLATAFORMA1", pct: 5 };

  it("os três com conta: consultor, polo e plataforma, em centésimos", () => {
    const plan = planRepasses({ code: "CONSULTOR1", pct: 30 }, { code: "POLO000001", pct: 20 }, platform);
    expect(plan.repasses).toEqual([
      { payeeCode: "CONSULTOR1", percentage: 3000 },
      { payeeCode: "POLO000001", percentage: 2000 },
      { payeeCode: "PLATAFORMA1", percentage: 500 }
    ]);
    expect(plan).toMatchObject({ consultantPct: 30, poloPct: 20, platformCode: "PLATAFORMA1", platformPct: 5, capped: false });
  });

  it("sem plataforma o resultado é o de antes (nada muda para quem não é revenda)", () => {
    const without = planRepasses({ code: "CONSULTOR1", pct: 30 }, { code: "POLO000001", pct: 20 });
    expect(planRepasses({ code: "CONSULTOR1", pct: 30 }, { code: "POLO000001", pct: 20 }, null)).toEqual(without);
    expect(without).toMatchObject({ platformCode: null, platformPct: 0 });
  });

  it("consultor em 100%: a plataforma reserva a dela e o consultor fica com o resto; o polo não cabe", () => {
    const plan = planRepasses({ code: "CONSULTOR1", pct: 100 }, { code: "POLO000001", pct: 20 }, platform);
    expect(plan.repasses).toEqual([
      { payeeCode: "CONSULTOR1", percentage: 9500 },
      { payeeCode: "PLATAFORMA1", percentage: 500 }
    ]);
    expect(plan).toMatchObject({ consultantPct: 100, poloCode: null, poloPct: 0, capped: true });
  });

  it("a soma nunca passa de 100%: o polo é reduzido ao que sobra depois do consultor e da plataforma", () => {
    const plan = planRepasses({ code: "CONSULTOR1", pct: 60 }, { code: "POLO000001", pct: 50 }, platform);
    expect(plan.repasses.map(r => r.percentage)).toEqual([6000, 3500, 500]);
    expect(plan.repasses.reduce((s, r) => s + r.percentage, 0)).toBeLessThanOrEqual(10000);
    expect(plan).toMatchObject({ poloPct: 35, capped: true });
  });

  it("a plataforma pode ter casas decimais (2,5% = 250); o consultor guarda o percentual configurado", () => {
    const plan = planRepasses({ code: "CONSULTOR1", pct: 100 }, null, { code: "PLATAFORMA1", pct: 2.5 });
    expect(plan.repasses).toEqual([{ payeeCode: "CONSULTOR1", percentage: 9750 }, { payeeCode: "PLATAFORMA1", percentage: 250 }]);
    expect(plan.consultantPct).toBe(100);
  });

  it("plataforma sem Wallet ID ou sem percentual não entra no split (a taxa fica a faturar)", () => {
    expect(planRepasses({ code: "CONSULTOR1", pct: 100 }, null, { code: "", pct: 5 }).repasses).toEqual([{ payeeCode: "CONSULTOR1", percentage: 10000 }]);
    expect(planRepasses({ code: "CONSULTOR1", pct: 100 }, null, { code: "PLATAFORMA1", pct: 0 }).platformCode).toBeNull();
  });

  it("só a plataforma com conta: ela é o único repasse", () => {
    expect(planRepasses({ code: null, pct: 100 }, null, platform).repasses).toEqual([{ payeeCode: "PLATAFORMA1", percentage: 500 }]);
  });

  it("quando a Efí recusa: sem a plataforma, depois sem o polo, depois sem o consultor, por fim sem repasse", () => {
    const plan = planRepasses({ code: "CONSULTOR1", pct: 30 }, { code: "POLO000001", pct: 20 }, platform);
    const steps = fallbackPlans(plan).map(p => p.repasses.map(r => r.payeeCode));
    expect(steps).toEqual([["CONSULTOR1", "POLO000001"], ["CONSULTOR1"], ["POLO000001"], []]);
    // sem a plataforma o consultor volta a ter o percentual inteiro
    const solo = fallbackPlans(planRepasses({ code: "CONSULTOR1", pct: 100 }, null, platform));
    expect(solo.map(p => p.repasses)).toEqual([[{ payeeCode: "CONSULTOR1", percentage: 10000 }], []]);
    expect(solo[0].platformCode).toBeNull();
  });

  it("só a plataforma: a única saída é sem repasse", () => {
    expect(fallbackPlans(planRepasses({ code: null, pct: 100 }, null, platform)).map(p => p.repasses)).toEqual([[]]);
  });
  it("plataforma com 7,82%: consultor e polo cabem no que sobra, o polo cai para o que couber e o resto fica com a conta da cobrança", () => {
    const plan = planRepasses({ code: "CONSULTOR1", pct: 60 }, { code: "POLO000001", pct: 50 }, { code: "DONO123456", pct: 7.82 });
    expect(plan.repasses).toEqual([
      { payeeCode: "CONSULTOR1", percentage: 6000 },
      { payeeCode: "POLO000001", percentage: 3200 },
      { payeeCode: "DONO123456", percentage: 782 }
    ]);
    expect(plan.capped).toBe(true);
    expect(plan.repasses.reduce((s, r) => s + r.percentage, 0)).toBeLessThanOrEqual(10000);
    const a = planRepasses({ code: "CONSULTOR1", pct: 30 }, { code: "POLO000001", pct: 20 }, { code: "DONO123456", pct: 7.82 });
    expect(a.repasses.map(r => r.percentage)).toEqual([3000, 2000, 782]);
    expect(a.capped).toBe(false);
  });
});
