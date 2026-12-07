import { Op } from "sequelize";

import { dayBounds, getAppTz } from "../../helpers/AppTime";
import { getSetting } from "../../helpers/AppSettings";
import { cappedDailyUsd, contractedModules, planLimits, planName, PLAN_MODULES } from "../../helpers/Plan";
import { currentPlan, PLANS } from "../../helpers/InstallPlan";
import { savedLimitsOf } from "../ResellerServices/PlanCatalog";
import AiUsage from "../../models/AiUsage";
import Polo from "../../models/Polo";
import User from "../../models/User";
import Whatsapp from "../../models/Whatsapp";
import { maxQr } from "../SystemServices/ServerMemory";

// "Plano e uso" (Configurações, the administrator): what the plan of this installation allows and what is in use now. Read only: the plan is
// changed by the reseller in the .env (docs/PLANOS.md).
export const planUsage = async () => {
  const limits = planLimits();
  const [users, polos, official, qr, adminUsd, aiToday] = await Promise.all([
    User.count(),
    Polo.count(),
    Whatsapp.count({ where: { channel: "whatsapp_cloud" } }),
    Whatsapp.count({ where: { channel: "whatsapp" } }),
    getSetting("ai_daily_usd_cap", "0"),
    AiUsage.sum("estimatedUsd", { where: { createdAt: { [Op.gte]: dayBounds().start } } })
  ]);
  const modules = contractedModules();
  return {
    plan: planName(),
    usage: {
      users: { used: users, limit: limits.users },
      polos: { used: polos, limit: limits.polos },
      official: { used: official, limit: limits.official },
      qr: { used: qr, limit: maxQr() }
    },
    ai: { todayUsd: Math.round((Number(aiToday) || 0) * 100) / 100, dailyCapUsd: cappedDailyUsd(Number(adminUsd) || 0) || null, resellerCapUsd: limits.aiDailyUsd },
    modules: PLAN_MODULES.map(key => ({ key, on: !modules || modules.includes(key) }))
  };
};

const cents = (v: unknown): number => Math.round((Number(v) || 0) * 100) / 100;

// "Planos e uso" (ESP-022, tela nova atrás de ui_v2_config): a bar for each thing a plan counts. The limit in force is the one of the
// contract (the variables of the environment), else the one of the plan (helpers/InstallPlan). The administrator's alone. An installation with
// no PLANO and no plan limits (the owner's) is shown as "Rede", with no limit.
export const AI_CREDIT_KINDS = ["reply", "copilot"];

export const planBars = async () => {
  const plan = currentPlan();
  const env = planLimits();
  const month = new Date().toLocaleDateString("en-CA", { timeZone: getAppTz() }).slice(0, 7);
  const thisMonth = { createdAt: { [Op.gte]: dayBounds(`${month}-01`).start } };
  const [users, polos, qr, official, aiAnswers] = await Promise.all([
    User.count(),
    Polo.count(),
    Whatsapp.count({ where: { channel: "whatsapp" } }),
    Whatsapp.count({ where: { channel: "whatsapp_cloud" } }),
    // an "AI credit" = one answer of the agent or one suggestion of the copilot in the month
    AiUsage.count({ where: { ...thisMonth, kind: AI_CREDIT_KINDS } as any })
  ]);
  // what the owner of the resale saved for this plan wins over the numbers of the code and of PLAN_LIMITS
  const saved = await savedLimitsOf(plan.id);
  const limits = saved || plan.limits;
  const bar = (key: string, used: number, contract: number | null) => ({ key, used, limit: contract ?? limits[key] ?? null });
  // the QR numbers always have the ceiling of the server (WHATSAPP_MAX_QR, 3 when nothing is said)
  const qrContract = process.env.WHATSAPP_MAX_QR ? maxQr() : limits.qr ?? maxQr();
  const [monthUsd, todayUsd, adminUsd] = await Promise.all([
    AiUsage.sum("estimatedUsd", { where: thisMonth }),
    AiUsage.sum("estimatedUsd", { where: { createdAt: { [Op.gte]: dayBounds().start } } }),
    getSetting("ai_daily_usd_cap", "0")
  ]);
  const ai = { used: aiAnswers, limit: limits.aiCredits ?? null, monthUsd: cents(monthUsd), todayUsd: cents(todayUsd), dailyCapUsd: cappedDailyUsd(Number(adminUsd) || 0) || null };
  const owner = plan.id === "completo" && !planName();
  const modules = contractedModules();
  return {
    plan: { id: plan.id, label: planName() || (owner ? "Rede" : plan.label), unlimited: owner && !env.users && !env.polos && !env.official, status: plan.status, trialEndsAt: plan.trialEndsAt, provisional: !saved && !!PLANS[plan.id]?.provisional },
    bars: [bar("users", users, env.users), bar("polos", polos, env.polos), bar("qr", qr, qrContract), bar("official", official, env.official)],
    ai,
    modules: PLAN_MODULES.map(key => ({ key, on: !modules || modules.includes(key) }))
  };
};
