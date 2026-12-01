import { Op } from "sequelize";

import { getSetting } from "../../helpers/AppSettings";
import { getIO } from "../../libs/socket";
import Ticket from "../../models/Ticket";
import TicketEvent from "../../models/TicketEvent";
import User from "../../models/User";
import Whatsapp from "../../models/Whatsapp";
import { logger } from "../../utils/logger";
import ShowTicketService from "./ShowTicketService";

// The official number (WhatsApp Cloud API) is the door of the polos: the AI and the consultants answer there, inside the system. The tutors do not use
// it: a student sent to the tutoring continues on the tutor's own WhatsApp (their connection by QR Code, or the tutoring number set by the administration),
// the same conversation (its history goes along).

// both are WhatsApp: a conversation can move from the official number to a number by QR Code (the contact is the same phone)
export const sameWhatsapp = (a?: string | null, b?: string | null): boolean => {
  const x = a || "whatsapp";
  const y = b || "whatsapp";
  return x === y || ([x, y].every(c => c === "whatsapp" || c === "whatsapp_cloud"));
};

// the number the tutor answers from: their own connection (a connected one first), else the tutoring number of the administration
export const tutorConnectionFor = async (userId: number): Promise<Whatsapp | null> => {
  const own = await Whatsapp.findAll({ where: { ownerId: userId, channel: "whatsapp" } as any, order: [["id", "ASC"]] });
  const connected = own.find(w => w.status === "CONNECTED");
  if (connected || own[0]) return connected || own[0];
  const shared = Number(await getSetting("tutoria_whatsapp_id", "0")) || 0;
  return shared ? Whatsapp.findByPk(shared) : null;
};

// the conversation is on the official number and goes to the tutoring: where it continues (null = it stays where it is)
export const tutorMoveFor = async (ticket: Pick<Ticket, "whatsappId">, tutorId: number | null | undefined): Promise<{ whatsappId: number; whatsappName: string } | null> => {
  if (!tutorId || !ticket.whatsappId) return null;
  const from = await Whatsapp.findByPk(ticket.whatsappId, { attributes: ["id", "channel"] });
  if (!from || from.channel !== "whatsapp_cloud") return null;
  const to = await tutorConnectionFor(tutorId);
  if (!to || to.id === from.id) return null;
  return { whatsappId: to.id, whatsappName: to.name };
};

// Moves the conversation to the tutor's number, assigned to the tutor. When the student already has an open conversation there, that one is used
// (assigned to the tutor) and the conversation of the official number is closed, each with a note saying where the other one is.
export const moveToTutorNumber = async (ticketId: number, whatsappId: number, tutorId: number, actorId: number | null, queueId?: number | null): Promise<Ticket | null> => {
  const tutor = await User.findByPk(tutorId, { attributes: ["id", "name"] });
  const to = await Whatsapp.findByPk(whatsappId, { attributes: ["id", "name"] });
  if (!tutor || !to) return null;
  const note = `Conversa do número oficial passou para a tutoria no WhatsApp de ${tutor.name} (conexão ${to.name}).`;
  return moveConversation(ticketId, whatsappId, { userId: tutor.id, actorId, queueId, note });
};

// Moves a conversation to another number of WhatsApp (the same phone of the person): with a person (userId) it is theirs and open, the robots
// stay out; without one it waits on the new number (pending) and the automation of the conversation is kept. When the person already has a
// conversation there, that one continues and this one is closed, each with a note saying where the other one is.
export const moveConversation = async (
  ticketId: number,
  whatsappId: number,
  opts: { userId: number | null; actorId: number | null; queueId?: number | null; note: string }
): Promise<Ticket | null> => {
  const { userId, actorId, queueId, note } = opts;
  // with a person the conversation is theirs (no robot answers); without one it waits on the new number as it was
  const owned = userId ? { userId, status: "open", aiActive: false, chatbotNodeId: -1 } : { userId: null, status: "pending", chatbotNodeId: -1 };
  // one move at a time for this conversation (two transfers at once must not leave two conversations on the target number), and
  // the conversation the person already has there, live or closed, is the one that continues (never a second one beside it)
  // the database is loaded only here: the pure helpers of this file are unit tested without a database configuration
  const { default: sequelize } = await import("../../database");
  const result = await sequelize.transaction(async transaction => {
    const ticket = await Ticket.findByPk(ticketId, { transaction, lock: transaction.LOCK.UPDATE });
    if (!ticket) return null;
    const fromStatus = ticket.status;
    const other =
      (await Ticket.findOne({ where: { contactId: ticket.contactId, whatsappId, status: { [Op.in]: ["open", "pending"] }, id: { [Op.ne]: ticket.id } } as any, order: [["updatedAt", "DESC"]], transaction, lock: transaction.LOCK.UPDATE })) ||
      (await Ticket.findOne({ where: { contactId: ticket.contactId, whatsappId, status: "closed", isHistorical: false, id: { [Op.ne]: ticket.id } } as any, order: [["updatedAt", "DESC"]], transaction, lock: transaction.LOCK.UPDATE }));
    if (other) {
      const wasClosed = other.status === "closed";
      // a conversation already with a person there stays with them
      const keep = !userId && other.userId ? { status: "open" } : owned;
      await other.update({ ...keep, ...(queueId ? { queueId } : {}), ...(wasClosed ? { closedAt: null } : {}) } as any, { transaction });
      await TicketEvent.create({ ticketId: other.id, type: "transfer", actorId, toUserId: userId, toQueueId: queueId || other.queueId || null, note: `${note} A conversa anterior (nº ${ticket.id}) está no histórico do contato.` } as any, { transaction });
      await ticket.update({ status: "closed", closedAt: new Date(), aiActive: false, chatbotNodeId: -1 }, { transaction });
      await TicketEvent.create({ ticketId: ticket.id, type: "transfer", actorId, toUserId: userId, note: `${note} Continua na conversa nº ${other.id}.` } as any, { transaction });
      return { kept: other, closedId: ticket.id, fromStatus };
    }
    await ticket.update({ whatsappId, ...owned, ...(queueId ? { queueId } : {}) } as any, { transaction });
    await TicketEvent.create({ ticketId: ticket.id, type: "transfer", actorId, toUserId: userId, toQueueId: queueId || ticket.queueId || null, note } as any, { transaction });
    return { kept: ticket, closedId: null as number | null, fromStatus };
  });
  if (!result) return null;
  const io = getIO();
  const emit = async (id: number, action = "update") => {
    try {
      const t = await ShowTicketService(String(id));
      io.to(t.status).to(String(t.id)).to("notification").emit("ticket", { action, ticket: t });
    } catch (err) {
      logger.warn(`Ticket ${id} update not sent: ${err}`);
    }
  };
  if (result.closedId) io.to(result.fromStatus).emit("ticket", { action: "delete", ticketId: result.closedId });
  else if (result.fromStatus !== "open") io.to(result.fromStatus).emit("ticket", { action: "delete", ticketId: result.kept.id });
  await emit(result.kept.id);
  return result.kept;
};

// The person is told on the number they wrote to that the conversation continues on another one, and then it moves (the tutoring of a student,
// the reply of a campaign). A notice that could not go out never stops the move.
export const noticeAndMove = async (opts: {
  ticket: Ticket;
  contact: import("../../models/Contact").default;
  notice: string;
  toWhatsappId: number;
  userId: number | null;
  queueId?: number | null;
  note: string;
}): Promise<Ticket | null> => {
  const { ticket, contact, notice, toWhatsappId, userId, queueId, note } = opts;
  const from = await Whatsapp.findByPk(ticket.whatsappId);
  if (from) {
    const { default: SendToContact } = await import("../ChannelServices/SendToContact");
    await SendToContact({ contact, whatsapp: from, body: notice, ticketId: ticket.id, keepOpen: userId ? { userId } : null }).catch(err => logger.warn(`Aviso da troca de número (conversa ${ticket.id}): ${err}`));
  }
  return moveConversation(ticket.id, toWhatsappId, { userId, actorId: null, queueId, note });
};
