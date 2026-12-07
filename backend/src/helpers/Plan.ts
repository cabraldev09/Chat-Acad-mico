import { NextFunction, Request, Response } from "express";

import AppError from "../errors/AppError";
import { currentPlan } from "./InstallPlan";
import { savedLimitsOf } from "../services/ResellerServices/PlanCatalog";

// THE PLAN OF THIS INSTALLATION (resale, docs/PLANOS.md). It is set by the reseller in the .env of the client's installation, never in the
// screens of the client, and read at each call (a restart is not needed to read a change of the .env after it reaches the process).
//   PLANO               the name shown in "Plano e uso" (essencial, profissional, avancado, gestao, or the basico/completo of the panel)
//   MAX_USUARIOS        accounts of the team (every profile)
//   MAX_POLOS           polos
//   MAX_OFICIAIS        numbers of the official WhatsApp API (the QR Code numbers keep WHATSAPP_MAX_QR)
//   IA_TETO_DIARIO_USD  daily AI budget the administrator of the client cannot raise
//   MODULOS             the modules contracted, separated by commas (campanhas, boletos, afiliados, tutoria, analises); the rest is core
// A variable that is missing (or not a positive number) means "no limit": the operation that exists today does not change.

export type PlanModule = "campanhas" | "boletos" | "afiliados" | "tutoria" | "analises";
export const PLAN_MODULES: PlanModule[] = ["campanhas", "boletos", "afiliados", "tutoria", "analises"];

// the API paths of each module (the start of the path; "/r" is the referral link of the affiliates)
const MODULE_PATHS: Record<PlanModule, string[]> = {
  campanhas: ["/campaigns", "/contact-lists"],
  boletos: ["/billets", "/billet-settings"],
  afiliados: ["/affiliates", "/affiliate-materials", "/affiliate-campaigns", "/affiliate-bonuses", "/affiliate-rules", "/affiliate-portal", "/r"],
  tutoria: ["/tutoria", "/students", "/onboarding", "/retention", "/grades", "/course-materials", "/portal", "/tutors"],
  analises: ["/analysis", "/public/aproveitamento"]
};

const positiveInt = (value: unknown): number | null => {
  const n = Number(String(value ?? "").trim());
  return Number.isInteger(n) && n > 0 ? n : null;
};
const positiveNumber = (value: unknown): number | null => {
  const n = Number(String(value ?? "").trim().replace(",", "."));
  return Number.isFinite(n) && n > 0 ? n : null;
};

export const planName = (): string | null => String(process.env.PLANO || "").trim() || null;

export interface PlanLimits { users: number | null; polos: number | null; official: number | null; aiDailyUsd: number | null }
export const planLimits = (): PlanLimits => ({
  users: positiveInt(process.env.MAX_USUARIOS),
  polos: positiveInt(process.env.MAX_POLOS),
  official: positiveInt(process.env.MAX_OFICIAIS),
  aiDailyUsd: positiveNumber(process.env.IA_TETO_DIARIO_USD)
});

// null = every module (no MODULOS); a list = only these (an unknown name is ignored, so "nenhum" leaves only the core)
export const contractedModules = (): PlanModule[] | null => {
  const raw = String(process.env.MODULOS || "").trim();
  if (!raw) return null;
  const asked = raw.split(",").map(s => s.trim().toLowerCase());
  return PLAN_MODULES.filter(m => asked.includes(m));
};
export const moduleOn = (m: PlanModule): boolean => {
  const list = contractedModules();
  return !list || list.includes(m);
};

export const moduleOfPath = (path: string): PlanModule | null => {
  const p = String(path || "");
  const hit = PLAN_MODULES.find(m => MODULE_PATHS[m].some(prefix => p === prefix || p.startsWith(`${prefix}/`)));
  return hit || null;
};

// mounted before the routes: a module that is not in the plan answers 404, as if it did not exist (the menu also hides it)
export const planGuard = (req: Request, res: Response, next: NextFunction): void => {
  const m = moduleOfPath(req.path);
  if (m && !moduleOn(m)) {
    res.status(404).json({ error: "ERR_PLAN_MODULE_OFF" });
    return;
  }
  next();
};

// before creating one more: the count of what exists now (the caller's own query) against the limit of the plan
export type LimitKind = "users" | "polos" | "official" | "qr";
const LIMIT_ERRORS: Record<LimitKind, string> = {
  users: "ERR_PLAN_USERS_LIMIT",
  polos: "ERR_PLAN_POLOS_LIMIT",
  official: "ERR_PLAN_OFFICIAL_LIMIT",
  qr: "ERR_PLAN_QR_LIMIT"
};

// the limit of the plan of the installation (INSTALL_PLAN: captacao, polo, rede, gestao): what the owner saved in "Planos e preços", else the
// default of helpers/InstallPlan. null = no limit (no INSTALL_PLAN, as in the owner's installation, a plan with no limit of its own, or a
// plan that does not exist). 0 = the plan does not include it.
export const installPlanLimit = async (kind: LimitKind): Promise<number | null> => {
  if (!String(process.env.INSTALL_PLAN || "").trim()) return null;
  const plan = currentPlan();
  if (!plan.known) return null;
  const value = ((await savedLimitsOf(plan.id)) || plan.limits)[kind];
  return typeof value === "number" ? value : null;
};

export const assertRoom = async (kind: LimitKind, count: () => Promise<number>): Promise<void> => {
  // MAX_* of the .env (a contract set by hand): the QR Code numbers have their own variable (WHATSAPP_MAX_QR)
  const env = kind === "qr" ? null : planLimits()[kind];
  const plan = await installPlanLimit(kind);
  if (!env && plan === null) return;
  const used = await count();
  const hit = (env && used >= env ? env : null) ?? (plan !== null && used >= plan ? plan : null);
  if (hit !== null) throw new AppError(LIMIT_ERRORS[kind], 403, { limit: hit });
};

// the daily AI budget in force: the one of the administrator (Limites e orçamento), never above the reseller's (0 there = no cap of its own)
export const cappedDailyUsd = (adminCap: number): number => {
  const reseller = planLimits().aiDailyUsd;
  if (!reseller) return adminCap;
  return adminCap > 0 ? Math.min(adminCap, reseller) : reseller;
};
