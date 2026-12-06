import { openConfig } from "../helpers/Secrets";
import Whatsapp from "../models/Whatsapp";
import Contact from "../models/Contact";

export type ChannelType =
  | "whatsapp"
  | "telegram"
  | "webchat"
  | "messenger"
  | "instagram"
  | "whatsapp_cloud";

export interface OutboundMedia {
  path: string;
  filename: string;
  mimetype: string;
}

export interface ChannelAdapter {
  type: ChannelType;
  // Prefix used to build Contact.number from the channel's external id
  prefix: string;
  start(whatsapp: Whatsapp): Promise<void>;
  stop(whatsapp: Whatsapp): Promise<void>;
  sendText(
    whatsapp: Whatsapp,
    contact: Contact,
    body: string
  ): Promise<{ id: string }>;
  // A question with options the person taps (buttons, list, quick replies). The tap comes back as an ordinary message
  // whose text is the option; channels without this fall back to a numbered text menu.
  sendChoices?(
    whatsapp: Whatsapp,
    contact: Contact,
    question: string,
    options: Array<{ id: string; label: string }>
  ): Promise<{ id: string }>;
  // a text with up to 3 buttons that open a page (Instagram and Messenger: the generic template of the Meta, helpers/LinkButtons);
  // channels without this get the text with the links written under it
  sendLinks?(
    whatsapp: Whatsapp,
    contact: Contact,
    text: string,
    buttons: Array<{ label: string; url?: string; payload?: string }>
  ): Promise<{ id: string }>;
  sendMedia(
    whatsapp: Whatsapp,
    contact: Contact,
    media: OutboundMedia,
    caption?: string
  ): Promise<{ id: string }>;
  // Approved message templates (WhatsApp Cloud API: required to start a
  // conversation outside the 24h customer service window)
  sendReaction?(
    whatsapp: Whatsapp,
    contact: Contact,
    messageId: string,
    emoji: string
  ): Promise<void>;
  // a contact card (the official API: message type "contacts")
  sendContacts?(
    whatsapp: Whatsapp,
    contact: Contact,
    person: { name: string; number: string }
  ): Promise<{ id: string }>;
  // shows "digitando…" to the contact while the agent writes (channels that support it)
  sendTyping?(whatsapp: Whatsapp, contact: Contact): Promise<void>;
  sendTemplate?(
    whatsapp: Whatsapp,
    contact: Contact,
    template: { name: string; language: string; params: string[]; header?: { type: "document"; mediaId: string; filename: string } }
  ): Promise<{ id: string }>;
  // ESP-021, 3A: uploads a file to the Meta and gives back its id (the PDF of a slip, sent later in the header of a template)
  uploadMedia?(whatsapp: Whatsapp, media: OutboundMedia): Promise<string>;
}

export const getConfig = (whatsapp: Whatsapp): Record<string, any> => {
  try {
    // the credentials are stored sealed: the channel code always sees them opened
    return whatsapp.config ? openConfig(JSON.parse(whatsapp.config)) : {};
  } catch (e) {
    return {};
  }
};

export const externalIdOf = (contact: Contact, prefix: string): string =>
  prefix && contact.number.startsWith(prefix)
    ? contact.number.slice(prefix.length)
    : contact.number;

export const mediaKindOf = (mimetype: string): "image" | "video" | "audio" | "file" => {
  if (mimetype.startsWith("image/")) return "image";
  if (mimetype.startsWith("video/")) return "video";
  if (mimetype.startsWith("audio/")) return "audio";
  return "file";
};
