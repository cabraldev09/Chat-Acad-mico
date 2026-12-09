import { deliver } from "../OutboundServices/Deliver";
import fs from "fs";
import { PUBLIC_DIR } from "../../config/paths";
import path from "path";

import Contact from "../../models/Contact";
import Message from "../../models/Message";
import Whatsapp from "../../models/Whatsapp";
import AppError from "../../errors/AppError";
import { mimeFromName } from "../../helpers/MimeFromName";
import { safeStoredName } from "../../helpers/SafeFile";
import FindOrCreateTicketService from "../TicketServices/FindOrCreateTicketService";
import ShowTicketService from "../TicketServices/ShowTicketService";
import UpdateTicketService from "../TicketServices/UpdateTicketService";
import SendWhatsAppMessage from "../WbotServices/SendWhatsAppMessage";
import SendWhatsAppMedia from "../WbotServices/SendWhatsAppMedia";
import CreateMessageService from "../MessageServices/CreateMessageService";
import { getAdapter } from "../../channels";
import Ticket from "../../models/Ticket";
import { getIO } from "../../libs/socket";
import { logger } from "../../utils/logger";
import { publicFile } from "../../helpers/PublicFile";



interface Input {
  contact: Contact;
  whatsapp: Whatsapp;
  body: string;
  idempotencyKey?: string;
  mediaUrl?: string | null;
  // the name the person sees for the file ("Proposta - Laura.pdf"); without it, the stored name
  mediaName?: string | null;
  template?: { name: string; language: string; params: string[] } | null;
  // keep the conversation open (assigned) instead of closing a ticket we created
  keepOpen?: { userId: number } | null;
  // a question with options the person taps (official API: buttons or a list); other connections send the text only
  choices?: { question: string; options: Array<{ id: string; label: string }> } | null;
  // send in this very conversation (even a closed one), without opening, reopening or moving any ticket
  ticketId?: number | null;
  // a send a person asked for right now (the confirmation of an enrollment): not held by the business hours like the robot's
  byPerson?: boolean;
  // a message of a campaign: it has its own daily ceiling (the warm-up of SafetyServices/SendGuard), so it does not count against
  // nor stop at the daily cap of automatic messages of a QR Code number
  campaign?: boolean;
  // a step of a flow on its own conversation: the conversation stays as it is (never closed after the send), so the flow can go on in it
  keepStatus?: boolean;
}

// Sends an outbound (agent/system initiated) message to a contact through any
// channel, opening a ticket for the conversation when none is open. Tickets
// created only to deliver the message are closed again, so a campaign does not
// fill the inbox; a reply from the contact reopens them as pending.
const SendToContact = async ({
  contact,
  whatsapp,
  body,
  mediaUrl,
  mediaName,
  template,
  keepOpen,
  idempotencyKey,
  choices,
  ticketId,
  byPerson,
  campaign,
  keepStatus

}: Input): Promise<void> => {
  const found = ticketId ? { id: ticketId } : await FindOrCreateTicketService(contact, whatsapp.id, 0);
  const ticket = await ShowTicketService(found.id);
  const hadMessages = (await Message.count({ where: { ticketId: ticket.id } })) > 0;
  try {
    await sendNow();
  } catch (err) {
    // nothing was sent and the conversation was opened only for this: it goes away, so the failure leaves no trace
    // (an empty conversation "assigned to me" in the list, for a contact that was not even written to)
    // (not when the daily cap of automatic messages stopped it: the conversation was handed to the team, who writes to the person)
    if (!ticketId && !hadMessages && Date.now() - new Date(ticket.createdAt).getTime() < 120000 && (err as any)?.message !== "ERR_QR_AUTO_DAILY_CAP") {
      try {
        if ((await Message.count({ where: { ticketId: ticket.id } })) === 0) {
          await Ticket.destroy({ where: { id: ticket.id } });
          getIO().emit("ticket", { action: "delete", ticketId: ticket.id });
        }
      } catch (cleanupErr) {
        logger.warn(`Could not remove the empty conversation ${ticket.id}: ${cleanupErr}`);
      }
    }
    throw err;
  }

  async function sendNow(): Promise<void> {

  await deliver(ticket, { key: idempotencyKey, automated: !keepOpen && !byPerson, campaign, template }, async () => {
  let externalId = "";
  if (template && whatsapp.channel === "whatsapp_cloud") {
    const adapter = getAdapter("whatsapp_cloud");
    if (!adapter.sendTemplate) throw new AppError("ERR_TEMPLATES_UNSUPPORTED");
    const sent = await adapter.sendTemplate(whatsapp, ticket.contact as any, template);
    externalId = String(sent.id);
    await CreateMessageService({
      messageData: {
        id: sent.id,
        ticketId: ticket.id,
        body: body || `[Modelo: ${template.name}]`,
        fromMe: true,
        read: true,
        mediaType: "chat",
        ack: 1
      }
    });
    await ticket.update({ lastMessage: body || `[Modelo: ${template.name}]` });
  } else if (mediaUrl) {
    const source = publicFile(mediaUrl);
    if (!fs.existsSync(source)) throw new AppError("ERR_MEDIA_NOT_FOUND");
    // SendWhatsAppMedia consumes (deletes) the file it sends, so hand it a copy
    // with a name for the person, the copy carries it ("Proposta - Laura~k3F9a.pdf"): the conversation shows the name, not a code
    const copyName = mediaName ? safeStoredName(mediaName, mimeFromName(mediaUrl)) : `send-${Date.now()}-${Math.random().toString(36).slice(2, 6)}${path.extname(mediaUrl)}`;
    fs.copyFileSync(source, path.join(PUBLIC_DIR, copyName));
    const sent = await SendWhatsAppMedia({
      media: {
        filename: copyName,
        originalname: mediaName || mediaUrl,
        mimetype: mimeFromName(mediaUrl),
        path: path.join(PUBLIC_DIR, copyName)
      } as Express.Multer.File,
      ticket,
      body,
      ...(mediaName ? { displayName: mediaName } : {}),
      automated: !keepOpen && !byPerson
    });
    externalId = String(sent.id);
  } else {
    const sent = await SendWhatsAppMessage({ body, ticket, automated: !keepOpen && !byPerson, choices: choices || undefined });
    externalId = String(sent.id);

  }

  return { id: externalId };
  });

  if (keepStatus) {
    // nothing: the flow that sent it decides what happens to the conversation
  } else if (keepOpen) {
    if (ticket.status !== "open" || !ticket.userId) {
      await UpdateTicketService({
        ticketData: { status: "open", userId: keepOpen.userId },
        ticketId: ticket.id
      });
    }
  } else if (!hadMessages && !ticket.userId) {
    await UpdateTicketService({
      ticketData: { status: "closed" },
      ticketId: ticket.id
    });
  }
  }
};

export default SendToContact;
