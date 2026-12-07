import { Op } from "sequelize";

import Billet from "../../models/Billet";
import BilletCycle from "../../models/BilletCycle";
import BilletExportLog from "../../models/BilletExportLog";
import Student from "../../models/Student";
import { financeActiveOf, STATUS_ATTRS } from "./Cycle";
import { activeStatuses } from "./Settings";

// ESP-024 PR 10: the active students of a polo SELECTED for the month who have no valid PDF yet (no monthly slip "ok" with its file): the list the
// collection of the PDFs works from, and the administrator's export. The export carries the RGM only (never a name, a phone or an amount).
export type WithoutPdfState = "sem_pdf" | "conferir" | "sem_boleto" | "pdf_apagado";
export interface WithoutPdfRow { id: number; rgm: string | null; name: string; state: WithoutPdfState }

const EXPORT_KEEP_DAYS = 365;

export const withoutPdf = async (cycle: BilletCycle): Promise<WithoutPdfRow[]> => {
  const statuses = await activeStatuses();
  const students = await Student.findAll({ where: { poloId: cycle.poloId } as any, attributes: ["id", "name", "rgm", ...STATUS_ATTRS], order: [["name", "ASC"]] });
  const billets = await Billet.findAll({ where: { cycleId: cycle.id, kind: "mensal", studentId: { [Op.ne]: null }, supersededById: null } as any, attributes: ["id", "studentId", "checkStatus", "filePath", "purgedAt"] });
  const byStudent = new Map(billets.map(b => [b.studentId as number, b]));
  const out: WithoutPdfRow[] = [];
  for (const s of students) {
    if (financeActiveOf(s, cycle.month, statuses) !== true) continue;
    const b = byStudent.get(s.id);
    let state: WithoutPdfState | null = null;
    if (!b) state = "sem_pdf";
    else if (b.checkStatus === "sem_boleto") state = "sem_boleto";
    else if (b.checkStatus === "ok") state = b.purgedAt ? "pdf_apagado" : b.filePath ? null : "sem_pdf";
    else state = "conferir";
    if (state) out.push({ id: s.id, rgm: s.rgm || null, name: s.name, state });
  }
  return out;
};

// the export is recorded (who, when, polo, month, how many; never the RGMs); the lines older than 12 months go
export const recordExport = async (userId: number, cycle: BilletCycle, rows: number): Promise<void> => {
  await BilletExportLog.create({ userId, poloId: cycle.poloId, month: cycle.month, kind: "sem_pdf", rows } as any);
  await BilletExportLog.destroy({ where: { createdAt: { [Op.lt]: new Date(Date.now() - EXPORT_KEEP_DAYS * 86400000) } } as any });
};
