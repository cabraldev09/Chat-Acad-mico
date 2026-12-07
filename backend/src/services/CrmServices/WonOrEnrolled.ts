import Lead from "../../models/Lead";
import LeadStage from "../../models/LeadStage";

// A student (enrollment) or a lead in a win column, read now. Nothing automatic takes such a lead back to an open column: that is the team's
// decision, on the screen. The import of students creates them in the win column, with the enrollment and WITHOUT wonAt.
export const isWonOrEnrolled = async (leadId: number): Promise<boolean> => {
  const lead = await Lead.findByPk(leadId, { attributes: ["id", "stageId", "enrolledAt"] });
  if (!lead) return false;
  if (lead.enrolledAt) return true;
  const current = lead.stageId ? await LeadStage.findByPk(lead.stageId, { attributes: ["id", "type"] }) : null;
  return current?.type === "won";
};
