import Lead from "../../models/Lead";
import LeadStage from "../../models/LeadStage";
import { logger } from "../../utils/logger";
import { allPipelines, pipelineForNewLead, pipelineOfLead, openStagesOf } from "./Pipelines";

// The course of a lead became known (or changed) after it arrived: a lead still open goes to the funnel of the level of that course,
// at the same step of the journey when that funnel has it (the same key of the agent's funnel), else at its first open column.
// A lead already won or lost, or in the column of an affiliate's referrals, stays where it is. Nothing happens with a single funnel.
export const followCourseFunnel = async (leadId: number, actorId: number | null = null): Promise<boolean> => {
  try {
    if ((await allPipelines()).filter(p => p.active).length < 2) return false;
    const lead = await Lead.findByPk(leadId, { attributes: ["id", "stageId", "pipelineId", "courseId", "courseLevel"] });
    if (!lead) return false;
    const stage = await LeadStage.findByPk(lead.stageId, { attributes: ["id", "type", "pipelineId"] });
    if (!stage || stage.type !== "open") return false;
    const { affiliateStageId } = await import("../AffiliateServices/AffiliateLane");
    const lane = await affiliateStageId();
    if (lane && Number(lane) === stage.id) return false;
    const [now, wanted] = await Promise.all([pipelineOfLead(lead), pipelineForNewLead({ courseId: lead.courseId, courseLevel: (lead as any).courseLevel })]);
    if (!wanted || Number(wanted) === Number(now)) return false;
    const { effectiveMap, keyOfStage, resolveStage } = await import("../CommercialServices/Pipeline");
    const key = keyOfStage(await effectiveMap(now), stage.id);
    const same = key ? await resolveStage(key, wanted) : null;
    const target = same || (await openStagesOf(wanted, lane))[0]?.id;
    if (!target) return false;
    const { changeStage } = await import("./LeadCore");
    await changeStage(lead.id, target, actorId);
    return true;
  } catch (err) {
    logger.warn(`Funil do curso do lead #${leadId}: ${(err as Error).message}`);
    return false;
  }
};
