import { Request } from "express";
import { Op } from "sequelize";

import AppError from "../errors/AppError";
import Contact from "../models/Contact";
import Ticket from "../models/Ticket";
import User from "../models/User";
import Whatsapp from "../models/Whatsapp";
import ActivateForSending from "../services/TicketServices/ActivateForSending";
import CreateTicketService from "../services/TicketServices/CreateTicketService";
import { inMessagingWindow } from "../services/OutboundServices/Policy";
import { lastInboundAt } from "../services/OutboundServices/LastInbound";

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
// windowAware: the send has no template (a grade, a print): the official number (WhatsApp Cloud) only writes within 24 hours of the person's
// last message, so when it is the one that would be taken and the window is closed, a connected QR Code number is used instead (or the screen
// asks which, or the person is told there is none). The number asked for on the screen is always respected.
export interface TargetOptions { allowGroups?: boolean; windowAware?: boolean }
export interface TargetResult { ticketId: number; fellBack: boolean; connection?: { id: number; name: string; channel: string } }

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

// the official number cannot start a message now: it is the official API and the person did not write in the last 24 hours
const cloudClosed = async (contact: Contact, w: Whatsapp): Promise<boolean> =>
  w.channel === "whatsapp_cloud" && !inMessagingWindow("whatsapp_cloud", await lastInboundAt(contact.id, w.id));

// when the official number is closed: the connected QR Code number to write from (mine first, then the default, then the only one); with
// more than one, the screen asks; with none, the person is told what to do
const qrInstead = async (contact: Contact, usable: Whatsapp[], me: number, mine: any): Promise<Whatsapp> => {
  const qrs = usable.filter(w => (w.channel || "whatsapp") === "whatsapp");
  if (!qrs.length) {
    throw new AppError(
      "O número oficial do WhatsApp só envia até 24 horas depois da última mensagem da pessoa, e não há número de QR Code conectado para enviar. Peça para a pessoa escrever ou conecte um número de QR Code.",
      400
    );
  }
  const chosen = qrs.find(w => w.id === mine?.whatsappId || w.ownerId === me) || qrs.find(w => w.isDefault) || (qrs.length === 1 ? qrs[0] : null);
  if (chosen) return chosen;
  throw new AppError(CHOOSE_CONNECTION, 409, {
    message: `O número oficial está fora das 24 horas para ${contact.name}. Escolha um número de QR Code para enviar.`,
    connections: qrs.map(connectionView),
    reason: "window"
  });
};

// The connection to write to a person in when nobody chose one. It never depends on a connection marked as default (a missing or
// disconnected default used to stop every send with "no default WhatsApp"): it picks among the connections that are CONNECTED, can reach
// this person and that I may use, in this order: the number the person already talked to; my own number; the one marked as default; the
// only one. With more than one left, `ask` makes the screen ask which (the grade, the proposal); without it (opening a conversation by
// hand) the official number is taken, else the first by name.
const pickConnectionInfo = async (contact: Contact, me: number, ask: boolean, windowAware: boolean): Promise<{ connection: Whatsapp; fellBack: boolean }> => {
  const reachable = (await sendableConnections(me)).filter(w => reaches(contact, w));
  const connected = reachable.filter(w => w.status === "CONNECTED");
  // opening a conversation by hand (to read it, or to write when the number comes back) does not need the number online right now
  const usable = connected.length || ask ? connected : reachable;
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
  if (chosen) {
    if (windowAware && (await cloudClosed(contact, chosen))) return { connection: await qrInstead(contact, usable, me, mine), fellBack: true };
    return { connection: chosen, fellBack: false };
  }
  if (!ask) return { connection: usable.find(w => w.channel === "whatsapp_cloud") || usable[0], fellBack: false };
  throw new AppError(CHOOSE_CONNECTION, 409, { message: `Escolha por qual número enviar para ${contact.name}.`, connections: usable.map(connectionView) });
};

export const pickConnection = async (contact: Contact, me: number, ask = true): Promise<Whatsapp> => (await pickConnectionInfo(contact, me, ask, false)).connection;

// a connection chosen on the screen (the number a contact card arrived in): it must exist; a colleague's own number only for the management
export const usableConnection = async (whatsappId: number, me: number, manager: boolean): Promise<Whatsapp> => {
  const w = await Whatsapp.findByPk(whatsappId);
  if (!w) throw new AppError("ERR_NO_WAPP_FOUND", 404);
  if (w.ownerId && w.ownerId !== me && !manager) throw new AppError("ERR_NO_PERMISSION", 403);
  return w;
};

const personTicket = async (contact: Contact, wanted: number | null, me: number, windowAware = false): Promise<{ id: number; fellBack: boolean; whatsapp?: Whatsapp }> => {
  const open = await Ticket.findAll({
    where: { contactId: contact.id, isGroup: false, status: { [Op.in]: ["open", "pending"] } } as any,
    order: [["updatedAt", "DESC"]],
    attributes: ["id", "userId", "segment", "whatsappId", "status"]
  });
  const usable = (t: Ticket) => !t.userId || t.userId === me;
  const pool = wanted ? open.filter(t => t.whatsappId === wanted) : open;
  // mine first, then the one nobody took
  const own = pool.find(t => t.userId === me) || pool.find(t => usable(t) && t.segment !== "onboarding");
  // the open conversation is in the official number and its 24 hours are over: a message without template would be refused, so the send moves
  // to a QR Code number (the number asked for on the screen is never changed)
  const ownWhatsapp = own && windowAware && !wanted && own.whatsappId ? await Whatsapp.findByPk(own.whatsappId) : null;
  const ownClosed = !!ownWhatsapp && (await cloudClosed(contact, ownWhatsapp));
  if (own && !ownClosed) return { id: own.id, fellBack: false };

  const picked = wanted ? null : await pickConnectionInfo(contact, me, true, windowAware);
  const target = wanted ? await Whatsapp.findByPk(wanted) : picked!.connection;
  if (!target) throw new AppError("Conexão não encontrada.", 404);
  const fellBack = ownClosed || !!picked?.fellBack;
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
  const created = await CreateTicketService({ contactId: contact.id, status: "open", userId: me, whatsappId: target.id });
  return { id: created.id, fellBack, whatsapp: target };
};

export const ticketFromTargetInfo = async (req: Request, body: TargetBody, options: TargetOptions = {}): Promise<TargetResult> => {
  let ticketId = Number(body?.ticketId);
  const contactId = Number(body?.contactId);
  let fellBack = false;
  let connection: TargetResult["connection"];
  if (!ticketId && contactId) {
    const contact = await Contact.findByPk(contactId, { attributes: ["id", "isGroup", "name", "channel"] });
    if (!contact) throw new AppError("Contato não encontrado.", 404);
    const me = Number(req.user.id);
    const wanted = Number(body?.whatsappId) || null;
    if (contact.isGroup) {
      if (!options.allowGroups) throw new AppError("Escolha um contato, não um grupo.", 400);
      ticketId = await groupTicket(contact, wanted, me);
    } else {
      const r = await personTicket(contact, wanted, me, !!options.windowAware);
      ticketId = r.id;
      fellBack = r.fellBack;
      if (r.whatsapp) connection = { id: r.whatsapp.id, name: r.whatsapp.name, channel: r.whatsapp.channel };
    }
  }
  if (!ticketId) throw new AppError("Escolha o contato.", 400);
  return { ticketId, fellBack, connection };
};

export const ticketFromTarget = async (req: Request, body: TargetBody, options: TargetOptions = {}): Promise<number> => (await ticketFromTargetInfo(req, body, options)).ticketId;
