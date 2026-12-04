// Moving a lead between columns. Taking an enrolled student back to an open column undoes the enrollment (the server asks for the
// confirmation): the person confirms in the system's dialog, and the move is sent again with that answer. A stage that requires
// fields the lead does not have yet asks for them, saves them and moves.
import api from "../../services/api";
import { confirmDialog } from "../../components/ConfirmDialog";
import { askRequiredFields } from "./CustomFields";

const codeOf = (err) => err && err.response && err.response.data && err.response.data.error;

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
