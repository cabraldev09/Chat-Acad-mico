import { Op } from "sequelize";

import AppError from "../../errors/AppError";
import { dayBounds, todayInAppTz } from "../../helpers/AppTime";
import BilletEvent from "../../models/BilletEvent";
import sequelize from "../../database";
import Billet from "../../models/Billet";
import BilletPayment from "../../models/BilletPayment";
import User from "../../models/User";
import { logger } from "../../utils/logger";
import { approverUsers, billetsChanged } from "./Batch";
import { paidInformedDays, switchOn } from "./Settings";
import { effectivePayStatus } from "./StatusRules";
import { recordEvent } from "./Status";

// ESP-024 Parte C, PR 1b: the MANUAL actions on the payment of a slip. Only the administrator (the routes check), always with a reason; the
// coordination of the polo may only say "the student says they paid" (a warning to the administrator that changes nothing). RULE OF GOLD: "pago"
// only comes from here (a recorded payment, today the manual one); nothing infers it. Every change is ONE line of the trail (BilletEvents).
// Repeating an action is harmless: the second one changes nothing and writes nothing ("changed": false).

export type PayAction = "payment" | "undo" | "informed" | "hold" | "release" | "cancel" | "claim";
export interface PayResult { billet: Billet; changed: boolean }

export const assertEnabled = async (): Promise<void> => {
  if (!(await switchOn("billets_payment_check_enabled"))) throw new AppError("ERR_BILLET_PAYMENT_OFF", 409);
};

// the reason: required (5 to 300 characters), and never a CPF (the CRM does not keep CPF here)
const CPF = /(?<!\d)(\d{3}\.?\d{3}\.?\d{3}-?\d{2})(?!\d)/;
export const reasonOf = (raw: unknown): string => {
  const text = String(raw ?? "").replace(/\s+/g, " ").trim();
  if (text.length < 5 || text.length > 300) throw new AppError("ERR_BILLET_REASON", 400);
  if (CPF.test(text) || /\d{11}/.test(text.replace(/[.\-\s]/g, ""))) throw new AppError("ERR_BILLET_REASON_CPF", 400);
  return text;
};

// the date of the payment: a real day, not in the future (company time zone); today when not given
export const paidDayOf = (raw: unknown, today = todayInAppTz()): string => {
  if (raw === undefined || raw === null || raw === "") return today;
  const day = String(raw);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || Number.isNaN(Date.parse(`${day}T12:00:00Z`)) || new Date(`${day}T12:00:00Z`).toISOString().slice(0, 10) !== day) throw new AppError("ERR_BILLET_PAID_DAY", 400);
  if (day > today || day < "2000-01-01") throw new AppError("ERR_BILLET_PAID_DAY", 400);
  return day;
};

// a slip that exists as a slip: not a "sem boleto" mark, not blocked, not replaced; canceled ones only accept what undoes nothing
const assertActionable = (b: Billet): void => {
  if (b.checkStatus === "sem_boleto" || b.checkStatus === "bloqueado" || b.supersededById) throw new AppError("ERR_BILLET_NOT_ACTIONABLE", 409);
};

// the slip is read again INSIDE the transaction, locked: two clicks together cannot both write
const locked = async (id: number, transaction: any): Promise<Billet> => {
  const row = await Billet.findByPk(id, { transaction, lock: transaction.LOCK.UPDATE });
  if (!row) throw new AppError("ERR_NOT_FOUND", 404);
  return row;
};

const told = (billet: Billet, why: string, userId: number | null): void => {
  // the sending of the batches that hold the slip is read again (a slip that stopped or came back changes the content to approve)
  billetsChanged([billet.id], userId, why).catch(err => logger.warn(`billet ${billet.id}: batches not read again: ${err}`));
};

// ---- "pago": the manual payment (baixa)
export const markPaid = async (id: number, userId: number, input: { reason?: unknown; paidAt?: unknown }): Promise<PayResult> => {
  await assertEnabled();
  const reason = reasonOf(input.reason);
  const paidAt = paidDayOf(input.paidAt);
  const out = await sequelize.transaction(async transaction => {
    const b = await locked(id, transaction);
    assertActionable(b);
    if (b.canceledAt) throw new AppError("ERR_BILLET_CANCELED", 409);
    if (b.payStatus === "pago") return { billet: b, changed: false };
    const from = effectivePayStatus(b, new Date());
    // ONE row per slip: a second payment is ignored; one that was undone is taken up again
    const existing = await BilletPayment.findOne({ where: { billetId: b.id }, transaction, lock: transaction.LOCK.UPDATE });
    const now = new Date();
    const fields = { paidAt, amountCents: b.pdfAmountCents ?? null, source: "manual", importedBy: userId, importedAt: now, undoneAt: null, undoneBy: null, undoneReason: null };
    if (existing) await existing.update(fields as any, { transaction });
    else await BilletPayment.create({ billetId: b.id, ...fields } as any, { transaction });
    // the idempotent step: only a slip that is not "pago" changes
    const [count] = await Billet.update({ payStatus: "pago", paidAt, paidSource: "manual", paidBy: userId, paidNote: reason, paidInformedUntil: null } as any, { where: { id: b.id, payStatus: { [Op.ne]: "pago" } } as any, transaction });
    if (!count) return { billet: b, changed: false };
    await recordEvent(b.id, "payStatus", from, "pago", userId, "manual", reason, now, transaction);
    await b.reload({ transaction });
    return { billet: b, changed: true };
  });
  if (out.changed) told(out.billet, "o boleto foi baixado", userId);
  return out;
};

// ---- the undo: only a payment that exists; the slip goes back to "nao_verificado", and the sending and the reminder count again
export const undoPaid = async (id: number, userId: number, input: { reason?: unknown }): Promise<PayResult> => {
  await assertEnabled();
  const reason = reasonOf(input.reason);
  const out = await sequelize.transaction(async transaction => {
    const b = await locked(id, transaction);
    if (b.payStatus !== "pago") return { billet: b, changed: false };
    const now = new Date();
    const payment = await BilletPayment.findOne({ where: { billetId: b.id }, transaction, lock: transaction.LOCK.UPDATE });
    if (payment) await payment.update({ undoneAt: now, undoneBy: userId, undoneReason: reason } as any, { transaction });
    const [count] = await Billet.update({ payStatus: "nao_verificado", paidAt: null, paidSource: null, paidBy: null, paidNote: null, paidInformedUntil: null } as any, { where: { id: b.id, payStatus: "pago" } as any, transaction });
    if (!count) return { billet: b, changed: false };
    await recordEvent(b.id, "payStatus", "pago", "nao_verificado", userId, "manual", reason, now, transaction);
    await b.reload({ transaction });
    return { billet: b, changed: true };
  });
  if (out.changed) {
    told(out.billet, "a baixa do boleto foi desfeita", userId);
    // the approvers are told (bell, no student data): a payment was taken back
    const people = await approverUsers().catch(() => [] as User[]);
    if (people.length) {
      const { notify } = await import("../NotificationServices/Notify");
      await notify(people.map(p => p.id), { kind: "billet_pay", level: "warning", title: "Uma baixa de boleto foi desfeita", body: "O administrador desfez a baixa de um boleto. O envio e o lembrete voltam a valer para ele. Veja o histórico na área Boletos.", link: "/boletos", dedupeKey: `billet-undo/${out.billet.id}/${Date.now()}` }).catch(() => undefined);
    }
  }
  return out;
};

// ---- "pago informado": valid for N days (14), blocks the sending and the reminder, and is a different thing from "pago"
export const markPaidInformed = async (id: number, userId: number, input: { reason?: unknown }): Promise<PayResult> => {
  await assertEnabled();
  const reason = reasonOf(input.reason);
  const days = await paidInformedDays();
  const out = await sequelize.transaction(async transaction => {
    const b = await locked(id, transaction);
    assertActionable(b);
    if (b.canceledAt) throw new AppError("ERR_BILLET_CANCELED", 409);
    const now = new Date();
    const current = effectivePayStatus(b, now);
    if (current === "pago") throw new AppError("ERR_BILLET_ALREADY_PAID", 409);
    if (current === "pago_informado") return { billet: b, changed: false };
    const until = new Date(now.getTime() + days * 86400000);
    await b.update({ payStatus: "pago_informado", paidInformedUntil: until, paidBy: userId, paidNote: reason } as any, { transaction });
    await recordEvent(b.id, "payStatus", "nao_verificado", "pago_informado", userId, "manual", reason, now, transaction);
    return { billet: b, changed: true };
  });
  if (out.changed) told(out.billet, "o boleto foi marcado como pago informado", userId);
  return out;
};

// the stored "pago informado" that passed its days goes back to "nao_verificado" and the administration is told again (a worker, every run)
export const expirePaidInformed = async (now = new Date()): Promise<number> => {
  const due = await Billet.findAll({ where: { payStatus: "pago_informado", paidInformedUntil: { [Op.lte]: now } } as any, attributes: ["id", "poloId"], limit: 500 });
  let n = 0;
  for (const b of due) {
    // eslint-disable-next-line no-await-in-loop
    const done = await sequelize.transaction(async transaction => {
      const [count] = await Billet.update({ payStatus: "nao_verificado", paidInformedUntil: null } as any, { where: { id: b.id, payStatus: "pago_informado", paidInformedUntil: { [Op.lte]: now } } as any, transaction });
      if (count) await recordEvent(b.id, "payStatus", "pago_informado", "nao_verificado", null, "sistema", "o prazo de 14 dias do pago informado acabou", now, transaction);
      return count > 0;
    });
    if (done) { n += 1; told(b, "o pago informado acabou", null); }
  }
  if (n) {
    const { notify, adminIds } = await import("../NotificationServices/Notify");
    await notify(await adminIds(), { kind: "billet_pay", level: "info", title: "Pago informado venceu", body: `${n} boleto(s) com "pago informado" voltaram a "pagamento não verificado". Confira na área Boletos.`, link: "/boletos", dedupeKey: `billet-informed-expired/${now.toISOString().slice(0, 13)}` }).catch(() => undefined);
  }
  return n;
};

// ---- "em análise": the administrator holds the slip (blocks the sending and the reminder)
export const setHold = async (id: number, userId: number, on: boolean, input: { reason?: unknown }): Promise<PayResult> => {
  await assertEnabled();
  const reason = reasonOf(input.reason);
  const out = await sequelize.transaction(async transaction => {
    const b = await locked(id, transaction);
    assertActionable(b);
    if (!!b.holdAt === on) return { billet: b, changed: false };
    const now = new Date();
    await b.update(on ? { holdAt: now, holdBy: userId, holdReason: reason } : { holdAt: null, holdBy: null, holdReason: null } as any, { transaction });
    await recordEvent(b.id, "holdAt", on ? null : "em_analise", on ? "em_analise" : null, userId, "manual", reason, now, transaction);
    return { billet: b, changed: true };
  });
  if (out.changed) told(out.billet, on ? "o boleto está em análise" : "o boleto saiu de análise", userId);
  return out;
};

// ---- cancel the slip (only the administrator, with a reason): it leaves every batch that was not sent
export const cancelBillet = async (id: number, userId: number, input: { reason?: unknown }): Promise<PayResult> => {
  await assertEnabled();
  const reason = reasonOf(input.reason);
  const out = await sequelize.transaction(async transaction => {
    const b = await locked(id, transaction);
    if (b.supersededById) throw new AppError("ERR_BILLET_NOT_ACTIONABLE", 409);
    if (b.canceledAt) return { billet: b, changed: false };
    if (b.payStatus === "pago") throw new AppError("ERR_BILLET_ALREADY_PAID", 409);
    const now = new Date();
    await b.update({ canceledAt: now, canceledBy: userId, canceledReason: reason } as any, { transaction });
    await recordEvent(b.id, "canceledAt", null, "cancelado", userId, "manual", reason, now, transaction);
    return { billet: b, changed: true };
  });
  if (out.changed) told(out.billet, "o boleto foi cancelado", userId);
  return out;
};

// ---- "the student says they paid" (the coordination of the polo, or the administrator): ONLY a warning to the administration; it changes
// nothing about the slip and blocks nothing. It is a line of the trail, and it never erases (nor is erased by) a payment.
export const claimPaid = async (billet: Billet, userId: number, note: unknown): Promise<PayResult> => {
  await assertEnabled();
  const text = note === undefined || note === null || note === "" ? null : reasonOf(note);
  const now = new Date();
  // at most ONE warning per slip and person a day (the administration is not flooded by clicks): the next one of the day changes nothing
  const today = await BilletEvent.count({ where: { billetId: billet.id, field: "claim", actorId: userId, at: { [Op.gte]: dayBounds(todayInAppTz()).start } } as any });
  if (today) return { billet, changed: false };
  await recordEvent(billet.id, "claim", null, "aluno_diz_que_pagou", userId, "manual", text, now);
  const { notify, adminIds } = await import("../NotificationServices/Notify");
  await notify(await adminIds(), { kind: "billet_pay", level: "warning", title: "Aluno diz que pagou o boleto", body: "A coordenação avisou que um aluno diz ter pago o boleto. Confira o pagamento e, se estiver certo, dê a baixa na área Boletos. Nada foi alterado.", link: "/boletos", dedupeKey: `billet-claim/${billet.id}/${now.toISOString().slice(0, 10)}` }).catch(() => undefined);
  return { billet, changed: true };
};
