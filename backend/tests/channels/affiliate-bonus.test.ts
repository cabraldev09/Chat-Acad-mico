import { beforeEach, describe, expect, it, vi } from "vitest";

// The bonus of an affiliate (services/AffiliateServices/Bonus.ts): which value counts, when a line is created and when it comes back.
const state = vi.hoisted(() => ({
  settings: {} as Record<string, string>,
  campaigns: [] as any[],
  released: new Set<number>(),
  proposals: [] as any[],
  course: null as any,
  lead: null as any,
  affiliate: null as any,
  existing: null as any,
  created: [] as any[],
  activities: [] as string[]
}));

vi.mock("../../src/database", () => ({ default: { query: vi.fn(), getDialect: () => "postgres" } }));
vi.mock("../../src/helpers/AppSettings", () => ({ getSetting: async (k: string, d: string) => (k in state.settings ? state.settings[k] : d), setSetting: vi.fn() }));
vi.mock("../../src/libs/socket", () => ({ getIO: () => ({ emit: vi.fn() }) }));
vi.mock("../../src/services/CrmServices/LeadCore", () => ({ addActivity: async (_l: number, _u: any, _t: string, text: string) => { state.activities.push(text); } }));
vi.mock("../../src/models/AffiliateCampaign", () => ({ default: { findAll: async () => state.campaigns } }));
vi.mock("../../src/models/Proposal", () => ({ default: { findAll: async () => state.proposals } }));
vi.mock("../../src/models/Course", () => ({ default: { findByPk: async () => state.course } }));
vi.mock("../../src/models/Lead", () => ({ default: { findByPk: async () => state.lead } }));
vi.mock("../../src/models/Affiliate", () => ({ default: { findByPk: async () => state.affiliate } }));
vi.mock("../../src/models/AffiliateBonus", () => ({
  default: {
    findOne: async () => state.existing,
    create: async (data: any) => { const row = { id: 99, ...data }; state.created.push(row); return row; },
    update: vi.fn(async () => [0])
  }
}));
vi.mock("../../src/helpers/Affiliates", () => ({
  releasedIds: async () => state.released,
  isVisibleTo: (item: { id: number; audience: string }, released: Set<number>) => item.audience === "all" || released.has(item.id),
  inWindow: (c: { startsAt?: Date | null; endsAt?: Date | null }, now = new Date()) => (!c.startsAt || new Date(c.startsAt) <= now) && (!c.endsAt || new Date(c.endsAt) >= now),
  brl: (n: number) => `R$ ${Number(n).toFixed(2).replace(".", ",")}`
}));

import { getRules, recordBonus, resolveAmount } from "../../src/services/AffiliateServices/Bonus";

const aff = (bonusValue: number | null = null) => ({ id: 3, name: "Rosa", bonusValue });
const lead = (extra: any = {}) => ({ id: 50, affiliateId: 3, courseId: 8, ...extra });
const day = 86400000;

beforeEach(() => {
  state.settings = {};
  state.campaigns = [];
  state.released = new Set();
  state.proposals = [];
  state.course = null;
  state.lead = null;
  state.affiliate = null;
  state.existing = null;
  state.created = [];
  state.activities = [];
});

describe("regras do bônus de afiliado", () => {
  it("valores fora do esperado caem no padrão", async () => {
    state.settings = { affiliate_bonus_mode: "outro", affiliate_pay_days: "0", affiliate_bonus_value: "abc", affiliate_bonus_trigger: "x", affiliate_bonus_kind: "y" };
    expect(await getRules()).toEqual({ mode: "fixed", payDays: 60, value: 0, trigger: "enrolled", kind: "bonus" });
    state.settings = { affiliate_bonus_mode: "pct", affiliate_pay_days: "900", affiliate_bonus_value: "10", affiliate_bonus_trigger: "fee_paid", affiliate_bonus_kind: "pix" };
    expect(await getRules()).toEqual({ mode: "pct", payDays: 365, value: 10, trigger: "fee_paid", kind: "pix" });
  });
});

describe("quanto vale uma matrícula indicada", () => {
  it("o valor combinado com o afiliado vence tudo", async () => {
    state.campaigns = [{ id: 1, title: "Black", bonusValue: 500, audience: "all" }];
    expect(await resolveAmount(aff(120) as any, lead() as any)).toEqual({ amount: 120, reason: "Valor combinado com o afiliado", campaignId: null });
  });

  it("sem valor combinado, a melhor campanha em vigor liberada para ele", async () => {
    state.settings = { affiliate_bonus_value: "50" };
    state.released = new Set([2]);
    state.campaigns = [
      { id: 1, title: "Encerrada", bonusValue: 900, audience: "all", endsAt: new Date(Date.now() - day) },
      { id: 2, title: "Só dele", bonusValue: 200, audience: "listed" },
      { id: 3, title: "Geral", bonusValue: 150, audience: "all" },
      { id: 4, title: "De outro", bonusValue: 300, audience: "listed" },
      { id: 5, title: "Futura", bonusValue: 400, audience: "all", startsAt: new Date(Date.now() + day) }
    ];
    expect(await resolveAmount(aff() as any, lead() as any)).toEqual({ amount: 200, reason: "Campanha: Só dele", campaignId: 2 });
  });

  it("valor fixo da regra geral", async () => {
    state.settings = { affiliate_bonus_value: "75" };
    expect(await resolveAmount(aff(0) as any, lead() as any)).toEqual({ amount: 75, reason: "Valor padrão por matrícula", campaignId: null });
  });

  it("percentual da mensalidade do curso, e o aviso sem curso", async () => {
    state.settings = { affiliate_bonus_mode: "pct", affiliate_bonus_value: "10" };
    state.course = { name: "Pedagogia", monthlyFee: 249.9 };
    expect(await resolveAmount(aff() as any, lead() as any)).toEqual({ amount: 24.99, reason: "10% da mensalidade de Pedagogia", campaignId: null });
    expect(await resolveAmount(aff() as any, lead({ courseId: null }) as any)).toEqual({ amount: 0, reason: "Sem curso definido: confira o valor", campaignId: null });
  });

  it("1ª mensalidade da proposta aceita, senão da mais recente", async () => {
    state.settings = { affiliate_bonus_mode: "first_monthly" };
    state.proposals = [{ status: "sent", firstMonthly: 199 }, { status: "accepted", firstMonthly: 149.555 }];
    expect((await resolveAmount(aff() as any, lead() as any)).amount).toBe(149.56);
    state.proposals = [{ status: "sent", firstMonthly: 199 }, { status: "draft", firstMonthly: 99 }];
    expect((await resolveAmount(aff() as any, lead() as any)).amount).toBe(199);
    state.proposals = [];
    expect(await resolveAmount(aff() as any, lead() as any)).toEqual({ amount: 0, reason: "Sem proposta com a 1ª mensalidade: confira o valor", campaignId: null });
  });
});

describe("registro do bônus", () => {
  it("cria uma linha pendente com a data de pagamento e registra no histórico do lead", async () => {
    state.settings = { affiliate_bonus_value: "80", affiliate_pay_days: "30", affiliate_bonus_kind: "pix" };
    state.lead = lead();
    state.affiliate = aff();
    const row: any = await recordBonus(50, "enrolled");
    expect(row).toMatchObject({ affiliateId: 3, leadId: 50, kind: "pix", amount: 80, status: "pending", reason: "Valor padrão por matrícula" });
    expect(row.dueAt).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    const expected = new Date(Date.now() + 30 * day).toISOString().slice(0, 10);
    const daysApart = Math.abs(Date.parse(row.dueAt) - Date.parse(expected)) / day;
    expect(daysApart).toBeLessThanOrEqual(1);
    expect(state.activities[0]).toBe("Matrícula indicada pelo afiliado Rosa: R$ 80,00 de Pix a pagar");
  });

  it("nada sem afiliado, com outro gatilho ou com a linha já ativa", async () => {
    state.lead = lead({ affiliateId: null });
    expect(await recordBonus(50, "enrolled")).toBeNull();
    state.lead = lead();
    state.affiliate = aff();
    state.settings = { affiliate_bonus_trigger: "fee_paid" };
    expect(await recordBonus(50, "enrolled")).toBeNull();
    state.settings = {};
    state.existing = { id: 7, status: "approved" };
    expect(await recordBonus(50, "enrolled")).toBe(state.existing);
    expect(state.created).toHaveLength(0);
  });

  it("uma linha cancelada volta a pendente quando o aluno é matriculado de novo", async () => {
    state.settings = { affiliate_bonus_value: "60" };
    state.lead = lead();
    state.affiliate = aff();
    const updates: any[] = [];
    state.existing = { id: 7, status: "cancelled", update: async (patch: any) => { updates.push(patch); Object.assign(state.existing, patch); } };
    const row: any = await recordBonus(50, "enrolled");
    expect(row.id).toBe(7);
    expect(updates[0]).toMatchObject({ status: "pending", amount: 60, approvedAt: null, approvedBy: null });
    expect(row.dueAt).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(state.created).toHaveLength(0);
  });
});
