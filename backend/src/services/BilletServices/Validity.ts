import fs from "fs";

import AppError from "../../errors/AppError";
import { getAppTz } from "../../helpers/AppTime";
import Billet from "../../models/Billet";
import BilletBatch from "../../models/BilletBatch";
import BilletBatchItem from "../../models/BilletBatchItem";
import BilletCycle from "../../models/BilletCycle";
import Contact from "../../models/Contact";
import Student from "../../models/Student";
import Whatsapp from "../../models/Whatsapp";
import { isWithinBusinessHours } from "../AutomationServices/BusinessHours";
import { contactsOf, financeActiveOf } from "./Cycle";
import { optInActive } from "./OptIn";
import { activeStatuses } from "./Settings";
import { holidaysOf } from "./Status";
import { fullPathOf } from "./Storage";
import { APPROVED_BATCH_STATUSES, Approval, Validity, ValidityFacts, validityOf } from "./ValidityRules";

// ESP-024 B.4 (PR 4a): billetValidity, THE ONE PLACE that says whether a slip may go to the student now. It reads everything from the database
// at each call (the click and, again, the send: a slip paid, held or past its due date in between does not go). It changes nothing.
// The answer carries no PDF, no link and no amount: it is a state, for the screens of the administrator, the coordination and (later) the
// secretary and the tutor.

export interface ValidityContext {
  // the contact of the conversation the slip would go to (B-18): it must be the student's own number, one they already wrote from
  contactId?: number | null;
  // the number the slip would leave by: its business hours count (B.5); without it the hours are not asked
  whatsappId?: number | null;
  now?: Date;
}
export interface BilletValidity extends Validity { billetId: number }

const dayOf = (now: Date): string => now.toLocaleDateString("en-CA", { timeZone: getAppTz() });

// the batches that hold the slip, with the SHA-256 each approval saw (S-2)
export const approvalsOf = async (billetId: number): Promise<Approval[]> => {
  const items = await BilletBatchItem.findAll({ where: { billetId } as any, attributes: ["batchId", "approvedSha256"] });
  if (!items.length) return [];
  const batches = await BilletBatch.findAll({ where: { id: items.map(i => i.batchId) } as any, attributes: ["id", "status"] });
  const status = new Map(batches.map(b => [b.id, b.status]));
  return items.filter(i => status.has(i.batchId)).map(i => ({ status: status.get(i.batchId)!, approvedSha256: i.approvedSha256 || null }));
};

const openCycleOf = async (billet: Billet, poloId: number): Promise<BilletCycle | null> => {
  const items = billet.fileSha256 ? await BilletBatchItem.findAll({ where: { billetId: billet.id, approvedSha256: billet.fileSha256 } as any, attributes: ["batchId"] }) : [];
  const batches = items.length ? await BilletBatch.findAll({ where: { id: items.map(i => i.batchId), status: APPROVED_BATCH_STATUSES as unknown as string[] } as any, attributes: ["cycleId"], order: [["id", "DESC"]] }) : [];
  const open = batches.length ? await BilletCycle.findOne({ where: { id: batches.map(b => b.cycleId), status: "aberto" } as any, attributes: ["id", "month", "selected"], order: [["month", "DESC"]] }) : null;
  return open || BilletCycle.findOne({ where: { poloId, status: "aberto" } as any, attributes: ["id", "month", "selected"], order: [["month", "DESC"]] });
};

export const validityFactsOf = async (billet: Billet, ctx: ValidityContext, now: Date): Promise<ValidityFacts> => {
  const [cycle, student, approvals] = await Promise.all([
    BilletCycle.findByPk(billet.cycleId, { attributes: ["id", "month", "selected", "status", "poloId"] }),
    billet.studentId ? Student.findByPk(billet.studentId) : null,
    approvalsOf(billet.id)
  ]);
  // a slip of a closed month (its 2nd copy, ESP-024 4b) is judged by the OPEN cycle where its current PDF was approved (the batch of the 2nd
  // copies belongs to it, and the relation of the SIAA imported now is of that month); with none, by the latest open cycle of the polo
  // (Auditor 429-B)
  const judge = cycle && cycle.status === "fechado" ? (await openCycleOf(billet, cycle.poloId)) || cycle : cycle;
  const full = billet.purgedAt ? null : fullPathOf(billet.filePath);
  const contact = student ? (await contactsOf([student])).get(student.id) || null : null;
  // the contact of the conversation, when there is one: it must be the student's (never another number) and not have asked to stop
  const asked = ctx.contactId ? await Contact.findByPk(ctx.contactId, { attributes: ["id", "optOut"] }) : null;
  const sameContact = !ctx.contactId || (!!contact?.contactId && Number(contact.contactId) === Number(ctx.contactId));
  const conn = ctx.whatsappId ? await Whatsapp.findByPk(ctx.whatsappId) : null;
  return {
    checkStatus: billet.checkStatus,
    payStatus: billet.payStatus,
    paidInformedUntil: billet.paidInformedUntil,
    holdAt: billet.holdAt,
    canceledAt: billet.canceledAt,
    supersededById: billet.supersededById || null,
    dueDate: billet.pdfDueDate || null,
    fileSha256: billet.fileSha256 || null,
    pdfPresent: !!full && fs.existsSync(full),
    studentActive: student && judge ? financeActiveOf(student, judge.month, await activeStatuses()) : null,
    poloSelected: !!judge?.selected,
    approvals,
    optOut: !!contact?.optOut || !!asked?.optOut,
    optIn: !!student && optInActive(student),
    numberUsed: !!contact?.talkedBefore && sameContact,
    // a number that no longer exists is outside any hours
    withinHours: ctx.whatsappId ? (conn ? isWithinBusinessHours(conn, now) : false) : null
  };
};

export const billetValidity = async (billetOrId: Billet | number, ctx: ValidityContext = {}): Promise<BilletValidity> => {
  const billet = typeof billetOrId === "number" ? await Billet.findByPk(billetOrId) : await Billet.findByPk(billetOrId.id);
  if (!billet) throw new AppError("ERR_NOT_FOUND", 404);
  const now = ctx.now || new Date();
  const facts = await validityFactsOf(billet, ctx, now);
  return { billetId: billet.id, ...validityOf(facts, dayOf(now), now, await holidaysOf(billet.poloId)) };
};

// the check again at the moment of the send (B.4: "na hora do clique e na hora do envio"): 409 with the reasons when anything changed
export const assertBilletValid = async (billetOrId: Billet | number, ctx: ValidityContext = {}): Promise<BilletValidity> => {
  const v = await billetValidity(billetOrId, ctx);
  if (!v.valid) throw new AppError("ERR_BILLET_NOT_VALID", 409, { reasons: v.reasons, labels: v.labels });
  return v;
};
