// Moving a lead between columns. Taking an enrolled student back to an open column undoes the enrollment (the server asks for the
// confirmation): the person confirms in the system's dialog, and the move is sent again with that answer. A stage that requires
// fields the lead does not have yet asks for them, saves them and moves. A stage that requires a concluded task says which one is missing.
import api from "../../services/api";
import { confirmDialog, noticeDialog } from "../../components/ConfirmDialog";
import { askRequiredFields } from "./CustomFields";

const codeOf = (err) => err && err.response && err.response.data && err.response.data.error;

// "Ligação ou Visita", "qualquer tarefa": what the stage still waits for (the server names it in data.labels)
export const missingTasksText = (data) => {
  const labels = ((data && data.labels) || []).map(String).filter(Boolean);
  if (!labels.length) return "a tarefa pedida";
  if (labels.length === 1) return labels[0] === "qualquer tarefa" ? "uma tarefa" : `uma tarefa de ${labels[0]}`;
  return `uma tarefa de cada tipo: ${labels.slice(0, -1).join(", ")} e ${labels[labels.length - 1]}`;
};

/** true when moved, false when the person gave up; other errors are thrown. defs = the lead fields (options.leadFields) */
export const putStage = async (leadId, stage, extra = {}, defs = null) => {
  try {
    await api.put(`/leads/${leadId}/stage`, { stageId: stage.id, ...extra });
    return true;
  } catch (err) {
    const code = codeOf(err);
    if (code === "ERR_LEAD_FIELD_REQUIRED") {
      let fields = defs;
      if (!fields) fields = (await api.get("/crm/lead-fields").catch(() => ({ data: [] }))).data;
      if (!(await askRequiredFields(leadId, err.response.data, fields, stage.name))) return false;
      return putStage(leadId, stage, extra, fields);
    }
    if (code === "ERR_STAGE_TASK_REQUIRED") {
      await noticeDialog({
        title: `Para mover para “${stage.name}”`,
        message: `Antes de entrar nesta etapa, conclua ${missingTasksText(err.response.data.data)} na aba Tarefas do lead. Depois mova de novo.`,
      });
      return false;
    }
    if (code !== "ERR_ENROLL_UNDO_CONFIRM") throw err;
    const ok = await confirmDialog({
      title: "Desfazer a matrícula?",
      message: `O lead volta para “${stage.name}” e deixa de contar como matriculado. A ambientação pendente é cancelada e a tutoria deixa de ver o aluno. Fica registrado no histórico.`,
      confirmText: "Desfazer a matrícula",
      tone: "danger",
    });
    if (!ok) return false;
    return putStage(leadId, stage, { ...extra, undoEnroll: true }, defs);
  }
};
