import { Op } from "sequelize";

import AppError from "../../errors/AppError";
import { getAppTz } from "../../helpers/AppTime";
import Billet from "../../models/Billet";
import BilletBatch from "../../models/BilletBatch";
import BilletCycle from "../../models/BilletCycle";
import BilletSend from "../../models/BilletSend";
import BilletSender from "../../models/BilletSender";
import Polo from "../../models/Polo";
import Queue from "../../models/Queue";
import Student from "../../models/Student";
import User from "../../models/User";
import Whatsapp from "../../models/Whatsapp";
import WhatsappQueue from "../../models/WhatsappQueue";
import { monthName, openBatchesChanged, readPlan } from "./Batch";
import { NO_CHANNEL } from "./QrChannel";
import { dailyCap, estimateOf, localDay } from "./QrRules";
import { qrPace } from "./QrSettings";
import { PAUSE_TEXT } from "./QrQueue";
import { effectivePayStatus } from "./StatusRules";

// ESP-021 2C, items 2 and 5: the channel of the cycle of a polo, the panel of a batch by tutor, the numbers of the tutors (pause and resume)
// and the screen of the tutor (only their own students, with no amount, due date, PDF or phone: C-07).

// the official number of the polo, connected (the only case the channel "oficial" may be chosen)
export const officialConnected = async (poloId: number): Promise<boolean> => {
  const queues = await Queue.findAll({ where: { poloId } as any, attributes: ["id"] });
  if (!queues.length) return false;
  const links = await WhatsappQueue.findAll({ where: { queueId: queues.map(q => q.id) } as any, attributes: ["whatsappId"] });
  if (!links.length) return false;
  return (await Whatsapp.count({ where: { id: links.map(l => l.whatsappId), channel: "whatsapp_cloud", status: "CONNECTED" } as any })) > 0;
};

export const CHANNELS = ["qr_tutor", "oficial"];
// the administrator chooses the channel of the cycle of a polo; "oficial" only with the official number of the polo connected. A change
// takes the open batches of the cycle back to "rascunho" (criterion 58)
export const saveCycleChannel = async (cycle: BilletCycle, channel: unknown, userId: number): Promise<BilletCycle> => {
  const c = String(channel || "");
  if (!CHANNELS.includes(c)) throw new AppError("ERR_BILLET_CHANNEL", 400);
  if (c === "oficial" && !(await officialConnected(cycle.poloId))) throw new AppError("ERR_BILLET_NO_OFFICIAL", 400);
  const live = await BilletBatch.count({ where: { cycleId: cycle.id, status: { [Op.in]: ["enviando", "pausado"] } } as any });
  if (live) throw new AppError("ERR_BILLET_CHANNEL_SENDING", 409);
  if (cycle.channel === c) return cycle;
  cycle.set({ channel: c, channelBy: userId, channelAt: new Date() } as any);
  await cycle.save();
  await openBatchesChanged(userId, "o canal de envio do ciclo mudou", { cycleId: cycle.id });
  return cycle;
};

// the state of the number of a tutor for the slips: pausado (with the reason) | desconectado | ativo
const stateOf = (sender: BilletSender | undefined, conn: Whatsapp | undefined) => {
  if (sender?.state === "pausado") return { state: "pausado", reason: sender.pauseReason, reasonText: PAUSE_TEXT[sender.pauseReason] || sender.pauseReason, since: sender.pausedAt };
  if (!conn || conn.status !== "CONNECTED") return { state: "desconectado", reason: null, reasonText: null, since: null };
  return { state: "ativo", reason: null, reasonText: null, since: null };
};

const BUCKET: Record<string, string> = { na_fila: "pendente", enviando: "pendente", enviado: "enviado", entregue: "enviado", lido: "enviado", falhou: "falhou", nao_enviado: "falhou", sem_canal: "sem_canal", cancelado: "cancelado" };
const emptyCounts = () => ({ pendente: 0, enviado: 0, falhou: 0, sem_canal: 0, cancelado: 0 });

// the panel of a batch by tutor (only the polo of the batch: the coordination never sees a tutor's numbers of another polo). Before the
// start, from the plan, with the estimate of the end of each tutor's queue and the warning when it passes V−1.
export const batchPanel = async (batch: BilletBatch) => {
  const sends = await BilletSend.findAll({ where: { batchId: batch.id } as any, attributes: ["studentId", "tutorId", "whatsappId", "status", "reason"] });
  type Row = { tutorId: number | null; whatsappId: number | null; status: string; reason: string | null; studentId: number };
  let rows: Row[];
  let started = sends.length > 0;
  let firstDue: string | null = null;
  if (started) rows = sends.map(s => ({ tutorId: s.tutorId, whatsappId: s.whatsappId, status: s.status, reason: s.reason, studentId: s.studentId }));
  else {
    const { plan } = await readPlan(batch);
    started = false;
    firstDue = plan.map(p => p.dueDate).filter(Boolean).sort()[0] || null;
    rows = plan.filter(p => p.whatsapp === "qr" || p.noChannel).map(p => ({ tutorId: p.tutorId, whatsappId: p.senderId, status: p.whatsapp === "qr" ? "na_fila" : "sem_canal", reason: p.noChannel, studentId: p.studentId }));
  }
  const tutorIds = [...new Set(rows.map(r => r.tutorId).filter(Boolean))] as number[];
  const tutors = new Map((tutorIds.length ? await User.findAll({ where: { id: tutorIds } as any, attributes: ["id", "name"] }) : []).map(u => [u.id, u.name]));
  const connIds = [...new Set(rows.map(r => r.whatsappId).filter(Boolean))] as number[];
  const conns = new Map((connIds.length ? await Whatsapp.findAll({ where: { id: connIds } as any }) : []).map(w => [w.id, w]));
  const senders = new Map((connIds.length ? await BilletSender.findAll({ where: { whatsappId: connIds } as any }) : []).map(s => [s.whatsappId, s]));
  const pace = await qrPace();
  const { dailyColdLimit } = await import("../SafetyServices/SendGuard");
  const firstDay = localDay(batch.scheduledFor && new Date(batch.scheduledFor) > new Date() ? new Date(batch.scheduledFor) : new Date(), getAppTz());
  const byTutor = new Map<string, { tutorId: number | null; whatsappId: number | null; counts: ReturnType<typeof emptyCounts> }>();
  rows.forEach(r => {
    const key = `${r.tutorId || 0}`;
    if (!byTutor.has(key)) byTutor.set(key, { tutorId: r.tutorId, whatsappId: r.whatsappId, counts: emptyCounts() });
    const t = byTutor.get(key)!;
    if (!t.whatsappId && r.whatsappId) t.whatsappId = r.whatsappId;
    (t.counts as any)[BUCKET[r.status] || "falhou"] += 1;
  });
  const students = new Map((await Student.findAll({ where: { id: rows.filter(r => r.status === "sem_canal").map(r => r.studentId) } as any, attributes: ["id", "name"] })).map(s => [s.id, s.name]));
  return {
    started,
    tutors: [...byTutor.values()].map(t => {
      const conn = t.whatsappId ? conns.get(t.whatsappId) : undefined;
      const perDay = conn ? dailyCap(pace.dailyLimit, dailyColdLimit(conn)) : 0;
      const estimate = !started && t.counts.pendente ? estimateOf(t.counts.pendente, perDay, firstDay, firstDue, pace) : null;
      return { tutorId: t.tutorId, tutor: t.tutorId ? tutors.get(t.tutorId) || null : null, whatsappId: t.whatsappId, number: t.whatsappId ? stateOf(senders.get(t.whatsappId), conn) : null, counts: t.counts, perDay: perDay || null, estimate };
    }),
    // the list of the coordination: who has no channel and why (a list to resolve, not a failure)
    semCanal: rows.filter(r => r.status === "sem_canal").map(r => ({ studentId: r.studentId, name: students.get(r.studentId) || null, reason: r.reason, reasonText: r.reason ? NO_CHANNEL[r.reason] || r.reason : null }))
  };
};

// the numbers of the tutors that sent or will send slips (the administrator pauses and resumes here)
export const senderList = async () => {
  const senders = await BilletSender.findAll({ order: [["whatsappId", "ASC"]] });
  const conns = new Map((senders.length ? await Whatsapp.findAll({ where: { id: senders.map(s => s.whatsappId) } as any, attributes: ["id", "name", "status", "ownerId", "pairedNumber"] }) : []).map(w => [w.id, w]));
  const owners = new Map((await User.findAll({ where: { id: [...conns.values()].map(w => w.ownerId).filter(Boolean) } as any, attributes: ["id", "name"] })).map(u => [u.id, u.name]));
  const waiting = senders.length ? await BilletSend.findAll({ where: { whatsappId: senders.map(s => s.whatsappId), status: "na_fila" } as any, attributes: ["whatsappId"] }) : [];
  return senders.map(s => {
    const w = conns.get(s.whatsappId);
    return {
      whatsappId: s.whatsappId, name: w?.name || null, tutor: w?.ownerId ? owners.get(w.ownerId) || null : null, ...stateOf(s, w),
      numberChanged: !!(s.knownNumber && w?.pairedNumber && s.knownNumber !== w.pairedNumber),
      waiting: waiting.filter(x => x.whatsappId === s.whatsappId).length, lastSentAt: s.lastSentAt, nextAllowedAt: s.nextAllowedAt,
      resumedAt: s.resumedAt, resumeNote: s.resumeNote
    };
  });
};

// the tutor's screen (C-07): only the students whose responsibleUserId is the caller, name and state; the query is filtered on the server.
// No amount, due date, PDF, link or phone, ever.
export const myStudents = async (userId: number) => {
  const sends = await BilletSend.findAll({ where: { tutorId: userId } as any, attributes: ["batchId", "billetId", "studentId", "status", "reason", "whatsappId"], order: [["id", "DESC"]], limit: 2000 });
  const mine = new Set((await Student.findAll({ where: { id: sends.map(s => s.studentId).filter(Boolean), responsibleUserId: userId } as any, attributes: ["id"] })).map(s => s.id));
  const rows = sends.filter(s => mine.has(s.studentId));
  const students = new Map((rows.length ? await Student.findAll({ where: { id: rows.map(r => r.studentId) } as any, attributes: ["id", "name"] }) : []).map(s => [s.id, s.name]));
  const batches = new Map((rows.length ? await BilletBatch.findAll({ where: { id: [...new Set(rows.map(r => r.batchId))] } as any, attributes: ["id", "cycleId", "poloId"] }) : []).map(b => [b.id, b]));
  const cycles = new Map((batches.size ? await BilletCycle.findAll({ where: { id: [...batches.values()].map(b => b.cycleId) } as any, attributes: ["id", "month"] }) : []).map(c => [c.id, c.month]));
  const polos = new Map((batches.size ? await Polo.findAll({ where: { id: [...batches.values()].map(b => b.poloId) } as any, attributes: ["id", "name"] }) : []).map(p => [p.id, p.name]));
  // ESP-024 (1a): only the STATE of payment (nao_verificado | pago_informado | pago): never the amount, the due date, or "vencido" (that would tell the date)
  const payOf = new Map((rows.length ? await Billet.findAll({ where: { id: [...new Set(rows.map(r => r.billetId).filter(Boolean))] } as any, attributes: ["id", "payStatus", "paidInformedUntil"] }) : []).map(b => [b.id, effectivePayStatus({ payStatus: b.payStatus, paidInformedUntil: b.paidInformedUntil }, new Date())]));
  const me = await User.findByPk(userId, { attributes: ["id", "whatsappId"] });
  const conn = me?.whatsappId ? await Whatsapp.findByPk(me.whatsappId, { attributes: ["id", "status", "ownerId", "name"] }) : null;
  const own = conn && Number(conn.ownerId) === Number(userId) ? conn : null;
  const sender = own ? await BilletSender.findByPk(own.id) : null;
  return {
    number: own ? { name: own.name, ...stateOf(sender || undefined, own) } : null,
    counts: { pagos: rows.filter(r => payOf.get(r.billetId) === "pago").length, pagoInformado: rows.filter(r => payOf.get(r.billetId) === "pago_informado").length, naoVerificados: rows.filter(r => (payOf.get(r.billetId) || "nao_verificado") === "nao_verificado").length },
    students: rows.map(r => {
      const b = batches.get(r.batchId);
      const month = b ? cycles.get(b.cycleId) || "" : "";
      return { batchId: r.batchId, studentId: r.studentId, name: students.get(r.studentId) || null, month, monthName: monthName(month), polo: b ? polos.get(b.poloId) || null : null, state: BUCKET[r.status] || "falhou", payStatus: payOf.get(r.billetId) || "nao_verificado", reason: r.status === "sem_canal" ? NO_CHANNEL[r.reason || ""] || null : null };
    })
  };
};
