import Lead from "../../models/Lead";
import LeadStage from "../../models/LeadStage";
import { noteAutomation } from "../AutomationServices/AutomationTrace";
import { addActivity, changeStage } from "../CrmServices/LeadCore";
import { Graph, Issue } from "./Graph";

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
// same rule the API v1 follows). It never takes a lead INTO a win column either: a win (and the bonus) comes only from the enrollment on
// the screen. What was skipped stays written: in the trace of the conversation and in the history of the lead.
export const moveStageByFlow = async (leadId: number, stageId: number, flowName: string, ticketId: number): Promise<void> => {
  // read now: the copy the flow holds may be older than the enrollment
  const lead = await Lead.findByPk(leadId, { attributes: ["id", "stageId"] });
  if (!lead || Number(lead.stageId) === stageId) return;
  const target = await LeadStage.findByPk(stageId, { attributes: ["id", "type"] });
  const why = (await isWonOrEnrolled(lead.id)) ? "pulado por “matriculado”" : target?.type === "won" ? "a coluna de ganho é só pela matrícula" : null;
  if (why) {
    noteAutomation(ticketId, `o fluxo "${flowName}" não mudou a etapa do lead nº ${lead.id}: ${why}`);
    await addActivity(lead.id, null, "system", `Fluxo “${flowName}” não mudou a etapa: ${why}.`).catch(() => undefined);
    return;
  }
  await changeStage(lead.id, stageId, null);
};

// the same rule when the flow is checked and published: a stage block pointing to a win column is an error, said on the block
export const wonStageIssues = async (graph: Graph): Promise<Issue[]> => {
  const nodes = graph.nodes.filter(n => n.type === "crm" && ["move_stage", "send_to_crm"].includes(String(n.data?.action)) && Number(n.data?.stageId) > 0);
  if (!nodes.length) return [];
  const won = await LeadStage.findAll({ where: { id: nodes.map(n => Number(n.data!.stageId)), type: "won" } as any, attributes: ["id", "name"] });
  return nodes
    .filter(n => won.some(s => s.id === Number(n.data!.stageId)))
    .map(n => ({ level: "error" as const, nodeId: n.id, text: `Bloco do CRM: “${won.find(s => s.id === Number(n.data!.stageId))!.name}” só pela matrícula na tela. Escolha outra etapa.` }));
};
