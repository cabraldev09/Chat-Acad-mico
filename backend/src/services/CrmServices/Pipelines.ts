import { Op, WhereOptions } from "sequelize";

import Pipeline from "../../models/Pipeline";
import LeadStage from "../../models/LeadStage";
import Course from "../../models/Course";
import { remember, forget } from "../../helpers/TtlCache";

// The funnels of the CRM. One of them is the default: everything that existed before the funnels is in it, and a column or a lead
// with no funnel (null) counts as being in it. A new lead goes to the funnel of the level of its course (Pipeline.courseLevels),
// else to the default one; a lead changes funnel when it is moved to a column of another funnel.

const KEY = "crm:pipelines";
export const forgetPipelines = (): void => forget(KEY);

export const allPipelines = (): Promise<Pipeline[]> =>
  remember(KEY, 60000, () => Pipeline.findAll({ order: [["position", "ASC"], ["id", "ASC"]] }));

export const defaultPipelineId = async (): Promise<number | null> => {
  const list = await allPipelines();
  const hit = list.find(p => p.isDefault) || list[0];
  return hit ? hit.id : null;
};

// the condition on LeadStage for the columns of a funnel (the default one also takes the columns without a funnel)
export const stagesOf = async (pipelineId?: number | null): Promise<WhereOptions> => {
  const def = await defaultPipelineId();
  const id = Number(pipelineId) || def;
  if (!id) return {};
  return id === def ? { [Op.or]: [{ pipelineId: id }, { pipelineId: null }] } : { pipelineId: id };
};

// the same for raw SQL on an alias of LeadStages (s by default), written for helpers/sqlDialect portable() (it quotes pipelineId)
export const stagesSql = async (pipelineId?: number | null, alias = "s"): Promise<string> => {
  const def = await defaultPipelineId();
  const id = Number(pipelineId) || def;
  if (!id) return "";
  return id === def ? `AND (${alias}.pipelineId = ${Number(id)} OR ${alias}.pipelineId IS NULL)` : `AND ${alias}.pipelineId = ${Number(id)}`;
};

// the funnel of a lead (null = the default)
export const pipelineOfLead = async (lead: { pipelineId?: number | null } | null | undefined): Promise<number | null> =>
  (lead && Number(lead.pipelineId)) || defaultPipelineId();

// the funnel a new lead goes to: the one asked for, else the one of the level of its course (or the level it asked for), else the default
export const pipelineForNewLead = async (input: { pipelineId?: number | null; courseId?: number | null; courseLevel?: string | null }): Promise<number | null> => {
  const list = (await allPipelines()).filter(p => p.active);
  if (input.pipelineId && list.some(p => p.id === Number(input.pipelineId))) return Number(input.pipelineId);
  const levels: string[] = [];
  if (input.courseId) {
    const course = await Course.findByPk(input.courseId, { attributes: ["id", "level"] });
    if (course && course.level) levels.push(course.level);
  }
  if (input.courseLevel) levels.push(input.courseLevel);
  const norm = (s: string) => String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();
  const wanted = levels.map(norm);
  const hit = wanted.length ? list.find(p => !p.isDefault && (p.courseLevels || []).some(l => wanted.includes(norm(l)))) : undefined;
  return hit ? hit.id : defaultPipelineId();
};

// the open columns of a funnel, in order
export const openStagesOf = async (pipelineId?: number | null, exceptId?: number | null): Promise<LeadStage[]> =>
  LeadStage.findAll({
    where: { [Op.and]: [await stagesOf(pipelineId), { type: "open" }, exceptId ? { id: { [Op.ne]: exceptId } } : {}] } as any,
    order: [["position", "ASC"], ["id", "ASC"]]
  });

// the first column of a type in a funnel (the won or the lost one, mostly)
export const firstStageOfType = async (pipelineId: number | null | undefined, type: string): Promise<LeadStage | null> =>
  LeadStage.findOne({ where: { [Op.and]: [await stagesOf(pipelineId), { type }] } as any, order: [["position", "ASC"], ["id", "ASC"]] });

// the funnel of a column (null for a column without one = the default)
export const pipelineOfStage = async (stage: { pipelineId?: number | null } | null | undefined): Promise<number | null> =>
  (stage && Number(stage.pipelineId)) || defaultPipelineId();

// the condition on Lead for the leads of a funnel (the default one also takes the leads without a funnel)
export const leadsOf = async (pipelineId?: number | null): Promise<WhereOptions> => {
  const def = await defaultPipelineId();
  const id = Number(pipelineId) || def;
  if (!id) return {};
  return id === def ? { [Op.or]: [{ pipelineId: id }, { pipelineId: null }] } : { pipelineId: id };
};
