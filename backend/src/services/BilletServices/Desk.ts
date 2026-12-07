import { Request, Response, NextFunction } from "express";
import { Op } from "sequelize";

import AppError from "../../errors/AppError";
import { brPhoneVariants } from "../../helpers/PhoneVariants";
import { roleOf } from "../../helpers/Roles";
import Billet from "../../models/Billet";
import BilletCycle from "../../models/BilletCycle";
import BilletDeskLog from "../../models/BilletDeskLog";
import Contact from "../../models/Contact";
import Lead from "../../models/Lead";
import LeadTask from "../../models/LeadTask";
import Polo from "../../models/Polo";
import PoloMember from "../../models/PoloMember";
import Queue from "../../models/Queue";
import Student from "../../models/Student";
import Ticket from "../../models/Ticket";
import User from "../../models/User";
import Whatsapp from "../../models/Whatsapp";
import WhatsappQueue from "../../models/WhatsappQueue";
import { logAccess, stateContext, situationOfBillet } from "./Status";
import { effectiveDueDate } from "./StatusRules";

// ESP-024 6a: the "secretaria" of the slips. NOT a role: a permission of the user (Users.billetDesk), turned on only by the administrator (the
// service of the user, S-5), valid only in the polos the person is a member of, and read from the DATABASE on every request (nothing in the
// token: turning it off, leaving the polo or being removed counts on the next call, S-5 revocation).
// The panel "Boleto do aluno" is READ ONLY and has NO PDF, no link, no amount, no id of a slip (the PDF is the administration's and the
// coordination's). It says the state, "vencido em dd/mm" and whether the slip could go out by the official number of the polo.

// the polos the desk of this person answers for; null = no permission (never on, or off now)
export const deskPolosOf = async (userId: number): Promise<number[] | null> => {
  const user = await User.findByPk(userId, { attributes: ["id", "billetDesk"] });
  if (!user || !user.billetDesk) return null;
  const members = await PoloMember.findAll({ where: { userId }, attributes: ["poloId"] });
  const polos = [...new Set(members.map(m => m.poloId))];
  return polos.length ? polos : null;
};

// the guard of the routes of the desk: a permission read now, in a polo the person belongs to; else 403
export const billetDesk = async (req: Request, _res: Response, next: NextFunction): Promise<void> => {
  const polos = await deskPolosOf(Number(req.user.id));
  if (!polos) throw new AppError("ERR_NO_PERMISSION", 403);
  (req as any).deskPolos = polos;
  next();
};

// ---- who turns it on, and the number of the polo (the administrator only; every change is a line of the record)
export const logDesk = async (row: { kind: "user" | "polo"; userId?: number | null; poloId?: number | null; actorId: number; value: string }): Promise<void> => {
  await BilletDeskLog.create({ ...row, at: new Date() } as any);
};

// the official connections (Cloud) of a polo: the ones linked to a queue of the polo
export const officialNumbersOf = async (poloId: number): Promise<Array<{ id: number; name: string; status: string }>> => {
  const queues = await Queue.findAll({ where: { poloId } as any, attributes: ["id"] });
  if (!queues.length) return [];
  const links = await WhatsappQueue.findAll({ where: { queueId: queues.map(q => q.id) } as any, attributes: ["whatsappId"] });
  if (!links.length) return [];
  const list = await Whatsapp.findAll({ where: { id: [...new Set(links.map(l => l.whatsappId))], channel: "whatsapp_cloud" } as any, attributes: ["id", "name", "status"], order: [["id", "ASC"]] });
  return list.map(w => ({ id: w.id, name: w.name, status: w.status }));
};

// the number of the desk of a polo: ONE official connection of the polo, or none (S-1)
export const setPoloDesk = async (poloId: unknown, whatsappId: unknown, actorId: number): Promise<{ poloId: number; whatsappId: number | null }> => {
  const id = Number(poloId);
  const polo = Number.isInteger(id) && id > 0 ? await Polo.findByPk(id) : null;
  if (!polo) throw new AppError("ERR_NO_POLO_FOUND", 404);
  let wid: number | null = null;
  if (whatsappId !== null && whatsappId !== undefined && whatsappId !== "") {
    wid = Number(whatsappId);
    if (!Number.isInteger(wid) || !(await officialNumbersOf(id)).some(w => w.id === wid)) throw new AppError("ERR_BILLET_DESK_NUMBER", 400);
  }
  await polo.update({ billetDeskWhatsappId: wid, billetDeskBy: actorId, billetDeskAt: new Date() } as any);
  await logDesk({ kind: "polo", poloId: id, actorId, value: wid ? `whatsapp:${wid}` : "none" });
  return { poloId: id, whatsappId: wid };
};

// ---- the student of a conversation: the contact whose number is the phone of a student of the CRM (B-18: never a number that is not the student's)
export const studentOfContact = async (contact: Contact): Promise<Student | null> => {
  const variants = brPhoneVariants(String(contact.number || ""));
  const phones = [...new Set([...variants, ...variants.map(v => `+${v}`)])];
  if (!phones.length) return null;
  return Student.findOne({ where: { phone: { [Op.in]: phones } } as any, order: [["id", "ASC"]] });
};

export type DeskReason = "polo_sem_numero_oficial" | "conversa_em_outra_conexao" | "numero_oficial_desconectado";

// what the panel shows (and nothing else): no amount, no PDF, no link, no id of a slip
export const panelOf = async (req: Request, ticketId: number) => {
  const polos: number[] = (req as any).deskPolos || [];
  const ticket = await Ticket.findByPk(ticketId, { attributes: ["id", "contactId", "whatsappId"] });
  const contact = ticket ? await Contact.findByPk(ticket.contactId, { attributes: ["id", "number"] }) : null;
  const student = contact ? await studentOfContact(contact) : null;
  // a conversation that is not a student's, or a student of another polo: the same 404 (nothing to tell them apart)
  if (!ticket || !student || !student.poloId || !polos.includes(Number(student.poloId))) throw new AppError("ERR_NOT_FOUND", 404);

  // the slip of the student: the monthly one of the last cycle (the current one, not a replaced one)
  const billets = await Billet.findAll({ where: { studentId: student.id, kind: "mensal", supersededById: null } as any });
  const cycles = billets.length ? await BilletCycle.findAll({ where: { id: billets.map(b => b.cycleId) } as any, attributes: ["id", "month"] }) : [];
  const monthOf = new Map(cycles.map(c => [c.id, c.month]));
  const current = [...billets].filter(b => b.checkStatus !== "sem_boleto").sort((a, b) => String(monthOf.get(b.cycleId) || "").localeCompare(String(monthOf.get(a.cycleId) || "")) || b.id - a.id)[0] || null;
  let slip: { month: string | null; situation: string; overdueSince: string | null } | null = null;
  if (current) {
    const ctx = await stateContext([current]);
    const situation = situationOfBillet(current, ctx);
    slip = { month: monthOf.get(current.cycleId) || null, situation, overdueSince: situation === "vencido_sem_confirmacao" ? effectiveDueDate(current.pdfDueDate, ctx.holidays(current.poloId)) : null };
  }

  // S-1: the slip goes only by the ONE official connection that the administrator marked for the polo, and only from a conversation that
  // IS in that connection (never another number, a tutor's QR or another official one)
  const polo = await Polo.findByPk(student.poloId, { attributes: ["id", "billetDeskWhatsappId"] });
  let reason: DeskReason | null = null;
  if (!polo || !polo.billetDeskWhatsappId) reason = "polo_sem_numero_oficial";
  else if (Number(ticket.whatsappId) !== Number(polo.billetDeskWhatsappId)) reason = "conversa_em_outra_conexao";
  else {
    const wa = await Whatsapp.findByPk(polo.billetDeskWhatsappId, { attributes: ["id", "channel", "status"] });
    if (!wa || wa.channel !== "whatsapp_cloud" || wa.status !== "CONNECTED") reason = "numero_oficial_desconectado";
  }
  // S-3: who looked, ids only
  await logAccess(req, current ? current.id : null, "desk/panel", "viewed", "oficial");
  return {
    ticketId: ticket.id,
    slip,
    channel: reason ? { mode: "sem_canal", reason } : { mode: "oficial", reason: null },
    // the sending itself is the next PR (6b); here the desk only reads
    canSend: false,
    // without a channel, the desk asks the student's tutor to send it by the tutor's own number
    canAskTutor: !!reason
  };
};

// "Pedir ao tutor": the conversation of a student is not in the official number of the polo, so the desk asks for the slip to be sent by the
// tutor (a task of the CRM, with no data of the student beyond the link to them); with no tutor, the coordination of the polo is told. One a day
// per student.
export const askTutor = async (req: Request, ticketId: number): Promise<{ created: boolean; to: "tutor" | "coordenacao" }> => {
  const panel = await panelOf(req, ticketId);
  if (!panel.canAskTutor) throw new AppError("ERR_BILLET_DESK_HAS_CHANNEL", 409);
  const ticket = await Ticket.findByPk(ticketId, { attributes: ["id", "contactId"] });
  const contact = await Contact.findByPk(ticket!.contactId, { attributes: ["id", "number"] });
  const student = (await studentOfContact(contact!))!;
  const title = "Aluno pediu o boleto: enviar pelo painel";
  const { notify } = await import("../NotificationServices/Notify");
  const dayStart = new Date(Date.now() - 20 * 3600 * 1000);
  if (student.responsibleUserId) {
    const lead = student.leadId ? await Lead.findByPk(student.leadId, { attributes: ["id"] }) : null;
    if (lead) {
      const already = await LeadTask.count({ where: { leadId: lead.id, userId: student.responsibleUserId, title, doneAt: null, createdAt: { [Op.gte]: dayStart } } as any });
      if (already) return { created: false, to: "tutor" };
      await LeadTask.create({ leadId: lead.id, userId: student.responsibleUserId, title, type: "whatsapp", dueAt: new Date(Date.now() + 24 * 3600 * 1000), kind: "manual" } as any);
    }
    await notify([student.responsibleUserId], { kind: "billet_desk", level: "info", title, body: "A secretaria avisou que um aluno seu pediu o boleto. Envie pelo painel Boletos, pelo seu número.", link: "/boletos", dedupeKey: `billet-desk-ask/${student.id}/${new Date().toISOString().slice(0, 10)}` });
    return { created: true, to: "tutor" };
  }
  const coordination = (await PoloMember.findAll({ where: { poloId: student.poloId } as any, attributes: ["userId"] })).map(m => m.userId);
  const coordIds = coordination.length ? (await User.findAll({ where: { id: coordination } as any, attributes: ["id", "profile", "role"] })).filter(u => roleOf(u) === "coordenacao").map(u => u.id) : [];
  await notify(coordIds, { kind: "billet_desk", level: "info", title, body: "A secretaria avisou que um aluno sem tutor pediu o boleto. Veja na área Boletos.", link: "/boletos", dedupeKey: `billet-desk-ask/${student.id}/${new Date().toISOString().slice(0, 10)}` });
  return { created: coordIds.length > 0, to: "coordenacao" };
};
