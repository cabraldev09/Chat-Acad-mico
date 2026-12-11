import { Request } from "express";
import { Op } from "sequelize";

import AppError from "../errors/AppError";
import Contact from "../models/Contact";
import Ticket from "../models/Ticket";
import User from "../models/User";
import Whatsapp from "../models/Whatsapp";
import { lastInboundAt } from "../services/OutboundServices/LastInbound";
import { inMessagingWindow } from "../services/OutboundServices/Policy";
import ActivateForSending from "../services/TicketServices/ActivateForSending";
import CreateTicketService from "../services/TicketServices/CreateTicketService";

// "Send this to a contact": the person picked a contact (or a conversation) and the answer is the conversation to write in. Shared by
// every screen that sends something ready-made (grades, the commercial proposal).
//
// A PERSON: the open conversation that is mine (or nobody's) is used. A conversation that belongs to somebody else (the tutor's, another
// attendant's) is never written "over": a conversation is opened in the connection chosen (or in my default one). Only when the other
// person's conversation lives in that very connection the send is refused, with who is attending and the connections that can be used.
//
// A GROUP (only for the screens that allow it): a group lives in the numbers that take part in it, so the message goes out through the QR
// connection where the group is. The official API (WhatsApp Cloud) does not write to groups. A group that lives in more than one
// connection asks which one.
export interface TargetBody { ticketId?: unknown; contactId?: unknown; whatsappId?: unknown }
export interface TargetOptions { allowGroups?: boolean }

export const CHOOSE_CONNECTION = "ERR_CHOOSE_CONNECTION";

const connectionView = (w: Whatsapp) => ({ id: w.id, name: w.name, channel: w.channel, status: w.status });

// the connections a person may start a conversation from: the institution's and their own (never a colleague's personal number)
const sendableConnections = async (me: number): Promise<Whatsapp[]> => {
  const rows = await Whatsapp.findAll({ attributes: ["id", "name", "channel", "status", "ownerId", "isDefault"], order: [["name", "ASC"]] });
  return rows.filter(w => !w.ownerId || w.ownerId === me);
};

const groupTicket = async (contact: Contact, wanted: number | null, me: number): Promise<number> => {
  const tickets = await Ticket.findAll({ where: { contactId: contact.id, isGroup: true } as any, order: [["updatedAt", "DESC"]] });
  const ids = [...new Set(tickets.map(t => t.whatsappId).filter(Boolean))] as number[];
  const connections = ids.length ? await Whatsapp.findAll({ where: { id: { [Op.in]: ids } } as any, attributes: ["id", "name", "channel", "status", "ownerId"] }) : [];
  const qr = connections.filter(w => (w.channel || "whatsapp") === "whatsapp");
  if (!qr.length) {
    throw new AppError(
      connections.length
        ? "Grupos só recebem envio por uma conexão de WhatsApp por QR Code que participe deles. A API oficial não envia para grupos."
        : "Este grupo ainda não tem conversa em nenhuma conexão de QR Code. Abra o grupo em Conversas e tente de novo.",
      400
    );
  }
  let chosen: Whatsapp | undefined;
  if (wanted) {
    chosen = qr.find(w => w.id === wanted);
    if (!chosen) throw new AppError("Este grupo não está na conexão escolhida.", 400);
  } else if (qr.length === 1) [chosen] = qr;
  else {
    // more than one number is in the group: the one that is connected, when it is the only one; else the screen asks
    const connected = qr.filter(w => w.status === "CONNECTED");
    if (connected.length === 1) [chosen] = connected;
    else throw new AppError(CHOOSE_CONNECTION, 409, { message: `O grupo ${contact.name} está em mais de uma conexão. Escolha por qual número enviar.`, connections: qr.map(connectionView) });
  }
  const ticket = tickets.find(t => t.whatsappId === chosen!.id) as Ticket;
  // a group is opened by the first message the team sends (no "Reabrir" in the way)
  await ActivateForSending(ticket, me);
  return ticket.id;
};

// the channels a connection can reach this person by: a WhatsApp number by a QR Code or the official API, the others by their own channel;
// a group only by a QR Code number (the official API does not write to groups)
const reaches = (contact: Contact, w: Whatsapp): boolean => {
  const c = contact.channel || "whatsapp";
  const ch = w.channel || "whatsapp";
  if (contact.isGroup) return ch === "whatsapp";
  return c === "whatsapp" ? ch === "whatsapp" || ch === "whatsapp_cloud" : ch === c;
};

// can a free message go to this person through this connection now? The QR Code numbers have no window; the official API (and Instagram and
// Messenger) only answer within 24 h of the last message of the person.
export const windowOpen = async (contact: { id: number }, w: Pick<Whatsapp, "id" | "channel">): Promise<boolean> =>
  inMessagingWindow(w.channel || "whatsapp", await lastInboundAt(contact.id, w.id));

// the connected ones that can reach the person AND write to them now (window open), for the screens to offer
export const openConnections = async (contact: Contact, me: number): Promise<Whatsapp[]> => {
  const connected = (await sendableConnections(me)).filter(w => reaches(contact, w) && w.status === "CONNECTED");
  const flags = await Promise.all(connected.map(w => windowOpen(contact, w)));
  return connected.filter((_, i) => flags[i]);
};

// The connection to write to a person in when nobody chose one. It never depends on a connection marked as default (a missing or
// disconnected default used to stop every send with "no default WhatsApp"): it picks among the connections that are CONNECTED, can reach
// this person and that I may use, in this order: the number the person already talked to; my own number; the one marked as default; the
// only one. With more than one left, `ask` makes the screen ask which (the grade, the proposal); without it (opening a conversation by
// hand) the official number is taken, else the first by name.
export const pickConnection = async (contact: Contact, me: number, ask = true): Promise<Whatsapp> => {
  const reachable = (await sendableConnections(me)).filter(w => reaches(contact, w));
  const connected = reachable.filter(w => w.status === "CONNECTED");
  // opening a conversation by hand (to read it, or to write when the number comes back) does not need the number online right now
  const connectedOrAll = connected.length || ask ? connected : reachable;
  // a free message only goes where the 24 h window is open (a QR Code number never closes): those come first, so a grade is not refused
  // by the official number when a QR Code number can send it
  const flags = await Promise.all(connectedOrAll.map(w => windowOpen(contact, w)));
  const open = connectedOrAll.filter((_, i) => flags[i]);
  const usable = open.length ? open : connectedOrAll;
  if (!usable.length) throw new AppError("Nenhuma conexão de WhatsApp está conectada para falar com esta pessoa. Confira a página de Conexões.", 400);
  const last = await Ticket.findOne({
    where: { contactId: contact.id, whatsappId: { [Op.in]: usable.map(w => w.id) } } as any,
    order: [["updatedAt", "DESC"]],
    attributes: ["whatsappId"]
  });
  const mine = await User.findByPk(me, { attributes: ["id", "whatsappId"] });
  const chosen =
    (last && usable.find(w => w.id === last.whatsappId)) ||
    usable.find(w => w.id === (mine as any)?.whatsappId || w.ownerId === me) ||
    usable.find(w => w.isDefault) ||
    (usable.length === 1 ? usable[0] : null);
  if (chosen) return chosen;
  if (!ask) return usable.find(w => w.channel === "whatsapp_cloud") || usable[0];
  throw new AppError(CHOOSE_CONNECTION, 409, { message: `Escolha por qual número enviar para ${contact.name}.`, connections: usable.map(connectionView) });
};

// a connection chosen on the screen (the number a contact card arrived in): it must exist; a colleague's own number only for the management
export const usableConnection = async (whatsappId: number, me: number, manager: boolean): Promise<Whatsapp> => {
  const w = await Whatsapp.findByPk(whatsappId);
  if (!w) throw new AppError("ERR_NO_WAPP_FOUND", 404);
  if (w.ownerId && w.ownerId !== me && !manager) throw new AppError("ERR_NO_PERMISSION", 403);
  return w;
};

const personTicket = async (contact: Contact, wanted: number | null, me: number): Promise<number> => {
  const open = await Ticket.findAll({
    where: { contactId: contact.id, isGroup: false, status: { [Op.in]: ["open", "pending"] } } as any,
    order: [["updatedAt", "DESC"]],
    attributes: ["id", "userId", "segment", "whatsappId", "status"]
  });
  const usable = (t: Ticket) => !t.userId || t.userId === me;
  const pool = wanted ? open.filter(t => t.whatsappId === wanted) : open;
  // mine first, then the one nobody took
  const own = pool.find(t => t.userId === me) || pool.find(t => usable(t) && t.segment !== "onboarding");
  // my conversation is in a number whose 24 h window closed (official API) while another number can write now: that one is taken
  let alternative: Whatsapp | null = null;
  if (own) {
    const current = own.whatsappId ? await Whatsapp.findByPk(own.whatsappId, { attributes: ["id", "channel"] }) : null;
    if (wanted || !current || (await windowOpen(contact, current))) return own.id;
    alternative = (await openConnections(contact, me))[0] || null;
    if (!alternative) return own.id;
  }

  const target = wanted ? await Whatsapp.findByPk(wanted) : alternative || await pickConnection(contact, me);
  if (!target) throw new AppError("Conexão não encontrada.", 404);
  const busy = open.find(t => t.whatsappId === target.id);
  if (busy) {
    // somebody else is talking to this person in this very number: nobody answers over them
    const owner = busy.userId ? await User.findByPk(busy.userId, { attributes: ["id", "name"] }) : null;
    const taken = new Set(open.map(t => t.whatsappId));
    const others = (await sendableConnections(me)).filter(w => !taken.has(w.id));
    const who = owner ? `${owner.name}${busy.segment === "onboarding" ? " (tutoria)" : ""}` : "outro atendente";
    throw new AppError(CHOOSE_CONNECTION, 409, {
      message: others.length
        ? `${contact.name} está em atendimento com ${who} nesta conexão. Escolha outra conexão para enviar.`
        : `${contact.name} está em atendimento com ${who}. Peça a transferência da conversa ou peça para ${owner ? owner.name.split(" ")[0] : "quem atende"} enviar.`,
      connections: others.map(connectionView)
    });
  }
  return (await CreateTicketService({ contactId: contact.id, status: "open", userId: me, whatsappId: target.id })).id;
};

// the send is about to start in this conversation: if its number cannot write now (official API, window closed), nothing is sent half-way;
// the person is asked to pick another connection that can, or told there is none
export const assertWindowOpen = async (ticket: Ticket, contact: Contact, me: number): Promise<void> => {
  if (contact.isGroup || !ticket.whatsappId) return;
  const current = await Whatsapp.findByPk(ticket.whatsappId, { attributes: ["id", "channel"] });
  if (!current || (await windowOpen(contact, current))) return;
  const others = (await openConnections(contact, me)).filter(w => w.id !== current.id);
  if (!others.length) throw new AppError("ERR_MESSAGING_WINDOW_CLOSED", 409);
  throw new AppError(CHOOSE_CONNECTION, 409, {
    message: `A janela de 24 h do número oficial com ${contact.name} está fechada. Envie por um número de QR Code (sem essa limitação).`,
    connections: others.map(connectionView)
  });
};

// what the screen shows before sending: the connections that reach the person and whether each can write now
export const connectionWindows = async (contact: Contact, me: number) => {
  const reachable = (await sendableConnections(me)).filter(w => reaches(contact, w) && w.status === "CONNECTED");
  const flags = await Promise.all(reachable.map(w => windowOpen(contact, w)));
  return reachable.map((w, i) => ({ ...connectionView(w), windowOpen: flags[i] }));
};

export const ticketFromTarget = async (req: Request, body: TargetBody, options: TargetOptions = {}): Promise<number> => {
  let ticketId = Number(body?.ticketId);
  const contactId = Number(body?.contactId);
  if (!ticketId && contactId) {
    const contact = await Contact.findByPk(contactId, { attributes: ["id", "isGroup", "name", "channel"] });
    if (!contact) throw new AppError("Contato não encontrado.", 404);
    const me = Number(req.user.id);
    const wanted = Number(body?.whatsappId) || null;
    if (contact.isGroup) {
      if (!options.allowGroups) throw new AppError("Escolha um contato, não um grupo.", 400);
      ticketId = await groupTicket(contact, wanted, me);
    } else ticketId = await personTicket(contact, wanted, me);
  }
  if (!ticketId) throw new AppError("Escolha o contato.", 400);
  return ticketId;
};
