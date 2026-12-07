import Lead from "../../models/Lead";
import LeadStage from "../../models/LeadStage";
import { noteAutomation } from "../AutomationServices/AutomationTrace";
import { addActivity, changeStage } from "../CrmServices/LeadCore";

// A student (enrollment) or a lead in a win column, read now. No automatic mover (flow, chatbot, commercial agent, stage automation) takes
// such a lead out: that is the team's decision, on the screen.
export const isWonOrEnrolled = async (leadId: number): Promise<boolean> => {
  const lead = await Lead.findByPk(leadId, { attributes: ["id", "stageId", "enrolledAt"] });
  if (!lead) return false;
  if (lead.enrolledAt) return true;
  const current = lead.stageId ? await LeadStage.findByPk(lead.stageId, { attributes: ["id", "type"] }) : null;
  return current?.type === "won";
};

// The stage block of a flow (and of the old chatbot). The contact's own message can start it, so it NEVER takes a student out of
// "Matriculado" nor a lead out of a win column: that would zero the win and cancel the pending bonus of the affiliate (finding X-1; the
// same rule the API v1 follows). What was skipped stays written: in the trace of the conversation and in the history of the lead.
export const moveStageByFlow = async (leadId: number, stageId: number, flowName: string, ticketId: number): Promise<void> => {
  // read now: the copy the flow holds may be older than the enrollment
  const lead = await Lead.findByPk(leadId, { attributes: ["id", "stageId"] });
  if (!lead || Number(lead.stageId) === stageId) return;
  if (await isWonOrEnrolled(lead.id)) {
    noteAutomation(ticketId, `o fluxo "${flowName}" não mudou a etapa do lead nº ${lead.id}: pulado por "matriculado"`);
    await addActivity(lead.id, null, "system", `Fluxo “${flowName}” não mudou a etapa: pulado por “matriculado”.`).catch(() => undefined);
    return;
  }
  await changeStage(lead.id, stageId, null);
};
