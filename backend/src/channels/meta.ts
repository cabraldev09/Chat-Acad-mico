import axios from "axios";
import FormData from "form-data";
import fs from "fs";

import Whatsapp from "../models/Whatsapp";
import Contact from "../models/Contact";
import { logger } from "../utils/logger";
import AppError from "../errors/AppError";
import { getPublicUrl } from "../helpers/PublicUrl";
import { buildInteractive } from "../helpers/Interactive";
import { setChannelStatus } from "../services/ChannelServices/ChannelStatus";
import HandleChannelMessage from "../services/InboundServices/HandleChannelMessage";
import { adOfCloudReferral, adOfSocialReferral, recordAdReferral } from "../services/MarketingServices/AdReferral";
import { handleAckByExternalId, handleSendFailure } from "../services/InboundServices/HandleAck";
import { applyReaction } from "../services/MessageServices/MessageActions";
import {
  ChannelAdapter,
  ChannelType,
  OutboundMedia,
  getConfig,
  externalIdOf,
  mediaKindOf
} from "./types";
import { IG_GRAPH } from "../helpers/MetaApp";
import { messagingFields } from "../helpers/HumanAgentTag";
import { noteWebhook } from "./WebhookLog";
import { cloudConnectionFor } from "./CloudRouting";
import { aliasMessage, failureOf, messageIdOf, rememberRecipient, sendToRecipient } from "./CloudRecipient";
import { metaFailureNote } from "../helpers/MetaErrors";
import { noteAutomation } from "../services/AutomationServices/AutomationTrace";
import Ticket from "../models/Ticket";

// Unversioned by default so Meta serves the app's default API version (pinned
// versions expire). Set META_GRAPH_VERSION=vNN.0 to pin, GRAPH_API_URL to override.
export const GRAPH =
  process.env.GRAPH_API_URL ||
  `https://graph.facebook.com${
    process.env.META_GRAPH_VERSION ? `/${process.env.META_GRAPH_VERSION}` : ""
  }`;

// the "template" of a send: the body parameters, and (ESP-021, 3A) a header with a document (the PDF of a slip, by the id of the media
// uploaded before, with a neutral file name). Without a header the payload is exactly the one of before.
export const templatePayload = (template: { name: string; language: string; params: string[]; header?: { type: "document"; mediaId: string; filename: string } }) => {
  const components: any[] = [];
  if (template.header && template.header.type === "document") {
    components.push({ type: "header", parameters: [{ type: "document", document: { id: template.header.mediaId, filename: template.header.filename } }] });
  }
  if (template.params.length) components.push({ type: "body", parameters: template.params.map(text => ({ type: "text", text })) });
  return { name: template.name, language: { code: template.language || "pt_BR" }, components };
};

// Everything the Cloud API sends goes through here (a Brazilian mobile refused without the 9 is tried with it, see CloudRecipient)
export const cloudSend = async (whatsapp: Whatsapp, contact: Contact, payload: Record<string, any>): Promise<any> => {
  const { accessToken, phoneNumberId } = getConfig(whatsapp);
  const { data } = await sendToRecipient(
    contact.number,
    to => axios.post(`${GRAPH}/${phoneNumberId}/messages`, { messaging_product: "whatsapp", to, ...payload }, { headers: { Authorization: `Bearer ${accessToken}` } }),
    to => logger.info(`WhatsApp Cloud: ${contact.number} fora da lista permitida, enviando para ${to}`)
  );
  return data;
};

// ---------------------------------------------------------------------------
// Messenger + Instagram (same Send API shape, different ids)
// ---------------------------------------------------------------------------

// Messenger accepts a fixed set of reactions; Instagram only the heart
const MESSENGER_REACTIONS: Record<string, string> = {
  "👍": "like", "👎": "dislike", "❤️": "love", "❤": "love", "😂": "smile", "😮": "wow", "😢": "sad", "😡": "angry"
};

// An Instagram connection made by the login (mode "oauth") talks to graph.instagram.com with its own long-lived token; one pasted by hand
// (or Messenger) keeps using the Facebook Graph.
const baseOf = (type: string, whatsapp: Whatsapp): string => (type === "instagram" && getConfig(whatsapp).mode === "oauth" ? IG_GRAPH : GRAPH);

// Instagram and Messenger only let the page answer within 24 h of the person's last message
const isWindowClosed = (err: any): boolean => {
  const e = err?.response?.data?.error;
  return !!e && (e.error_subcode === 2534022 || e.error_subcode === 2018278 || /outside of allowed window|allowed window/i.test(String(e.message || "")));
};

const socialAdapter = (type: "messenger" | "instagram", prefix: string): ChannelAdapter => ({
  type,
  prefix,

  async start(whatsapp) {
    const { accessToken } = getConfig(whatsapp);
    if (!accessToken) {
      await setChannelStatus(whatsapp, "DISCONNECTED");
      return;
    }
    try {
      const { data } = await axios.get(`${baseOf(type, whatsapp)}/me`, {
        params: { access_token: accessToken, fields: baseOf(type, whatsapp) === IG_GRAPH ? "user_id,username" : "id,name" }
      });
      await whatsapp.update({ session: data.username ? `@${data.username}` : data.name || data.id });
      await setChannelStatus(whatsapp, "CONNECTED");
    } catch (err) {
      logger.error(`${type} start failed: ${err?.response?.data?.error?.message || err}`);
      await setChannelStatus(whatsapp, "DISCONNECTED");
    }
  },

  async stop() {
    // webhook driven
  },

  async sendTyping(whatsapp, contact: Contact) {
    const { accessToken } = getConfig(whatsapp);
    await axios.post(
      `${baseOf(type, whatsapp)}/me/messages`,
      { recipient: { id: externalIdOf(contact, prefix) }, sender_action: "typing_on" },
      { params: { access_token: accessToken }, timeout: 8000 }
    );
  },

  async sendReaction(whatsapp, contact: Contact, messageId, emoji) {
    const { accessToken } = getConfig(whatsapp);
    const reaction = type === "instagram" ? (emoji === "❤️" || emoji === "❤" ? "love" : "") : MESSENGER_REACTIONS[emoji] || "";
    if (emoji && !reaction) throw new AppError("ERR_REACTION_EMOJI_UNSUPPORTED", 400);
    await axios.post(
      `${baseOf(type, whatsapp)}/me/messages`,
      {
        recipient: { id: externalIdOf(contact, prefix) },
        sender_action: emoji ? "react" : "unreact",
        payload: emoji ? { message_id: messageId, reaction } : { message_id: messageId }
      },
      { params: { access_token: accessToken } }
    );
  },

  async sendText(whatsapp, contact: Contact, body) {
    const { accessToken } = getConfig(whatsapp);
    const { data } = await axios.post(
      `${baseOf(type, whatsapp)}/me/messages`,
      {
        recipient: { id: externalIdOf(contact, prefix) },
        message: { text: body },
        ...messagingFields()
      },
      { params: { access_token: accessToken } }
    );
    return { id: data.message_id };
  },

  // Messenger and Instagram: quick replies (up to 13 short options under the question)
  async sendChoices(whatsapp, contact: Contact, question, options) {
    const { accessToken } = getConfig(whatsapp);
    const { data } = await axios.post(
      `${baseOf(type, whatsapp)}/me/messages`,
      {
        recipient: { id: externalIdOf(contact, prefix) },
        message: {
          text: question.slice(0, 1900),
          quick_replies: options.slice(0, 13).map((o, i) => ({ content_type: "text", title: o.label.slice(0, 20), payload: String(i + 1) }))
        },
        ...messagingFields()
      },
      { params: { access_token: accessToken } }
    );
    return { id: data.message_id };
  },

  // Messenger and Instagram: a card with up to 3 buttons that open a page (the generic template); a long text goes first on its own
  async sendLinks(whatsapp, contact: Contact, text, buttons) {
    const { accessToken } = getConfig(whatsapp);
    const { linkMessages } = await import("../helpers/LinkButtons");
    let last = "";
    for (const message of linkMessages(text, buttons)) {
      // eslint-disable-next-line no-await-in-loop
      const { data } = await axios.post(
        `${baseOf(type, whatsapp)}/me/messages`,
        { recipient: { id: externalIdOf(contact, prefix) }, message, ...messagingFields() },
        { params: { access_token: accessToken } }
      );
      last = data.message_id;
    }
    return { id: last };
  },

  async sendMedia(whatsapp, contact: Contact, media: OutboundMedia, caption) {
    const { accessToken } = getConfig(whatsapp);
    const kind = mediaKindOf(media.mimetype);
    const attachmentType = kind === "file" ? "file" : kind;
    const form = new FormData();
    form.append("recipient", JSON.stringify({ id: externalIdOf(contact, prefix) }));
    form.append(
      "message",
      JSON.stringify({
        attachment: { type: attachmentType, payload: { is_reusable: true } }
      })
    );
    Object.entries(messagingFields()).forEach(([k, v]) => form.append(k, v));
    form.append("filedata", fs.createReadStream(media.path), {
      filename: media.filename,
      contentType: media.mimetype
    });
    const { data } = await axios.post(`${baseOf(type, whatsapp)}/me/messages`, form, {
      params: { access_token: accessToken },
      headers: form.getHeaders(),
      maxBodyLength: Infinity
    });
    if (caption) {
      await axios.post(
        `${baseOf(type, whatsapp)}/me/messages`,
        {
          recipient: { id: externalIdOf(contact, prefix) },
          message: { text: caption },
          ...messagingFields()
        },
        { params: { access_token: accessToken } }
      );
    }
    return { id: data.message_id };
  }
});

// a send refused because the 24 h window is closed becomes a clear message instead of a generic failure
const withWindowError = (adapter: ChannelAdapter): ChannelAdapter => {
  const wrap = <T extends (...args: any[]) => Promise<any>>(fn: T): T =>
    (async (...args: any[]) => {
      try {
        return await fn(...args);
      } catch (err) {
        if (isWindowClosed(err)) throw new AppError("ERR_REPLY_WINDOW_CLOSED", 400);
        throw err;
      }
    }) as T;
  return {
    ...adapter,
    sendText: wrap(adapter.sendText),
    sendMedia: wrap(adapter.sendMedia),
    ...(adapter.sendChoices ? { sendChoices: wrap(adapter.sendChoices) } : {}),
    ...(adapter.sendLinks ? { sendLinks: wrap(adapter.sendLinks) } : {})
  };
};

export const messenger = withWindowError(socialAdapter("messenger", "fb_"));
export const instagram = withWindowError(socialAdapter("instagram", "ig_"));

// ---------------------------------------------------------------------------
// WhatsApp Cloud API
// ---------------------------------------------------------------------------

export const whatsappCloud: ChannelAdapter = {
  type: "whatsapp_cloud",
  prefix: "",

  async start(whatsapp) {
    // the same check as the health worker: the screen shows the reason (and what to do) right away, not only in the log
    const { checkCloudConnection } = await import("../workers/CloudHealth");
    // a 24-hour token becomes one of 60 days when the connection has the App ID and the App Secret
    const { ensureVerifyToken, extendCloudToken } = await import("../services/ChannelServices/CloudToken");
    await ensureVerifyToken(whatsapp);
    await extendCloudToken(whatsapp);
    const status = await checkCloudConnection(whatsapp, true);
    if (status !== "CONNECTED") logger.error(`WhatsApp Cloud start failed (${whatsapp.id}): ${whatsapp.statusNote || status}`);
  },

  async stop() {
    // webhook driven
  },

  // "digitando…" on the person's WhatsApp while the consultant types (the official API only has the text indicator)
  async sendTyping(whatsapp, contact: Contact) {
    const { cloudTypingFor } = await import("../helpers/ReplyPace");
    await cloudTypingFor(whatsapp, { contactId: contact.id });
  },

  async sendText(whatsapp, contact: Contact, body) {
    const data = await cloudSend(whatsapp, contact, { type: "text", text: { body, preview_url: false } });
    return { id: data.messages[0].id };
  },

  // WhatsApp Cloud: up to 3 reply buttons, or a list for 4 to 10 options (see helpers/Interactive for the rules of Meta). More than
  // 10 options cannot be sent as buttons: they go as a numbered text, which the flow understands too.
  async sendChoices(whatsapp, contact: Contact, question, options) {
    const interactive = buildInteractive(question, options);
    if (!interactive) {
      const menu = options.map((o, i) => `*${i + 1}* - ${o.label}`).join("\n");
      return this.sendText(whatsapp, contact, `${question}\n\n${menu}`);
    }
    const data = await cloudSend(whatsapp, contact, { type: "interactive", interactive });
    return { id: data.messages[0].id };
  },

  async sendReaction(whatsapp, contact: Contact, messageId, emoji) {
    await cloudSend(whatsapp, contact, { type: "reaction", reaction: { message_id: messageId, emoji } });
  },

  // a contact card, as the Meta documents it (the person opens it and taps "Conversar" or "Salvar")
  async sendContacts(whatsapp, contact: Contact, person) {
    const { cloudContactsPayload } = await import("../helpers/ContactCards");
    const data = await cloudSend(whatsapp, contact, { type: "contacts", contacts: cloudContactsPayload(person.name, person.number) });
    return { id: data.messages[0].id };
  },

  async sendTemplate(whatsapp, contact: Contact, template) {
    const data = await cloudSend(whatsapp, contact, { type: "template", template: templatePayload(template) });
    return { id: data.messages[0].id };
  },

  // ESP-021, 3A: the PDF goes to the Meta first (the same route of sendMedia); a new try of the same send reuses the id
  async uploadMedia(whatsapp, media: OutboundMedia) {
    const { accessToken, phoneNumberId } = getConfig(whatsapp);
    const form = new FormData();
    form.append("messaging_product", "whatsapp");
    form.append("type", media.mimetype);
    form.append("file", fs.createReadStream(media.path), { filename: media.filename, contentType: media.mimetype });
    const upload = await axios.post(`${GRAPH}/${phoneNumberId}/media`, form, { headers: { Authorization: `Bearer ${accessToken}`, ...form.getHeaders() }, maxBodyLength: Infinity, timeout: 120000 });
    return String(upload.data.id);
  },

  async sendMedia(whatsapp, contact: Contact, media: OutboundMedia, caption) {
    const { accessToken, phoneNumberId } = getConfig(whatsapp);
    const headers = { Authorization: `Bearer ${accessToken}` };
    const form = new FormData();
    form.append("messaging_product", "whatsapp");
    form.append("type", media.mimetype);
    form.append("file", fs.createReadStream(media.path), {
      filename: media.filename,
      contentType: media.mimetype
    });
    const upload = await axios.post(`${GRAPH}/${phoneNumberId}/media`, form, {
      headers: { ...headers, ...form.getHeaders() },
      maxBodyLength: Infinity,
      // a file upload can take longer than the default 30 s of every other call
      timeout: 120000
    });
    const kind = mediaKindOf(media.mimetype);
    const type = kind === "file" ? "document" : kind;
    const payload: any = { id: upload.data.id };
    if (caption && type !== "audio") payload.caption = caption;
    if (type === "document") payload.filename = media.filename;
    const data = await cloudSend(whatsapp, contact, { type, [type]: payload });
    return { id: data.messages[0].id };
  }
};

// ---------------------------------------------------------------------------
// Webhook payload processing
// ---------------------------------------------------------------------------

// a file of the Meta: the address must be public (never this server's network) and, when it carries the access token, of the Meta itself;
// the answer has a time limit and a size limit (a slow or endless file never holds the server's memory)
const META_HOSTS = /(^|\.)(fbsbx\.com|fbcdn\.net|facebook\.com|whatsapp\.net|cdninstagram\.com|instagram\.com)$/i;
const download = async (url: string, headers?: Record<string, string>) => {
  const { isUrlSafe } = await import("../helpers/SafeUrl");
  if (!(await isUrlSafe(url))) throw new Error("Unsafe media address");
  const host = new URL(url).hostname;
  const graphHost = (() => { try { return new URL(GRAPH).hostname; } catch (_) { return ""; } })();
  if (headers && headers.Authorization && !META_HOSTS.test(host) && host !== graphHost) throw new Error("Media address outside the Meta");
  const res = await axios.get(url, { responseType: "arraybuffer", headers, timeout: 30000, maxContentLength: 100 * 1024 * 1024, maxBodyLength: 100 * 1024 * 1024 });
  return {
    data: Buffer.from(res.data),
    mimetype: (res.headers["content-type"] || "application/octet-stream") as string
  };
};

const mimeFromType = (type: string): string =>
  ({ image: "image/jpeg", video: "video/mp4", audio: "audio/mpeg" } as Record<string, string>)[
    type
  ] || "application/octet-stream";

const processSocial = async (whatsapp: Whatsapp, entry: any, type: ChannelType) => {
  const config = getConfig(whatsapp);
  const prefix = type === "instagram" ? "ig_" : "fb_";
  // a comment on a post of the account: the trigger "Comentário no Instagram" answers it (services/ChannelServices/InstagramComments.ts)
  if (type === "instagram") {
    for (const change of entry.changes || []) {
      if (change?.field !== "comments" || !change.value) continue;
      const { handleInstagramComment } = await import("../services/ChannelServices/InstagramComments");
      await handleInstagramComment(whatsapp, change.value);
    }
  }
  // a comment on a post of the Page: the trigger "Comentário na Página do Facebook" answers it (services/ChannelServices/FacebookComments.ts)
  if (type === "messenger") {
    for (const change of entry.changes || []) {
      if (change?.field !== "feed" || !change.value) continue;
      const { handleFacebookFeed } = await import("../services/ChannelServices/FacebookComments");
      await handleFacebookFeed(whatsapp, String(entry.id || ""), change.value);
    }
  }
  for (const event of entry.messaging || []) {
    if (event.reaction?.mid) {
      const r = event.reaction;
      await applyReaction(r.mid, r.action === "unreact" ? "" : r.emoji || "", false, `${prefix}${event.sender.id}`);
      continue;
    }
    // a tap on a postback button (the "Já sigo" of a comment trigger) comes as a message with its title, like a quick reply
    const msg = event.message || (event.postback && !event.postback.is_echo
      ? { mid: String(event.postback.mid || `pb_${event.sender?.id}_${event.timestamp || Date.now()}`), text: String(event.postback.title || event.postback.payload || "").slice(0, 200) }
      : null);
    if (!msg || msg.is_echo) continue;
    const senderId: string = event.sender.id;

    let name = senderId;
    let pic: string | undefined;
    try {
      const { data } = await axios.get(`${baseOf(type, whatsapp)}/${senderId}`, {
        params: {
          access_token: config.accessToken,
          fields: type === "instagram" && config.mode === "oauth" ? "name,username,profile_pic" : "name,profile_pic"
        }
      });
      name = data.name || (data.username ? `@${data.username}` : senderId);
      pic = data.profile_pic;
    } catch (e) {
      // profile lookup is best effort
    }

    const attachments: any[] = msg.attachments || [];
    // the person mentioned the account in a story: the story comes as the media and the trigger "Menção em story" may run
    const storyMention = type === "instagram" && attachments.some(a => a?.type === "story_mention");
    let media: { filename?: string; mimetype: string; data: Buffer } | undefined;
    // a quick reply arrives with its title as text; the number is the payload
    let body: string = msg.text || (msg.quick_reply && msg.quick_reply.payload) || (storyMention ? "Mencionou você em um story" : "");
    const first = attachments.find(a => a.payload?.url);
    if (first) {
      try {
        const file = await download(first.payload.url);
        media = {
          data: file.data,
          mimetype:
            file.mimetype === "application/octet-stream"
              ? mimeFromType(first.type)
              : file.mimetype
        };
      } catch (e) {
        body = body || `[${first.type}] ${first.payload.url}`;
      }
    } else if (!body && attachments.length) {
      body = `[${attachments[0].type}]`;
    }
    if (!body && !media) continue;

    const stored = await HandleChannelMessage({
      whatsapp,
      contactNumber: `${prefix}${senderId}`,
      contactName: name,
      profilePicUrl: pic,
      messageId: msg.mid,
      body,
      media
    });
    // an Instagram or Messenger ad: the lead keeps which ad brought the person
    const referral = msg.referral || event.referral;
    if (referral && stored) await recordAdReferral(stored.ticket.contactId, type, adOfSocialReferral(referral));
    if (storyMention && stored) {
      const { emitEvent } = await import("../services/FlowServices/Events");
      emitEvent("instagram.story_mention", { ticketId: stored.ticket.id, contactId: stored.ticket.contactId, whatsappId: whatsapp.id }).catch(err => logger.warn(`story mention trigger failed: ${err}`));
    }
  }
};

// Meta accepted a message and then could not deliver it: the conversation shows the failure and why; a Brazilian mobile refused
// without the 9 (the test number and its allowed list) gets the same text again with the 9, and the next messages go that way.
const cloudFailed = async (whatsapp: Whatsapp, st: any): Promise<void> => {
  const { code, text, retryTo } = failureOf(st);
  const message = await handleSendFailure(messageIdOf(st.id), code);
  if (!message) return;
  noteAutomation(message.ticketId, `${metaFailureNote(code, text)}${retryTo ? `; enviando de novo para ${retryTo}` : ""}`);
  if (!retryTo || message.mediaType !== "chat" || !message.body) return;
  const ticket = await Ticket.findByPk(message.ticketId, { include: ["contact"] });
  if (!ticket?.contact) return;
  rememberRecipient(ticket.contact.number, retryTo);
  const data = await cloudSend(whatsapp, ticket.contact, { type: "text", text: { body: message.body, preview_url: false } });
  const newId = data?.messages?.[0]?.id;
  if (newId) aliasMessage(newId, message.id);
  await message.update({ ack: 1, failCode: null } as any);
  noteAutomation(message.ticketId, `a mensagem foi enviada de novo para ${retryTo}`);
};

const processCloud = async (received: Whatsapp, entry: any) => {
  for (const change of entry.changes || []) {
    const value = change.value || {};
    // the Meta approved, refused or paused a template: the screen of the templates updates by itself
    if (change.field === "message_template_status_update" || change.field === "message_template_quality_update" || change.field === "template_category_update") {
      const templates = await import("../services/CampaignServices/Templates"); // eslint-disable-line no-await-in-loop
      // the new category of a template (the cost of each send follows it)
      if (change.field === "template_category_update" && value?.message_template_name && value?.new_category) {
        await templates.rememberCategories([{ name: String(value.message_template_name), category: String(value.new_category) }]).catch(() => undefined); // eslint-disable-line no-await-in-loop
      }
      templates.notifyTemplates();
      continue;
    }
    const phoneNumberId = String(value.metadata?.phone_number_id || "");
    // eslint-disable-next-line no-await-in-loop
    const whatsapp = await cloudConnectionFor(received, phoneNumberId);
    if (!whatsapp) {
      noteWebhook(received.id, "numero_diferente", `a Meta mandou o número ${phoneNumberId || "?"} e nenhuma conexão da API Oficial deste app tem esse número (esta tem ${getConfig(received).phoneNumberId || "nenhum"})`);
      continue;
    }
    if (whatsapp.id !== received.id) noteWebhook(whatsapp.id, "recebido", `evento do número ${phoneNumberId} entregue pela URL da conexão ${received.id}`);
    const headers = { Authorization: `Bearer ${getConfig(whatsapp).accessToken}` };

    for (const st of value.statuses || []) {
      if (st.status === "failed") {
        await cloudFailed(whatsapp, st).catch(err => logger.error(`Cloud API failed status: ${err}`));
        continue;
      }
      const ack = ({ sent: 1, delivered: 2, read: 3 } as Record<string, number>)[st.status];
      if (ack) await handleAckByExternalId(messageIdOf(st.id), ack);
    }

    for (const m of value.messages || []) {
      if (m.type === "reaction" && m.reaction?.message_id) {
        await applyReaction(m.reaction.message_id, m.reaction.emoji || "", false, m.from);
        continue;
      }
      const profileName = (value.contacts || []).find((c: any) => c.wa_id === m.from)?.profile
        ?.name;
      let body = "";
      let mediaType: string | undefined;
      let media: { filename?: string; mimetype: string; data: Buffer } | undefined;

      if (m.type === "text") body = m.text.body;
      else if (["image", "video", "audio", "document", "sticker"].includes(m.type)) {
        const info = m[m.type];
        body = info.caption || "";
        try {
          const meta = await axios.get(`${GRAPH}/${info.id}`, { headers });
          const file = await download(meta.data.url, headers);
          media = {
            data: file.data,
            mimetype: info.mime_type || file.mimetype,
            filename: info.filename
          };
        } catch (err) {
          logger.warn(`Cloud API media download failed: ${err}`);
          body = body || `[${m.type}]`;
        }
      } else if (m.type === "location") {
        body = `Localização: https://maps.google.com/?q=${m.location.latitude},${m.location.longitude}`;
      } else if (m.type === "button") body = m.button.text;
      else if (m.type === "interactive") {
        body =
          m.interactive?.button_reply?.title ||
          m.interactive?.list_reply?.title ||
          "[interativo]";
      } else if (m.type === "contacts") {
        // a shared contact card (one or several people): kept as vCards, like on the QR numbers, so the conversation shows each
        // person with "Conversar"; sent by an affiliate, each person becomes a referral lead of the affiliate's consultant
        const { peopleOfCloudContacts, cardText } = await import("../helpers/CloudContacts");
        const { vcardsOfCloud } = await import("../helpers/ContactCards");
        const people = peopleOfCloudContacts(m.contacts);
        const cards = vcardsOfCloud(m.contacts);
        body = cards || cardText(people);
        if (cards) mediaType = "vcard";
        if (people.length) {
          const { registerAffiliateReferrals } = await import("../services/AffiliateServices/ReferralFromContact");
          registerAffiliateReferrals(m.from, people).catch(err => logger.warn(`Referral from a shared contact failed: ${err}`));
        }
      } else if (m.type === "unsupported") {
        body = "⚠️ Mensagem que o WhatsApp oficial não entrega (enquete, mensagem temporária ou de visualização única). Peça para o cliente enviar de novo, em texto ou foto.";
      } else body = `[${m.type}]`;

      const stored = await HandleChannelMessage({
        whatsapp,
        contactNumber: m.from,
        contactName: profileName || m.from,
        messageId: m.id,
        body,
        media,
        mediaType,
        // a reply to another message: the quote shows above it (the id the Meta gave the answered message, as stored here)
        quotedMsgId: m.context?.id ? messageIdOf(String(m.context.id)) : undefined,
        sentAt: m.timestamp ? new Date(Number(m.timestamp) * 1000) : undefined
      });
      // a Click-to-WhatsApp ad: the lead keeps which ad brought the person (only stored here; nothing is sent to the Meta)
      if (m.referral && stored) await recordAdReferral(stored.ticket.contactId, "whatsapp_cloud", adOfCloudReferral(m.referral));
    }
  }
};

// strict: after trying every entry, the first error is thrown (the stored webhook is tried again; a message already saved is skipped by its id)
export const processMetaWebhook = async (whatsapp: Whatsapp, body: any, strict = false): Promise<void> => {
  let first: unknown = null;
  for (const entry of body.entry || []) {
    try {
      if (whatsapp.channel === "whatsapp_cloud") await processCloud(whatsapp, entry);
      else await processSocial(whatsapp, entry, whatsapp.channel as ChannelType);
    } catch (err) {
      logger.error(`Meta webhook processing error: ${err}`);
      if (!first) first = err;
    }
  }
  if (strict && first) throw first;
};

export const metaWebhookUrl = (whatsappId: number): string =>
  `${getPublicUrl()}/webhooks/meta/${whatsappId}`;
