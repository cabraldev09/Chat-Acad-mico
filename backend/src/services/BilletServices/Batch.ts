import { createHash } from "crypto";
import { Op } from "sequelize";

import AppError from "../../errors/AppError";
import { getSetting } from "../../helpers/AppSettings";
import { dayBounds, shiftDays } from "../../helpers/AppTime";
import Billet from "../../models/Billet";
import BilletBatch from "../../models/BilletBatch";
import BilletBatchEvent from "../../models/BilletBatchEvent";
import BilletBatchItem from "../../models/BilletBatchItem";
import BilletCycle from "../../models/BilletCycle";
import Polo from "../../models/Polo";
import Queue from "../../models/Queue";
import Student from "../../models/Student";
import User from "../../models/User";
import Whatsapp from "../../models/Whatsapp";
import WhatsappQueue from "../../models/WhatsappQueue";
import { logger } from "../../utils/logger";
import { ContactInfo, contactsOf, financeActiveOf } from "./Cycle";
import { activeStatuses, approverEmails, isApproverEmail } from "./Settings";
import { billetTemplateFor, fillBilletVariables } from "./Templates";
import { QrRoute, qrRoutesOf } from "./QrChannel";
import { qrVariants, variantsHash } from "./QrSettings";
import { blockReason } from "./StatusRules";

// ESP-021, Parte 2: the batch of one polo that the owner approves before anything goes out. The approval is worth only for the content it
// saw (SEGURANCA B-24): contentHash covers the slips, the SHA-256 of each PDF, the amount and due date, the destination of each channel, the
// origin of the opt-in and the template (name and version). Any change after that takes the batch back to "rascunho".

// only the code of an error of the mail (the message of the SMTP may carry the address of the recipient: auditoria #316 I)
export const errorCodeOf = (err: unknown): string => {
  const e = err as { code?: unknown; responseCode?: unknown; name?: unknown } | null;
  return String(e?.code || e?.responseCode || e?.name || "erro").replace(/[^A-Za-z0-9_.-]/g, "").slice(0, 40) || "erro";
};
export const BATCH_KINDS = ["mensal", "cobranca", "segundavia"] as const;
// ESP-024 4b: the batch of the 2nd copies of a polo (the ESP calls it "segunda_via"; the column BilletBatches.kind holds 10 letters, and a
// new migration does not change a column: the stored value is "segundavia"). One approval covers the N slips; it sends nothing by itself (it stays "aprovado" and is the
// origin of the single sends of PR 6b): the queue never starts it.
export const SECOND_COPY = "segundavia";
const OPEN = ["rascunho", "aguardando", "aprovado"];
const LIVE = [...OPEN, "enviando", "pausado"];

export const monthName = (m: string): string => {
  const [y, mm] = String(m).split("-").map(Number);
  const names = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];
  return names[mm - 1] ? `${names[mm - 1]} de ${y}` : m;
};
export const brl = (cents: number): string => (Number(cents || 0) / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

// ---- the plan of each student: which channels the slip will take (Parte 3, items 2 and 3, D3)
// "qr" = by the QR number of the student's tutor (2C, the default); "whatsapp"/"confirmacao" = by the official number of the polo (Parte 3)
export type WaMode = "whatsapp" | "confirmacao" | "qr" | null;
export type CycleChannel = "qr_tutor" | "oficial";
export interface PlanItem {
  billetId: number; studentId: number; sha: string | null; amountCents: number; dueDate: string;
  whatsapp: WaMode; phone: string | null; email: string | null; optInSource: string | null; reason: string | null;
  // 2C: the channel of the cycle and, on the QR, the tutor and the number of the send, or why there is none ("sem canal")
  channel: CycleChannel; tutorId: number | null; senderId: number | null; noChannel: string | null;
}
type PlanStudent = Pick<Student, "id" | "whatsappOptInAt" | "whatsappOptInRevokedAt" | "whatsappOptInSource">;
// pure: the opt-in registered and not withdrawn, the contact did not ask to stop, a number → WhatsApp (the confirmation first when the number
// never talked to us, D3); an e-mail → e-mail (only when the e-mail of the CRM is configured); neither → left out, with the reason
export const planOf = (
  b: Pick<Billet, "id" | "fileSha256" | "pdfAmountCents" | "pdfDueDate">, s: PlanStudent, c: ContactInfo, mailOn: boolean,
  channel: CycleChannel = "oficial", route: QrRoute | null = null
): PlanItem => {
  const optIn = !!s.whatsappOptInAt && !s.whatsappOptInRevokedAt;
  const reachable = optIn && !c.optOut && !!c.phone;
  // on the QR: only the tutor's own number, connected, with an earlier conversation; never another number, never the confirmation (D3 is
  // only of the official number)
  const qrOk = channel === "qr_tutor" && reachable && !!route && !route.noChannel;
  const whatsapp: WaMode = channel === "qr_tutor" ? (qrOk ? "qr" : null) : reachable ? (c.talkedBefore ? "whatsapp" : "confirmacao") : null;
  const qr = channel === "qr_tutor" && route ? { tutorId: route.tutorId, senderId: route.whatsappId, noChannel: reachable ? route.noChannel : null } : { tutorId: null, senderId: null, noChannel: null };
  const email = mailOn ? c.email : null;
  let reason: string | null = null;
  if (!whatsapp && !email) reason = !optIn ? (c.email ? "sem opt-in e e-mail do CRM não configurado" : "sem opt-in e sem e-mail") : c.optOut ? "pediu para não receber mensagens e não tem e-mail" : "sem contato";
  return { billetId: b.id, studentId: s.id, sha: b.fileSha256 || null, amountCents: b.pdfAmountCents || 0, dueDate: String(b.pdfDueDate || ""), whatsapp, phone: whatsapp ? c.phone : null, email, optInSource: optIn ? s.whatsappOptInSource || null : null, reason, channel, ...qr };
};

// the channel, the tutor and the number of each student (C-02, B-24) and the variants of the text of the QR are part of what is approved
export const contentHashOf = (kind: string, poloId: number, template: { name: string | null; version: string | null }, items: PlanItem[], qr: { channel: CycleChannel; variants: string | null } = { channel: "oficial", variants: null }, singleText: string | null = null): string =>
  createHash("sha256")
    .update(JSON.stringify({
      kind, poloId, template, ...(qr.channel === "qr_tutor" ? { channel: qr.channel, variants: qr.variants } : {}),
      // the 2nd copy goes by the single send, with its approved text (B.6): a change of the text needs a new approval (criterion 33)
      ...(kind === SECOND_COPY ? { singleText } : {}),
      items: [...items].sort((a, b) => a.billetId - b.billetId).map(i => [i.billetId, i.sha, i.amountCents, i.dueDate, i.whatsapp, i.phone, i.email, i.optInSource, ...(qr.channel === "qr_tutor" ? [i.tutorId, i.senderId, i.noChannel] : [])])
    }))
    .digest("hex");

// the official number (WhatsApp of the Meta) linked to a queue of the polo; none = the WhatsApp of the slips cannot go (Parte 3, item 9)
export const officialNumberOf = async (poloId: number): Promise<{ id: number; name: string } | null> => {
  const queues = await Queue.findAll({ where: { poloId } as any, attributes: ["id"] });
  if (!queues.length) return null;
  const links = await WhatsappQueue.findAll({ where: { queueId: queues.map(q => q.id) } as any, attributes: ["whatsappId"] });
  if (!links.length) return null;
  const w = await Whatsapp.findOne({ where: { id: links.map(l => l.whatsappId), channel: "whatsapp_cloud" } as any, attributes: ["id", "name"], order: [["id", "ASC"]] });
  return w ? { id: w.id, name: w.name } : null;
};

// the plan of a batch, read now (the contacts and the opt-in may have changed since it was made)
export const readPlan = async (batch: BilletBatch) => {
  const items = await BilletBatchItem.findAll({ where: { batchId: batch.id }, attributes: ["billetId"] });
  // only the slips of the polo of the batch: a student who changed polo takes the slip along (ESP-024 4b), and the batch of the old polo
  // must not show its amount or due date to the old coordination, nor send it (Segurança S-2)
  const billets = items.length ? await Billet.findAll({ where: { id: items.map(i => i.billetId), poloId: batch.poloId } as any }) : [];
  const students = await Student.findAll({ where: { id: billets.map(b => b.studentId).filter(Boolean) } as any });
  const contacts = await contactsOf(students);
  const { mailConfigured } = await import("../MailServices/SendMail");
  const mailOn = await mailConfigured().catch(() => false);
  const byId = new Map(students.map(s => [s.id, s]));
  const cycle = await BilletCycle.findByPk(batch.cycleId, { attributes: ["id", "channel"] });
  const channel: CycleChannel = cycle?.channel === "oficial" ? "oficial" : "qr_tutor";
  const routes = channel === "qr_tutor" ? await qrRoutesOf(students, contacts) : new Map<number, QrRoute>();
  // ESP-024 C.4: a slip that is paid, "pago informado", held or canceled does not go out (it leaves the plan, so the content changes and the approval is asked again)
  const now = new Date();
  const plan = billets.filter(b => b.studentId && byId.get(b.studentId) && !blockReason(b, now)).map(b => planOf(b, byId.get(b.studentId)!, contacts.get(b.studentId)!, mailOn, channel, routes.get(b.studentId!) || null));
  const template = await billetTemplateFor(batch.kind);
  const variants = channel === "qr_tutor" ? await qrVariants() : null;
  return { billets, students, plan, template, mailOn, channel, variants };
};

const summaryOf = (plan: PlanItem[], official: boolean, mailOn: boolean) => {
  const going = plan.filter(p => p.whatsapp || p.email);
  const tutors = new Map<number, number>();
  plan.filter(p => p.whatsapp === "qr" && p.tutorId).forEach(p => tutors.set(p.tutorId!, (tutors.get(p.tutorId!) || 0) + 1));
  return {
    channel: plan[0]?.channel || null,
    qr: going.filter(p => p.whatsapp === "qr").length,
    semCanal: plan.filter(p => p.noChannel).length,
    tutors: tutors.size,
    students: going.length,
    totalCents: going.reduce((n, p) => n + p.amountCents, 0),
    whatsapp: going.filter(p => p.whatsapp === "whatsapp").length,
    confirmacao: going.filter(p => p.whatsapp === "confirmacao").length,
    email: going.filter(p => p.email).length,
    both: going.filter(p => p.whatsapp && p.email).length,
    emailOnly: going.filter(p => !p.whatsapp && p.email).length,
    semOptIn: plan.filter(p => !p.optInSource).length,
    leftOut: plan.filter(p => !p.whatsapp && !p.email).length,
    officialNumber: official,
    mailConfigured: mailOn
  };
};

const event = (batchId: number, userId: number | null, action: string, note?: string | null) =>
  BilletBatchEvent.create({ batchId, userId, action, note: note ? String(note).slice(0, 300) : null } as any);

// the earliest due date of the batch, 5 days before (billet_send_days_before), at 9 h of the company's time zone (Parte 4 sends it)
export const scheduleOf = async (dueDates: string[]): Promise<Date | null> => {
  const first = dueDates.filter(Boolean).sort()[0];
  if (!first) return null;
  const { getSetting } = await import("../../helpers/AppSettings");
  const days = Math.min(15, Math.max(1, Number(await getSetting("billet_send_days_before", "5")) || 5));
  return new Date(shiftDays(dayBounds(first).start, -days).getTime() + 9 * 3600000);
};

// ---- the batch
export const createBatch = async (cycle: BilletCycle, kind: string, userId: number): Promise<BilletBatch> => {
  if (!(BATCH_KINDS as readonly string[]).includes(kind)) throw new AppError("ERR_BILLET_BATCH_KIND", 400);
  // a 2nd copy of a closed month goes in the batch of the OPEN cycle of the polo (criterion 32)
  if (cycle.status !== "aberto") throw new AppError(kind === SECOND_COPY ? "ERR_BILLET_SECOND_COPY_CYCLE" : "ERR_BILLET_CYCLE_CLOSED", 409);
  // 2B: a polo not selected for the month makes no batch
  if (!cycle.selected) throw new AppError("ERR_BILLET_POLO_NOT_SELECTED", 400);
  // the slips "ok" (the ones to check by hand only after they are confirmed) of students on the list of the month, not held by another batch
  const statuses = await activeStatuses();
  if (kind === SECOND_COPY) return createSecondCopyBatch(cycle, userId, statuses);
  const candidates = await Billet.findAll({ where: { cycleId: cycle.id, kind, checkStatus: "ok", studentId: { [Op.ne]: null }, purgedAt: null, filePath: { [Op.ne]: null }, supersededById: null } as any });
  const students = await Student.findAll({ where: { id: candidates.map(b => b.studentId) } as any, attributes: ["id", "siaaStatusCode", "siaaStatusText", "siaaStatusMonth", "financeActiveOverride"] });
  const active = new Set(students.filter(s => kind === "cobranca" || financeActiveOf(s, cycle.month, statuses) === true).map(s => s.id));
  const liveBatches = await BilletBatch.findAll({ where: { cycleId: cycle.id, kind, status: { [Op.in]: LIVE } } as any, attributes: ["id"] });
  const held = new Set(liveBatches.length ? (await BilletBatchItem.findAll({ where: { batchId: liveBatches.map(b => b.id) } as any, attributes: ["billetId"] })).map(i => i.billetId) : []);
  const now = new Date();
  const chosen = candidates.filter(b => active.has(b.studentId) && !held.has(b.id) && !blockReason(b, now));
  if (!chosen.length) throw new AppError("ERR_BILLET_BATCH_EMPTY", 409);
  const batch = await BilletBatch.create({ cycleId: cycle.id, poloId: cycle.poloId, kind, status: "rascunho", createdBy: userId } as any);
  await BilletBatchItem.bulkCreate(chosen.map(b => ({ batchId: batch.id, billetId: b.id })) as any);
  await event(batch.id, userId, "criado", `${chosen.length} boleto(s)`);
  await recompute(batch);
  return batch;
};

// ESP-024 4b (D.2, F4): the 2nd copies of the polo waiting for the approver: the current slips of ANY month of the polo (a closed cycle too) whose
// PDF is a 2nd copy or a reopening and that no approved batch saw with this PDF (S-2). The batch belongs to the open cycle where it is made.
const createSecondCopyBatch = async (cycle: BilletCycle, userId: number, statuses: string[]): Promise<BilletBatch> => {
  const cycles = await BilletCycle.findAll({ where: { poloId: cycle.poloId } as any, attributes: ["id", "month"] });
  const candidates = await Billet.findAll({
    where: {
      poloId: cycle.poloId, cycleId: cycles.map(c => c.id), checkStatus: "ok", studentId: { [Op.ne]: null }, purgedAt: null, filePath: { [Op.ne]: null }, supersededById: null,
      [Op.or]: [{ replacesBilletId: { [Op.ne]: null } }, { pdfReopenedAt: { [Op.ne]: null } }]
    } as any
  });
  const { approvalsOf } = await import("./Validity");
  const { approvalReason } = await import("./ValidityRules");
  const students = await Student.findAll({ where: { id: candidates.map(b => b.studentId) } as any, attributes: ["id", "siaaStatusCode", "siaaStatusText", "siaaStatusMonth", "financeActiveOverride"] });
  const byId = new Map(students.map(s => [s.id, s]));
  const now = new Date();
  const chosen: Billet[] = [];
  for (const b of candidates) {
    const s = byId.get(b.studentId);
    // the student is judged by the OPEN cycle where the batch is made (a 2nd copy of a closed month: the relation imported now is of this month)
    if (!s || (b.kind === "mensal" && financeActiveOf(s, cycle.month, statuses) !== true) || blockReason(b, now)) continue;
    // eslint-disable-next-line no-await-in-loop
    const approvals = await approvalsOf(b.id);
    // already seen by an approval, or held by a batch that is still alive (waiting, approved or sending)
    if (!approvalReason(approvals, b.fileSha256)) continue;
    if (approvals.some(a => LIVE.includes(a.status))) continue;
    chosen.push(b);
  }
  if (!chosen.length) throw new AppError("ERR_BILLET_BATCH_EMPTY", 409);
  const batch = await BilletBatch.create({ cycleId: cycle.id, poloId: cycle.poloId, kind: SECOND_COPY, status: "rascunho", createdBy: userId } as any);
  await BilletBatchItem.bulkCreate(chosen.map(b => ({ batchId: batch.id, billetId: b.id })) as any);
  await event(batch.id, userId, "criado", `${chosen.length} boleto(s) de 2ª via`);
  await recompute(batch);
  return batch;
};

// summary, template and hash read again; an approval that no longer matches the content goes back to "rascunho" (with the reason)
export const recompute = async (batch: BilletBatch, userId: number | null = null, why = "o conteúdo mudou"): Promise<{ changed: boolean; plan: PlanItem[] }> => {
  const { plan, template, mailOn, channel, variants } = await readPlan(batch);
  const official = !!(await officialNumberOf(batch.poloId));
  const singleText = batch.kind === SECOND_COPY ? (await getSetting("billet_single_text", "")) || null : null;
  const hash = contentHashOf(batch.kind, batch.poloId, { name: template?.name || null, version: template?.version || null }, plan, { channel, variants: variants ? variantsHash(variants) : null }, singleText);
  const summary = summaryOf(plan, official, mailOn);
  const scheduledFor = batch.kind === "mensal" ? await scheduleOf(plan.map(p => p.dueDate)) : null;
  const changed = !!batch.contentHash && batch.contentHash !== hash && ["aguardando", "aprovado"].includes(batch.status);
  await batch.update({ contentHash: hash, summary, templateName: template?.name || null, templateVersion: template?.version || null, scheduledFor, ...(changed ? { status: "rascunho", submittedBy: null, submittedAt: null, decidedBy: null, decidedAt: null } : {}) } as any);
  if (changed) {
    // S-2: the PDFs the old approval saw are worth nothing now
    await BilletBatchItem.update({ approvedSha256: null } as any, { where: { batchId: batch.id } });
    await event(batch.id, userId, "voltou_para_rascunho", `${why}: precisa de nova aprovação`);
  }
  return { changed, plan };
};

// a slip changed (new PDF, corrected by hand, removed): every open batch that holds it is read again
export const batchesChanged = async (batchIds: number[], userId: number | null, why: string): Promise<void> => {
  const batches = await BilletBatch.findAll({ where: { id: [...new Set(batchIds)], status: { [Op.in]: OPEN } } as any });
  for (const b of batches) {
    // eslint-disable-next-line no-await-in-loop
    await recompute(b, userId, why).catch(err => logger.warn(`billet batch ${b.id} not recomputed: ${err}`));
  }
};
// every open batch (the variants of the QR or the channel of a cycle changed)
export const openBatchesChanged = async (userId: number | null, why: string, where: Record<string, unknown> = {}): Promise<void> => {
  const batches = await BilletBatch.findAll({ where: { status: { [Op.in]: OPEN }, ...where } as any, attributes: ["id"] });
  if (batches.length) await batchesChanged(batches.map(b => b.id), userId, why);
};
export const billetsChanged = async (billetIds: number[], userId: number | null, why: string): Promise<void> => {
  const items = await BilletBatchItem.findAll({ where: { billetId: billetIds } as any, attributes: ["batchId"] });
  if (items.length) await batchesChanged(items.map(i => i.batchId), userId, why);
};

export const removeFromBatch = async (batch: BilletBatch, billetId: number, userId: number): Promise<void> => {
  if (batch.status !== "rascunho") throw new AppError("ERR_BILLET_BATCH_NOT_DRAFT", 409);
  await BilletBatchItem.destroy({ where: { batchId: batch.id, billetId } });
  await event(batch.id, userId, "boleto_retirado", null);
  await recompute(batch, userId);
};

// "Enviar para aprovação": the approvers get the bell and an e-mail with counts and the total only (no name, no PDF)
export const submitBatch = async (batch: BilletBatch, userId: number): Promise<BilletBatch> => {
  if (batch.status !== "rascunho") throw new AppError("ERR_BILLET_BATCH_NOT_DRAFT", 409);
  // 2B: the polo may have left the selection after the draft was made
  const cycle = await BilletCycle.findByPk(batch.cycleId, { attributes: ["id", "selected"] });
  if (!cycle || !cycle.selected) throw new AppError("ERR_BILLET_POLO_NOT_SELECTED", 400);
  await recompute(batch, userId);
  const s = batch.summary || {};
  // the slips are there, but no student has a way to receive them (no WhatsApp and no e-mail): say so, not "no slip"
  if (!s.students) throw new AppError(s.leftOut ? "ERR_BILLET_BATCH_NO_CHANNEL" : "ERR_BILLET_BATCH_EMPTY", 409);
  if (!approverEmails().length) throw new AppError("ERR_BILLET_NO_APPROVER", 409);
  await batch.update({ status: "aguardando", submittedBy: userId, submittedAt: new Date(), decidedBy: null, decidedAt: null, decisionNote: null } as any);
  await event(batch.id, userId, "enviado_para_aprovacao", null);
  await tellApprovers(batch).catch(err => logger.warn(`billet batch ${batch.id}: approvers not told: ${errorCodeOf(err)}`));
  return batch;
};

export const approverUsers = async (): Promise<User[]> => {
  const emails = approverEmails();
  if (!emails.length) return [];
  return (await User.findAll({ attributes: ["id", "name", "email"] })).filter(u => isApproverEmail(u.email));
};

const tellApprovers = async (batch: BilletBatch): Promise<void> => {
  const people = await approverUsers();
  if (!people.length) return;
  const [polo, cycle] = await Promise.all([Polo.findByPk(batch.poloId, { attributes: ["name"] }), BilletCycle.findByPk(batch.cycleId, { attributes: ["month"] })]);
  const s = batch.summary || {};
  const title = `Lote de boletos do polo ${polo?.name || batch.poloId} (${monthName(cycle?.month || "")}) aguardando aprovação: ${s.students} aluno(s), ${brl(s.totalCents)}`;
  const { notify } = await import("../NotificationServices/Notify");
  await notify(people.map(p => p.id), { kind: "billet_batch", title, link: `/boletos?lote=${batch.id}`, level: "warning", dedupeKey: `billet-batch/${batch.id}/${batch.contentHash}` });
  const { sendMail } = await import("../MailServices/SendMail");
  const { billetApprovalMail } = await import("../MailServices/Templates");
  const { frontBase } = await import("../MailServices/Notify");
  for (const p of people) {
    if (!p.email) continue;
    // eslint-disable-next-line no-await-in-loop
    await sendMail({ to: p.email, ...billetApprovalMail(p.name, polo?.name || "", monthName(cycle?.month || ""), Number(s.students || 0), brl(s.totalCents), `${frontBase()}/boletos?lote=${batch.id}`), idempotencyKey: `billet-batch/${batch.id}/${batch.contentHash}/${p.id}` })
      .catch(err => logger.warn(`billet batch ${batch.id}: approval mail not sent: ${errorCodeOf(err)}`));
  }
};

// only an approver (BILLET_APPROVER_EMAILS), never the person who sent it for approval, and only the content that is there now
export const decideBatch = async (batch: BilletBatch, approver: { id: number; email: string | null }, approve: boolean, note: string): Promise<BilletBatch> => {
  if (!isApproverEmail(approver.email)) throw new AppError("ERR_BILLET_NOT_APPROVER", 403);
  if (batch.submittedBy && Number(batch.submittedBy) === Number(approver.id)) throw new AppError("ERR_BILLET_SELF_APPROVAL", 403);
  // the 2nd copies: who made the batch does not approve it either (criterion 31)
  if (batch.kind === SECOND_COPY && batch.createdBy && Number(batch.createdBy) === Number(approver.id)) throw new AppError("ERR_BILLET_SELF_APPROVAL", 403);
  if (batch.status !== "aguardando") throw new AppError("ERR_BILLET_BATCH_NOT_WAITING", 409);
  const clean = String(note || "").replace(/\s+/g, " ").trim().slice(0, 300);
  if (!approve && clean.length < 5) throw new AppError("ERR_BILLET_REJECT_REASON", 400);
  const { changed, plan } = await recompute(batch, approver.id, "o conteúdo mudou antes da decisão");
  if (changed) throw new AppError("ERR_BILLET_BATCH_CHANGED", 409);
  // S-2 (ESP-024 4a): each item keeps the SHA-256 of the PDF the approval covered (the same one in the hash just checked); an item left out of
  // the plan (paid, held, canceled) keeps none. Written before the status, so a reading in between sees no approval (fail closed).
  if (approve) {
    await BilletBatchItem.update({ approvedSha256: null } as any, { where: { batchId: batch.id } });
    for (const p of plan.filter(i => i.sha)) {
      // eslint-disable-next-line no-await-in-loop
      await BilletBatchItem.update({ approvedSha256: p.sha } as any, { where: { batchId: batch.id, billetId: p.billetId } });
    }
  }
  await batch.update({ status: approve ? "aprovado" : "recusado", decidedBy: approver.id, decidedAt: new Date(), decisionNote: clean || null } as any);
  await event(batch.id, approver.id, approve ? "aprovado" : "recusado", clean || null);
  return batch;
};

export const cancelBatch = async (batch: BilletBatch, userId: number, note: string): Promise<BilletBatch> => {
  if (!OPEN.includes(batch.status)) throw new AppError("ERR_BILLET_BATCH_NOT_OPEN", 409);
  await batch.update({ status: "cancelado" } as any);
  await event(batch.id, userId, "cancelado", String(note || "").slice(0, 300) || null);
  return batch;
};

// the screen of a batch: counts, the total, the channels, what stayed out, a sample of 3 messages built with the real data (only inside the
// CRM, never in a notice), and the history
export const batchView = async (batch: BilletBatch, withSample: boolean) => {
  if (OPEN.includes(batch.status)) await recompute(batch);
  const { billets, students, plan, template } = await readPlan(batch);
  const byStudent = new Map(students.map(s => [s.id, s]));
  const cycle = await BilletCycle.findByPk(batch.cycleId, { attributes: ["month"] });
  const polo = await Polo.findByPk(batch.poloId, { attributes: ["name"] });
  const events = await BilletBatchEvent.findAll({ where: { batchId: batch.id }, order: [["id", "ASC"]] });
  const who = new Map((await User.findAll({ where: { id: [...new Set(events.map(e => e.userId).filter(Boolean))] } as any, attributes: ["id", "name"] })).map(u => [u.id, u.name]));
  const sample = withSample && template
    ? plan.filter(p => p.whatsapp || p.email).slice(0, 3).map(p => {
        const s = byStudent.get(p.studentId)!;
        const vars = fillBilletVariables({ name: s.name, month: cycle?.month || "", amountCents: p.amountCents, dueDate: p.dueDate, polo: polo?.name || "" });
        return { text: template.body ? template.body.replace(/\{\{(\d+)\}\}/g, (_m, n) => vars.params[Number(n) - 1] ?? "") : null, channels: [p.whatsapp, p.email ? "email" : null].filter(Boolean) };
      })
    : [];
  return {
    id: batch.id, kind: batch.kind, status: batch.status, poloId: batch.poloId, polo: polo?.name || null, month: cycle?.month || null, monthName: monthName(cycle?.month || ""),
    summary: batch.summary, contentHash: batch.contentHash, templateName: batch.templateName, templateVersion: batch.templateVersion, scheduledFor: batch.scheduledFor,
    submittedAt: batch.submittedAt, decidedAt: batch.decidedAt, decisionNote: batch.decisionNote,
    items: plan.map(p => ({ billetId: p.billetId, studentId: p.studentId, name: byStudent.get(p.studentId)?.name || null, amountCents: p.amountCents, dueDate: p.dueDate, whatsapp: p.whatsapp, email: !!p.email, reason: p.reason })),
    count: billets.length,
    sample,
    history: events.map(e => ({ action: e.action, note: e.note, at: e.createdAt, by: e.userId ? who.get(e.userId) || null : null }))
  };
};
