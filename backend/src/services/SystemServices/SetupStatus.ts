import { Op } from "sequelize";

import { companyNow } from "../../helpers/Company";
import { getSecretSetting } from "../../helpers/SecretSettings";
import Institution from "../../models/Institution";
import Polo from "../../models/Polo";
import User from "../../models/User";
import Whatsapp from "../../models/Whatsapp";
import AiAgent from "../../models/AiAgent";
import { pendingInvites } from "../UserServices/InviteStaff";
import { billetsOn } from "../BilletServices/Settings";
import { missingSiaaCodes } from "../PoloServices/SiaaCodes";
import { starterAgentIds } from "./StarterPack";

// The setup assistant (Configurações → Implantação): where a new installation stands in the five steps. Read-only; each step is done
// when its data exist, so the administrator can leave and come back at any time. "Pronta" = the company, at least one polo, at least one
// person of the team besides the administrators and at least one connection (the AI is optional).
export const setupStatus = async () => {
  const company = companyNow();
  const [institutions, polos, team, connections, agents] = await Promise.all([
    Institution.findAll({ where: { active: true } as any, attributes: ["id", "name", "isDefault"], order: [["isDefault", "DESC"], ["name", "ASC"]] }),
    Polo.count({ where: { active: true } as any }),
    User.findAll({ where: { profile: { [Op.ne]: "admin" }, role: { [Op.ne]: "admin" } } as any, attributes: ["id"] }),
    Whatsapp.findAll({ attributes: ["id", "name", "channel", "status"] }),
    AiAgent.findAll({ attributes: ["id", "name", "active"] })
  ]);
  const pending = new Set(await pendingInvites());
  const starter = await starterAgentIds();
  const aiKey = !!((await getSecretSetting("ai_anthropic_key")) || (await getSecretSetting("ai_openai_key")) || (await getSecretSetting("ai_gemini_key")) || process.env.ANTHROPIC_API_KEY || process.env.OPENAI_API_KEY);
  const steps = {
    company: !!company.name,
    polos: polos > 0,
    team: team.length > 0,
    whatsapp: connections.length > 0,
    ai: agents.some(a => (a as any).active) && aiKey
  };
  // the codes of the SIAA of the active polos (this route is the administrator's): the step Polos shows them and what is missing
  const coded = await Polo.findAll({ where: { active: true, siaaCode: { [Op.ne]: null } } as any, attributes: ["id", "siaaCode"] });
  const siaa = { on: await billetsOn(), missing: await missingSiaaCodes(), codes: Object.fromEntries(coded.filter(p => p.siaaCode).map(p => [p.id, p.siaaCode])) };
  return {
    siaa,
    steps,
    ready: steps.company && steps.polos && steps.team && steps.whatsapp,
    company: { name: company.name, configured: !!company.name },
    institutions: institutions.map(i => ({ id: i.id, name: i.name, isDefault: !!(i as any).isDefault })),
    polos,
    team: { total: team.length, invited: team.filter(u => pending.has(u.id)).length },
    connections: connections.map(w => ({ id: w.id, name: w.name, channel: w.channel, status: w.status })),
    ai: { key: aiKey, agents: agents.map(a => ({ id: a.id, name: a.name, active: !!(a as any).active, starter: starter.has(a.id) })) }
  };
};
