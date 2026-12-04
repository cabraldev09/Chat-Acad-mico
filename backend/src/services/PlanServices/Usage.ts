import { Op } from "sequelize";

import { dayBounds } from "../../helpers/AppTime";
import { getSetting } from "../../helpers/AppSettings";
import { cappedDailyUsd, contractedModules, planLimits, planName, PLAN_MODULES } from "../../helpers/Plan";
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
