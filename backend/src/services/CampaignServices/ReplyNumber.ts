import { Op } from "sequelize";

import { brPhoneVariants } from "../../helpers/PhoneVariants";
import Campaign from "../../models/Campaign";
import CampaignShipping from "../../models/CampaignShipping";
import Contact from "../../models/Contact";
import Ticket from "../../models/Ticket";
import TicketEvent from "../../models/TicketEvent";
import Whatsapp from "../../models/Whatsapp";
import { logger } from "../../utils/logger";

// A CAMPAIGN THAT SENDS FROM ONE NUMBER AND ANSWERS ON ANOTHER (replyWhatsappId, a number by QR Code): who replies on the sending number in the
// days after the campaign reached them is told there that the conversation continues on the other number, the conversation moves (its history
// goes along) and the other number writes first. The bot or AI agent of the campaign, if any, then talks on the new number. Once per send.
export const REPLY_NUMBER_DAYS = 7;

// what the person reads on the number they answered
export const REPLY_MOVED_NOTICE = "Vamos continuar a conversa pelo nosso outro número. Já te chamamos por lá.";

// the first message of the other number: short, by the first name
export const replyFirstMessage = (name: string | null | undefined): string => {
  const first = String(name || "").trim().split(/\s+/)[0] || "";
  const clean = /^[\p{L}'-]{2,}$/u.test(first) ? first.charAt(0).toUpperCase() + first.slice(1).toLowerCase() : "";
  return clean ? `Oi, ${clean}! Continuando por aqui.` : "Oi! Continuando por aqui.";
};

// what the conversation's history keeps about the move (and how a second move of the same send is recognized)
export const replyMoveNote = (campaignName: string, shippingId: number, toName: string): string =>
  `A pessoa respondeu à campanha "${campaignName}" e a conversa passou para a conexão ${toName} (envio nº ${shippingId}).`;

// the send this reply is for: a campaign with another number for the replies that reached this phone in the last days, from the number
// the reply came to
export const replyMoveFor = async (ticket: Ticket): Promise<{ shipping: CampaignShipping; campaign: Campaign; to: Whatsapp } | null> => {
  if (ticket.isGroup || !ticket.whatsappId) return null;
  const contact = await Contact.findByPk(ticket.contactId, { attributes: ["id", "number", "optOut"] });
  if (!contact?.number || (contact as any).optOut) return null;
  const since = new Date(Date.now() - REPLY_NUMBER_DAYS * 86400000);
  const shipping = await CampaignShipping.findOne({
    where: { number: { [Op.in]: brPhoneVariants(contact.number) }, status: "sent", sentAt: { [Op.gte]: since } } as any,
    include: [{ model: Campaign, as: "campaign", where: { whatsappId: ticket.whatsappId, replyWhatsappId: { [Op.ne]: null } }, required: true }],
    order: [["sentAt", "DESC"]]
  });
  const campaign: Campaign | undefined = shipping && (shipping as any).campaign;
  if (!shipping || !campaign || Number(campaign.replyWhatsappId) === Number(ticket.whatsappId)) return null;
  // only a number by QR Code continues a conversation (the official one would need an approved template)
  const to = await Whatsapp.findByPk(campaign.replyWhatsappId);
  if (!to || to.channel !== "whatsapp") return null;
  // once per send: this person was already moved for it (a later message on the sending number stays there)
  const tickets = (await Ticket.findAll({ where: { contactId: contact.id }, attributes: ["id"] })).map(t => t.id);
  const moved = await TicketEvent.count({ where: { ticketId: { [Op.in]: tickets }, type: "transfer", note: { [Op.like]: `%(envio nº ${shipping.id}).%` } } as any });
  if (moved) return null;
  return { shipping, campaign, to };
};

// the same person answering twice at once (two quick messages) is moved once
const moving = new Set<number>();

// Right after the reply is stored (RunInboundAutomation): the notice, the move and the first message of the other number. Returns the
// conversation on the other number and the campaign, or null when this reply is not for such a campaign.
export const moveCampaignReply = async (ticket: Ticket): Promise<{ ticketId: number; campaign: Campaign } | null> => {
  const found = await replyMoveFor(ticket);
  if (!found || moving.has(ticket.contactId)) return null;
  moving.add(ticket.contactId);
  try {
    const { shipping, campaign, to } = found;
    const contact = await Contact.findByPk(ticket.contactId);
    if (!contact) return null;
    const { noticeAndMove } = await import("../TicketServices/TutorNumber");
    const moved = await noticeAndMove({
      ticket,
      contact,
      notice: REPLY_MOVED_NOTICE,
      toWhatsappId: to.id,
      userId: null,
      queueId: ticket.queueId || null,
      note: replyMoveNote(campaign.name, shipping.id, to.name)
    });
    if (!moved) return null;
    // the other number writes first: an answer to someone who just replied (never a cold campaign contact), through the usual send (the
    // opt-out and the protection of the number are respected)
    const { default: SendToContact } = await import("../ChannelServices/SendToContact");
    // the name the campaign used for this person, else the one of the contact
    await SendToContact({ contact, whatsapp: to, body: replyFirstMessage(shipping.name || contact.name), ticketId: moved.id })
      .catch(err => logger.warn(`Primeira mensagem do número das respostas (conversa ${moved.id}): ${err}`));
    return { ticketId: moved.id, campaign };
  } finally {
    setTimeout(() => moving.delete(ticket.contactId), 30000).unref?.();
  }
};
