import { Op } from "sequelize";

import { companyNow } from "../../helpers/Company";
import { getSecretSetting } from "../../helpers/SecretSettings";
import Polo from "../../models/Polo";
import Course from "../../models/Course";
import ProposalTemplate from "../../models/ProposalTemplate";
import User from "../../models/User";
import LeadStage from "../../models/LeadStage";
import Whatsapp from "../../models/Whatsapp";
import AiAgent from "../../models/AiAgent";
import ChatFlow from "../../models/ChatFlow";
import Lead from "../../models/Lead";
import Campaign from "../../models/Campaign";

// "Comece aqui": the first steps of a manager to put the enrollment operation to work, from the company to the first enrollment.
// Each step is done when its data exist (never by a click), so it marks itself when the person solves it on another screen.
// Only counts: no row, no name, no personal data leaves here. The texts and the links live on the screen.
export type StepLevel = "required" | "recommended";
export interface GettingStartedStep { key: string; phase: number; ok: boolean; level: StepLevel; count: number }

export const gettingStarted = async () => {
  const [polos, courses, proposals, team, wonStages, lostStages, connected, agents, flows, leads, campaigns, enrolled] = await Promise.all([
    Polo.count({ where: { active: true } as any }),
    Course.count({ where: { active: true } as any }),
    ProposalTemplate.count({ where: { active: true } as any }),
    User.count({ where: { profile: { [Op.ne]: "admin" }, role: { [Op.ne]: "admin" } } as any }),
    LeadStage.count({ where: { type: "won" } as any }),
    LeadStage.count({ where: { type: "lost" } as any }),
    Whatsapp.count({ where: { status: "CONNECTED" } as any }),
    AiAgent.count({ where: { active: true } as any }),
    ChatFlow.count({ where: { status: "published" } as any }),
    Lead.count(),
    Campaign.count(),
    Lead.count({ where: { wonAt: { [Op.ne]: null } } as any })
  ]);
  // the same rule as the setup assistant: an active agent only answers with a key of the AI saved
  const aiKey = !!((await getSecretSetting("ai_anthropic_key")) || (await getSecretSetting("ai_openai_key")) || (await getSecretSetting("ai_gemini_key")) || process.env.ANTHROPIC_API_KEY || process.env.OPENAI_API_KEY);
  const company = companyNow();
  const step = (key: string, phase: number, count: number, ok: boolean, level: StepLevel = "required"): GettingStartedStep => ({ key, phase, ok, level, count });
  const steps: GettingStartedStep[] = [
    step("empresa", 1, company?.name ? 1 : 0, !!company?.name),
    step("polos", 1, polos, polos > 0),
    step("cursos", 1, courses, courses > 0),
    step("propostas", 1, proposals, proposals > 0),
    step("equipe", 2, team, team > 0),
    step("funil", 2, wonStages + lostStages, wonStages > 0 && lostStages > 0),
    step("canal", 3, connected, connected > 0),
    step("agente", 3, agents, agents > 0 && aiKey),
    step("fluxo", 3, flows, flows > 0, "recommended"),
    step("lead", 4, leads, leads > 0),
    step("campanha", 4, campaigns, campaigns > 0, "recommended"),
    step("matricula", 4, enrolled, enrolled > 0)
  ];
  const required = steps.filter(s => s.level === "required");
  return {
    steps,
    done: steps.filter(s => s.ok).length,
    total: steps.length,
    // the required steps still missing: the count on the side menu
    missing: required.filter(s => !s.ok).length
  };
};
