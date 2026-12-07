import fs from "fs";
import os from "os";
import path from "path";
import { Op, QueryTypes } from "sequelize";

import AppError from "../../errors/AppError";
import { dayBounds, getAppTz } from "../../helpers/AppTime";
import { chatIdOf } from "../../helpers/ChatId";
import Billet from "../../models/Billet";
import BilletBatch from "../../models/BilletBatch";
import BilletBatchEvent from "../../models/BilletBatchEvent";
import BilletBatchItem from "../../models/BilletBatchItem";
import BilletCycle from "../../models/BilletCycle";
import BilletSend from "../../models/BilletSend";
import BilletSender from "../../models/BilletSender";
import Campaign from "../../models/Campaign";
import CampaignShipping from "../../models/CampaignShipping";
import Contact from "../../models/Contact";
import Message from "../../models/Message";
import Polo from "../../models/Polo";
import Student from "../../models/Student";
import User from "../../models/User";
import Whatsapp from "../../models/Whatsapp";
import { whatsappProvider } from "../../providers/WhatsApp";
import { logger } from "../../utils/logger";
import { brl, errorCodeOf, monthName, readPlan, recompute } from "./Batch";
import { contactsOf } from "./Cycle";
import { markBilletMessage } from "./Conversation";
import { qrRoutesOf } from "./QrChannel";
import { fillVariant, qrPace, qrVariants, QrPace } from "./QrSettings";
import { gapMs, gateOf, localDay, noAckPause, optOutPause, pastDeadline, addDays } from "./QrRules";
import { billetsOn } from "./Settings";
import { fullPathOf } from "./Storage";
import { SETTLE_TUTOR_COPY_SQL } from "./TutorCopySql";
import { blockReason } from "./StatusRules";

// ESP-021 2C, item 4: the spaced queue of the slips, per QR number of a tutor. Everything is in the database (BilletSends, BilletSenders):
// a restart sends nothing extra and keeps the gap from the last send registered. One send at a time per number, also between processes
// (a lease taken by an atomic UPDATE); different numbers go in parallel. Nothing ever goes by another number.

// test-only acceleration (NODE_ENV=test): one "second" of the queue and the time between two rounds
const testMs = (name: string, fallback: number): number => (process.env.NODE_ENV === "test" && Number(process.env[name]) > 0 ? Number(process.env[name]) : fallback);
export const secondMs = (): number => testMs("BILLETS_QR_SECOND_MS", 1000);
const hourMs = (): number => 3600 * secondMs();
// the lease of a number (a send never takes this long; a process that died leaves it to expire)
const leaseMs = (): number => 600 * secondMs();
const ME = `${os.hostname()}:${process.pid}`;
const DONE = ["enviado", "entregue", "lido"];
const SENT_STATES = ["enviado", "entregue", "lido"];

export const PAUSE_TEXT: Record<string, string> = {
  falhas: "falhas seguidas de envio",
  logout: "a sessão do número foi encerrada",
  bloqueio: "sinal de bloqueio ou restrição do WhatsApp",
  disjuntor: "o disjuntor de segurança do número abriu",
  optout: "pedidos de SAIR ou PARAR acima do limite do dia",
  sem_entrega: "5 envios seguidos sem entrega depois de 2 horas",
  numero_trocado: "o número lido do aparelho mudou",
  desconectado: "o número foi desconectado do CRM"
};

const event = (batchId: number, action: string, note?: string | null, userId: number | null = null) =>
  BilletBatchEvent.create({ batchId, userId, action, note: note ? String(note).slice(0, 300) : null } as any);

// ---- the state of each number for the slips
export const ensureSender = async (whatsappId: number): Promise<void> => {
  const w = await Whatsapp.findByPk(whatsappId, { attributes: ["id", "pairedNumber"] });
  if (!w) return;
  await BilletSender.findOrCreate({ where: { whatsappId }, defaults: { whatsappId, state: "ativo", knownNumber: w.pairedNumber || null } as any });
};

const tutorNameOf = async (whatsappId: number): Promise<string> => {
  const w = await Whatsapp.findByPk(whatsappId, { attributes: ["id", "name", "ownerId"] });
  const u = w?.ownerId ? await User.findByPk(w.ownerId, { attributes: ["name"] }) : null;
  return u?.name || w?.name || `número ${whatsappId}`;
};

// the number stops sending slips (only slips: the attendance goes on); the administrators get the bell and an e-mail with counts only and the
// tutor's name, never a student's data. Only the first pause of a series counts (an atomic change from "ativo").
export const pauseSender = async (whatsappId: number, reason: string): Promise<boolean> => {
  try {
    const exists = await BilletSender.findByPk(whatsappId, { attributes: ["whatsappId"] });
    if (!exists) return false;
    const now = new Date();
    const [n] = await BilletSender.update({ state: "pausado", pauseReason: reason.slice(0, 20), pausedAt: now } as any, { where: { whatsappId, state: "ativo" } });
    if (!n) return false;
    const waiting = await BilletSend.count({ where: { whatsappId, status: "na_fila" } });
    const tutor = await tutorNameOf(whatsappId);
    const why = PAUSE_TEXT[reason] || reason;
    logger.warn(`Boletos: número ${whatsappId} pausado (${reason}); ${waiting} na fila`);
    const { adminIds, notify } = await import("../NotificationServices/Notify");
    const admins = await adminIds();
    await notify(admins, {
      kind: "billet_sender_paused", level: "urgent", link: "/boletos?numeros=1",
      title: `Boletos pausados no número do tutor ${tutor}`,
      body: `Motivo: ${why}. ${waiting} boleto(s) aguardam na fila. Só o administrador retoma, com um motivo.`,
      dedupeKey: `billet-sender/${whatsappId}/${now.getTime()}`
    });
    const people = await User.findAll({ where: { id: admins } as any, attributes: ["id", "name", "email"] });
    const { sendMail } = await import("../MailServices/SendMail");
    const { billetSenderPausedMail } = await import("../MailServices/Templates");
    const { frontBase } = await import("../MailServices/Notify");
    for (const p of people) {
      if (!p.email) continue;
      // eslint-disable-next-line no-await-in-loop
      await sendMail({ to: p.email, ...billetSenderPausedMail(p.name, tutor, why, waiting, `${frontBase()}/boletos?numeros=1`), idempotencyKey: `billet-sender/${whatsappId}/${now.getTime()}/${p.id}` })
        .catch(err => logger.warn(`billet sender ${whatsappId}: pause mail not sent: ${errorCodeOf(err)}`));
    }
    return true;
  } catch (err) {
    logger.warn(`billet sender ${whatsappId} not paused: ${(err as Error).message}`);
    return false;
  }
};

// only the administrator, with a short reason; never automatic (not even when the number connects again)
export const resumeSender = async (whatsappId: number, userId: number, note: string): Promise<BilletSender> => {
  const clean = String(note || "").replace(/\s+/g, " ").trim().slice(0, 200);
  if (clean.length < 5) throw new AppError("ERR_BILLET_RESUME_REASON", 400);
  const sender = await BilletSender.findByPk(whatsappId);
  if (!sender) throw new AppError("ERR_NOT_FOUND", 404);
  if (sender.state !== "pausado") throw new AppError("ERR_BILLET_SENDER_NOT_PAUSED", 409);
  const w = await Whatsapp.findByPk(whatsappId, { attributes: ["id", "pairedNumber"] });
  // the number confirmed by the administrator is the one known from now on (C-03)
  sender.set({ state: "ativo", pauseReason: null, resumedBy: userId, resumedAt: new Date(), resumeNote: clean, consecutiveFailures: 0, knownNumber: w?.pairedNumber || sender.knownNumber, nextAllowedAt: new Date() } as any);
  await sender.save();
  return sender;
};

// ---- the start of an approved batch: the sends of the QR enter the queue (and the "sem canal" are registered for the panel)
const startBatches = async (): Promise<void> => {
  const now = new Date();
  // ESP-024 4b: the batch of the 2nd copies never starts a queue (it is the approved origin of the single sends)
  const ready = await BilletBatch.findAll({ where: { status: "aprovado", kind: { [Op.ne]: "segunda_via" }, [Op.or]: [{ scheduledFor: null }, { scheduledFor: { [Op.lte]: now } }] } as any });
  for (const batch of ready) {
    // eslint-disable-next-line no-await-in-loop
    await startBatch(batch).catch(err => logger.warn(`billet batch ${batch.id} not started: ${(err as Error).message}`));
  }
};

const startBatch = async (batch: BilletBatch): Promise<void> => {
  const cycle = await BilletCycle.findByPk(batch.cycleId, { attributes: ["id", "channel", "month"] });
  // the official number of the polo is the Parte 3 (not in this version)
  if (!cycle || cycle.channel === "oficial") return;
  // the approval is worth only for the content it saw (B-24): anything changed → back to "rascunho", nothing goes out
  const { changed } = await recompute(batch, null, "o conteúdo mudou antes do envio");
  if (changed) return;
  const { plan, students, variants } = await readPlan(batch);
  const contacts = await contactsOf(students);
  const sequelize = BilletBatch.sequelize!;
  const started = await sequelize.transaction(async transaction => {
    const [n] = await BilletBatch.update({ status: "enviando" } as any, { where: { id: batch.id, status: "aprovado" }, transaction });
    if (!n) return false;
    const rows = plan
      .filter(p => p.whatsapp === "qr" || p.noChannel)
      .map(p => ({
        batchId: batch.id, billetId: p.billetId, studentId: p.studentId, poloId: batch.poloId, channel: "whatsapp", tutorId: p.tutorId, whatsappId: p.senderId,
        contactId: contacts.get(p.studentId)?.contactId || null, status: p.whatsapp === "qr" ? "na_fila" : "sem_canal", reason: p.whatsapp === "qr" ? null : p.noChannel,
        dueDate: p.dueDate || null, kind: batch.kind
      }));
    if (rows.length) await BilletSend.bulkCreate(rows as any, { ignoreDuplicates: true, transaction });
    // the variants approved with the batch are the ones used until the end (a change after the start does not reach this batch)
    await BilletBatch.update({ summary: { ...(batch.summary || {}), qrVariants: variants || [] } } as any, { where: { id: batch.id }, transaction });
    return true;
  });
  if (!started) return;
  const senders = [...new Set(plan.filter(p => p.whatsapp === "qr" && p.senderId).map(p => p.senderId as number))];
  for (const id of senders) {
    // eslint-disable-next-line no-await-in-loop
    await ensureSender(id);
  }
  await event(batch.id, "envio_iniciado", `${plan.filter(p => p.whatsapp === "qr").length} pelo número do tutor; ${plan.filter(p => p.noChannel).length} sem canal`);
};

// ---- the counts of a number in the database (C-06c: never only in memory)
const countsOf = async (conn: Whatsapp, now: Date) => {
  const tz = getAppTz();
  const dayStart = dayBounds(localDay(now, tz), tz).start;
  const hourAgo = new Date(now.getTime() - hourMs());
  const campaigns = (await Campaign.findAll({ where: { whatsappId: conn.id }, attributes: ["id"] })).map(c => c.id);
  const campaignsSince = (since: Date) => (campaigns.length ? CampaignShipping.count({ where: { campaignId: campaigns, status: "sent", sentAt: { [Op.gte]: since } } as any }) : Promise.resolve(0));
  const [billetsToday, campaignsToday, billetsHour, campaignsHour, oldest] = await Promise.all([
    BilletSend.count({ where: { whatsappId: conn.id, sentAt: { [Op.gte]: dayStart } } as any }),
    campaignsSince(dayStart),
    BilletSend.count({ where: { whatsappId: conn.id, sentAt: { [Op.gte]: hourAgo } } as any }),
    campaignsSince(hourAgo),
    BilletSend.min("sentAt", { where: { whatsappId: conn.id, sentAt: { [Op.gte]: hourAgo } } as any })
  ]);
  const { dailyColdLimit } = await import("../SafetyServices/SendGuard");
  return { sentToday: billetsToday + campaignsToday, sentLastHour: billetsHour + campaignsHour, oldestInHour: oldest ? new Date(oldest as any) : null, coldLimit: dailyColdLimit(conn) };
};

// one slip, or the reason it did not go: "sent"/"failed" use the gap; "skipped" goes to the next one at once; "later" waits until a moment
type Outcome = { kind: "sent" | "failed" | "skipped" } | { kind: "later"; until: Date };

const finish = (row: BilletSend, status: string, reason: string | null, extra: Record<string, unknown> = {}) => {
  row.set({ status, reason, ...extra } as any);
  return row.save();
};

const firstName = (name: string): string => String(name || "").trim().split(/\s+/)[0] || "";
const dueText = (d: string): string => (/^\d{4}-\d{2}-\d{2}$/.test(d) ? `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)}` : d);

const sendOne = async (row: BilletSend, conn: Whatsapp, pace: QrPace): Promise<Outcome> => {
  const now = new Date();
  // the claim: only one process takes the row
  const [claimed] = await BilletSend.update({ status: "enviando", sendingAt: now, attempts: (row.attempts || 0) + 1 } as any, { where: { id: row.id, status: "na_fila" } });
  if (!claimed) return { kind: "skipped" };
  await row.reload();
  const batch = await BilletBatch.findByPk(row.batchId);
  if (!batch || batch.status === "cancelado") {
    await finish(row, "cancelado", "lote_cancelado");
    return { kind: "skipped" };
  }
  // only a batch being sent sends (Auditor A): a batch in any other state leaves the row in the queue, looked at again later
  if (batch.status !== "enviando") {
    await finish(row, "na_fila", null, { attempts: Math.max(0, (row.attempts || 1) - 1), nextAttemptAt: new Date(Date.now() + 30 * 60 * secondMs()) });
    return { kind: "skipped" };
  }
  if (row.kind !== "cobranca" && pastDeadline(row.dueDate, now, getAppTz())) {
    await finish(row, "nao_enviado", "prazo");
    return { kind: "skipped" };
  }
  const [billet, student] = await Promise.all([Billet.findByPk(row.billetId), row.studentId ? Student.findByPk(row.studentId) : null]);
  const source = billet && !billet.purgedAt ? fullPathOf(billet.filePath) : null;
  if (!billet || !student || !source || !fs.existsSync(source)) {
    await finish(row, "falhou", "sem_pdf");
    return { kind: "skipped" };
  }
  // ESP-024 C.4: a slip paid, "pago informado", held or canceled after the approval does not go out (checked at the moment of the send)
  const stopped = blockReason(billet, new Date());
  if (stopped) {
    await finish(row, "cancelado", stopped);
    return { kind: "skipped" };
  }
  // ESP-024 S-2: only the PDF the approver saw goes out (a new PDF attached after the approval waits for a new one)
  const item = await BilletBatchItem.findOne({ where: { batchId: row.batchId, billetId: billet.id } as any, attributes: ["approvedSha256"] });
  if (!item?.approvedSha256 || item.approvedSha256 !== billet.fileSha256) {
    await finish(row, "cancelado", "pdf_diferente_do_aprovado");
    return { kind: "skipped" };
  }
  // everything checked again at the moment of the send (C-02): never another number
  const contacts = await contactsOf([student]);
  const c = contacts.get(student.id);
  if (c?.optOut) {
    await finish(row, "cancelado", "opt_out");
    return { kind: "skipped" };
  }
  if (!student.whatsappOptInAt || student.whatsappOptInRevokedAt) {
    await finish(row, "cancelado", "sem_opt_in");
    return { kind: "skipped" };
  }
  const route = (await qrRoutesOf([student], contacts)).get(student.id);
  if (!route || route.noChannel) {
    await finish(row, "sem_canal", route?.noChannel || "sem_contato");
    return { kind: "skipped" };
  }
  if (Number(route.tutorId) !== Number(row.tutorId) || Number(route.whatsappId) !== Number(row.whatsappId) || Number(route.contactId) !== Number(row.contactId)) {
    await finish(row, "sem_canal", "tutor_mudou");
    return { kind: "skipped" };
  }

  const cycle = await BilletCycle.findByPk(billet.cycleId, { attributes: ["month"] });
  const polo = await Polo.findByPk(row.poloId, { attributes: ["name"] });
  const month = cycle?.month || "";
  const variants: string[] = Array.isArray(batch.summary?.qrVariants) && batch.summary.qrVariants.length ? batch.summary.qrVariants : await qrVariants();
  const variant = Math.floor(Math.random() * variants.length);
  const text = fillVariant(variants[variant], { nome: firstName(student.name), mes: monthName(month), valor: brl(billet.pdfAmountCents || 0), vencimento: dueText(String(billet.pdfDueDate || "")), polo: polo?.name || "" });
  const fileName = `boleto-${month}.pdf`;
  // C-01: the QR send erases the file it sends: it always gets a temporary copy, outside the public folder, erased at the end in any case
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "boleto-qr-"));
  const copy = path.join(dir, fileName);
  try {
    fs.copyFileSync(source, copy);
    const contact = await Contact.findByPk(row.contactId);
    if (!contact) throw new AppError("ERR_NO_CONTACT_FOUND", 404);
    const { default: FindOrCreateTicketService } = await import("../TicketServices/FindOrCreateTicketService");
    const { default: ShowTicketService } = await import("../TicketServices/ShowTicketService");
    const { default: SendWhatsAppMedia } = await import("../WbotServices/SendWhatsAppMedia");
    const { deliver } = await import("../OutboundServices/Deliver");
    const found = await FindOrCreateTicketService(contact, conn.id, 0);
    const ticket = await ShowTicketService(found.id);
    await row.update({ variant } as any);
    // the key of the send: a retry of the same row never sends twice (OutboundDelivery)
    const sent = await deliver(ticket, { key: `billet-send/${row.id}`, automated: true, campaign: true, userId: null }, () =>
      SendWhatsAppMedia({ media: { path: copy, filename: fileName, originalname: fileName, mimetype: "application/pdf" } as Express.Multer.File, ticket, body: text, automated: true, displayName: fileName })
    );
    const id = String(sent.id);
    await row.update({ status: "enviado", providerMsgId: id, sentAt: new Date(), error: null } as any);
    // the echo may have come first (or not yet): the message of the conversation points to the Billet, with no public file (P-01)
    await markBilletMessage(id, billet.id);
    const msg = await Message.findByPk(id, { attributes: ["id", "ack"] });
    if (msg && Number(msg.ack) >= 2) await onBilletAck(id, msg.ack as any);
    await BilletSender.update({ consecutiveFailures: 0, lastSentAt: new Date() } as any, { where: { whatsappId: conn.id } });
    return { kind: "sent" };
  } catch (err) {
    const code = err instanceof AppError ? err.message : errorCodeOf(err);
    if (code === "ERR_OUTSIDE_BUSINESS_HOURS") {
      await finish(row, "na_fila", null, { attempts: Math.max(0, (row.attempts || 1) - 1) });
      return { kind: "later", until: new Date(Date.now() + 30 * 60 * secondMs()) };
    }
    if (code === "ERR_CONTACT_OPTED_OUT") {
      await finish(row, "cancelado", "opt_out");
      return { kind: "skipped" };
    }
    await finish(row, "falhou", "erro_envio", { error: code.slice(0, 60) });
    const sender = await BilletSender.findByPk(conn.id);
    const failures = (sender?.consecutiveFailures || 0) + 1;
    await BilletSender.update({ consecutiveFailures: failures } as any, { where: { whatsappId: conn.id } });
    if (failures >= pace.pauseAfterFailures) await pauseSender(conn.id, /BAN|BLOCK|RESTRICT/i.test(code) ? "bloqueio" : "falhas");
    return { kind: "failed" };
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
};

// the lease of one number: an atomic UPDATE that only one process wins (and only when the number is active and its gap has passed)
const acquire = async (whatsappId: number, now: Date): Promise<boolean> => {
  const [rows] = await BilletSender.sequelize!.query(
    `UPDATE "BilletSenders" SET "lockedUntil" = :until, "lockedBy" = :me, "updatedAt" = :now
      WHERE "whatsappId" = :id AND state = 'ativo' AND ("lockedUntil" IS NULL OR "lockedUntil" < :now) AND ("nextAllowedAt" IS NULL OR "nextAllowedAt" <= :now)
      RETURNING "whatsappId"`,
    { replacements: { id: whatsappId, until: new Date(now.getTime() + leaseMs()), me: ME, now } }
  );
  return Array.isArray(rows) && rows.length > 0;
};
const release = (whatsappId: number, nextAllowedAt: Date | null) =>
  BilletSender.update({ lockedUntil: null, lockedBy: null, ...(nextAllowedAt ? { nextAllowedAt } : {}) } as any, { where: { whatsappId, lockedBy: ME } });

export const runSender = async (whatsappId: number): Promise<void> => {
  const now = new Date();
  if (!(await acquire(whatsappId, now))) return;
  let next: Date | null = null;
  try {
    const sender = await BilletSender.findByPk(whatsappId);
    const conn = await Whatsapp.findByPk(whatsappId);
    if (!sender || !conn) return;
    // C-03: another number read from the phone than the one known → paused until the administrator confirms
    if (sender.knownNumber && conn.pairedNumber && sender.knownNumber !== conn.pairedNumber) {
      await pauseSender(whatsappId, "numero_trocado");
      return;
    }
    if (!sender.knownNumber && conn.pairedNumber) await sender.update({ knownNumber: conn.pairedNumber } as any);
    const pace = await qrPace();
    for (let i = 0; i < 50; i += 1) {
      // eslint-disable-next-line no-await-in-loop
      const row = await BilletSend.findOne({ where: { whatsappId, status: "na_fila", [Op.or]: [{ nextAttemptAt: null }, { nextAttemptAt: { [Op.lte]: new Date() } }] } as any, order: [["dueDate", "ASC"], ["id", "ASC"]] });
      if (!row) break;
      // eslint-disable-next-line no-await-in-loop
      const gate = gateOf(new Date(), pace, getAppTz(), await countsOf(conn, new Date()), hourMs());
      if (!gate.ok) {
        next = gate.until;
        break;
      }
      // eslint-disable-next-line no-await-in-loop
      const out = await sendOne(row, conn, pace);
      if (out.kind === "later") {
        next = out.until;
        break;
      }
      if (out.kind === "sent" || out.kind === "failed") {
        // the gap is decided now and kept in the database: a restart continues from here
        next = new Date(Date.now() + gapMs(pace, secondMs()));
        break;
      }
    }
  } catch (err) {
    logger.warn(`billet sender ${whatsappId}: ${(err as Error).message}`);
  } finally {
    await release(whatsappId, next).catch(() => undefined);
  }
};

// ---- R-03: "apagar para mim" on the tutor's phone, one try per moment, the result kept; never "apagar para todos", never in a loop
export const removeTutorCopy = async (row: BilletSend, moment: "entregue" | "24h" | "v7" | "desconectar"): Promise<void> => {
  // one try per moment, also with 2 processes: the moment is claimed by one conditional UPDATE (reading and then writing let both
  // processes try the same moment, and the phone got the removal twice)
  const claimed: Array<{ id: number }> = await BilletSend.sequelize!.query(
    `UPDATE "BilletSends" SET "tutorCopyTries" = COALESCE("tutorCopyTries", '{}'::jsonb) || jsonb_build_object(CAST(:moment AS text), 'tentando'), "updatedAt" = NOW()
      WHERE id = :id AND "providerMsgId" IS NOT NULL AND "tutorCopyRemovedAt" IS NULL AND NOT jsonb_exists(COALESCE("tutorCopyTries", '{}'::jsonb), CAST(:moment AS text))
      RETURNING id`,
    { replacements: { id: row.id, moment }, type: QueryTypes.SELECT }
  );
  if (!claimed.length) return;
  const fresh = await BilletSend.findByPk(row.id);
  if (!fresh) return;
  try {
    if (!whatsappProvider.deleteForMe) throw new AppError("ERR_MEDIA_NOT_AVAILABLE", 400);
    const contact = await Contact.findByPk(fresh.contactId, { attributes: ["id", "number", "lid"] });
    if (!contact) throw new AppError("ERR_NO_CONTACT_FOUND", 404);
    await whatsappProvider.deleteForMe(fresh.whatsappId, chatIdOf(contact as any, false), fresh.providerMsgId);
    await settleTutorCopy(row.id, moment, "ok");
  } catch (err) {
    const code = err instanceof AppError ? err.message : errorCodeOf(err);
    await settleTutorCopy(row.id, moment, "erro", `${moment}:${code}`.slice(0, 60));
  }
};

// the result of one moment, merged into the marks in the database (N-b, see TutorCopySql)
export const settleTutorCopy = async (id: number, moment: string, result: "ok" | "erro", error: string | null = null): Promise<void> => {
  await BilletSend.sequelize!.query(SETTLE_TUTOR_COPY_SQL, { replacements: { id, moment, result, error } });
};

// ---- the signals from the conversations
// the echo of a slip (message_create of the phone): matched by the id of the provider, or by the one send open on that number right now
// (the lease makes it one at a time); then its file is NOT saved in the public folder (C-01) and the message points to the Billet
// the echo of a file sent by a number (message_create): is it a slip of the queue? It fails CLOSED (P-01): when the lookup errs, or the echo
// is not recognized while a slip of this number is being sent, the file is not stored in the public folder and no webhook goes out
export type BilletEcho = { send: BilletSend | null; hold: boolean };
export const billetEchoOf = async (whatsappId: number, contactId: number | null, messageId: string, filename?: string | null): Promise<BilletEcho> => {
  try {
    const byId = await BilletSend.findOne({ where: { providerMsgId: messageId } });
    if (byId) return { send: byId, hold: true };
    const open = await BilletSend.findOne({ where: { whatsappId, status: "enviando", providerMsgId: null } as any, order: [["sendingAt", "DESC"]] });
    if (!open) return { send: null, hold: false };
    // another contact (and no slip's name): never marked as a slip of this student, but not stored either while the slip is on its way
    if (Number(open.contactId) !== Number(contactId) && !String(filename || "").startsWith("boleto-")) return { send: null, hold: true };
    const [n] = await BilletSend.update({ providerMsgId: messageId } as any, { where: { id: open.id, providerMsgId: null } as any });
    return { send: n ? open : null, hold: true };
  } catch (err) {
    logger.warn(`billet echo of connection ${whatsappId}: the check failed (${errorCodeOf(err)}); the file is not stored`);
    return { send: null, hold: true };
  }
};

// the ticks of a slip: delivered → the copy on the tutor's phone is removed (once); -1 → failed
export const onBilletAck = async (messageId: string, ack: number): Promise<void> => {
  const row = await BilletSend.findOne({ where: { providerMsgId: messageId } });
  if (!row) return;
  const now = new Date();
  if (ack === -1 && row.status === "enviado") {
    await row.update({ status: "falhou", reason: "erro_envio", error: "ack_falhou" } as any);
    return;
  }
  if (ack >= 2 && !row.deliveredAt) await row.update({ deliveredAt: now, ...(row.status === "enviado" ? { status: "entregue" } : {}) } as any);
  if (ack >= 3 && !row.readAt) await row.update({ readAt: now, status: "lido" } as any);
  if (ack >= 2) await removeTutorCopy(row, "entregue");
};

// SAIR/PARAR: the slips of the contact still in the queue are cancelled; an answer to a slip of a number counts for its pause
export const onOptOut = async (contactId: number, whatsappId: number | null): Promise<void> => {
  try {
    await BilletSend.update({ status: "cancelado", reason: "opt_out" } as any, { where: { contactId, status: "na_fila" } });
    if (!whatsappId) return;
    const since = new Date(Date.now() - 7 * 24 * hourMs());
    const last = await BilletSend.findOne({ where: { contactId, whatsappId, optOutAt: null, sentAt: { [Op.gte]: since } } as any, order: [["sentAt", "DESC"]] });
    if (!last) return;
    await last.update({ optOutAt: new Date() } as any);
    const tz = getAppTz();
    const dayStart = dayBounds(localDay(new Date(), tz), tz).start;
    const [optOuts, sent] = await Promise.all([
      BilletSend.count({ where: { whatsappId, optOutAt: { [Op.gte]: dayStart } } as any }),
      BilletSend.count({ where: { whatsappId, sentAt: { [Op.gte]: dayStart } } as any })
    ]);
    if (optOutPause(optOuts, sent)) await pauseSender(whatsappId, "optout");
  } catch (err) {
    logger.warn(`billet opt-out of contact ${contactId}: ${(err as Error).message}`);
  }
};

// C-05: 48 hours after a slip, no robot answers that contact on that number (the conversation waits for the tutor)
export const recentBilletTo = async (contactId: number | null | undefined, whatsappId: number | null | undefined): Promise<boolean> => {
  if (!contactId || !whatsappId) return false;
  const since = new Date(Date.now() - 48 * hourMs());
  return (await BilletSend.count({ where: { contactId, whatsappId, sentAt: { [Op.gte]: since } } as any })) > 0;
};

// before the number of a tutor is disconnected from the CRM: the copies still on the phone are removed (one try each) and the slips pause
export const beforeDisconnect = async (whatsappId: number): Promise<void> => {
  try {
    const rows = await BilletSend.findAll({ where: { whatsappId, providerMsgId: { [Op.ne]: null }, tutorCopyRemovedAt: null } as any, limit: 500 });
    const end = Date.now() + 60000;
    for (const row of rows) {
      if (Date.now() > end) break;
      // eslint-disable-next-line no-await-in-loop
      await removeTutorCopy(row, "desconectar");
    }
    await pauseSender(whatsappId, "desconectado");
  } catch (err) {
    logger.warn(`billet sender ${whatsappId}: before disconnect: ${(err as Error).message}`);
  }
};

// a breaker of the SendGuard or a logout of the session: the slips of the number pause
export const onBlockSignal = (whatsappId: number, reason: string): void => {
  const code = /BAN|BLOCK|RESTRICT/i.test(reason) ? "bloqueio" : /LOGOUT|UNPAIRED|CONFLICT|encerrada/i.test(reason) ? "logout" : "disjuntor";
  void pauseSender(whatsappId, code);
};

// ---- the sweep: deadlines, deliveries known by the conversation, the copies on the phone at 24 h and at V+7, no delivery, the end of a batch
const sweep = async (): Promise<void> => {
  const now = new Date();
  const tz = getAppTz();
  const today = localDay(now, tz);
  await BilletSend.update({ status: "nao_enviado", reason: "prazo" } as any, { where: { status: "na_fila", kind: { [Op.ne]: "cobranca" }, dueDate: { [Op.lt]: today } } as any });
  // a tick that arrived before the send knew its message
  const pending = await BilletSend.findAll({ where: { status: "enviado", deliveredAt: null, providerMsgId: { [Op.ne]: null } } as any, attributes: ["id", "providerMsgId"], limit: 500 });
  if (pending.length) {
    const acks = await Message.findAll({ where: { id: pending.map(p => p.providerMsgId), ack: { [Op.gte]: 2 } } as any, attributes: ["id", "ack"] });
    for (const m of acks) {
      // eslint-disable-next-line no-await-in-loop
      await onBilletAck(m.id, Number(m.ack));
    }
  }
  const dayAgo = new Date(now.getTime() - 24 * hourMs());
  const late = await BilletSend.findAll({ where: { status: "enviado", deliveredAt: null, sentAt: { [Op.lte]: dayAgo }, tutorCopyRemovedAt: null, providerMsgId: { [Op.ne]: null } } as any, limit: 200 });
  for (const row of late) {
    // eslint-disable-next-line no-await-in-loop
    if (!(row.tutorCopyTries || {})["24h"]) await removeTutorCopy(row, "24h");
  }
  const v7 = await BilletSend.findAll({ where: { providerMsgId: { [Op.ne]: null }, tutorCopyRemovedAt: null, dueDate: { [Op.lte]: addDays(today, -7) } } as any, limit: 200 });
  for (const row of v7) {
    // eslint-disable-next-line no-await-in-loop
    if (!(row.tutorCopyTries || {}).v7) await removeTutorCopy(row, "v7");
  }
  // 5 sends in a row without delivery, 2 hours after (C-06b), counted since the last resume
  const active = await BilletSender.findAll({ where: { state: "ativo" } });
  for (const s of active) {
    const old = new Date(now.getTime() - 2 * hourMs());
    // eslint-disable-next-line no-await-in-loop
    const last = await BilletSend.findAll({
      where: { whatsappId: s.whatsappId, sentAt: { [Op.lte]: old, ...(s.resumedAt ? { [Op.gt]: s.resumedAt } : {}) } } as any,
      attributes: ["sentAt", "deliveredAt"], order: [["sentAt", "DESC"]], limit: 5
    });
    // eslint-disable-next-line no-await-in-loop
    if (noAckPause(last as any, now, hourMs())) await pauseSender(s.whatsappId, "sem_entrega");
  }
  // a batch with nothing more to send is finished
  const sending = await BilletBatch.findAll({ where: { status: "enviando" }, attributes: ["id", "status"] });
  for (const b of sending) {
    // eslint-disable-next-line no-await-in-loop
    const open = await BilletSend.count({ where: { batchId: b.id, status: { [Op.in]: ["na_fila", "enviando"] } } as any });
    if (!open) {
      // eslint-disable-next-line no-await-in-loop
      const [n] = await BilletBatch.update({ status: "concluido" } as any, { where: { id: b.id, status: "enviando" } });
      // eslint-disable-next-line no-await-in-loop
      if (n) await event(b.id, "envio_concluido", null);
    }
  }
};

// a row stuck in "enviando" (the process died in the middle): it is NOT sent again by itself (the send may have gone out); it fails as uncertain
const unstick = async (): Promise<void> => {
  const old = new Date(Date.now() - leaseMs());
  await BilletSend.update({ status: "falhou", reason: "erro_envio", error: "incerto" } as any, { where: { status: "enviando", sendingAt: { [Op.lt]: old } } as any });
};

let running = false;
export const tick = async (): Promise<void> => {
  if (running) return;
  running = true;
  try {
    if (!(await billetsOn())) return;
    await unstick();
    await startBatches();
    await sweep();
    const ids: Array<{ whatsappId: number }> = await BilletSend.sequelize!.query(
      `SELECT DISTINCT s."whatsappId" FROM "BilletSends" s JOIN "BilletSenders" n ON n."whatsappId" = s."whatsappId"
        WHERE s.status = 'na_fila' AND n.state = 'ativo' AND (n."nextAllowedAt" IS NULL OR n."nextAllowedAt" <= :now)`,
      { replacements: { now: new Date() }, type: QueryTypes.SELECT }
    );
    // numbers of different tutors go in parallel; each one only by its own lease
    await Promise.all(ids.map(r => runSender(r.whatsappId)));
  } catch (err) {
    logger.error(`Billet QR queue: ${(err as Error).message}`);
  } finally {
    running = false;
  }
};

export const startBilletQrQueue = (): void => {
  setInterval(() => { void tick(); }, testMs("BILLETS_QR_TICK_MS", 15000));
};

export { DONE, SENT_STATES };
