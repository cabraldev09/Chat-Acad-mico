import { afterCommit } from "../helpers/TransactionContext";
import { Request } from "express";
import { Server as SocketIO, Socket } from "socket.io";
import { Server } from "http";
import { decode } from "jsonwebtoken";
import { Op } from "sequelize";
import { corsOrigin } from "../helpers/AllowedOrigins";
import { sessionUser } from "../helpers/SessionUser";
import { isManagerRole } from "../helpers/Roles";
import { maskConfig } from "../helpers/Secrets";
import { assertTicketAccess } from "../middleware/canAccessTicket";
import { assertLead, assertLeadRead, crmPolosOf } from "../middleware/scope";
import { isQueueLead, maskQueueMessage, maskQueueTicket, queueContactIds, redactQueueLead } from "../helpers/LeadQueue";
import { assertCampaignVisible } from "../services/CampaignServices/Access";
import { listVisibleTo } from "../helpers/ListScope";
import { coordinationReachesConnection, ownerOfConnection, polosOfCoordination } from "../helpers/PoloAccess";
import { hasContactAccess } from "../middleware/canAccessContact";
import Ticket from "../models/Ticket";
import Lead from "../models/Lead";
import Schedule from "../models/Schedule";
import UserQueue from "../models/UserQueue";
import { remember } from "../helpers/TtlCache";
import Affiliate from "../models/Affiliate";
import AffiliateBonus from "../models/AffiliateBonus";
import AppError from "../errors/AppError";
import { logger } from "../utils/logger";

let io: SocketIO;
type User = Awaited<ReturnType<typeof sessionUser>>;
const requestOf = (user: User) => ({ user } as Request);

export const disconnectUser = (userId: number): void => {
  if (!io) return;
  io.sockets.sockets.forEach(socket => {
    if (Number(socket.data.user?.id) === userId) {
      socket.emit("authError", { reason: "revoked" });
      socket.disconnect(true);
    }
  });
};

const contactAllowed = (req: Request, contactId: number): Promise<boolean> => hasContactAccess(req, contactId);

const inQueue = async (userId: number | string, queueId: number | string): Promise<boolean> =>
  !!(await UserQueue.findOne({ where: { userId: Number(userId), queueId: Number(queueId) }, attributes: ["userId"] }));

// All server events, including chained .to(...), pass through this authorization gate.
export const eventAllowed = async (user: User, event: string, data: any, rooms: string[] = []): Promise<boolean> => {
  const req = requestOf(user);
  const manager = isManagerRole(user.role);
  try {
    if (event === "ticket" || event === "appMessage" || event === "typing" || event === "ticketNote") {
      const id = data.ticketId || data.ticket?.id || data.message?.ticketId || rooms.find(r => /^\d+$/.test(r));
      if (!id) return false;
      await assertTicketAccess(req, id, "read");
      return true;
    }
    // a lead of the common queue was taken: the other consultants drop its card (only ids travel in it; the administration and the coordination too)
    if (event === "lead" && data.action === "claimed") return manager || user.role === "consultor";
    if (["lead", "payment", "leadAlert", "onboardingAlert", "onboardingReminder", "crmReminder"].includes(event)) {
      const id = data.leadId || data.lead?.id;
      if (!id) return manager;
      // the consultants also hear of the leads of the common queue (as a card, see send); everything else follows the owner
      if (event === "lead") await assertLeadRead(req, id);
      else await assertLead(req, id);
      return true;
    }
    // the conversation the AI agent handed over, and the alert that nobody answered it: the person it was given to, the management and, while
    // it waits in a queue with nobody assigned, the consultors of that queue (the commercial team of the polo)
    if (event === "aiHandoff" || event === "handoffAlert") {
      if (user.role === "admin" || Number(data.userId) === Number(user.id)) return true;
      // the coordination: only the conversations of its polos (the same rule of the conversation itself)
      if (manager) {
        if (!data.ticketId) return false;
        await assertTicketAccess(req, data.ticketId, "read");
        return true;
      }
      return !data.userId && !!data.queueId && user.role === "consultor" && (await inQueue(user.id, data.queueId));
    }
    // the dissatisfied student of the survey: the tutor and the consultant of that student, and the management
    // (the coordination: only the students of its polos, the same rule of the CRM)
    if (event === "npsAlert") {
      if (Number(data.tutorId) === Number(user.id) || Number(data.ownerId) === Number(user.id)) return true;
      if (!manager || !data.leadId) return false;
      await assertLead(req, data.leadId);
      return true;
    }
    if (event === "contact") return contactAllowed(req, Number(data.contact?.id || data.contactId));
    if (["whatsapp", "whatsappSession", "whatsappAlert", "safety", "historyImport"].includes(event)) {
      const item = data.session || data.whatsapp || data;
      // the QR Code travels in these events: the administration and the owner of the number; the coordination only for the numbers of people of its polos
      // (a connection with no owner is the administration's)
      if (user.role === "admin" || user.profile === "admin") return true;
      let ownerId = Number(item.ownerId || data.userId) || null;
      if (!ownerId && user.role === "coordenacao" && (item.id || data.whatsappId)) ownerId = await ownerOfConnection(item.id || data.whatsappId);
      if (ownerId && ownerId === Number(user.id)) return true;
      return user.role === "coordenacao" && (await coordinationReachesConnection(req, ownerId));
    }
    if (event === "schedule") {
      const row = data.row || await Schedule.findByPk(data.id);
      if (!row) return false;
      if (Number(row.userId) === Number(user.id) || user.role === "admin" || user.profile === "admin") return true;
      // the coordination: only the messages for people of its polos (the same rule of the list)
      return user.role === "coordenacao" && (await hasContactAccess(req, Number(row.contactId)));
    }
    if (event === "affiliate" || event === "affiliateBonus") {
      if (manager) return true;
      if (user.role !== "consultor") return false;
      let id = data.affiliate?.id || data.affiliateId;
      if (!id && data.bonusId) id = (await AffiliateBonus.findByPk(data.bonusId))?.affiliateId;
      if (!id && data.leadId) id = (await Lead.findByPk(data.leadId))?.affiliateId;
      return !!id && !!(await Affiliate.findOne({ where: { id, ownerId: Number(user.id) }, attributes: ["id"] }));
    }
    if (event === "user") return manager || user.profile === "admin" || Number(data.user?.id || data.userId) === Number(user.id);
    if (event === "contactsImport") return Number(data.userId) === Number(user.id);
    // the return of a curricular analysis is for its owner (the management reads it on the screen)
    if (event === "followUp" || event === "taskAssigned" || event === "onboardingAssigned" || event === "notification" || event === "taskChanged") return Number(data.userId) === Number(user.id);
    // a student entered the risk of dropping out: the tutor, the consultant of the student and the management
    if (event === "riskAlert") {
      if (Number(data.tutorId) === Number(user.id) || Number(data.ownerId) === Number(user.id)) return true;
      if (!manager || !data.leadId) return false;
      await assertLead(req, data.leadId);
      return true;
    }
    // Settings may contain API credentials. Other users refetch their permitted subset over HTTP.
    if (event === "settings") return manager;
    // progress of what a person forwarded: only they hear it (the room "user:<id>" already limits the delivery)
    if (event === "forwardProgress" || event === "outboundMessage") return true;
    // "numbers changed" signal: the person themselves and whoever may see that consultant (no numbers travel in it)
    if (event === "analytics") {
      const target = Number(data.userId);
      if (target === Number(user.id)) return true;
      if (!manager) return false;
      const { canSeeConsultant } = await import("../services/AnalyticsServices/AnalyticsService");
      return canSeeConsultant(user, target);
    }
    // Publicações: the administration, who created the post and the coordination of its polo (the same rule of the list, PostServices/Posts.canTouch)
    if (event === "socialPost") {
      if (!manager) return false;
      if (user.role === "admin" || user.profile === "admin" || Number(data.createdBy) === Number(user.id)) return true;
      const polos = await polosOfCoordination(req);
      return !polos || (!!data.poloId && polos.includes(Number(data.poloId)));
    }
    if (["aiLearning", "flow", "automationTrigger"].includes(event)) return manager;
    // campaigns and contact lists: the administration and the consultants as before; the coordination only the ones of its polos (an event that carries only
    // an id, such as a deletion, is not sent to it: the lists refresh on their own)
    if (["campaign", "contactList"].includes(event)) {
      if (user.role === "consultor" || user.role === "admin" || user.profile === "admin") return true;
      if (user.role !== "coordenacao") return false;
      const id = Number(data.row?.id);
      if (!id) return false;
      const polos = await crmPolosOf(req);
      if (!polos) return true;
      if (event === "campaign") { await assertCampaignVisible(req, id); return true; }
      return listVisibleTo(id, polos, Number(user.id));
    }
    // ids of the conversations pinned on the phone of a number: the lists of everyone who sees that number follow them
    if (["tag", "queue", "quickAnswer", "course", "leadStage", "polo", "ticketPins"].includes(event)) return true;
    // the rest (lists of settings screens, institution, templates...) are for the administration and the coordination
    return manager;
  } catch (_) { return false; }
};

const send = async (event: string, payload: any, rooms: string[]): Promise<void> => {
  // Serialize once: model toJSON masks CPF, channel credentials and webhook secrets.
  const data = JSON.parse(JSON.stringify(payload));
  const checks = new Map<string, Promise<User>>();
  // one decision per person for this event: the same person with several tabs (or the conversations screen, the menu and a chat
  // open at once) used to repeat the database checks once per connection. Nothing is kept after this event, so a transfer is
  // always judged with fresh data.
  const decisions = new Map<string, Promise<boolean>>();
  // one read of "is this person still in the common queue" for the event, shared by every consultant who receives it
  let queuedOf: Promise<Set<number>> | null = null;
  await Promise.all(Array.from(io.sockets.sockets.values()).map(async socket => {
    if (rooms.length && !rooms.some(room => socket.rooms.has(room))) return;
    const token = socket.data.token;
    // the permissions are read from the database, but not once per event per person: a few seconds are enough (a revoked session
    // is also cut by disconnectUser)
    if (!checks.has(token)) checks.set(token, remember(`su:${token.slice(-24)}`, 10000, () => sessionUser(token)));
    try {
      // "this conversation left that list" carries only an id: everyone who holds the list is told, even someone who may no longer
      // open the conversation (the new attendant's colleagues): otherwise it would stay in their Aguardando until they reloaded
      if (event === "ticket" && data.action === "delete" && data.ticketId && !data.ticket) {
        socket.data.visibleTickets?.delete(String(data.ticketId));
        socket.emit(event, data);
        return;
      }
      const user = await checks.get(token) as User;
      const who = `${user.id}`;
      if (!decisions.has(who)) decisions.set(who, eventAllowed(user, event, data, rooms));
      if (!(await decisions.get(who))) {
        const id = data.ticket?.id || data.ticketId;
        if (event === "ticket" && id && socket.data.visibleTickets?.has(String(id))) {
          socket.emit("ticket", { action: "delete", ticketId: id });
          socket.data.visibleTickets.delete(String(id));
          socket.leave(String(id));
        }
        return;
      }
      let outgoing = data;
      if (event === "whatsapp" || event === "whatsappSession") {
        const key = event === "whatsapp" ? "whatsapp" : "session";
        const item = data[key];
        if (item) {
          const masked: any = { ...item, config: maskConfig(item.config) };
          // the QR Code is the login of the number: only the administration and the owner of the number get it (not the coordination)
          if (user.role !== "admin" && user.profile !== "admin" && Number(item.ownerId) !== Number(user.id)) { delete masked.qrcode; delete masked.qrCode; }
          // who turned it off is for the management (the coordination gets only the events of its polos)
          if (user.role !== "admin" && user.profile !== "admin" && user.role !== "coordenacao") delete masked.disconnectedByName;
          outgoing = { ...data, [key]: masked };
        }
      }
      // a lead nobody owns yet (the common queue) reaches a consultant only as a card: no CPF, notes or e-mail before "Assumir"
      if (event === "lead" && data.lead && user.role === "consultor" && user.profile !== "admin" && isQueueLead(data.lead)) outgoing = { ...data, lead: redactQueueLead(data.lead) };
      // the conversation of a person still in the common queue reaches a consultant as masked text without attachments, until they assume it
      if ((event === "appMessage" || event === "ticket") && user.role === "consultor" && user.profile !== "admin" && data.ticket && !data.ticket.userId && !data.ticket.isGroup && data.ticket.contactId) {
        if (!queuedOf) queuedOf = queueContactIds([Number(data.ticket.contactId)]);
        if ((await queuedOf).has(Number(data.ticket.contactId))) {
          outgoing = { ...data, ticket: maskQueueTicket(data.ticket), ...(data.message ? { message: maskQueueMessage(data.message) } : {}) };
        }
      }
      const id = data.ticket?.id || data.ticketId || data.message?.ticketId;
      if (id) socket.data.visibleTickets.add(String(id));
      socket.emit(event, outgoing);
    } catch (_) {
      socket.emit("authError", { reason: "revoked" });
      socket.disconnect(true);
    }
  }));
};

interface Emitter { emit(event: string, data: any): boolean; to(room: string | number): Emitter; }
const emitter = (rooms: string[] = []): Emitter => ({
  emit(event, data) {
    afterCommit(() => { send(event, data, rooms).catch(err => logger.error({ err }, "Realtime delivery failed")); });
    return true;
  },
  to(room) { return emitter([...rooms, String(room)]); }
});

export const initIO = (server: Server): SocketIO => {
  io = new SocketIO(server, { cors: { origin: corsOrigin() } });
  io.use(async (socket, next) => {
    try {
      // the token only in the handshake body: in the address (?token=) it would be written in the logs of proxies and servers
      const token = String(socket.handshake.auth?.token || "");
      socket.data.user = await sessionUser(token);
      socket.data.token = token;
      socket.data.visibleTickets = new Set<string>();
      next();
    } catch (_) { next(new Error("ERR_SESSION_EXPIRED")); }
  });
  io.on("connection", socket => {
    const claims = decode(socket.data.token) as any;
    // presence in real time: "Equipe agora" sees the person arrive and leave at once (see AnalyticsServices/LivePresence)
    const presenceId = Number(socket.data.user?.id);
    if (presenceId) {
      import("../services/AnalyticsServices/LivePresence").then(m => m.socketArrived(presenceId)).catch(() => undefined);
    }
    const expire = () => { socket.emit("authError", { reason: "expired" }); socket.disconnect(true); };
    const timer = setTimeout(expire, Math.max(1, (claims.exp * 1000) - Date.now()));
    const revalidate = setInterval(() => sessionUser(socket.data.token).catch(expire), 60000);
    socket.on("joinChatBox", async (ticketId: string, ack?: (result: any) => void) => {
      try {
        if (!/^\d+$/.test(String(ticketId))) throw new Error("invalid room");
        const user = await sessionUser(socket.data.token);
        await assertTicketAccess(requestOf(user), ticketId, "read");
        await socket.join(String(ticketId));
        socket.data.visibleTickets.add(String(ticketId));
        if (typeof ack === "function") ack({ ok: true });
      } catch (_) { if (typeof ack === "function") ack({ ok: false }); }
    });
    // a private room for what only this person needs to hear (the progress of what they forwarded)
    socket.join(`user:${socket.data.user.id}`);
    socket.on("joinNotification", () => socket.join("notification"));
    socket.on("joinTickets", (status: string) => {
      if (["open", "pending", "closed"].includes(status)) socket.join(status);
    });
    socket.on("disconnect", () => {
      clearTimeout(timer);
      clearInterval(revalidate);
      if (presenceId) import("../services/AnalyticsServices/LivePresence").then(m => m.socketLeft(presenceId)).catch(() => undefined);
    });
  });
  return io;
};

// Container "whatsapp" (APP_ROLE=whatsapp): there is no socket.io here. Everything that would be emitted goes to this function instead, which sends it
// to the api container (internal/RemoteEmitter.ts); the api emits it on its own socket (emitFromInternal). In the other roles nothing changes.
type RemoteSend = (event: string, data: unknown, rooms: string[]) => void;
let remoteSend: RemoteSend | null = null;
export const useRemoteEmitter = (fn: RemoteSend | null): void => { remoteSend = fn; };

const remoteEmitter = (rooms: string[] = []): Emitter => ({
  emit(event, data) {
    afterCommit(() => { try { remoteSend?.(event, data, rooms); } catch (err) { logger.error({ err }, "Realtime delivery to the api failed"); } });
    return true;
  },
  to(room) { return remoteEmitter([...rooms, String(room)]); }
});

// the api container receives an event of the whatsapp container (POST /internal/events) and delivers it as if it had emitted it
export const emitFromInternal = async (event: string, data: unknown, rooms: string[] = []): Promise<void> => {
  if (!io) return;
  await send(event, data, rooms);
};

export const getIO = (): Emitter => {
  if (remoteSend) return remoteEmitter();
  if (!io) throw new AppError("Socket IO not initialized");
  return emitter();
};
