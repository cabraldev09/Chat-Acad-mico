import { bodyOfMedia } from "../../helpers/MediaLabel";
import { insideFolder, safeStoredName } from "../../helpers/SafeFile";
import { isLocalPic } from "../../helpers/PicUrl";
import { join } from "path";
import { writeFile } from "fs";
import { promisify } from "util";
import { Op } from "sequelize";

import Contact from "../../models/Contact";
import Ticket from "../../models/Ticket";
import Message from "../../models/Message";
import Whatsapp from "../../models/Whatsapp";
import { getIO } from "../../libs/socket";
import { logger } from "../../utils/logger";
import CreateMessageService from "../MessageServices/CreateMessageService";
import FindOrCreateTicketService from "../TicketServices/FindOrCreateTicketService";
import RunInboundAutomation from "../AutomationServices/RunInboundAutomation";
import { isLate } from "../../helpers/LateMessage";
import { previewOf } from "../../helpers/MessagePreview";
import { PUBLIC_DIR } from "../../config/paths";
import processOptOut from "../SafetyServices/OptOut";
import { isBlockedContact, storeBlockedInbound } from "./BlockedInbound";

const writeFileAsync = promisify(writeFile);

export interface InboundMedia {
  filename?: string;
  mimetype: string;
  data: Buffer;
}

export interface InboundChannelMessage {
  whatsapp: Whatsapp;
  // already prefixed, e.g. "tg_123"
  contactNumber: string;
  contactName: string;
  profilePicUrl?: string;
  messageId: string;
  body: string;
  media?: InboundMedia;
  quotedMsgId?: string;
  // a message that is not plain text and carries no file (a contact card: "vcard")
  mediaType?: string;
  // when the person sent it (the provider's own time): a message delivered late keeps its place in the conversation
  sentAt?: Date;
}

const randomSuffix = (): string =>
  `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;

const extensionFor = (mimetype: string): string => {
  const sub = mimetype.split("/")[1] || "bin";
  return sub.split(";")[0].replace("jpeg", "jpg").replace("plain", "txt");
};

export const saveMediaBuffer = async (media: InboundMedia): Promise<string> => {
  // the name comes from the sender: it never decides where the file goes nor what kind of file it is (helpers/SafeFile.ts)
  const filename = safeStoredName(media.filename, media.mimetype);
  await writeFileAsync(
    insideFolder(PUBLIC_DIR, filename),
    media.data
  );
  return filename;
};

export const findOrCreateChannelContact = async (
  whatsapp: Whatsapp,
  number: string,
  name: string,
  profilePicUrl?: string
): Promise<Contact> => {
  let contact = await Contact.findOne({ where: { number } });
  if (contact) {
    const patch: Partial<Contact> = {};
    if (profilePicUrl && !isLocalPic(contact.getDataValue("profilePicUrl")) && profilePicUrl !== contact.profilePicUrl) {
      patch.profilePicUrl = profilePicUrl;
    }
    if (name && contact.name === contact.number) patch.name = name;
    if (Object.keys(patch).length) await contact.update(patch);
    // the official API sends no profile picture: the picture of the number is read through a WhatsApp by QR Code (ProfilePicSync)
    if (!contact.getDataValue("profilePicUrl") || /^https?:/.test(String(contact.getDataValue("profilePicUrl")))) {
      import("../../workers/ProfilePicSync").then(m => m.pictureSoon(contact!.id)).catch(() => undefined);
    }
  } else {
    contact = await Contact.create({
      name: name || number,
      number,
      profilePicUrl,
      isGroup: false,
      channel: whatsapp.channel
    });
    getIO().emit("contact", { action: "create", contact });
    if (!profilePicUrl) import("../../workers/ProfilePicSync").then(m => m.pictureSoon(contact!.id)).catch(() => undefined);
  }
  return contact;
};

const HandleChannelMessage = async (
  input: InboundChannelMessage
): Promise<{ ticket: Ticket; message: Message } | null> => {
  const { whatsapp } = input;
  try {
    const existing = await Message.findByPk(input.messageId);
    if (existing) return null; // duplicate webhook delivery

    const contact = await findOrCreateChannelContact(
      whatsapp,
      input.contactNumber,
      input.contactName,
      input.profilePicUrl
    );

    // a blocked contact (spam): the message is kept, and nothing else happens (BlockedInbound)
    if (isBlockedContact(contact)) {
      const blockedMedia = input.media ? await saveMediaBuffer(input.media) : undefined;
      const sent = input.sentAt && !Number.isNaN(input.sentAt.getTime()) && input.sentAt.getTime() <= Date.now() ? input.sentAt : undefined;
      await storeBlockedInbound(contact.id, whatsapp.id, {
        id: input.messageId,
        body: input.media ? bodyOfMedia(input.body, input.media.mimetype.split("/")[0], blockedMedia, blockedMedia, input.media.mimetype) : input.body,
        mediaType: input.media ? input.media.mimetype.split("/")[0] : input.mediaType,
        mediaUrl: blockedMedia,
        createdAt: sent
      });
      return null;
    }

    const open = await Ticket.findOne({
      where: {
        contactId: contact.id,
        whatsappId: whatsapp.id,
        status: { [Op.or]: ["open", "pending"] }
      }
    });
    const unread = (open?.unreadMessages || 0) + 1;

    const ticket = await FindOrCreateTicketService(
      contact,
      whatsapp.id,
      unread
    );

    const messageData: any = {
      id: input.messageId,
      ticketId: ticket.id,
      contactId: contact.id,
      body: input.body,
      fromMe: false,
      read: false,
      mediaType: input.mediaType || "chat",
      // the answered message, when it is stored here (a reply to something older than the conversation is kept without the quote)
      quotedMsgId: input.quotedMsgId && (await Message.findByPk(input.quotedMsgId, { attributes: ["id"] })) ? input.quotedMsgId : undefined,
      ack: 0
    };
    // the time the person sent it orders the conversation (never a time in the future)
    if (input.sentAt && !Number.isNaN(input.sentAt.getTime()) && input.sentAt.getTime() <= Date.now()) messageData.createdAt = input.sentAt;
    const late = isLate(input.sentAt);

    if (input.media) {
      const filename = await saveMediaBuffer(input.media);
      messageData.mediaUrl = filename;
      messageData.mediaType = input.media.mimetype.split("/")[0];
      // no caption: the list, the toasts and the chat say "📷 Imagem" / "🎤 Áudio" / "🎥 Vídeo" / "Figurinha", never the name of the file
      messageData.body = bodyOfMedia(input.body, messageData.mediaType, filename, filename, input.media.mimetype);
    }

    await ticket.update({ lastMessage: previewOf(messageData.body, messageData.mediaType) });
    const message = await CreateMessageService({ messageData });

    if (late) {
      const { noteAutomation } = await import("../AutomationServices/AutomationTrace");
      noteAutomation(ticket.id, "mensagem antiga entregue com atraso pelo canal: guardada no lugar certo, sem resposta automática");
    } else if (!(await processOptOut(ticket.id, input.body))) {
      await RunInboundAutomation({
        ticketId: ticket.id,
        body: input.body
      });
    }

    return { ticket, message };
  } catch (err) {
    logger.error({ info: "Error handling channel message", err });
    return null;
  }
};

export default HandleChannelMessage;
