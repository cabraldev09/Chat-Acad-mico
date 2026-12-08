import fs from "fs";
import { Request } from "express";

import AppError from "../../errors/AppError";
import Message from "../../models/Message";
import Ticket from "../../models/Ticket";
import Whatsapp from "../../models/Whatsapp";
import OutboundMessage from "../../models/OutboundMessage";
import { assertTicketAccess } from "../../middleware/canAccessTicket";
import { lastInboundAt } from "../OutboundServices/LastInbound";
import { inMessagingWindow } from "../OutboundServices/Policy";
import { enqueueOutbound, OutboundMedia } from "./OutboundService";
import { PUBLIC_DIR } from "../../config/paths";
import { insideFolder } from "../../helpers/SafeFile";
import { mimeFromName } from "../../helpers/MimeFromName";
import { isMediaLabel, looksLikeFileName } from "../../helpers/MediaLabel";

// "Tentar de novo" on a bubble that failed: the same text (or the same file) goes again by the usual send of the team (OutboundService),
// as a new message. Only who may send in the conversation; only a failed message of the team; on the channels with the 24 hours, only
// inside them (outside, the official WhatsApp needs a template). Each failure is sent again at most once (its own delivery key).
export const retryFailedMessage = async (req: Request, messageId: string): Promise<{ row: OutboundMessage; duplicate: boolean }> => {
  const message = await Message.findByPk(messageId);
  if (!message) throw new AppError("ERR_NO_MESSAGE_FOUND", 404);
  await assertTicketAccess(req, message.ticketId, "send");
  if (!message.fromMe || message.isDeleted || !((message.ack ?? 0) < 0)) throw new AppError("ERR_RETRY_NOT_FAILED", 409);

  const ticket = await Ticket.findByPk(message.ticketId, { include: [{ model: Whatsapp, as: "whatsapp", attributes: ["id", "channel"] }] } as any);
  if (!ticket) throw new AppError("ERR_NO_TICKET_FOUND", 404);
  const channel = String((ticket as any).whatsapp?.channel || "");
  if (["whatsapp_cloud", "instagram", "messenger"].includes(channel) && !inMessagingWindow(channel, await lastInboundAt(ticket.contactId, ticket.whatsappId))) {
    throw new AppError(channel === "whatsapp_cloud" ? "ERR_RETRY_USE_TEMPLATE" : "ERR_REPLY_WINDOW_CLOSED", 409);
  }

  const clientKey = `retry:${message.id}`.slice(0, 100);
  if (await OutboundMessage.findOne({ where: { ticketId: ticket.id, clientKey } })) throw new AppError("ERR_RETRY_ALREADY_DONE", 409);

  const userId = Number(req.user.id);
  const stored = String(message.getDataValue("mediaUrl") || "");
  if (message.mediaType && message.mediaType !== "chat" && stored) {
    let full: string;
    try {
      full = insideFolder(PUBLIC_DIR, stored);
    } catch (err) {
      throw new AppError("ERR_RETRY_MEDIA_GONE", 409);
    }
    if (!fs.existsSync(full)) throw new AppError("ERR_RETRY_MEDIA_GONE", 409);
    const body = String(message.body || "");
    // the text of a file is its caption only when somebody wrote one (not the label "Imagem" nor the name of the file)
    const caption = !body || isMediaLabel(body) || looksLikeFileName(body, stored) || body === stored || message.mediaType === "application" ? "" : body;
    const media: OutboundMedia = { path: full, filename: stored, originalname: stored, mimetype: mimeFromName(stored), size: fs.statSync(full).size, caption };
    return enqueueOutbound({ ticketId: ticket.id, userId, clientKey, medias: [media] });
  }
  if (!String(message.body || "").trim()) throw new AppError("ERR_RETRY_NOT_FAILED", 409);
  return enqueueOutbound({ ticketId: ticket.id, userId, clientKey, body: message.body });
};
