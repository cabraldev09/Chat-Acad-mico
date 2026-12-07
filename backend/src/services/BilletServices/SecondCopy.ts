import { Op, UniqueConstraintError } from "sequelize";

import AppError from "../../errors/AppError";
import Billet from "../../models/Billet";
import BilletBatch from "../../models/BilletBatch";
import BilletBatchEvent from "../../models/BilletBatchEvent";
import BilletBatchItem from "../../models/BilletBatchItem";
import BilletCycle from "../../models/BilletCycle";
import BilletRefreshRequest from "../../models/BilletRefreshRequest";
import BilletSend from "../../models/BilletSend";
import { logger } from "../../utils/logger";
import { recordEvent } from "./Status";
import { blockReason } from "./StatusRules";

// ESP-024 PR 4b (D.2, B.9, F4): THE 2ND COPY. A new PDF for a student whose slip the owner already approved (or that already went out) does not
// overwrite it: it makes a NEW slip that replaces the old one (old.supersededById = new.id, new.replacesBilletId = old.id), and only the new one
// is current. A slip nobody approved yet is still a draft: its PDF is replaced in place, as before. The database keeps ONE current slip per
// student, kind and due date (partial unique index, migration 20270315000001); the writes of one student and kind are serialized by an
// advisory lock, so two imports at the same moment end with one current slip and the other replaced (or "repetido" when it is the same file).

// a batch that holds an approved content (or one that started sending): its slip is "fixed"
const FIXED_BATCH = ["aprovado", "enviando", "concluido", "pausado"];
// a batch that has not started: it follows the new slip and needs a new approval
const OPEN_BATCH = ["rascunho", "aguardando", "aprovado"];

export const isFixed = async (billetId: number, transaction?: any): Promise<boolean> => {
  const items = await BilletBatchItem.findAll({ where: { billetId } as any, attributes: ["batchId"], transaction });
  if (items.length && (await BilletBatch.count({ where: { id: items.map(i => i.batchId), status: { [Op.in]: FIXED_BATCH } } as any, transaction }))) return true;
  return (await BilletSend.count({ where: { billetId } as any, transaction })) > 0;
};

export type PlaceOutcome = "created" | "replaced" | "superseded" | "repeated" | "purged" | "has_state" | "blocked_pdf" | "other_slip";
export interface PlaceInput {
  cycle: BilletCycle;
  studentId: number;
  kind: string;
  // the fields read from the PDF (RGM, amount, due date, check) and its SHA-256
  fields: Record<string, unknown>;
  hash: string;
  userId: number;
  // the administrator's explicit attach may reopen a slip whose PDF the retention erased (G-02); the import in bulk never does
  reopen: boolean;
  // the attach on ONE slip (the charge where the administrator attached): the current slip found must be that one, else nothing changes
  onlyBilletId?: number;
}
export interface PlaceResult { billet: Billet; outcome: PlaceOutcome; oldFilePath: string | null }

const reopenFields = (b: Billet, userId: number): Record<string, unknown> => (b.purgedAt ? { purgedAt: null, pdfReopenedBy: userId, pdfReopenedAt: new Date() } : {});

const placeOnce = (input: PlaceInput): Promise<PlaceResult> => Billet.sequelize!.transaction(async transaction => {
  const { cycle, studentId, kind, fields, hash, userId } = input;
  await Billet.sequelize!.query("SELECT pg_advisory_xact_lock(hashtext(:key))", { replacements: { key: `billet:${studentId}:${kind}` }, transaction });
  // the current slip of the student and kind with the SAME due date, in ANY cycle (the unique index is for every cycle: the 2nd copy of a closed
  // month arrives through the open cycle); otherwise the current slip of this cycle
  const due = fields.pdfDueDate ? String(fields.pdfDueDate).slice(0, 10) : null;
  const sameDue = due ? await Billet.findOne({ where: { studentId, kind, pdfDueDate: due, supersededById: null, canceledAt: null } as any, order: [["id", "DESC"]], transaction, lock: transaction.LOCK.UPDATE }) : null;
  const current = sameDue || await Billet.findOne({ where: { cycleId: cycle.id, studentId, kind, supersededById: null } as any, order: [["id", "DESC"]], transaction, lock: transaction.LOCK.UPDATE });
  if (input.onlyBilletId && (!current || current.id !== input.onlyBilletId)) return { billet: current as any, outcome: "other_slip", oldFilePath: null };
  if (!current) {
    const billet = await Billet.create({ cycleId: cycle.id, poloId: cycle.poloId, studentId, kind, createdBy: userId, ...fields } as any, { transaction });
    return { billet, outcome: "created", oldFilePath: null };
  }
  if (current.purgedAt && !input.reopen) return { billet: current, outcome: "purged", oldFilePath: null };
  if (!current.purgedAt && current.filePath && current.fileSha256 === hash) return { billet: current, outcome: "repeated", oldFilePath: null };
  // a slip with a payment, "pago informado", "em análise" or canceled does not take another PDF: a new slip would be born "nao_verificado" and
  // could be charged again (Auditor 429-2, Segurança P-1). The administrator looks at it first.
  if (current.filePath && blockReason(current, new Date())) return { billet: current, outcome: "has_state", oldFilePath: null };
  // no PDF yet (a "sem boleto" mark, a charge waiting for its PDF), a reopening, or a draft nobody approved: the same slip takes the new PDF
  if (!current.filePath || current.purgedAt || !(await isFixed(current.id, transaction))) {
    const oldFilePath = current.filePath || null;
    // a student who changed polo: the slip found by the due date was of the old polo; the new PDF belongs to the polo (and cycle) of the import
    // (Segurança S-1: the new coordination sees it, the old one does not)
    const move = current.poloId !== cycle.poloId ? { cycleId: cycle.id, poloId: cycle.poloId } : {};
    await current.update({ ...fields, ...reopenFields(current, userId), ...move } as any, { transaction });
    return { billet: current, outcome: "replaced", oldFilePath };
  }
  // a blocked PDF (another student's RGM, a twin) never replaces a slip already approved or sent (Auditor 429-4)
  if (fields.checkStatus === "bloqueado") return { billet: current, outcome: "blocked_pdf", oldFilePath: null };
  // the 2nd copy, in the cycle of the slip it replaces. The old slip leaves the current ones first (a self reference for a moment: the unique
  // indexes see one current slip only)
  await current.update({ supersededById: current.id } as any, { transaction });
  // (the cycle of the old slip when it is of this polo; a student who changed polo gets it in the polo and cycle of the import, S-1)
  const home = current.poloId === cycle.poloId ? { cycleId: current.cycleId, poloId: current.poloId } : { cycleId: cycle.id, poloId: cycle.poloId };
  const billet = await Billet.create({ ...home, studentId, kind, createdBy: userId, replacesBilletId: current.id, ...fields } as any, { transaction });
  await current.update({ supersededById: billet.id } as any, { transaction });
  await recordEvent(current.id, "supersededById", null, billet.id, userId, "manual", "2ª via importada", new Date(), transaction);
  // the batches that did not start follow the new slip, and their approval is worth nothing now (the content changed)
  const items = await BilletBatchItem.findAll({ where: { billetId: current.id } as any, attributes: ["id", "batchId"], transaction });
  const open = items.length ? await BilletBatch.findAll({ where: { id: items.map(i => i.batchId), status: { [Op.in]: OPEN_BATCH } } as any, transaction }) : [];
  for (const b of open) {
    // eslint-disable-next-line no-await-in-loop
    await BilletBatchItem.update({ billetId: billet.id, approvedSha256: null } as any, { where: { batchId: b.id, billetId: current.id } as any, transaction });
    if (b.status !== "rascunho") {
      // eslint-disable-next-line no-await-in-loop
      await BilletBatchItem.update({ approvedSha256: null } as any, { where: { batchId: b.id } as any, transaction });
      // eslint-disable-next-line no-await-in-loop
      await b.update({ status: "rascunho", submittedBy: null, submittedAt: null, decidedBy: null, decidedAt: null } as any, { transaction });
      // eslint-disable-next-line no-await-in-loop
      await BilletBatchEvent.create({ batchId: b.id, userId, action: "voltou_para_rascunho", note: "2ª via de um boleto do lote: precisa de nova aprovação" } as any, { transaction });
    }
  }
  // the request of a new 2nd copy of the old slip is collected
  await BilletRefreshRequest.update({ status: "coletado" } as any, { where: { billetId: current.id, status: "pedido" } as any, transaction });
  return { billet, outcome: "superseded", oldFilePath: null };
});

// two writes at the same moment are serialized by the lock; a unique violation (a write of another path) is tried again, reading the winner
export const placePdf = async (input: PlaceInput): Promise<PlaceResult> => {
  for (let attempt = 1; ; attempt += 1) {
    try {
      // eslint-disable-next-line no-await-in-loop
      return await placeOnce(input);
    } catch (err) {
      if (!(err instanceof UniqueConstraintError) || attempt >= 3) throw err;
      logger.info(`billet of student ${input.studentId}: another write won, trying again (${attempt})`);
    }
  }
};

// ---- "Pedir nova 2ª via" (B.9): one open request per slip; nothing goes to the student
export interface RefreshResult { request: BilletRefreshRequest; changed: boolean }
export const requestRefresh = async (billet: Billet, userId: number, rawReason: unknown): Promise<RefreshResult> => {
  if (billet.checkStatus === "sem_boleto" || billet.checkStatus === "bloqueado" || !billet.studentId) throw new AppError("ERR_BILLET_NOT_ACTIONABLE", 409);
  // (Pay is loaded here, not at the top: Cycle loads this module, and Pay loads the database)
  const { reasonOf } = await import("./Pay");
  const reason = rawReason === undefined || rawReason === null || rawReason === "" ? null : reasonOf(rawReason);
  const open = await BilletRefreshRequest.findOne({ where: { billetId: billet.id, status: "pedido" } as any });
  if (open) return { request: open, changed: false };
  try {
    const request = await BilletRefreshRequest.create({ billetId: billet.id, requestedBy: userId, reason, status: "pedido" } as any);
    return { request, changed: true };
  } catch (err) {
    // two clicks at the same moment: the unique index keeps one; the other gets it
    if (!(err instanceof UniqueConstraintError)) throw err;
    return { request: (await BilletRefreshRequest.findOne({ where: { billetId: billet.id, status: "pedido" } as any }))!, changed: false };
  }
};
