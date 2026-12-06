import { takePendingAck } from "../../helpers/PendingAcks";
import { SYSTEM_AUTHOR, takeAuthor } from "../../helpers/MessageAuthor";
import { startsWithBotMark } from "../../helpers/BotMark";
import { Op } from "sequelize";
import { getIO } from "../../libs/socket";
import { withAuthorNames } from "../../helpers/AuthorNames";
import Message from "../../models/Message";
import Ticket from "../../models/Ticket";
import Whatsapp from "../../models/Whatsapp";
import Tag from "../../models/Tag";
import dispatchWebhook from "../WebhookServices/DispatchWebhook";
import { logger } from "../../utils/logger";
import { hookInbound, hookHumanReply } from "../CrmServices/LeadCore";
import { captureNpsAnswer } from "../CrmServices/Nps";
import { captureTeamReply } from "../AiServices/Learning";

interface MessageData {
  id: string;
  ticketId: number;
  body: string;
  contactId?: number;
  fromMe?: boolean;
  read?: boolean;
  mediaType?: string;
  mediaUrl?: string;
  ack?: number;
  quotedMsgId?: string;
  createdAt?: Date;
  isForwarded?: boolean;
  // who wrote it (helpers/MessageAuthor): a person, or 0 for the system; left out, it is worked out below
  authorUserId?: number | null;
}
interface Request {
  messageData: MessageData;
  // the echo of a slip of the tutor's QR number (ESP-021 2C, P-02): no webhook goes out of the CRM
  noWebhook?: boolean;
}

const CreateMessageService = async ({
  messageData,
  noWebhook = false
}: Request): Promise<Message> => {
  // the same message is processed more than once (media upload + create); a later pass must not lower the ticks
  // (a message the system stores right after sending, and then again when the connection reports it, is the same message: the second pass changes the screens, not the counters, lessons and webhooks)
  let already = false;
  if (messageData.id) {
    const current = await Message.findByPk(messageData.id, { attributes: ["id", "ack", "authorUserId", "isForwarded"] });
    already = !!current;
    // a copy stored as forwarded stays forwarded when the connection reports it again without the mark
    if (current && current.isForwarded) messageData.isForwarded = true;
    // the author: what the sender said, else what a send of the system left (the phone's report came first), else what is already
    // stored; a message typed on the phone of a WhatsApp by QR Code is of the owner of the number (decided after the insert)
    if (messageData.fromMe && messageData.authorUserId === undefined) {
      const sent = takeAuthor(messageData.id);
      if (sent !== null) messageData.authorUserId = sent;
      else if (current && current.authorUserId !== null && current.authorUserId !== undefined) messageData.authorUserId = current.authorUserId;
    }
    if (current && (current.ack || 0) > (messageData.ack || 0)) {
      messageData.ack = current.ack;
    }
  }
  // a tick that arrived before this message was stored (see helpers/PendingAcks)
  const early = takePendingAck(messageData.id);
  if (early !== null && (early < 0 || early > (messageData.ack || 0))) messageData.ack = early;
  // a reply to a message that is not in our history (older than what was synced) would break the insert and lose the reply itself: it is saved without the quote
  if (messageData.quotedMsgId && !(await Message.count({ where: { id: messageData.quotedMsgId } }))) messageData.quotedMsgId = undefined;
  if (messageData.fromMe && messageData.authorUserId === undefined && startsWithBotMark(messageData.body)) messageData.authorUserId = SYSTEM_AUTHOR;
  await Message.upsert(messageData);
  // a conversation copied from the phone that goes on (a message of now, not the history of the copy): it is a live conversation again,
  // so it counts in the screens and the statistics like any other
  if (!already && (!messageData.createdAt || +new Date(messageData.createdAt) > Date.now() - 15 * 60000)) {
    await Ticket.update({ isHistorical: false } as any, { where: { id: messageData.ticketId, isHistorical: true } as any });
  }
  if (messageData.fromMe && messageData.authorUserId === undefined) {
    const t = await Ticket.findByPk(messageData.ticketId, { attributes: ["id", "whatsappId"] });
    const w = t?.whatsappId ? await Whatsapp.findByPk(t.whatsappId, { attributes: ["id", "channel", "ownerId"] }) : null;
    if (w && w.channel === "whatsapp" && w.ownerId) await Message.update({ authorUserId: w.ownerId } as any, { where: { id: messageData.id, authorUserId: null } as any });
  }

  const message = await Message.findByPk(messageData.id, {
    include: [
      "contact",
      {
        model: Ticket,
        as: "ticket",
        include: [
          "contact",
          "queue",
          {
            model: Tag,
            as: "tags",
            attributes: ["id", "name", "color"],
            through: { attributes: [] }
          },
          {
            model: Whatsapp,
            as: "whatsapp",
            attributes: ["name", "channel"]
          }
        ]
      },
      {
        model: Message,
        as: "quotedMsg",
        include: ["contact"]
      }
    ]
  });

  if (!message) {
    throw new Error("ERR_CREATING_MESSAGE");
  }

  if (
    message.fromMe &&
    message.ticket.userId &&
    !message.ticket.firstResponseAt
  ) {
    await message.ticket.update({ firstResponseAt: new Date() });
  }

  // the list shows this message (and later its ticks) under the contact's name
  const lastState = {
    lastMessageId: message.id,
    lastMessageFromMe: !!message.fromMe,
    // a sticker travels as a .webp image: the list says "Figurinha", not "Foto"
    lastMessageType: message.mediaType === "image" && /\.webp(\?|$)/i.test(message.mediaUrl || "") ? "sticker" : message.mediaType || "chat",
    lastMessageAt: message.createdAt || new Date(),
    lastMessageAuthor: message.ticket.isGroup && !message.fromMe ? (message.contact?.name || null) : null
  };
  // only a message newer than the one shown becomes "the last": one that arrives late (catch-up, history) never takes a chat back in time
  const at = lastState.lastMessageAt as Date;
  const [newest] = await Ticket.update(
    { ...lastState, lastMessageAck: message.ack || 0 } as any,
    { where: { id: message.ticketId, [Op.or]: [{ lastMessageAt: null }, { lastMessageAt: { [Op.lte]: at } }, { lastMessageId: message.id }] }, silent: true } as any
  );
  // the event below carries this ticket to the list, so it must already hold the new last message
  if (newest) {
    message.ticket.set(
      { ...lastState, lastMessageAck: message.ack || 0 } as any,
      { raw: true } as any
    );
  }

  // what the team answers after the AI handed a question over becomes a lesson for the owner to review
  if (!already && message.fromMe && message.ticket.userId && !message.ticket.isGroup && message.mediaType === "chat") {
    captureTeamReply(message.ticket, message.body).catch(() => undefined);
  }

  // a message from the contact brings an archived conversation back to the inbox
  if (!message.fromMe && message.ticket.archivedAt) {
    await message.ticket.update({ archivedAt: null });
  }

  if (!message.ticket.isGroup) {
    if (!message.fromMe) {
      const file = String(message.getDataValue("mediaUrl") || "");
      hookInbound(message.ticket.contactId, message.ticket.whatsapp?.channel, /\.pdf$/i.test(file) || (message.mediaType === "document" && /pdf/i.test(String(message.body || ""))));
      // the person wrote first: registered as consent to be answered (the first source of the consent is kept)
      import("../SafetyServices/Consent").then(m => m.noteConsent(message.ticket.contactId, "inbound")).catch(() => undefined);
      // a bare number from 0 to 10 answers the satisfaction survey that was sent to this person
      if (message.mediaType === "chat") captureNpsAnswer(message.ticket.contactId, message.body, message.ticket.whatsappId).catch(() => undefined);
    } else if (!already) {
      // the first contact is the first message a PERSON wrote: the author of the message (also typed on the phone of a WhatsApp by QR
      // Code), or the one in charge of the conversation when the author is not known; never the system (author 0, the bot mark)
      const author = message.authorUserId === null || message.authorUserId === undefined ? null : Number(message.authorUserId);
      const person = author && author > 0 ? author : author === null && !String(message.body || "").startsWith("\u200e") ? message.ticket.userId : null;
      if (person) hookHumanReply(message.ticket.contactId, person, message.createdAt ? new Date(message.createdAt) : undefined);
    }
    // a person handles this conversation: it is followed for the CRM (stage and situation of the lead) a moment after it goes quiet
    if (message.ticket.userId && !message.ticket.aiActive && !already) {
      import("../CommercialServices/Watcher").then(w => w.noteConversationMessage(message.ticket.id)).catch(() => undefined);
    }
  }

  // the screens hear about the message first: nobody waits for the webhook queue to see what arrived
  if (message.fromMe && message.mediaType === "audio") await withAuthorNames([message]);
  const io = getIO();
  io.to(message.ticketId.toString())
    .to(message.ticket.status)
    .to("notification")
    .emit("appMessage", {
      action: "create",
      message,
      ticket: message.ticket,
      contact: message.ticket.contact
    });

  if (already && message.fromMe) return message;
  // a slip (ESP-021 2C, R-01/P-02): its text (first name, amount, due date) never leaves the CRM by a webhook
  if (noWebhook || (message as any).financeBilletId) return message;
  // G-06: what the student writes in the 48 hours after a slip (amount, due date, doubts about the payment) does not leave by a webhook
  // either: the same window that keeps it from the AI (billetQuietWindows)
  if (!message.fromMe && message.ticket) {
    // safe failure (the AI's rule does the same with .catch): if the window cannot be read, the message does not leave by a webhook
    const quiet = await import("../BilletServices/Conversation")
      .then(async m => m.inBilletQuiet(await m.billetQuietWindows(message.ticket.contactId, message.ticket.whatsappId), message as any))
      .catch(err => { logger.warn(`webhook of message ${message.id} not sent: the window of the slip could not be read (${(err as Error)?.message || err})`); return true; });
    if (quiet) return message;
  }
  dispatchWebhook(message.fromMe ? "message.sent" : "message.received", {
    messageId: message.id,
    ticketId: message.ticketId,
    body: message.body,
    mediaType: message.mediaType,
    mediaUrl: message.mediaUrl,
    fromMe: message.fromMe,
    contact: message.ticket.contact && {
      id: message.ticket.contact.id,
      name: message.ticket.contact.name,
      number: message.ticket.contact.number
    },
    channel: message.ticket.whatsapp?.channel
  }).catch(() => undefined);

  return message;
};

export default CreateMessageService;
