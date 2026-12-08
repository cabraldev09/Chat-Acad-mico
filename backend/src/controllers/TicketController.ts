import { sendCloseSurvey } from "../services/CrmServices/Nps";
import { hasContactAccessOrFree } from "../middleware/canAccessContact";
import { maskQueueTicket, queueContactIds } from "../helpers/LeadQueue";
import { ticketPoloSql, ticketPolosOf } from "../helpers/TicketPoloScope";
import { chatIdOf } from "../helpers/ChatId";
import { Request, Response } from "express";
import { getIO } from "../libs/socket";

import CreateTicketService from "../services/TicketServices/CreateTicketService";
import DeleteTicketService from "../services/TicketServices/DeleteTicketService";
import ListTicketsService from "../services/TicketServices/ListTicketsService";
import { CHANNEL_SQL, QUICK_SQL, parseListFilters } from "../helpers/TicketListFilters";
import ShowTicketService from "../services/TicketServices/ShowTicketService";
import { pickUserForQueue } from "../services/AutomationServices/AutoAssignTicket";
import { moveToTutorNumber, tutorMoveFor } from "../services/TicketServices/TutorNumber";
import UpdateTicketService from "../services/TicketServices/UpdateTicketService";
import ClaimTicketService from "../services/TicketServices/ClaimTicketService";
import SendWhatsAppMessage from "../services/WbotServices/SendWhatsAppMessage";
import ShowWhatsAppService from "../services/WhatsappService/ShowWhatsAppService";
import formatBody from "../helpers/Mustache";
import Ticket from "../models/Ticket";
import Whatsapp from "../models/Whatsapp";
import TicketEvent from "../models/TicketEvent";
import { handoffToTeam, lastHandoffIn } from "../services/TicketServices/TeamHandoff";
import { windowOf } from "../services/TicketServices/OpeningTemplate";
import { connectionOfTeam, sideOfSegment } from "../services/ChannelServices/ConnectionTeam";
import User from "../models/User";
import Queue from "../models/Queue";
import TicketPin from "../models/TicketPin";
import UserQueue from "../models/UserQueue";
import AppError from "../errors/AppError";
import ChatFlowRun from "../models/ChatFlowRun";
import Message from "../models/Message";
import RunInboundAutomation from "../services/AutomationServices/RunInboundAutomation";
import { agentToQualify, findAgentForTicket } from "../services/AiServices/RunAiAgent";
import { reopenQualification } from "../services/CommercialServices/Slots";
import Lead from "../models/Lead";
import { loadState } from "../services/CommercialServices/Slots";
import { ENTRY_LABEL, INTEREST_LABEL, suggestedStepOf } from "../services/CommercialServices/Rules";
import { HandoffWhy, WHY_TEXT } from "../services/CommercialServices/Router";
import { isManagerRole, roleOf } from "../helpers/Roles";
import { getAdapter } from "../channels";
import { whatsappProvider } from "../providers/WhatsApp";
import Contact from "../models/Contact";
import { Op, literal } from "sequelize";

type IndexQuery = {
  searchParam: string;
  pageNumber: string;
  status: string;
  date: string;
  showAll: string;
  withUnreadMessages: string;
  groups: string;
  queueIds: string;
  tagId: string;
  archived: string;
  historical: string;
  countOnly: string;
  allQueues: string;
  communities: string;
  attendantId: string;
  connectionId: string;
  fila: string;
};

interface TicketData {
  contactId: number;
  status: string;
  queueId: number;
  userId: number;
  note?: string;
  notifyClient?: boolean;
  // false: the transfer is only this attendance, the client stays with their consultant
  moveClient?: boolean;
}

export const index = async (req: Request, res: Response): Promise<Response> => {
  const {
    pageNumber,
    status,
    date,
    searchParam,
    showAll,
    queueIds: queueIdsStringified,
    withUnreadMessages,
    groups,
    tagId,
    archived,
    historical,
    countOnly,
    allQueues,
    communities,
    attendantId,
    connectionId,
    fila
  } = req.query as IndexQuery;

  const userId = req.user.id;

  let queueIds: number[] = [];

  if (queueIdsStringified) {
    try {
      const parsed = JSON.parse(queueIdsStringified);
      queueIds = Array.isArray(parsed) ? parsed.map(Number).filter(Number.isFinite) : [];
    } catch (_) {
      queueIds = [];
    }
  }

  // the browser tells which sectors to list: never beyond the ones the person belongs to
  if (!isManagerRole(roleOf(req.user))) {
    const mine = (await UserQueue.findAll({ where: { userId: Number(userId) } })).map(q => q.queueId);
    queueIds = queueIds.filter(id => mine.includes(Number(id)));
  }

  const { tickets, count, hasMore } = await ListTicketsService({
    searchParam,
    pageNumber,
    status,
    date,
    showAll,
    userId,
    queueIds,
    withUnreadMessages,
    groups,
    tagId,
    archived,
    historical,
    countOnly: countOnly === "true",
    role: roleOf(req.user),
    allQueues,
    communities,
    attendantId,
    connectionId,
    fila,
    filters: parseListFilters(req.query)
  });

  // the conversations of the common queue show only masked text (helpers/LeadQueue)
  if (roleOf(req.user) === "consultor") {
    const queued = await queueContactIds(tickets.filter(t => !t.userId && !t.isGroup).map(t => t.contactId));
    if (queued.size) return res.status(200).json({ tickets: tickets.map(t => (!t.userId && !t.isGroup && queued.has(t.contactId) ? maskQueueTicket(t) : t)), count, hasMore });
  }
  return res.status(200).json({ tickets, count, hasMore });
};

// The chips of the conversations screen in one request: Atendendo, Aguardando and the unread counts (private and groups). The screen
// used to send four requests after every new message; here they run together, and a burst of messages is answered from memory.
export const counts = async (req: Request, res: Response): Promise<Response> => {
  const q = req.query as IndexQuery & { tagId?: string };
  const userId = req.user.id;
  let queueIds: number[] = [];
  try { const parsed = JSON.parse(String(q.queueIds || "[]")); queueIds = Array.isArray(parsed) ? parsed.map(Number).filter(Number.isFinite) : []; } catch (_) { queueIds = []; }
  if (!isManagerRole(roleOf(req.user))) {
    const mine = (await UserQueue.findAll({ where: { userId: Number(userId) } })).map(x => x.queueId);
    queueIds = queueIds.filter(id => mine.includes(Number(id)));
  }
  const role = roleOf(req.user);
  // the chips follow the filters of the inbox too, so each count matches its list
  // (the shortcut chosen is left out here: it narrows only the list of "Todas", and the other chips keep their own numbers)
  const { quick, ...filters } = parseListFilters(q);
  // C2: the numbers of the shortcuts and of each channel, only when the new inbox asks for them, for the view it is showing
  const view = ["everything", "open", "pending"].includes(String((q as any).atalhos)) ? String((q as any).atalhos) : "";
  const base = { userId, queueIds, role, countOnly: true, allQueues: q.allQueues, attendantId: q.attendantId, connectionId: q.connectionId, filters };
  const key = `ticket-counts:${userId}:${queueIds.join(",")}:${q.allQueues || ""}:${q.attendantId || ""}:${q.connectionId || ""}:${q.tagId || ""}:${q.showAll || ""}:${JSON.stringify(filters)}:${view}`;
  const { remember } = await import("../helpers/TtlCache");
  const result = await remember(key, Number(process.env.TICKET_COUNTS_MS ?? 1500), async () => {
    const [open, pending, unreadPrivate, unreadGroups, queue] = await Promise.all([
      ListTicketsService({ ...base, groups: "exclude", tagId: q.tagId, status: "open", showAll: q.showAll === "true" ? "true" : undefined }),
      ListTicketsService({ ...base, groups: "exclude", tagId: q.tagId, status: "pending" }),
      ListTicketsService({ ...base, groups: "exclude", withUnreadMessages: "true", showAll: "true" }),
      ListTicketsService({ ...base, groups: "only", withUnreadMessages: "true", showAll: "true" }),
      // the common queue (zero while it is off or for the profiles that do not take from it)
      ListTicketsService({ ...base, groups: "exclude", fila: "true", status: "pending" })
    ]);
    const chips = { open: open.count, pending: pending.count, unread: unreadPrivate.count, groupUnread: unreadGroups.count, queue: queue.count };
    if (!view) return chips;
    // the same parameters as the list each number stands for: the number and the list always agree
    const all = { historical: "all", showAll: "true", tagId: q.tagId };
    const shown = view === "open" ? { status: "open", groups: "exclude", tagId: q.tagId, showAll: q.showAll === "true" ? "true" : undefined }
      : view === "pending" ? { status: "pending", groups: "exclude", tagId: q.tagId } : all;
    const { channel, ...anyChannel } = filters;
    const [shortcuts, channels] = await Promise.all([
      ListTicketsService({ ...base, ...all, aggregate: QUICK_SQL }),
      ListTicketsService({ ...base, ...shown, filters: anyChannel, aggregate: CHANNEL_SQL })
    ]);
    return { ...chips, shortcuts: shortcuts.totals, channels: channels.totals };
  });
  return res.json(result);
};

// The first approach of the tutor: the text, ready to be edited and sent by the tutor, and what the enrollment says about the person
// (course, polo, RGM, consultant, the consultant's note). Shown only while nobody has answered yet. A contact the system has no enrollment
// of gets a neutral text (who the tutor is and the RGM), never the greeting of a new student.
export const welcome = async (req: Request, res: Response): Promise<Response> => {
  const ticket = await Ticket.findByPk(req.params.ticketId);
  if (!ticket) throw new AppError("ERR_NO_TICKET_FOUND", 404);
  const show = ticket.segment === "onboarding" && ticket.status !== "closed" && !ticket.firstResponseAt && !ticket.isGroup;
  if (!show) return res.json({ show: false, text: "", enrolled: false, facts: null });
  const { renderWelcome } = await import("../helpers/OnboardingWelcome");
  const { text, facts } = await renderWelcome(ticket, Number(req.user.id));
  return res.json({ show: true, text, enrolled: facts.enrolled, facts });
};

export const store = async (req: Request, res: Response): Promise<Response> => {
  const { contactId, status }: TicketData = req.body;
  // the conversation is opened for the person who asks, never for somebody else (managers may assign it); and only on a contact the person may reach
  const askedUser = Number((req.body as any).userId);
  const userId = isManagerRole(roleOf(req.user)) && Number.isInteger(askedUser) && askedUser > 0 ? askedUser : Number(req.user.id);
  if (!Number.isInteger(Number(contactId)) || Number(contactId) <= 0) throw new AppError("ERR_NO_CONTACT_FOUND", 404);
  if (!(await hasContactAccessOrFree(req, Number(contactId)))) throw new AppError("ERR_NO_PERMISSION", 403);

  // the number to open it in: the one asked (the number a contact card arrived in), else chosen like every other send (the number the
  // person talked to, my own, the default, the only one), never stopping at "no default WhatsApp"
  const { pickConnection, usableConnection } = await import("../helpers/ChatTarget");
  const contact = await Contact.findByPk(Number(contactId), { attributes: ["id", "name", "channel", "isGroup"] });
  if (!contact) throw new AppError("ERR_NO_CONTACT_FOUND", 404);
  const asked = Number((req.body as any).whatsappId);
  const target = Number.isInteger(asked) && asked > 0
    ? await usableConnection(asked, Number(req.user.id), isManagerRole(roleOf(req.user)))
    : await pickConnection(contact, Number(req.user.id), false);
  const ticket = await CreateTicketService({ contactId, status, userId, whatsappId: target.id });
  // a contact opened by hand on a QR Code number: its conversation on the phone comes with it (silently), instead of an empty one
  const { copyChatFromPhone } = await import("../services/WbotServices/ChatHistoryFromPhone");
  await copyChatFromPhone(ticket.id, "first", 8000).catch(() => 0);

  const io = getIO();
  io.to(ticket.status).emit("ticket", {
    action: "update",
    ticket
  });

  return res.status(200).json(ticket);
};

export const show = async (req: Request, res: Response): Promise<Response> => {
  const { ticketId } = req.params;

  const ticket = await ShowTicketService(ticketId);
  const pinned = (await TicketPin.count({ where: { ticketId, userId: Number(req.user.id) } })) > 0;

  if ((req as any).queueView) return res.status(200).json({ ...maskQueueTicket(ticket), pinned });
  return res.status(200).json({ ...ticket.toJSON(), pinned });
};

// Pin: personal (each person pins what matters to them)
export const pin = async (req: Request, res: Response): Promise<Response> => {
  const { ticketId } = req.params;
  const userId = Number(req.user.id);
  const wanted = req.body?.pinned !== false;
  if (!(await Ticket.findByPk(ticketId, { attributes: ["id"] }))) throw new AppError("ERR_NO_TICKET_FOUND", 404);
  const count = await TicketPin.count({ where: { userId } });
  if (wanted) {
    if (count >= 5 && !(await TicketPin.findOne({ where: { userId, ticketId } }))) {
      throw new AppError("ERR_PIN_LIMIT", 400);
    }
    await TicketPin.findOrCreate({ where: { userId, ticketId }, defaults: { userId, ticketId } as any });
  } else {
    await TicketPin.destroy({ where: { userId, ticketId } });
  }
  return res.json({ pinned: wanted });
};

// Archive: leaves the inbox for everyone; a new message from the contact brings it back
export const archive = async (req: Request, res: Response): Promise<Response> => {
  const ticket = await ShowTicketService(req.params.ticketId);
  const archived = req.body?.archived !== false;
  await ticket.update({ archivedAt: archived ? new Date() : null });
  getIO()
    .to(ticket.status)
    .to(String(ticket.id))
    .to("notification")
    .emit("ticket", { action: "update", ticket });
  return res.json({ archived });
};

// The person hands the conversation to the AI agent (it answers the last message at once and goes on from there), or takes it back from it.
// body: { active: boolean }. The conversation goes to Aguardando without an attendant; whoever accepts it later takes it from the agent.
export const ai = async (req: Request, res: Response): Promise<Response> => {
  const ticketId = Number(req.params.ticketId);
  const active = req.body?.active !== false;
  let ticket = await ShowTicketService(String(ticketId));
  if (ticket.isGroup) throw new AppError("ERR_AI_AGENT_NOT_AVAILABLE", 400);
  // the tutoring talks to enrolled students: no AI qualifies or sells there (the AI of the tutoring only audits what was left pending)
  if (active && sideOfSegment(ticket.segment) === "tutoria") throw new AppError("ERR_AI_NOT_ON_TUTORING", 400);
  const actor = await User.findByPk(Number(req.user.id), { attributes: ["name"] });
  const emit = async (): Promise<void> => {
    const fresh = await ShowTicketService(String(ticketId));
    getIO().to(fresh.status).to(String(fresh.id)).to("notification").emit("ticket", { action: "update", ticket: fresh });
  };
  // whatever flow was waiting for an answer is over: the agent starts from the conversation as it is
  await ChatFlowRun.update({ status: "done" }, { where: { ticketId, status: { [Op.in]: ["waiting", "delayed"] } } as any });
  if (!active) {
    // taking it back: the conversation stays (or comes back) with the person who handed it, or with whoever takes it now
    const back = ticket.aiReturnUserId || Number(req.user.id);
    await ticket.update({ aiActive: false, aiReturnUserId: null as any });
    if (!ticket.userId) await UpdateTicketService({ ticketData: { status: "open", userId: back }, ticketId });
    await TicketEvent.create({ ticketId, type: "handoff", actorId: Number(req.user.id), note: `${actor?.name || "Alguém"} tirou a conversa do agente de IA.` } as any).catch(() => undefined);
    await emit();
    return res.json({ aiActive: false });
  }
  if (!(await agentToQualify(ticket))) throw new AppError("ERR_AI_AGENT_NOT_AVAILABLE", 400);
  // the consultant who hands it keeps it: when the AI finishes qualifying, the conversation comes back to them
  const handedBy = ticket.userId || Number(req.user.id);
  // a personal number sends every conversation back to its owner at the next message: the agent could not keep it
  const line = await Whatsapp.findByPk(ticket.whatsappId, { attributes: ["id", "ownerId", "aiFirst"] });
  if (line?.ownerId && !line.aiFirst) throw new AppError("ERR_AI_PERSONAL_NUMBER", 400);
  if (ticket.status !== "pending" || ticket.userId) await UpdateTicketService({ ticketData: { status: "pending", userId: null }, ticketId });
  ticket = await ShowTicketService(String(ticketId));
  await ticket.update({ aiActive: true, chatbotNodeId: null, handoffAt: null as any, aiReturnUserId: handedBy as any });
  // the AI goes on from where the lead is, instead of handing it straight back because it was already qualified once
  await reopenQualification(ticket).catch(() => undefined);
  await TicketEvent.create({ ticketId, type: "handoff", actorId: Number(req.user.id), note: `${actor?.name || "Alguém"} passou a conversa para o agente de IA.` } as any).catch(() => undefined);
  await emit();
  // the agent answers the last thing the person said, as if it had just arrived (never makes this request wait) — but only when nobody answered it
  // yet: a second click (or a person who already replied) must not make the agent greet and ask everything again
  const last = await Message.findOne({ where: { ticketId, isDeleted: false } as any, order: [["createdAt", "DESC"]], attributes: ["body", "fromMe"] });
  const unanswered = !!last && !last.fromMe;
  if (unanswered) void RunInboundAutomation({ ticketId, body: String(last?.body || "") });
  return res.json({ aiActive: true, answeredNow: unanswered });
};

// "Mark as unread": the conversation shows the unread badge again until someone opens it
export const markUnread = async (req: Request, res: Response): Promise<Response> => {
  const ticket = await ShowTicketService(req.params.ticketId);
  await ticket.update({ unreadMessages: Math.max(1, ticket.unreadMessages || 0) });
  getIO()
    .to(ticket.status)
    .to(String(ticket.id))
    .to("notification")
    .emit("ticket", { action: "update", ticket });
  return res.json({ unreadMessages: ticket.unreadMessages });
};

// What the consultant reads when a conversation of the agent reaches them: five lines (what the lead wants, the kind of entry and how warm, the
// objections, the main doubt, the next step) and why it was handed over, from the state the agent kept. Nothing when the agent never talked.
export const aiSummary = async (req: Request, res: Response): Promise<Response> => {
  const ticket = await Ticket.findByPk(req.params.ticketId, { attributes: ["id", "contactId", "handoffReason", "aiActive"] });
  if (!ticket) throw new AppError("ERR_NO_TICKET_FOUND", 404);
  const lead = ticket.contactId ? await Lead.findOne({ where: { contactId: ticket.contactId }, attributes: ["id", "name"] }) : null;
  if (!lead) return res.json({ lines: [] });
  const state = await loadState(lead.id);
  const x = state.slots;
  if (!state.agentId && !x.lastOutboundAt) return res.json({ lines: [] });
  const want = [x.interestKind ? INTEREST_LABEL[x.interestKind] || x.interestKind : null, x.courseName, x.poloName || x.city].filter(Boolean).join(" · ");
  const objections = [x.mainObjection, ...String(x.objectionsSeen || "").split(",").filter(Boolean)].filter(Boolean);
  const lines = [
    `Quer: ${want || "ainda não disse"}`,
    `Ingresso: ${ENTRY_LABEL[x.entryType || "unknown"]} · Temperatura: ${({ cold: "fria", warm: "morna", hot: "quente" } as any)[state.temperature] || state.temperature} (${state.commercialScore})`,
    `Objeções: ${objections.length ? [...new Set(objections)].join(", ") : "nenhuma"}`,
    `Dúvida principal: ${x.mainQuestion || x.unknownQuestion || "nenhuma registrada"}`,
    `Próximo passo: ${suggestedStepOf(state)}`
  ];
  return res.json({ lines, why: ticket.handoffReason ? WHY_TEXT[ticket.handoffReason as HandoffWhy] || ticket.handoffReason : null });
};

// "Marcar todas como lidas" in the Não lidas view: the conversations this person sees there (a manager: the ones of the attendant or the connection
// chosen in the filters; anyone else: their own) stop counting as unread. Nothing is sent to the contact (it is not the attendant reading).
export const readAll = async (req: Request, res: Response): Promise<Response> => {
  const manager = isManagerRole(roleOf(req.user));
  const where: any = { unreadMessages: { [Op.gt]: 0 } };
  if (!manager) where.userId = Number(req.user.id);
  else {
    // the coordination marks as read only the conversations it sees (its polos)
    const polos = await ticketPolosOf(roleOf(req.user), Number(req.user.id));
    if (polos) where[Op.and as any] = [{ [Op.or]: [{ userId: Number(req.user.id) }, literal(ticketPoloSql(polos, false))] }];
    if (Number(req.body?.attendantId)) where.userId = Number(req.body.attendantId);
    if (Number(req.body?.connectionId)) where.whatsappId = Number(req.body.connectionId);
  }
  if (req.body?.groups === "only") where.isGroup = true;
  else if (req.body?.groups === "exclude") where.isGroup = false;
  const tickets = await Ticket.findAll({ where, attributes: ["id", "status"], limit: 5000 });
  const ids = tickets.map(t => t.id);
  if (ids.length) {
    await Message.update({ read: true }, { where: { ticketId: { [Op.in]: ids }, read: false } as any });
    await Ticket.update({ unreadMessages: 0 } as any, { where: { id: { [Op.in]: ids } }, silent: true } as any);
    const io = getIO();
    tickets.forEach(t => io.to(t.status).to("notification").emit("ticket", { action: "updateUnread", ticketId: t.id }));
  }
  return res.json({ count: ids.length });
};

// The agent started typing: tell the contact where the channel allows it
const typingSent = new Map<number, number>();
export const typing = async (req: Request, res: Response): Promise<Response> => {
  const ticket = await ShowTicketService(req.params.ticketId);
  // "recording": the agent is recording an audio (WhatsApp by QR Code shows "gravando áudio…"; the official API has only "digitando…")
  const recording = req.body?.kind === "recording";
  const last = typingSent.get(ticket.id) || 0;
  if (ticket.isGroup || ticket.status === "closed" || (!recording && Date.now() - last < 3500)) return res.json({ sent: false });
  typingSent.set(ticket.id, Date.now());
  if (typingSent.size > 5000) typingSent.clear();

  const channel = ticket.whatsapp?.channel || "whatsapp";
  try {
    if (channel === "whatsapp") {
      const chatId = chatIdOf(ticket.contact, false);
      if (recording && whatsappProvider.sendRecording) await whatsappProvider.sendRecording(ticket.whatsappId, chatId);
      else await whatsappProvider.sendTyping?.(ticket.whatsappId, chatId);
    } else {
      const whatsapp = await ShowWhatsAppService(ticket.whatsappId);
      await getAdapter(channel).sendTyping?.(whatsapp, ticket.contact as any);
    }
  } catch (err) {
    // an indicator is never worth an error on the agent's screen
    return res.json({ sent: false });
  }
  return res.json({ sent: true });
};

export const update = async (
  req: Request,
  res: Response
): Promise<Response> => {
  const { ticketId } = req.params;
  const ticketData: TicketData = req.body;

  const { note, notifyClient, ...changes } = ticketData;

  // a conversation of the consultants sent to a tutoring queue: with a tutoring number, the tutoring is called there (the tutor never
  // takes this conversation, the two sides do not read each other); the conversation stays as it is
  if (changes.queueId) {
    const target = await Queue.findByPk(changes.queueId, { attributes: ["id", "role"] });
    const current = await Ticket.findByPk(ticketId, { attributes: ["id", "segment", "whatsappId", "status"] });
    if (target?.role === "tutoria" && current && current.status !== "closed" && sideOfSegment(current.segment) !== "tutoria") {
      const number = await connectionOfTeam("tutoria");
      if (number && number.id !== current.whatsappId) {
        // the attendant chosen in the transfer (a tutor of that queue) gets the student; and the client is told when asked
        const done = await handoffToTeam(current.id, "tutoria", Number(req.user.id), note || "", { userId: changes.userId ? Number(changes.userId) : null, queueId: Number(changes.queueId), notifyClient: Boolean(notifyClient) });
        return res.status(200).json({ ...(await ShowTicketService(String(current.id))).toJSON(), teamHandoff: done });
      }
    }
  }

  let { ticket, oldStatus } = await UpdateTicketService({
    ticketData: changes,
    ticketId,
    actorId: Number(req.user.id),
    note,
    notifyClient: Boolean(notifyClient)
  });

  // a conversation of the official number transferred to the tutoring continues on the tutor's own WhatsApp (the tutors do not use the official number)
  if (changes.queueId && ticket.status !== "closed") {
    const queue = await Queue.findByPk(changes.queueId, { include: [{ model: User, as: "users", attributes: ["id", "name"] }] });
    if (queue && queue.role === "tutoria") {
      const tutorId = ticket.userId || (await pickUserForQueue(queue, true))?.id || null;
      const move = tutorId ? await tutorMoveFor(ticket, tutorId) : null;
      if (move && tutorId) {
        const moved = await moveToTutorNumber(ticket.id, move.whatsappId, tutorId, Number(req.user.id), queue.id);
        if (moved) ticket = await ShowTicketService(String(moved.id));
      }
    }
  }

  if (ticket.status === "closed") {
    const whatsapp = await ShowWhatsAppService(ticket.whatsappId);

    const { farewellMessage } = whatsapp;

    if (farewellMessage) {
      await SendWhatsAppMessage({
        body: formatBody(farewellMessage, ticket.contact),
        ticket,
        automated: true
      });
    }
    // K10: the satisfaction survey of this number, when it is on (after the farewell, so it is the last thing the contact reads)
    if (oldStatus !== "closed" && whatsapp.npsOnClose) {
      const npsSent = await sendCloseSurvey(ticket.id);
      return res.status(200).json({ ...ticket.toJSON(), npsSent });
    }
  }

  return res.status(200).json(ticket);
};

// What a transfer will do before it is done: call the tutoring on its own number (the conversation stays), or move this conversation of
// the official number to the tutor's WhatsApp by QR Code (the student starts receiving messages from a new number), or nothing special
export const transferPreview = async (req: Request, res: Response): Promise<Response> => {
  const ticket = await Ticket.findByPk(req.params.ticketId, { attributes: ["id", "segment", "whatsappId", "status", "userId"] });
  if (!ticket) throw new AppError("ERR_NO_TICKET_FOUND", 404);
  const queueId = Number(req.query.queueId) || 0;
  const userId = Number(req.query.userId) || 0;
  const queue = queueId ? await Queue.findByPk(queueId, { include: [{ model: User, as: "users", attributes: ["id", "name"] }] }) : null;
  if (!queue || queue.role !== "tutoria" || ticket.status === "closed") return res.json({ kind: "none" });
  if (sideOfSegment(ticket.segment) !== "tutoria") {
    const number = await connectionOfTeam("tutoria");
    if (number && number.id !== ticket.whatsappId) return res.json({ kind: "handoff", connectionName: number.name });
  }
  // the same choice the transfer makes: the person chosen, else who the queue would give it to (only looked at; a transfer to a queue
  // without a person releases the conversation first)
  const tutorId = userId || (await pickUserForQueue(queue, true, true))?.id || null;
  const move = tutorId ? await tutorMoveFor(ticket, tutorId) : null;
  if (!move) return res.json({ kind: "none" });
  return res.json({ kind: "move", connectionName: move.whatsappName });
};

export const remove = async (
  req: Request,
  res: Response
): Promise<Response> => {
  const { ticketId } = req.params;

  const ticket = await DeleteTicketService(ticketId);

  const io = getIO();
  io.to(ticket.status).to(ticketId).to("notification").emit("ticket", {
    action: "delete",
    ticketId: +ticketId
  });

  return res.status(200).json({ message: "ticket deleted" });
};

export const events = async (req: Request, res: Response): Promise<Response> => {
  const { ticketId } = req.params;

  const rows = await TicketEvent.findAll({
    where: { ticketId },
    order: [["createdAt", "DESC"]],
    limit: 100,
    include: [
      { model: User, as: "actor", attributes: ["id", "name"] },
      { model: Queue, as: "fromQueue", attributes: ["id", "name", "color"] },
      { model: Queue, as: "toQueue", attributes: ["id", "name", "color"] },
      { model: User, as: "fromUser", attributes: ["id", "name"] },
      { model: User, as: "toUser", attributes: ["id", "name"] }
    ]
  });

  return res.json(rows);
};

// Description and members of a group, as the phone shows them (names come from the contacts we already know)
export const groupInfo = async (req: Request, res: Response): Promise<Response> => {
  const ticket = await ShowTicketService(req.params.ticketId);
  if (!ticket.isGroup || !whatsappProvider.getGroupInfo || (ticket.whatsapp?.channel || "whatsapp") !== "whatsapp") {
    return res.json({ participants: [] });
  }
  const info = await whatsappProvider.getGroupInfo(ticket.whatsappId, chatIdOf(ticket.contact, true)).catch(() => null);
  if (!info) return res.json({ participants: [] });

  const { withKnownContacts } = await import("../services/ContactServices/KnownPeople");
  const people = await withKnownContacts(info.participants.map(p => ({
    key: p.key || p.id.split("@")[0], isLid: p.isLid ?? p.id.endsWith("@lid"), phone: p.phone || "", name: p.name || "", isAdmin: p.isAdmin, isSuperAdmin: !!p.isSuperAdmin
  })));
  const participants = people
    .map(p => ({ id: p.key, contactId: p.contactId, name: p.name, number: p.number, isAdmin: p.isAdmin, isSuperAdmin: p.isSuperAdmin, isStaff: p.isStaff, isPersonal: p.isPersonal, profilePicUrl: p.profilePicUrl }))
    .sort((a, b) => Number(b.isSuperAdmin) - Number(a.isSuperAdmin) || Number(b.isAdmin) - Number(a.isAdmin) || String(a.name || a.number || "").localeCompare(String(b.name || b.number || "")));

  return res.json({ name: info.name, description: info.description, createdAt: info.createdAt, participants });
};

// "Aceitar" / "Assumir conversa": the person becomes the attendant, decided in one locked write. A conversation that already has another attendant answers 409
// (ERR_TICKET_ALREADY_ASSIGNED, with who has it); it is never taken by accepting.
export const claim = async (req: Request, res: Response): Promise<Response> => {
  // a lead that a consultant handed to the AI to qualify is still theirs: only they (or the management) take it back
  const held = await Ticket.findByPk(req.params.ticketId, { attributes: ["id", "aiReturnUserId", "aiActive"] });
  if (held?.aiActive && held.aiReturnUserId && held.aiReturnUserId !== Number(req.user.id) && !isManagerRole(roleOf(req.user))) throw new AppError("ERR_AI_RETURN_OTHER", 403);
  if (held?.aiReturnUserId) await held.update({ aiReturnUserId: null as any });
  const { ticket } = await ClaimTicketService({ ticketId: Number(req.params.ticketId), userId: Number(req.user.id), reason: "accept", allowReopen: true });
  return res.json(ticket);
};

// The management takes a conversation from its attendant on purpose (leaves a "takeover" event with who took it from whom).
export const take = async (req: Request, res: Response): Promise<Response> => {
  if (!isManagerRole(roleOf(req.user))) throw new AppError("ERR_NO_PERMISSION", 403);
  const { ticket } = await ClaimTicketService({ ticketId: Number(req.params.ticketId), userId: Number(req.user.id), reason: "takeover", force: true, allowReopen: true });
  return res.json(ticket);
};

// Why the robot answered or stayed quiet in this conversation (the last decisions it took, newest last)
export const automation = async (req: Request, res: Response): Promise<Response> => {
  const ticket = await Ticket.findByPk(req.params.ticketId, { attributes: ["id", "aiActive", "userId", "status", "queueId", "whatsappId"] });
  if (!ticket) throw new AppError("ERR_NO_TICKET_FOUND", 404);
  const { storedAutomationTrace } = await import("../services/AutomationServices/AutomationTrace");
  return res.json({ aiActive: !!ticket.aiActive, userId: ticket.userId || null, status: ticket.status, lines: await storedAutomationTrace(ticket.id) });
};

// "Chamar a tutoria" / "Chamar o consultor": the other side is called on its own number with a summary of this conversation
export const handoffTeam = async (req: Request, res: Response): Promise<Response> => {
  const team = req.body?.team === "tutoria" || req.body?.team === "atendimento" ? req.body.team : null;
  if (!team) throw new AppError("ERR_TEAM_HANDOFF_TEAM", 400);
  const done = await handoffToTeam(Number(req.params.ticketId), team, Number(req.user.id), String(req.body?.note || ""));
  return res.json(done);
};

// the last call this conversation received from the other side, and which side it is on (for the "Chamar" button)
export const teamHandoff = async (req: Request, res: Response): Promise<Response> => {
  const ticket = await Ticket.findByPk(req.params.ticketId, { attributes: ["id", "segment", "whatsappId", "contactId"] });
  if (!ticket) throw new AppError("ERR_NO_TICKET_FOUND", 404);
  const side = sideOfSegment(ticket.segment);
  const other = side === "tutoria" ? "atendimento" : side === "atendimento" ? "tutoria" : null;
  const number = other ? await connectionOfTeam(other) : null;
  return res.json({ side, canCall: other && number && number.id !== ticket.whatsappId ? other : null, last: await lastHandoffIn(ticket.id), window: await windowOf(ticket as any) });
};

// "Já resolvido" in Responder agora: the last message of the client needs no answer (an "ok", a thank you). The conversation stays as it
// is; it only leaves the list and the count of what waits for an answer, and comes back by itself when the client writes again.
export const dismissReply = async (req: Request, res: Response): Promise<Response> => {
  const ticket = await Ticket.findByPk(Number(req.params.ticketId), { attributes: ["id", "lastMessageId", "lastMessageFromMe", "replyDismissedMessageId"] });
  if (!ticket) throw new AppError("ERR_NO_TICKET_FOUND", 404);
  const undo = req.body?.undo === true;
  ticket.set({ replyDismissedMessageId: undo ? null : ticket.lastMessageId || null } as any);
  await ticket.save({ silent: true } as any);
  return res.json({ ticketId: ticket.id, dismissed: !undo });
};
