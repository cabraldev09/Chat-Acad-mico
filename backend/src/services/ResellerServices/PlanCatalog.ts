import AppError from "../../errors/AppError";
import { currentPlan, PLANS } from "../../helpers/InstallPlan";
import ResellerPlan from "../../models/ResellerPlan";
import ResellerPlanLog from "../../models/ResellerPlanLog";
import User from "../../models/User";

// "Planos e preços" of the resale: ONE source, in the database of the operation. What the owner saved wins; with nothing saved, the table of
// the site (the prices below; the limits of helpers/InstallPlan, which PLAN_LIMITS of the .env may change). The fee of the system is NOT here:
// it stays only in the contract.
export const PLAN_IDS = ["captacao", "polo", "rede", "gestao"] as const;
export const MONEY_FIELDS = ["monthly", "setup", "extraUser"] as const;
export const LIMIT_FIELDS = ["users", "polos", "qr", "official", "aiCredits"] as const;
type PlanId = typeof PLAN_IDS[number];
type Field = typeof MONEY_FIELDS[number] | typeof LIMIT_FIELDS[number];
export type PlanValues = Record<Field, number | null>;
export type PlanView = PlanValues & { id: PlanId; name: string; saved: boolean; updatedAt: Date | null };

const MAX_REAIS = 1000000;
const MAX_LIMIT = 10000000;
// "from" in Gestão Completa; the extra user is included there
const PRICES: Record<PlanId, Pick<PlanValues, "monthly" | "setup" | "extraUser">> = {
  captacao: { monthly: 497, setup: 997, extraUser: 59 },
  polo: { monthly: 997, setup: 1997, extraUser: 49 },
  rede: { monthly: 1897, setup: 3497, extraUser: 39 },
  gestao: { monthly: 3900, setup: 3997, extraUser: null }
};

const reais = (cents: number | null | undefined): number | null => (cents === null || cents === undefined ? null : cents / 100);
const fromRow = (row: any): PlanValues => ({
  monthly: reais(row.monthlyCents), setup: reais(row.setupCents), extraUser: reais(row.extraUserCents),
  users: row.users ?? null, polos: row.polos ?? null, qr: row.qr ?? null, official: row.official ?? null, aiCredits: row.aiCredits ?? null
});
const defaultsOf = (id: PlanId): PlanValues => {
  const limits = currentPlan(id).limits;
  return { ...PRICES[id], users: limits.users ?? null, polos: limits.polos ?? null, qr: limits.qr ?? null, official: limits.official ?? null, aiCredits: limits.aiCredits ?? null };
};

export const catalog = async (): Promise<PlanView[]> => {
  const rows = await ResellerPlan.findAll();
  return PLAN_IDS.map(id => {
    const row: any = rows.find(r => r.planId === id);
    return { id, name: PLANS[id].label, saved: !!row, updatedAt: row?.updatedAt || null, ...(row ? fromRow(row) : defaultsOf(id)) };
  });
};

// the limits the owner saved for a plan, or null when nothing was saved (then the plan of the installation answers: helpers/InstallPlan)
export const savedLimitsOf = async (planId: string): Promise<Record<string, number | null> | null> => {
  if (!(PLAN_IDS as readonly string[]).includes(planId)) return null;
  const row: any = await ResellerPlan.findByPk(planId);
  if (!row) return null;
  const values = fromRow(row);
  return Object.fromEntries(LIMIT_FIELDS.map(f => [f, values[f]]));
};

// a number >= 0 (money in reais with at most 2 decimals; limits whole); null ("sob medida") only in Gestão Completa
const clean = (planId: PlanId, body: any): PlanValues => {
  const out = {} as PlanValues;
  for (const field of [...MONEY_FIELDS, ...LIMIT_FIELDS]) {
    const v = body?.[field];
    const money = (MONEY_FIELDS as readonly string[]).includes(field);
    if (v === null && planId === "gestao") {
      out[field] = null;
    } else if (typeof v !== "number" || !Number.isFinite(v) || v < 0 || v > (money ? MAX_REAIS : MAX_LIMIT) || (money ? Math.abs(Math.round(v * 100) - v * 100) > 1e-6 : !Number.isInteger(v))) {
      throw new AppError("ERR_PLAN_VALUE", 400, { field });
    } else {
      out[field] = v;
    }
  }
  return out;
};

export const savePlan = async (planId: string, body: any, actorId: number): Promise<PlanView> => {
  if (!(PLAN_IDS as readonly string[]).includes(planId)) throw new AppError("ERR_NOT_FOUND", 404);
  const id = planId as PlanId;
  const next = clean(id, body);
  const before = (await catalog()).find(p => p.id === id)!;
  const changed = [...MONEY_FIELDS, ...LIMIT_FIELDS].filter(f => before[f] !== next[f]);
  const cents = (v: number | null) => (v === null ? null : Math.round(v * 100));
  await ResellerPlan.upsert({
    planId: id, monthlyCents: cents(next.monthly), setupCents: cents(next.setup), extraUserCents: cents(next.extraUser),
    users: next.users, polos: next.polos, qr: next.qr, official: next.official, aiCredits: next.aiCredits, updatedBy: actorId
  } as any);
  const text = (v: number | null) => (v === null ? null : String(v));
  if (changed.length) await ResellerPlanLog.bulkCreate(changed.map(field => ({ planId: id, field, fromValue: text(before[field]), toValue: text(next[field]), actorId })) as any);
  return (await catalog()).find(p => p.id === id)!;
};

export const planChanges = async (limit = 30) => {
  const rows = await ResellerPlanLog.findAll({ order: [["id", "DESC"]], limit });
  const users = rows.length ? await User.findAll({ where: { id: [...new Set(rows.map(r => r.actorId).filter(Boolean))] } as any, attributes: ["id", "name"] }) : [];
  return rows.map(r => ({ planId: r.planId, field: r.field, from: r.fromValue, to: r.toValue, at: r.createdAt, by: users.find(u => u.id === r.actorId)?.name || null }));
};

// what anyone may read (the site): the name, the prices and the limits of each plan, nothing else
export const publicPlans = async () => (await catalog()).map(({ id, name, monthly, setup, extraUser, users, polos, qr, official, aiCredits }) => ({ id, name, monthly, setup, extraUser, users, polos, qr, official, aiCredits }));
