import { QueryTypes } from "sequelize";

import BilletSender from "../../models/BilletSender";
import Student from "../../models/Student";
import User from "../../models/User";
import Whatsapp from "../../models/Whatsapp";
import { logger } from "../../utils/logger";
import type { ContactInfo } from "./Cycle";

// ESP-021 2C, items 1 and 2: the WhatsApp of a slip goes by the QR number of the TUTOR of the student (Students.responsibleUserId), only when
// that number is the tutor's own (Whatsapp.ownerId = tutor, SEGURANCA C-02), connected, not paused for the slips, and the student already
// wrote to THAT number after the current pairing (C-03). Otherwise the student is "sem canal" (a list for the coordination, not a failure)
// and NOTHING goes by another number (another tutor, the polo's, the official or a general QR).
export const NO_CHANNEL: Record<string, string> = {
  sem_tutor: "sem tutor responsável",
  tutor_sem_numero: "tutor sem número QR",
  numero_nao_e_do_tutor: "número não é do tutor",
  numero_desconectado: "número do tutor desconectado",
  sem_conversa: "sem conversa anterior com o número do tutor",
  numero_pausado: "número do tutor pausado para boletos",
  sem_contato: "sem contato do aluno",
  tutor_mudou: "tutor ou número mudou depois da aprovação"
};

export interface QrRoute { tutorId: number | null; whatsappId: number | null; contactId: number | null; noChannel: string | null }

type Conn = Pick<Whatsapp, "id" | "channel" | "ownerId" | "status" | "pairedAt" | "pairedNumber">;
// pure: the route of one student, given what was read
export const routeOf = (
  s: Pick<Student, "responsibleUserId">, c: Pick<ContactInfo, "contactId" | "phone">,
  tutor: Pick<User, "id" | "whatsappId"> | undefined, conn: Conn | undefined, paused: boolean, conversed: boolean
): QrRoute => {
  const base = { tutorId: s.responsibleUserId || null, whatsappId: null as number | null, contactId: c.contactId || null };
  if (!s.responsibleUserId || !tutor) return { ...base, noChannel: "sem_tutor" };
  if (!tutor.whatsappId || !conn) return { ...base, noChannel: "tutor_sem_numero" };
  const withNumber = { ...base, whatsappId: conn.id };
  if ((conn.channel || "whatsapp") !== "whatsapp" || Number(conn.ownerId) !== Number(tutor.id)) return { ...withNumber, noChannel: "numero_nao_e_do_tutor" };
  if (conn.status !== "CONNECTED") return { ...withNumber, noChannel: "numero_desconectado" };
  if (paused) return { ...withNumber, noChannel: "numero_pausado" };
  if (!c.contactId || !c.phone) return { ...withNumber, noChannel: "sem_contato" };
  if (!conversed) return { ...withNumber, noChannel: "sem_conversa" };
  return { ...withNumber, noChannel: null };
};

// the students who wrote to each number after its pairing: [contactId, whatsappId] pairs
const conversedPairs = async (pairs: Array<{ contactId: number; whatsappId: number; since: Date | null }>): Promise<Set<string>> => {
  if (!pairs.length) return new Set();
  const contactIds = [...new Set(pairs.map(p => p.contactId))];
  const whatsappIds = [...new Set(pairs.map(p => p.whatsappId))];
  const rows: Array<{ contactId: number; whatsappId: number; last: Date }> = await Whatsapp.sequelize!.query(
    `SELECT t."contactId" AS "contactId", t."whatsappId" AS "whatsappId", MAX(m."createdAt") AS "last"
       FROM "Messages" m JOIN "Tickets" t ON t.id = m."ticketId"
      WHERE m."fromMe" = false AND t."contactId" IN (:contactIds) AND t."whatsappId" IN (:whatsappIds)
      GROUP BY t."contactId", t."whatsappId"`,
    { replacements: { contactIds, whatsappIds }, type: QueryTypes.SELECT }
  );
  const last = new Map(rows.map(r => [`${r.contactId}:${r.whatsappId}`, new Date(r.last)]));
  const out = new Set<string>();
  pairs.forEach(p => {
    const at = last.get(`${p.contactId}:${p.whatsappId}`);
    if (at && (!p.since || at > p.since)) out.add(`${p.contactId}:${p.whatsappId}`);
  });
  return out;
};

export const qrRoutesOf = async (students: Student[], contacts: Map<number, ContactInfo>): Promise<Map<number, QrRoute>> => {
  const tutorIds = [...new Set(students.map(s => s.responsibleUserId).filter(Boolean))] as number[];
  const tutors = tutorIds.length ? await User.findAll({ where: { id: tutorIds } as any, attributes: ["id", "whatsappId"] }) : [];
  const tutorById = new Map(tutors.map(t => [t.id, t]));
  const connIds = [...new Set(tutors.map(t => t.whatsappId).filter(Boolean))] as number[];
  const conns = connIds.length ? await Whatsapp.findAll({ where: { id: connIds } as any, attributes: ["id", "channel", "ownerId", "status", "pairedAt", "pairedNumber"] }) : [];
  const connById = new Map(conns.map(w => [w.id, w]));
  const senders = connIds.length ? await BilletSender.findAll({ where: { whatsappId: connIds } as any }) : [];
  const pausedIds = new Set(senders.filter(x => x.state === "pausado" || (x.knownNumber && conns.find(w => w.id === x.whatsappId)?.pairedNumber && x.knownNumber !== conns.find(w => w.id === x.whatsappId)?.pairedNumber)).map(x => x.whatsappId));
  const pairs = students.flatMap(s => {
    const t = s.responsibleUserId ? tutorById.get(s.responsibleUserId) : undefined;
    const w = t?.whatsappId ? connById.get(t.whatsappId) : undefined;
    const c = contacts.get(s.id);
    return w && c?.contactId ? [{ contactId: c.contactId, whatsappId: w.id, since: w.pairedAt || null }] : [];
  });
  const talked = await conversedPairs(pairs);
  const out = new Map<number, QrRoute>();
  students.forEach(s => {
    const t = s.responsibleUserId ? tutorById.get(s.responsibleUserId) : undefined;
    const w = t?.whatsappId ? connById.get(t.whatsappId) : undefined;
    const c = contacts.get(s.id) || { contactId: null, phone: null };
    out.set(s.id, routeOf(s, c, t, w, !!w && pausedIds.has(w.id), !!w && !!c.contactId && talked.has(`${c.contactId}:${w.id}`)));
  });
  return out;
};

// C-03: the number read from the phone when a QR connection opens. A different number than before is a new pairing: "talked before" counts
// from now on, and the slips of the connection pause until the administrator confirms (the queue checks knownNumber against it)
export const recordPairing = async (whatsappId: number, number: string | null | undefined): Promise<void> => {
  const digits = String(number || "").replace(/\D/g, "");
  if (!digits) return;
  try {
    const w = await Whatsapp.findByPk(whatsappId, { attributes: ["id", "pairedNumber"] });
    if (!w || w.pairedNumber === digits) return;
    const before = w.pairedNumber;
    await w.update({ pairedNumber: digits, pairedAt: new Date() } as any);
    // another phone on the same connection: its slips pause until the administrator confirms
    if (before) await import("./QrQueue").then(m => m.pauseSender(whatsappId, "numero_trocado"));
  } catch (err) {
    logger.warn(`pairing of connection ${whatsappId} not recorded: ${(err as Error).message}`);
  }
};

export const isOwnQrNumber = (conn: Conn | null | undefined, tutorId: number | null | undefined): boolean =>
  !!conn && (conn.channel || "whatsapp") === "whatsapp" && !!tutorId && Number(conn.ownerId) === Number(tutorId);

