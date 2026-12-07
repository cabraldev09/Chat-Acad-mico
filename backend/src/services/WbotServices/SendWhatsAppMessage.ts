import { deliver } from "../OutboundServices/Deliver";
import { fire } from "../../helpers/Fire";
import { chatIdOf } from "../../helpers/ChatId";
import { previewOf } from "../../helpers/MessagePreview";
import { limitEmojis } from "../../helpers/Emoji";
import { emitTyping } from "./ChatState";
import AppError from "../../errors/AppError";
import Message from "../../models/Message";
import Ticket from "../../models/Ticket";
import { whatsappProvider, ProviderMessage } from "../../providers/WhatsApp";

import formatBody from "../../helpers/Mustache";
import Whatsapp from "../../models/Whatsapp";
import { logger } from "../../utils/logger";
import { getAdapter } from "../../channels";
import CreateMessageService from "../MessageServices/CreateMessageService";
import { CardButton, linksFallbackText } from "../../helpers/LinkButtons";
import { SYSTEM_AUTHOR, rememberAuthor } from "../../helpers/MessageAuthor";
import {
  isUnofficial,
  paceSend,
  recordSendResult,
  typingDelay
} from "../SafetyServices/SendGuard";

interface Request {
  body: string;
  ticket: Ticket;
  quotedMsg?: Message;
  // sent by a bot/campaign (not typed by a person): gets "typing…" and a delay
  automated?: boolean;
  optOutNotice?: boolean;
  outsideHoursNotice?: boolean;
  // a question with options: channels that have buttons send them natively (the text stays in the history)
  choices?: { question: string; options: Array<{ id: string; label: string }> };
  // up to 3 buttons that open a page (helpers/LinkButtons): Instagram and Messenger send a card; the other channels the text with the links
  links?: CardButton[];
  // the same key twice never sends twice (a retry of a send that already reached WhatsApp answers with the first one)
  deliveryKey?: string;
  // the person who sent it (the outbox); left out, it is the system's (helpers/MessageAuthor)
  authorUserId?: number | null;
  // a copy forwarded from another conversation ("Encaminhada")
  forwarded?: boolean;
}

const sendMessage = async ({
  body,
  ticket,
  quotedMsg,
  automated = false,
  choices,
  links,
  authorUserId,
  forwarded = false
}: Request): Promise<ProviderMessage> => {
  const author = Number(authorUserId) > 0 ? Number(authorUserId) : SYSTEM_AUTHOR;
  if (!ticket.whatsappId) {
    throw new AppError("ERR_TICKET_NO_WHATSAPP");
  }

  const channel = ticket.whatsapp?.channel || "whatsapp";
  if (channel !== "whatsapp") {
    const whatsapp = await Whatsapp.findByPk(ticket.whatsappId);
    if (!whatsapp) throw new AppError("ERR_NO_WAPP_FOUND", 404);
    const typed = automated ? limitEmojis(formatBody(body, ticket.contact), 1) : formatBody(body, ticket.contact);
    // the conversation keeps the text with the links written under it (what a channel without buttons sends)
    const text = links && links.length ? linksFallbackText(typed, links) : typed;
    try {
      const adapter = getAdapter(channel);
      const sent =
        links && links.length && adapter.sendLinks
          ? await adapter.sendLinks(whatsapp, ticket.contact as any, typed, links)
          : choices && choices.options.length && adapter.sendChoices
          ? await adapter.sendChoices(whatsapp, ticket.contact as any, choices.question, choices.options)
          : await adapter.sendText(whatsapp, ticket.contact as any, text);
      // the channel accepted it: from here on an error is only logged (sending again would deliver it twice)
      try {
        await CreateMessageService({
          messageData: {
            id: sent.id,
            ticketId: ticket.id,
            body: text,
            fromMe: true,
            read: true,
            mediaType: "chat",
            ack: 1,
            quotedMsgId: quotedMsg?.id,
            authorUserId: author,
            isForwarded: forwarded
          }
        });
        await ticket.update({ lastMessage: previewOf(text) });
      } catch (saveErr) {
        logger.error({ ticketId: ticket.id, err: String((saveErr as any)?.message || saveErr) }, "A mensagem foi entregue, mas não foi gravada na conversa");
      }
      if (!automated) fire("message.agent_sent", { ticketId: ticket.id, contactId: ticket.contactId });
      return {
        id: sent.id,
        body: text,
        fromMe: true,
        hasMedia: false,
        type: "chat",
        timestamp: Math.floor(Date.now() / 1000),
        from: "",
        to: ""
      };
    } catch (err) {
      // the channel said why (for example the 24 h window of Instagram is closed): the person is told, instead of a generic failure
      if (err instanceof AppError && ["ERR_REPLY_WINDOW_CLOSED", "ERR_RATE_LIMITED", "ERR_WAPP_NOT_INITIALIZED", "ERR_PROVIDER_REFUSED", "ERR_WHATSAPP_UNAVAILABLE"].includes(err.message)) throw err;
      throw new AppError("ERR_SENDING_WAPP_MSG");
    }
  }

  const chatId = chatIdOf(ticket.contact, ticket.isGroup);

  const whatsapp = await Whatsapp.findByPk(ticket.whatsappId);
  if (!whatsapp) throw new AppError("ERR_NO_WAPP_FOUND", 404);
  const typed = automated ? limitEmojis(formatBody(body, ticket.contact), 1) : formatBody(body, ticket.contact);
  // a QR Code number has no link buttons: the links go written under the text
  const text = links && links.length ? linksFallbackText(typed, links) : typed;

  const t0 = Date.now();
  let typedMs = 0;
  // unofficial connection: never reply like a machine
  if (automated && isUnofficial(whatsapp)) {
    await whatsappProvider.sendTyping?.(ticket.whatsappId, chatId);
    // the team sees the robot "typing…" too, for as long as the lead sees it
    const typingMs = typingDelay(text);
    emitTyping(ticket.id, "agent", "typing", typingMs + 2000);
    await new Promise(r => setTimeout(r, typingMs));
    typedMs = Date.now() - t0;
  }
  const t1 = Date.now();
  await paceSend(whatsapp, automated);
  const paceMs = Date.now() - t1;

  try {
    const sentMessage = await whatsappProvider.sendMessage(
      ticket.whatsappId,
      chatId,
      text,
      {
        quotedMessageId: quotedMsg?.id,
        quotedMessageFromMe: quotedMsg?.fromMe,
        // a link a person writes goes with its card (title and picture), as on the phone; automatic messages stay plain
        linkPreview: !automated && !forwarded,
        forwarded
      }
    );

    recordSendResult(whatsapp, true);
    rememberAuthor(sentMessage.id, author);
    if (automated) {
      emitTyping(ticket.id, "agent", "idle", 0);
      const total = Date.now() - t0;
      if (total > 4000) logger.info(`Envio automático do ticket ${ticket.id}: ${total} ms no total (digitando ${typedMs} ms, ritmo de envio ${paceMs} ms, WhatsApp ${total - typedMs - paceMs} ms)`);
    }
    // accepted by WhatsApp: an error from here on is only logged (sending again would deliver it twice)
    await ticket.update({ lastMessage: previewOf(body) }).catch(e => logger.warn(`lastMessage do ticket ${ticket.id} não atualizado: ${e}`));
    // The message is stored here, right after WhatsApp accepted it, so it shows in the open conversation at once (the connection's own report of it
    // comes later, through a slower path). The listener skips what starts with the robots' invisible mark, so for those this is the only copy.
    // Saving twice is harmless (same id).
    {
      try {
        await CreateMessageService({
          messageData: { id: sentMessage.id, ticketId: ticket.id, body: text, fromMe: true, read: true, mediaType: "chat", ack: sentMessage.ack || 0, quotedMsgId: quotedMsg?.id, authorUserId: author, isForwarded: forwarded }
        });
      } catch (err) {
        logger.error({ ticketId: ticket.id, err: String((err as any)?.message || err) }, "A mensagem do robô foi enviada, mas não foi gravada na conversa");
      }
    }
    if (!automated) fire("message.agent_sent", { ticketId: ticket.id, contactId: ticket.contactId });
    return sentMessage;
  } catch (err) {
    recordSendResult(whatsapp, false);
    logger.error({ ticketId: ticket.id, whatsappId: whatsapp.id, chatId, err: String((err as any)?.message || err) }, "WhatsApp send failed");
    // the channel said why (for example the 24 h window of Instagram is closed): the person is told, instead of a generic failure
    if (err instanceof AppError && ["ERR_REPLY_WINDOW_CLOSED", "ERR_RATE_LIMITED", "ERR_WAPP_NOT_INITIALIZED", "ERR_PROVIDER_REFUSED", "ERR_WHATSAPP_UNAVAILABLE"].includes(err.message)) throw err;
    throw new AppError("ERR_SENDING_WAPP_MSG");
  }
};

const SendWhatsAppMessage = (input: Request): Promise<ProviderMessage> => deliver(input.ticket, { key: input.deliveryKey, byHuman: !input.automated && Number(input.authorUserId) > 0, automated: input.automated, optOutNotice: input.optOutNotice, outsideHoursNotice: input.outsideHoursNotice }, () => sendMessage(input));

export default SendWhatsAppMessage;
