import { Op } from "sequelize";

import AppError from "../../errors/AppError";
import { normalizeEmail, normalizePhone } from "../../helpers/Phone";
import { brPhoneVariants } from "../../helpers/PhoneVariants";
import Billet from "../../models/Billet";
import BilletBatch from "../../models/BilletBatch";
import BilletBatchItem from "../../models/BilletBatchItem";
import BilletCycle from "../../models/BilletCycle";
import Contact from "../../models/Contact";
import Lead from "../../models/Lead";
import Message from "../../models/Message";
import Polo from "../../models/Polo";
import Student from "../../models/Student";
import { MAX_FILES_PER_IMPORT, checkBillet, normRgm, pdfProblem, readBillet, rgmOfFileName, textOfPdf } from "./Parse";
import { activeStatuses, parseRules, statusMatches } from "./Settings";
import { fullPathOf, relPathOf, removePdf, sha256, writePdf } from "./Storage";
import { logger } from "../../utils/logger";
import { countable, countedOf, stateContext, stateView } from "./Status";
import { isFixed, placePdf } from "./SecondCopy";
import { paymentCounts } from "./StatusRules";

// ESP-021, Parte 1: the list of the month of a polo, the status of the students (SIAA, D1), the PDFs and their check, the "cobrar" marks.
// Every function here receives the polo already checked by the caller (Access.ts): the coordination never reaches another polo's cycle.

export const isMonth = (m: unknown): m is string => typeof m === "string" && /^20[2-9][0-9]-(0[1-9]|1[0-2])$/.test(m);


// the semester of a month of the cycle: 01–06 → AAAA/1, 07–12 → AAAA/2
export const termOfMonth = (month: string): string => `${month.slice(0, 4)}/${Number(month.slice(5, 7)) <= 6 ? 1 : 2}`;
export const termOfCycle = (cycle: Pick<BilletCycle, "month" | "term">): string => cycle.term || termOfMonth(cycle.month);

// 2B: a polo not selected for the month imports nothing (relation, PDFs, charges) and makes no batch
export const assertSelected = (cycle: Pick<BilletCycle, "selected">): void => {
  if (!cycle.selected) throw new AppError("ERR_BILLET_POLO_NOT_SELECTED", 400);
};

// ---- D1: who is active in the month
type StatusFields = Pick<Student, "siaaStatusCode" | "siaaStatusText" | "siaaStatusMonth" | "financeActiveOverride">;
// null = no status of the SIAA imported for this cycle (a pending item, never guessed from the block of the portal). Computed, not kept:
// a change of the list of active statuses counts at once for everybody.
export const financeActiveOf = (s: StatusFields, month: string, statuses: string[]): boolean | null => {
  if (s.siaaStatusMonth !== month) return null;
  if (s.financeActiveOverride === true || s.financeActiveOverride === false) return s.financeActiveOverride;
  return statusMatches(statuses, s.siaaStatusCode, s.siaaStatusText);
};
export const STATUS_ATTRS = ["siaaStatusCode", "siaaStatusText", "siaaStatusMonth", "financeActiveOverride"];
// the import of the relation of the SIAA (WACDREL19) lives in Relation.ts

// the administrator's adjustment of one student (counts as active or not), always with a short reason (no personal data)
export const adjustActive = async (student: Student, value: boolean | null, note: string, userId: number): Promise<Student> => {
  const clean = String(note || "").replace(/\s+/g, " ").trim().slice(0, 200);
  if (value !== null && clean.length < 5) throw new AppError("ERR_BILLET_ADJUST_NOTE", 400);
  return student.update({ financeActiveOverride: value, financeOverrideBy: value === null ? null : userId, financeOverrideAt: value === null ? null : new Date(), financeOverrideNote: value === null ? null : clean } as any);
};

// ---- the contact of each student: WhatsApp number, e-mail, an earlier conversation, the opt-out of the contact
export interface ContactInfo { contactId: number | null; phone: string | null; email: string | null; talkedBefore: boolean; optOut: boolean }
export const contactsOf = async (students: Student[]): Promise<Map<number, ContactInfo>> => {
  const leadIds = students.map(s => s.leadId).filter(Boolean);
  const leads = leadIds.length ? await Lead.findAll({ where: { id: leadIds } as any, attributes: ["id", "contactId"] }) : [];
  const contactOfLead = new Map(leads.map(l => [l.id, l.contactId]));
  const phones = [...new Set(students.flatMap(s => { const p = normalizePhone(s.phone); return p ? brPhoneVariants(p) : []; }))];
  const byNumber = phones.length ? await Contact.findAll({ where: { number: { [Op.in]: phones } } as any, attributes: ["id", "number", "optOut"] }) : [];
  const ids = [...new Set([...leads.map(l => l.contactId).filter(Boolean), ...byNumber.map(c => c.id)])] as number[];
  const contacts = ids.length ? await Contact.findAll({ where: { id: ids } as any, attributes: ["id", "number", "optOut"] }) : [];
  const byId = new Map(contacts.map(c => [c.id, c]));
  // an earlier conversation: the contact wrote at least once (a message that did not come from us)
  const talked = new Set(ids.length ? (await Message.findAll({ where: { contactId: ids, fromMe: false } as any, attributes: ["contactId"], group: ["contactId"] } as any)).map(m => m.contactId) : []);
  const out = new Map<number, ContactInfo>();
  students.forEach(s => {
    const phone = normalizePhone(s.phone);
    const variants = new Set(phone ? brPhoneVariants(phone) : []);
    // the contact of the number of the student (the number the slip goes to); else the contact of their lead
    const c = byNumber.find(x => variants.has(x.number)) || (s.leadId ? byId.get(contactOfLead.get(s.leadId) as number) : undefined) || null;
    const sameNumber = !!c && variants.has(c.number);
    out.set(s.id, { contactId: c?.id || null, phone, email: normalizeEmail(s.email), talkedBefore: !!c && sameNumber && talked.has(c.id), optOut: !!c && !!c.optOut });
  });
  return out;
};

// ---- the PDFs
export interface ImportFile { name: string; bytes: Buffer }
export interface ImportResult { accepted: number; refused: Array<{ file: string; reason: string }>; byStatus: Record<string, number> }

// the student behind each RGM (every polo) and whether they are on the list of the month
const ownersOf = async (cycle: BilletCycle) => {
  const statuses = await activeStatuses();
  const students = await Student.findAll({ where: { rgm: { [Op.ne]: null } } as any, attributes: ["id", "rgm", "poloId", ...STATUS_ATTRS] });
  return new Map(students.map(s => [normRgm(s.rgm), { id: s.id, poloId: s.poloId, active: s.poloId === cycle.poloId && financeActiveOf(s, cycle.month, statuses) === true }]));
};

// the slip of a cycle that an approved (or waiting) batch holds cannot change without the batch going back to "rascunho" (Batch.ts does it)
export const importPdfs = async (cycle: BilletCycle, files: ImportFile[], userId: number): Promise<ImportResult> => {
  if (cycle.status !== "aberto") throw new AppError("ERR_BILLET_CYCLE_CLOSED", 409);
  if (!files.length) throw new AppError("ERR_BILLET_NO_FILES", 400);
  if (files.length > MAX_FILES_PER_IMPORT) throw new AppError("ERR_BILLET_TOO_MANY_FILES", 400);
  const rules = await parseRules();
  const owners = await ownersOf(cycle);
  const out: ImportResult = { accepted: 0, refused: [], byStatus: { ok: 0, conferir: 0, bloqueado: 0 } };
  const touched: number[] = [];
  for (const f of files) {
    const label = String(f.name || "arquivo").split(/[\\/]/).pop()!.slice(0, 80);
    const problem = pdfProblem(f.bytes);
    if (problem) { out.refused.push({ file: label, reason: problem }); continue; }
    const hash = sha256(f.bytes);
    // eslint-disable-next-line no-await-in-loop
    const twin = await Billet.findOne({ where: { fileSha256: hash, purgedAt: null } as any, attributes: ["id", "studentId", "cycleId"] });
    // eslint-disable-next-line no-await-in-loop
    const reading = readBillet(await textOfPdf(f.bytes), rules);
    const owner = reading.rgm ? owners.get(reading.rgm) || null : null;
    const hinted = rgmOfFileName(label);
    const fileOwner = hinted ? owners.get(hinted) || null : null;
    // ESP-024 4b (criterion 28): the same PDF again for a slip of this student that was already approved or sent → "repetido", nothing new.
    // Before any approval, the twin stays a blocked row, as before (ESP-021)
    // eslint-disable-next-line no-await-in-loop
    if (twin && owner && twin.studentId === owner.id && (await isFixed(twin.id))) { out.refused.push({ file: label, reason: "repetido: o mesmo PDF já está no boleto deste aluno" }); continue; }
    const check = checkBillet({ reading, cycleMonth: cycle.month, cyclePoloId: cycle.poloId, duplicate: !!twin, owner, fileOwnerId: fileOwner?.id || null });
    // the student of the slip: the owner of the RGM when it is of this polo and nothing is wrong with the file; a PDF without a readable RGM
    // stays with the student the name of the file points to (to check by hand); a blocked PDF belongs to nobody
    const studentId = check.status === "bloqueado" ? null : owner && owner.poloId === cycle.poloId ? owner.id : !reading.rgm && fileOwner && fileOwner.poloId === cycle.poloId ? fileOwner.id : null;
    const fields = { pdfRgm: reading.rgm, pdfAmountCents: reading.amountCents, pdfDueDate: reading.dueDate, fileSha256: hash, checkStatus: check.status, checkReason: check.reason, noBilletReason: null, confirmedBy: null, confirmedAt: null };
    let row: Billet;
    let oldFile: string | null = null;
    if (studentId) {
      // a new PDF of the same student: a draft takes it in place (the batch goes back to "rascunho"); an approved or sent slip gets a 2nd copy
      // eslint-disable-next-line no-await-in-loop
      const placed = await placePdf({ cycle, studentId, kind: "mensal", fields, hash, userId, reopen: false });
      // G-02: a slip whose PDF was erased by the retention never gets a file again (it would stay on the disk with no end)
      if (placed.outcome === "purged") { out.refused.push({ file: label, reason: "o PDF deste boleto já foi apagado pelo prazo de guarda" }); continue; }
      if (placed.outcome === "repeated") { out.refused.push({ file: label, reason: "repetido: o mesmo PDF já está no boleto deste aluno" }); continue; }
      if (placed.outcome === "has_state") { out.refused.push({ file: label, reason: "o boleto deste aluno tem baixa, pago informado, está em análise ou foi cancelado: confira antes de trocar o PDF" }); continue; }
      row = placed.billet;
      oldFile = placed.oldFilePath;
    } else {
      // eslint-disable-next-line no-await-in-loop
      row = await Billet.create({ cycleId: cycle.id, poloId: cycle.poloId, studentId, kind: "mensal", createdBy: userId, ...fields } as any);
    }
    const rel = relPathOf(cycle.poloId, cycle.month, row.id);
    if (oldFile && oldFile !== rel) removePdf(oldFile);
    writePdf(rel, f.bytes);
    // eslint-disable-next-line no-await-in-loop
    await row.update({ filePath: rel, pdfSavedAt: new Date() } as any);
    touched.push(row.id);
    out.accepted += 1;
    out.byStatus[check.status] = (out.byStatus[check.status] || 0) + 1;
  }
  if (touched.length) await (await import("./Batch")).billetsChanged(touched, userId, "PDF trocado ou importado de novo");
  return out;
};

// the check again for the cycle (after a new import of the statuses: who is active may have changed). A slip confirmed by hand keeps it.
export const refreshChecksOf = async (cycle: BilletCycle): Promise<void> => {
  const owners = await ownersOf(cycle);
  const rows = await Billet.findAll({ where: { cycleId: cycle.id, kind: "mensal", confirmedAt: null, purgedAt: null, supersededById: null } as any });
  for (const b of rows) {
    if (b.checkStatus === "bloqueado" || b.checkStatus === "sem_boleto") continue;
    const owner = b.pdfRgm ? owners.get(b.pdfRgm) || null : null;
    const check = checkBillet({ reading: { rgm: b.pdfRgm, amountCents: b.pdfAmountCents, dueDate: b.pdfDueDate }, cycleMonth: cycle.month, cyclePoloId: cycle.poloId, duplicate: false, owner });
    const studentId = owner && owner.poloId === cycle.poloId ? owner.id : b.studentId;
    if (check.status !== b.checkStatus || check.reason !== b.checkReason || studentId !== b.studentId) {
      // eslint-disable-next-line no-await-in-loop
      await b.update({ checkStatus: check.status, checkReason: check.reason, studentId } as any).catch(() => undefined);
    }
  }
};

// "conferir": the administrator opens the PDF and confirms or corrects the RGM, the amount and the due date (recorded: who and when)
export const confirmBillet = async (billet: Billet, input: { rgm?: unknown; amountCents?: unknown; dueDate?: unknown }, userId: number): Promise<Billet> => {
  if (billet.purgedAt) throw new AppError("ERR_BILLET_PURGED", 410);
  if (billet.checkStatus === "bloqueado") throw new AppError("ERR_BILLET_BLOCKED", 409);
  if (billet.checkStatus === "sem_boleto" || !billet.filePath) throw new AppError("ERR_BILLET_NO_PDF", 409);
  const cycle = await BilletCycle.findByPk(billet.cycleId);
  if (!cycle || cycle.status !== "aberto") throw new AppError("ERR_BILLET_CYCLE_CLOSED", 409);
  const rgm = normRgm(String(input.rgm ?? billet.pdfRgm ?? ""));
  const amountCents = Number(input.amountCents ?? billet.pdfAmountCents);
  const dueDate = String(input.dueDate ?? billet.pdfDueDate ?? "");
  if (!rgm || !Number.isInteger(amountCents) || amountCents <= 0 || amountCents > 10000000 || !/^\d{4}-\d{2}-\d{2}$/.test(dueDate)) throw new AppError("ERR_BILLET_FIELDS", 400);
  const owner = (await ownersOf(cycle)).get(rgm) || null;
  const check = checkBillet({ reading: { rgm, amountCents, dueDate }, cycleMonth: cycle.month, cyclePoloId: cycle.poloId, duplicate: false, owner });
  // confirmed by hand: "ok" when the student is of this polo and on the list; any other problem stays to be solved
  if (check.status === "bloqueado") throw new AppError("ERR_BILLET_OTHER_POLO", 409);
  if (!owner || !owner.active) throw new AppError("ERR_BILLET_NOT_ACTIVE", 409);
  if (check.status !== "ok") throw new AppError("ERR_BILLET_DUE_MONTH", 409);
  const taken = await Billet.findOne({ where: { cycleId: cycle.id, studentId: owner.id, kind: billet.kind, supersededById: null, id: { [Op.ne]: billet.id } } as any, attributes: ["id"] });
  if (taken) throw new AppError("ERR_BILLET_STUDENT_HAS_ONE", 409);
  await billet.update({ studentId: owner.id, pdfRgm: rgm, pdfAmountCents: amountCents, pdfDueDate: dueDate, checkStatus: "ok", checkReason: "conferido à mão", confirmedBy: userId, confirmedAt: new Date() } as any);
  await (await import("./Batch")).billetsChanged([billet.id], userId, "boleto conferido à mão");
  return billet;
};

// removing a slip (before any batch sends it): the PDF is erased and the row goes
export const removeBillet = async (billet: Billet, userId: number): Promise<void> => {
  const held = await BilletBatchItem.findAll({ where: { billetId: billet.id }, attributes: ["batchId"] });
  const sending = held.length ? await BilletBatch.count({ where: { id: held.map(h => h.batchId), status: { [Op.in]: ["enviando", "concluido"] } } as any }) : 0;
  if (sending) throw new AppError("ERR_BILLET_IN_SENT_BATCH", 409);
  const batchIds = held.map(h => h.batchId);
  removePdf(billet.filePath);
  await BilletBatchItem.destroy({ where: { billetId: billet.id } });
  await billet.destroy();
  if (batchIds.length) await (await import("./Batch")).batchesChanged(batchIds, userId, "boleto removido");
};

// "cobrar" (only the administrator): a slip of kind "cobranca" for a student of the list, with the amount and due date of the open debt
// (typed, or read from its own PDF later); who and when are kept
export const markCharge = async (cycle: BilletCycle, studentId: number, input: { amountCents?: unknown; dueDate?: unknown }, userId: number): Promise<Billet> => {
  if (cycle.status !== "aberto") throw new AppError("ERR_BILLET_CYCLE_CLOSED", 409);
  const student = await Student.findOne({ where: { id: studentId, poloId: cycle.poloId } });
  if (!student) throw new AppError("ERR_BILLET_STUDENT", 404);
  const amountCents = Number(input.amountCents);
  const dueDate = String(input.dueDate || "");
  if (!Number.isInteger(amountCents) || amountCents <= 0 || amountCents > 10000000 || !/^\d{4}-\d{2}-\d{2}$/.test(dueDate)) throw new AppError("ERR_BILLET_FIELDS", 400);
  const [row, created] = await Billet.findOrCreate({
    where: { cycleId: cycle.id, studentId, kind: "cobranca", supersededById: null } as any,
    defaults: { cycleId: cycle.id, poloId: cycle.poloId, studentId, kind: "cobranca", pdfRgm: normRgm(student.rgm), pdfAmountCents: amountCents, pdfDueDate: dueDate, checkStatus: "conferir", checkReason: "falta o PDF do boleto atualizado", chargedBy: userId, chargedAt: new Date(), createdBy: userId } as any
  });
  if (!created) await row.update({ pdfAmountCents: amountCents, pdfDueDate: dueDate, chargedBy: userId, chargedAt: new Date() } as any);
  await (await import("./Batch")).billetsChanged([row.id], userId, "cobrança alterada");
  return row;
};

// G-02: a slip whose PDF was erased by the retention takes a new PDF only by an explicit attach of the administrator (the routes of the
// attach are isSystemAdmin): it is reopened (purgedAt back to null) with who and when; the new file has the normal term again (pdfSavedAt).
// The import in bulk never reopens (the file comes back as refused).
const reopenOf = (b: Billet, userId: number): Record<string, unknown> => {
  if (!b.purgedAt) return {};
  logger.info(`billet ${b.id}: reaberto por novo PDF (usuário ${userId})`);
  return { purgedAt: null, pdfReopenedBy: userId, pdfReopenedAt: new Date() };
};

// the PDF of a charge (the updated slip of the SIAA): the same checks of the file; the RGM read must be the student's
export const attachChargePdf = async (billet: Billet, file: ImportFile, userId: number): Promise<Billet> => {
  if (billet.kind !== "cobranca") throw new AppError("ERR_BILLET_KIND", 400);
  // G-02: a charge whose PDF was erased gets a new one only as a reopening (the administrator; recorded): the new PDF has its own term
  const reopen = reopenOf(billet, userId);
  const problem = pdfProblem(file.bytes);
  if (problem) throw new AppError("ERR_BILLET_FILE", 400, { detail: problem });
  const student = await Student.findByPk(billet.studentId, { attributes: ["id", "rgm"] });
  const reading = readBillet(await textOfPdf(file.bytes), await parseRules());
  const hash = sha256(file.bytes);
  const twin = await Billet.findOne({ where: { fileSha256: hash, purgedAt: null, id: { [Op.ne]: billet.id } } as any, attributes: ["id"] });
  let status: string = "ok";
  let reason: string | null = null;
  if (twin) { status = "bloqueado"; reason = "PDF repetido: o mesmo arquivo já está em outro boleto"; }
  else if (reading.rgm && student && reading.rgm !== normRgm(student.rgm)) { status = "bloqueado"; reason = "o RGM do PDF é de outro aluno"; }
  else if (!reading.rgm || !reading.amountCents || !reading.dueDate) { status = "conferir"; reason = "não li RGM, valor ou vencimento no PDF"; }
  const cycle = await BilletCycle.findByPk(billet.cycleId);
  const fields = { fileSha256: hash, checkStatus: status, checkReason: reason, ...(status === "ok" ? { pdfAmountCents: reading.amountCents, pdfDueDate: reading.dueDate } : {}), confirmedBy: null, confirmedAt: null };
  // ESP-024 4b: a charge already approved or sent keeps its PDF and gets a 2nd copy; a draft (or a reopening) takes the new PDF in place
  let row = billet;
  let oldFile: string | null = null;
  if (!billet.supersededById && billet.studentId && billet.filePath && !billet.purgedAt) {
    const placed = await placePdf({ cycle: cycle!, studentId: billet.studentId, kind: "cobranca", fields: { ...fields, pdfRgm: billet.pdfRgm, chargedBy: billet.chargedBy, chargedAt: billet.chargedAt, pdfAmountCents: (fields as any).pdfAmountCents ?? billet.pdfAmountCents, pdfDueDate: (fields as any).pdfDueDate ?? billet.pdfDueDate }, hash, userId, reopen: false, onlyBilletId: billet.id });
    // the current charge of that due date is ANOTHER one: this attach does not touch it, nor this charge (Auditor 429-A, Segurança S-1)
    if (placed.outcome === "other_slip") throw new AppError("ERR_BILLET_COPY_OTHER_SLIP", 409);
    if (placed.outcome === "repeated") throw new AppError("ERR_BILLET_REPEATED", 409);
    if (placed.outcome === "has_state") throw new AppError("ERR_BILLET_COPY_HAS_STATE", 409);
    if (placed.outcome === "blocked_pdf") throw new AppError("ERR_BILLET_FILE", 400, { detail: reason || "PDF bloqueado" });
    row = placed.billet;
    // only the file of the row that took the new PDF goes (the row found may be another one: S-1, its PDF is not this one's)
    oldFile = placed.outcome === "replaced" ? placed.oldFilePath : null;
  } else {
    removePdf(billet.filePath);
    await billet.update({ ...reopen, ...fields } as any);
  }
  const rel = relPathOf(row.poloId, cycle!.month, row.id);
  if (oldFile && oldFile !== rel) removePdf(oldFile);
  writePdf(rel, file.bytes);
  await row.update({ filePath: rel, pdfSavedAt: new Date() } as any);
  await (await import("./Batch")).billetsChanged([row.id], userId, "PDF da cobrança trocado");
  return row;
};

// ---- "sem boleto" (Parte 1, item 6): an active student with no PDF, with the reason; off the batch, counted on the check screen
export const NO_BILLET_REASONS = ["nao_existem_boletos", "acordo_sem_2a_via", "outro"] as const;
export const NO_BILLET_LABEL: Record<string, string> = { nao_existem_boletos: "não existem boletos no SIAA", acordo_sem_2a_via: "acordo sem 2ª via", outro: "outro" };
export const markNoBillet = async (cycle: BilletCycle, student: Student, input: { reason?: unknown; note?: unknown }, userId: number): Promise<Billet> => {
  if (cycle.status !== "aberto") throw new AppError("ERR_BILLET_CYCLE_CLOSED", 409);
  if (student.poloId !== cycle.poloId) throw new AppError("ERR_BILLET_STUDENT", 404);
  const reason = String(input.reason || "");
  if (!(NO_BILLET_REASONS as readonly string[]).includes(reason)) throw new AppError("ERR_BILLET_NO_BILLET_REASON", 400);
  const note = String(input.note || "").replace(/\s+/g, " ").trim().slice(0, 150);
  if (reason === "outro" && note.length < 5) throw new AppError("ERR_BILLET_NO_BILLET_REASON", 400);
  const existing = await Billet.findOne({ where: { cycleId: cycle.id, studentId: student.id, kind: "mensal", supersededById: null } as any });
  // a PDF already kept is removed first (the button "remover"), so nothing is lost by a click
  if (existing && existing.filePath) throw new AppError("ERR_BILLET_HAS_PDF", 409);
  const fields = { checkStatus: "sem_boleto", noBilletReason: reason, checkReason: reason === "outro" ? `sem boleto: ${note}` : `sem boleto: ${NO_BILLET_LABEL[reason]}`, confirmedBy: userId, confirmedAt: new Date() };
  const row = existing ? await existing.update(fields as any) : await Billet.create({ cycleId: cycle.id, poloId: cycle.poloId, studentId: student.id, kind: "mensal", createdBy: userId, ...fields } as any);
  await (await import("./Batch")).billetsChanged([row.id], userId, "marcado sem boleto");
  return row;
};

// "anexar PDF" on the row of a student (the slip of an agreement, "ACORDO DDM", that the 2nd copy of the polo does not show): the same checks
// of the file and of the reading; a PDF without a readable RGM stays with this student to check; a PDF with the RGM of anybody else is blocked
export const attachStudentPdf = async (cycle: BilletCycle, student: Student, file: ImportFile, userId: number): Promise<Billet> => {
  if (cycle.status !== "aberto") throw new AppError("ERR_BILLET_CYCLE_CLOSED", 409);
  if (student.poloId !== cycle.poloId) throw new AppError("ERR_BILLET_STUDENT", 404);
  const problem = pdfProblem(file.bytes);
  if (problem) throw new AppError("ERR_BILLET_FILE", 400, { detail: problem });
  const hash = sha256(file.bytes);
  const twin = await Billet.findOne({ where: { fileSha256: hash, purgedAt: null } as any, attributes: ["id"] });
  const reading = readBillet(await textOfPdf(file.bytes), await parseRules());
  const owners = await ownersOf(cycle);
  const mine = owners.get(normRgm(student.rgm)) || { id: student.id, poloId: student.poloId, active: false };
  let check: { status: string; reason: string | null };
  if (twin) check = { status: "bloqueado", reason: "PDF repetido: o mesmo arquivo já está em outro boleto" };
  else if (reading.rgm && reading.rgm !== normRgm(student.rgm)) check = { status: "bloqueado", reason: "o RGM do PDF é de outro aluno" };
  else check = checkBillet({ reading, cycleMonth: cycle.month, cyclePoloId: cycle.poloId, duplicate: false, owner: reading.rgm ? mine : null });
  if (!reading.rgm && check.status === "conferir") check = { status: "conferir", reason: "PDF anexado à mão sem RGM legível: confira" };
  const existing = await Billet.findOne({ where: { cycleId: cycle.id, studentId: student.id, kind: "mensal", supersededById: null } as any });
  // a blocked PDF belongs to nobody (it never reaches a batch); the row of the student, if any, stays as it was
  const studentId = check.status === "bloqueado" ? null : student.id;
  const fields = { pdfRgm: reading.rgm, pdfAmountCents: reading.amountCents, pdfDueDate: reading.dueDate, fileSha256: hash, checkStatus: check.status, checkReason: check.reason, noBilletReason: null, confirmedBy: null, confirmedAt: null };
  let row: Billet;
  let oldFile: string | null = null;
  if (studentId) {
    // G-02: the row of a student whose PDF was erased gets a new one only as a reopening (the administrator; recorded). ESP-024 4b: an approved
    // or sent slip gets a 2nd copy instead of losing its PDF
    if (existing?.purgedAt) logger.info(`billet ${existing.id}: reaberto por novo PDF (usuário ${userId})`);
    const placed = await placePdf({ cycle, studentId, kind: "mensal", fields, hash, userId, reopen: true });
    if (placed.outcome === "repeated") throw new AppError("ERR_BILLET_REPEATED", 409);
    if (placed.outcome === "has_state") throw new AppError("ERR_BILLET_COPY_HAS_STATE", 409);
    row = placed.billet;
    oldFile = placed.oldFilePath;
  } else {
    row = await Billet.create({ cycleId: cycle.id, poloId: cycle.poloId, studentId, kind: "mensal", createdBy: userId, ...fields } as any);
  }
  const rel = relPathOf(cycle.poloId, cycle.month, row.id);
  if (oldFile && oldFile !== rel) removePdf(oldFile);
  writePdf(rel, file.bytes);
  await row.update({ filePath: rel, pdfSavedAt: new Date() } as any);
  await (await import("./Batch")).billetsChanged([row.id], userId, "PDF anexado à mão");
  return row;
};

// ---- the view of the cycle (the screen of the check): counts, the total, the list with each student's contact and the pending items
export const pdfOf = (b: Billet): string | null => (b.purgedAt ? null : fullPathOf(b.filePath));

export const cycleView = async (cycle: BilletCycle) => {
  const statuses = await activeStatuses();
  const students = await Student.findAll({
    where: { poloId: cycle.poloId } as any,
    attributes: ["id", "name", "rgm", "phone", "email", "leadId", "courseName", ...STATUS_ATTRS, "siaaTerm", "financeOverrideNote", "whatsappOptInAt", "whatsappOptInSource", "whatsappOptInRevokedAt"],
    order: [["name", "ASC"]]
  });
  const billets = await Billet.findAll({ where: { cycleId: cycle.id } as any, order: [["id", "ASC"]] });
  const contacts = await contactsOf(students);
  const byStudent = new Map<string, Billet>();
  // the current slip of each student and kind (a slip replaced by another, ESP-024 4b, is not the one on the list)
  billets.forEach(b => { if (b.studentId && !b.supersededById) byStudent.set(`${b.studentId}:${b.kind}`, b); });
  // ESP-024 (1a): the state of payment of each slip, derived (never "pago" by inference) and the numbers of the polo
  const stateCtx = await stateContext(billets);
  const pending: Array<{ studentId: number; reason: string }> = [];
  const list = students.map(s => {
    const active = financeActiveOf(s, cycle.month, statuses);
    const c = contacts.get(s.id)!;
    const optIn = !!s.whatsappOptInAt && !s.whatsappOptInRevokedAt;
    const monthly = byStudent.get(`${s.id}:mensal`) || null;
    if (active === null) pending.push({ studentId: s.id, reason: "sem situação do SIAA no mês" });
    else if (active) {
      if (!s.rgm) pending.push({ studentId: s.id, reason: "sem RGM" });
      if (!c.phone && !c.email) pending.push({ studentId: s.id, reason: "sem contato (WhatsApp e e-mail)" });
      if (!optIn && !c.email) pending.push({ studentId: s.id, reason: "sem opt-in e sem e-mail" });
      if (!c.phone) pending.push({ studentId: s.id, reason: "celular inválido ou vazio" });
      if (!monthly) pending.push({ studentId: s.id, reason: "sem boleto" });
      else if (monthly.checkStatus === "sem_boleto") pending.push({ studentId: s.id, reason: `sem boleto: ${NO_BILLET_LABEL[monthly.noBilletReason] || "outro"}` });
    }
    const monthlyState = monthly && !monthly.supersededById ? stateView(monthly, stateCtx) : null;
    return {
      course: s.courseName || null,
      billet: monthlyState && monthly!.checkStatus !== "sem_boleto" ? monthlyState : null,
      // what the relation shows for the student: the situation of the slip, "aguardando" for an active student with none yet
      situation: monthly && monthly.checkStatus !== "sem_boleto" ? monthlyState!.situation : active ? "aguardando" : null,
      id: s.id, name: s.name, rgm: s.rgm, active, siaaStatus: s.siaaStatusMonth === cycle.month ? [s.siaaStatusCode, s.siaaStatusText].filter(Boolean).join(" - ") || null : null, siaaTerm: s.siaaStatusMonth === cycle.month ? s.siaaTerm : null, adjusted: s.financeActiveOverride !== null && s.financeActiveOverride !== undefined, adjustNote: s.financeOverrideNote || null,
      hasWhatsapp: !!c.phone, hasEmail: !!c.email, talkedBefore: c.talkedBefore, optOut: c.optOut, optIn, optInSource: optIn ? s.whatsappOptInSource : null
    };
  });
  const rowOf = (b: Billet) => {
    const state = stateView(b, stateCtx);
    return { id: b.id, studentId: b.studentId, kind: b.kind, check: b.checkStatus, reason: b.checkReason, rgm: b.pdfRgm, amountCents: b.pdfAmountCents, dueDate: b.pdfDueDate, hasPdf: !!b.filePath && !b.purgedAt, purgedAt: b.purgedAt, noBilletReason: b.noBilletReason || null, confirmed: !!b.confirmedAt, charged: !!b.chargedAt,
      situation: state.situation, payStatus: state.payStatus, paidAt: state.paidAt, paidSource: state.paidSource, onHold: state.onHold, canceledAt: state.canceledAt, effectiveDueDate: state.effectiveDueDate,
      // ESP-024 4b: a slip replaced by a 2nd copy stays on the list as history, pointing to the one that replaced it
      supersededById: b.supersededById || null, replacesBilletId: b.replacesBilletId || null };
  };
  const current = billets.filter(b => !b.supersededById);
  const count = (st: string) => current.filter(b => b.kind === "mensal" && b.checkStatus === st).length;
  const activeList = list.filter(s => s.active);
  const total = current.filter(b => b.checkStatus === "ok").reduce((n, b) => n + (b.pdfAmountCents || 0), 0);
  return {
    cycle: { id: cycle.id, month: cycle.month, poloId: cycle.poloId, status: cycle.status, statusImportedAt: cycle.statusImportedAt, selected: !!cycle.selected, selectedAt: cycle.selectedAt || null, term: termOfCycle(cycle) },
    counts: {
      students: list.length, active: activeList.length, ok: count("ok"), conferir: count("conferir"), bloqueado: count("bloqueado"),
      semBoleto: activeList.filter(s => { const m = byStudent.get(`${s.id}:mensal`); return !m || m.checkStatus === "sem_boleto"; }).length,
      semBoletoMarcado: count("sem_boleto"),
      semContato: activeList.filter(s => !s.hasWhatsapp && !s.hasEmail).length,
      semSituacao: list.filter(s => s.active === null).length,
      cobrancas: current.filter(b => b.kind === "cobranca").length,
      totalCents: total,
      payment: paymentCounts(billets.filter(countable).map(b => countedOf(b, stateCtx)))
    },
    students: list,
    billets: billets.map(rowOf),
    pending
  };
};
