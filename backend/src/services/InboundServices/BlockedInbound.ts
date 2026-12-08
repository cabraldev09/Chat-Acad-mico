import Message from "../../models/Message";
import Ticket from "../../models/Ticket";
import { createLiveTicket } from "../TicketServices/LiveTicket";
import { noteAutomation } from "../AutomationServices/AutomationTrace";

// A contact the team blocked (spam, ContactServices/BlockContact): what the person sends is kept in their conversation on this number, but
// nothing reacts to it. No conversation is reopened or created in the inbox (one that does not exist is born closed), nothing is unread,
// no notice or sound (no socket event), no flow, chatbot or AI agent, no webhook, no CRM hook.
export const isBlockedContact = (contact?: { blockedAt?: Date | null } | null): boolean => !!(contact && contact.blockedAt);

export interface BlockedInboundMessage {
  id: string;
  body: string;
  mediaType?: string;
  mediaUrl?: string;
  createdAt?: Date;
  quotedMsgId?: string;
}

export const storeBlockedInbound = async (contactId: number, whatsappId: number, data: BlockedInboundMessage): Promise<Ticket> => {
  let ticket = await Ticket.findOne({ where: { contactId, whatsappId, isGroup: false, isHistorical: false } as any, order: [["updatedAt", "DESC"]] });
  if (!ticket) ticket = await createLiveTicket({ contactId, whatsappId, status: "closed", isGroup: false, unreadMessages: 0 });
  await Message.upsert({
    id: data.id,
    ticketId: ticket.id,
    contactId,
    body: data.body || "",
    fromMe: false,
    read: true,
    ack: 0,
    mediaType: data.mediaType || "chat",
    ...(data.mediaUrl ? { mediaUrl: data.mediaUrl } : {}),
    ...(data.createdAt ? { createdAt: data.createdAt } : {})
  } as any);
  noteAutomation(ticket.id, "mensagem de contato bloqueado: guardada sem aviso, sem robô, sem IA e sem abrir conversa");
  return ticket;
};
