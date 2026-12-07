import { SEGMENTS_OF, isManagerRole, roleOf } from "../../helpers/Roles";
import Lead from "../../models/Lead";
import LeadTask from "../../models/LeadTask";
import { Op } from "sequelize";
import CheckContactOpenTickets from "../../helpers/CheckContactOpenTickets";
import SetTicketMessagesAsRead from "../../helpers/SetTicketMessagesAsRead";
import { getIO } from "../../libs/socket";
import Ticket from "../../models/Ticket";
import Queue from "../../models/Queue";
import User from "../../models/User";
import TicketEvent from "../../models/TicketEvent";
import AppError from "../../errors/AppError";
import sequelize from "../../database";
import ClaimTicketService from "./ClaimTicketService";
import { logger } from "../../utils/logger";
import dispatchWebhook from "../WebhookServices/DispatchWebhook";
import SendWhatsAppMessage from "../WbotServices/SendWhatsAppMessage";
import ShowWhatsAppService from "../WhatsappService/ShowWhatsAppService";
import ShowTicketService from "./ShowTicketService";
import { fire } from "../../helpers/Fire";
import { syncHandoffTasks } from "../CrmServices/HandoffTasks";

interface TicketData {
  status?: string;
  userId?: number | null;
  queueId?: number | null;
  whatsappId?: number;
  // a manual transfer: false keeps the client with their consultant (only this attendance changes hands)
  moveClient?: boolean;
}

interface Request {
  ticketData: TicketData;
  ticketId: string | number;
  // set when a person (not an automation) is changing the ticket
  actorId?: number;
  note?: string;
  notifyClient?: boolean;
}

const VALID_STATUS = ["open", "pending", "closed"];
// ChatbotNode state meaning "flow already finished for this ticket"
const FLOW_DONE = -1;

interface Response {
  ticket: Ticket;
  oldStatus: string;
  oldUserId: number | undefined;
}

const UpdateTicketService = async ({
  ticketData,
  ticketId,
  actorId,
  note,
  notifyClient
}: Request): Promise<Response> => {
  const { whatsappId } = ticketData;
  let { status, userId, queueId } = ticketData;
  const manual = actorId !== undefined;

  const ticket = await ShowTicketService(ticketId);

  if (status !== undefined && !VALID_STATUS.includes(status)) {
    throw new AppError("ERR_INVALID_TICKET_STATUS", 400);
  }

  const previousQueueId = ticket.queueId;
  const previousUserId = ticket.userId;

  // "Aceitar" / "Assumir": the person puts themselves as the attendant. That is a claim, decided in one locked write (a conversation
  // that already has another attendant is refused, never taken: only a manager's explicit takeover moves it, see TicketController.take)
  if (manual && userId === actorId && status !== "closed" && status !== "pending" && queueId === undefined && !ticketData.whatsappId) {
    const claimed = await ClaimTicketService({ ticketId: ticket.id, userId: actorId as number, reason: "accept", allowReopen: true });
    if (claimed.changed) await SetTicketMessagesAsRead(claimed.ticket);
    return { ticket: claimed.ticket, oldStatus: ticket.status, oldUserId: ticket.user?.id };
  }

  const targetQueue = queueId ? await Queue.findByPk(queueId) : null;
  if (queueId && !targetQueue) throw new AppError("ERR_NO_QUEUE_FOUND", 404);

  const targetUser = userId
    ? await User.findByPk(userId, { include: ["queues"] })
    : null;
  if (userId && !targetUser) throw new AppError("ERR_NO_USER_FOUND", 404);
  // a conversation goes only to someone of its side (consultants: sales; tutors: tutoring); the management attends both
  if (targetUser && !ticket.isGroup && !isManagerRole(roleOf(targetUser)) && !(SEGMENTS_OF[roleOf(targetUser)] || []).includes(ticket.segment || "sales")) {
    throw new AppError("ERR_USER_WRONG_SIDE", 422);
  }

  const queueChanged = queueId !== undefined && queueId !== previousQueueId;
  const userChanged = userId !== undefined && userId !== previousUserId;

  // Manual transfers keep the ticket consistent: the agent must belong to the
  // destination sector, and sending to a sector alone releases the ticket.
  if (manual && status !== "closed") {
    if (targetUser && targetUser.profile !== "admin") {
      const destination = queueId || ticket.queueId;
      if (
        destination &&
        !(targetUser.queues || []).some(q => q.id === destination)
      ) {
        throw new AppError("ERR_USER_NOT_IN_QUEUE", 422);
      }
    }
    if (queueChanged && userId === undefined) userId = null;
    if (status === undefined && (queueChanged || userChanged)) {
      status = userId ? "open" : "pending";
    }
  }

  const isTransfer = manual && status !== "closed" && (queueChanged || userChanged);

  if (whatsappId && ticket.whatsappId !== whatsappId) {
    const target = await ShowWhatsAppService(whatsappId);
    if ((target.channel || "whatsapp") !== (ticket.whatsapp?.channel || "whatsapp")) {
      throw new AppError("ERR_CHANNEL_MISMATCH", 422);
    }
    await CheckContactOpenTickets(ticket.contactId, whatsappId);
    // the person already has a conversation on that number (even a closed one): it is the one to use, never a second one there
    const { liveTicketOf } = await import("./LiveTicket");
    const there = ticket.isHistorical ? null : await liveTicketOf(ticket.contactId, whatsappId);
    if (there && there.id !== ticket.id) throw new AppError("ERR_TICKET_EXISTS_ON_NUMBER", 409);
  }

  const oldStatus = ticket.status;
  const oldUserId = ticket.user?.id;

  if (oldStatus === "closed") {
    await CheckContactOpenTickets(ticket.contact.id, ticket.whatsappId);
  }

  // the change was decided on what was read above: it only applies if the attendant is still the same one
  await sequelize.transaction(async transaction => {
    const locked = await Ticket.findByPk(ticket.id, { attributes: ["id", "userId"], transaction, lock: transaction.LOCK.UPDATE });
    if ((locked?.userId || null) !== (previousUserId || null)) {
      throw new AppError("ERR_TICKET_ALREADY_ASSIGNED", 409, { ticketId: ticket.id, userId: locked?.userId || null });
    }
    await ticket.update({ status, queueId, userId }, { transaction });
  });

  if (userId && userChanged && (ticket.segment || "sales") === "sales") {
    const lead = await Lead.findOne({ where: { contactId: ticket.contactId } });
    // a manual transfer also passes the client to the new consultant, unless the person said it is only this attendance (moveClient: false)
    const passClient = manual ? ticketData.moveClient !== false : !lead?.ownerId;
    if (lead && !lead.wonAt && !lead.lostAt && lead.ownerId !== userId && passClient) {
      await lead.update({ ownerId: userId });
      await LeadTask.update({ userId }, { where: { leadId: lead.id, doneAt: null as any, automationKey: { [Op.ne]: null } } });
    }
  }

  // the triggers hear about what changed (never waits, never fails this update)
  if (status && status !== oldStatus) fire(status === "closed" ? "ticket.closed" : status === "open" ? "ticket.opened" : "ticket.pending", { ticketId: ticket.id, contactId: ticket.contactId });
  if (userChanged) syncHandoffTasks(ticket.contactId).catch(() => undefined);
  if (userChanged && userId) fire("ticket.assigned", { ticketId: ticket.id, contactId: ticket.contactId, userId });
  // A2: "Conversa mudou de fila" (a flow that moved it never starts the same trigger again: Events.ts, chain)
  if (queueChanged && queueId) fire("ticket.queue_changed", { ticketId: ticket.id, contactId: ticket.contactId, queueId });

  if (status === "closed" && oldStatus !== "closed") {
    await ticket.update({ closedAt: new Date() });
  } else if (status && status !== "closed" && oldStatus === "closed") {
    await ticket.update({ closedAt: null, chatbotNodeId: null, aiActive: true });
  }

  // reopening a conversation from the copied history makes it a real one, counted from this moment
  // (only when the person has no current conversation on this number: then the history is reopened as it is, never a second one)
  if (status && status !== "closed" && ticket.isHistorical && !(await (await import("./LiveTicket")).liveTicketOf(ticket.contactId, ticket.whatsappId))) {
    await ticket.update({ isHistorical: false, firstResponseAt: null });
    await Ticket.update({ createdAt: new Date() } as any, { where: { id: ticket.id }, silent: true } as any);
  }

  if (whatsappId) {
    await ticket.update({
      whatsappId
    });
  }

  if (isTransfer) {
    // the conversation now belongs to a person/sector: bots must stay quiet
    await ticket.update({ aiActive: false, chatbotNodeId: FLOW_DONE });
    await TicketEvent.create({
      ticketId: ticket.id,
      type: "transfer",
      actorId,
      fromQueueId: previousQueueId || null,
      toQueueId: queueId !== undefined ? queueId : previousQueueId || null,
      fromUserId: previousUserId || null,
      toUserId: userId !== undefined ? userId : previousUserId || null,
      note: note ? String(note).slice(0, 1000) : null
    });
  }

  await ticket.reload();

  // whoever ends up as the attendant of the conversation has read it; a transfer to somebody else leaves it unread for them
  if (manual && ticket.userId === actorId) await SetTicketMessagesAsRead(ticket);

  const io = getIO();

  if (ticket.status !== oldStatus || ticket.user?.id !== oldUserId) {
    io.to(oldStatus).emit("ticket", {
      action: "delete",
      ticketId: ticket.id
    });
  }

  io.to(ticket.status)
    .to("notification")
    .to(ticketId.toString())
    .emit("ticket", {
      action: "update",
      ticket
    });

  await dispatchWebhook(
    ticket.status === "closed" && oldStatus !== "closed"
      ? "ticket.closed"
      : "ticket.updated",
    {
      ticketId: ticket.id,
      status: ticket.status,
      oldStatus,
      userId: ticket.userId,
      queueId: ticket.queueId,
      contactId: ticket.contactId
    }
  );

  if (isTransfer) {
    if (notifyClient) {
      const where = targetUser
        ? `o atendente *${targetUser.name}*`
        : targetQueue
        ? `o setor *${targetQueue.name}*`
        : null;
      if (where) {
        try {
          await SendWhatsAppMessage({
            body: `Seu atendimento foi encaminhado para ${where}. Em instantes você será atendido.`,
            ticket
          });
        } catch (err) {
          logger.warn(`Transfer notice not delivered: ${err}`);
        }
      }
    }

    // a sector with auto-assignment picks the next agent right away
    if (ticket.queueId && !ticket.userId) {
      const { default: AutoAssignTicket } = await import(
        "../AutomationServices/AutoAssignTicket"
      );
      await AutoAssignTicket(await ShowTicketService(ticket.id));
      await ticket.reload();
    }
  }

  return { ticket, oldStatus, oldUserId };
};

export default UpdateTicketService;
