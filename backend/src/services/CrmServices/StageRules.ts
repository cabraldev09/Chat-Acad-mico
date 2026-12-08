import { Op } from "sequelize";

import AppError from "../../errors/AppError";
import { TASK_TYPES } from "../../helpers/LeadTaskTypes";
import CrmListItem from "../../models/CrmListItem";
import LeadTask from "../../models/LeadTask";

// Rules a person (the screen or the API) must meet to move a lead by hand; the automations of the system move it without them, as
// with the required fields of a column:
// - a reason of loss marked "pede justificativa" needs a written note;
// - a column may require concluded tasks before the lead enters it (some types, or "any" = any task).

export const ANY_TASK = "any";
export const TASK_TYPE_LABEL: Record<string, string> = {
  any: "qualquer tarefa", ligar: "Ligação", whatsapp: "WhatsApp", email: "E-mail", visita: "Visita",
  proposta: "Proposta", documentos: "Documentos", matricula: "Matrícula", outro: "Outro"
};

// the list kept on the column: known types, no repetition; "any" alone wins over the types
export const cleanTaskTypes = (raw: any): string[] => {
  const list = Array.isArray(raw) ? raw.map(v => String(v)) : [];
  if (list.includes(ANY_TASK)) return [ANY_TASK];
  return [...new Set(list.filter(v => (TASK_TYPES as readonly string[]).includes(v)))];
};

// the required types that have no concluded task yet
export const missingTaskTypes = (required: string[], doneTypes: string[]): string[] => {
  const req = cleanTaskTypes(required);
  if (!req.length) return [];
  if (req[0] === ANY_TASK) return doneTypes.length ? [] : [ANY_TASK];
  return req.filter(t => !doneTypes.includes(t));
};

// a task counts when a person concluded it ("done", or older ones with no reason); the ones the system closed (lead won, rescheduled) do not
const concludedByPerson = (t: { doneAt: Date | null; closedReason?: string | null }): boolean => !!t.doneAt && (!t.closedReason || t.closedReason === "done");

export const assertManualStageEntry = async (
  leadId: number,
  to: { id: number; type: string; requiredTaskTypes?: string[] | null },
  extra: { lostReason?: string; lostNote?: string },
  status = 400
): Promise<void> => {
  if (to.type === "lost" && extra.lostReason && !String(extra.lostNote || "").trim()) {
    const item = await CrmListItem.findOne({ where: { list: "lostReasons", value: String(extra.lostReason), requireNote: true } as any, attributes: ["id"] });
    if (item) throw new AppError("ERR_LOST_NOTE_REQUIRED", status, { reason: String(extra.lostReason) });
  }
  const required = cleanTaskTypes(to.requiredTaskTypes);
  if (!required.length) return;
  const done = await LeadTask.findAll({ where: { leadId, doneAt: { [Op.ne]: null } } as any, attributes: ["id", "type", "doneAt", "closedReason"] });
  const missing = missingTaskTypes(required, done.filter(concludedByPerson as any).map(t => String(t.type)));
  if (missing.length) throw new AppError("ERR_STAGE_TASK_REQUIRED", status, { stageId: to.id, types: missing, labels: missing.map(t => TASK_TYPE_LABEL[t] || t) });
};
