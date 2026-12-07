import { remember } from "../../../helpers/BoundedMap";
import { ackOfCreated, mapMessageAck } from "../../../helpers/MessageAck";
import { watchChatState } from "../../../services/WbotServices/ChatState";
import { syncChatRead } from "../../../services/MessageServices/SyncReadState";
import qrCode from "qrcode-terminal";
import {
  Client,
  LocalAuth,
  MessageMedia,
  Message as WbotMessage,
  Contact as WbotContact,
  MessageSendOptions
} from "whatsapp-web.js";
import { Poll } from "whatsapp-web.js";
// the last steps of the start of whatsapp-web.js, used by the repair of a page that never said "ready" (see healInjection)
// eslint-disable-next-line @typescript-eslint/no-var-requires
const { LoadUtils } = require("whatsapp-web.js/src/util/Injected/Utils");
// eslint-disable-next-line @typescript-eslint/no-var-requires
const ClientInfo = require("whatsapp-web.js/src/structures/ClientInfo");
// eslint-disable-next-line @typescript-eslint/no-var-requires
const InterfaceController = require("whatsapp-web.js/src/util/InterfaceController");
import { applyReaction } from "../../../services/MessageServices/MessageActions";
import { isMissingHelpers, needsHeal } from "../../../helpers/SessionHeal";
import { needsTimeFix } from "../../../helpers/ChatMirror";
import { WWEBJS_AUTH_DIR } from "../../../config/paths";
import { markSessionForCopy } from "../../../helpers/SessionCopy";
import fs from "fs";
import path from "path";
import { onDisconnected } from "../../../services/SafetyServices/SendGuard";
import { disconnectNote, isLogoutReason, qrIsStale, setAsideLoginIn } from "../SessionNotes";
import { getIO } from "../../../libs/socket";
import Whatsapp from "../../../models/Whatsapp";
import AppError from "../../../errors/AppError";
import type { PhoneName } from "../../../helpers/PhoneNames";
import CreateOrUpdateContactService from "../../../services/ContactServices/CreateOrUpdateContactService";
import { nameOrNotify } from "../../../helpers/ParticipantName";
import { isPhoneNumber } from "../../../helpers/ChatId";
import { vcardsOfWbot } from "../../../helpers/ContactCards";
import Contact from "../../../models/Contact";
import Message from "../../../models/Message";
import Ticket from "../../../models/Ticket";
import { Op, QueryTypes } from "sequelize";
import sequelize from "../../../database";
import { logger } from "../../../utils/logger";
import { ImportSummary, WhatsappProvider } from "../whatsappProvider";
import {
  ProviderMessage,
  ProviderMediaInput,
  SendMessageOptions,
  SendMediaOptions,
  MessageType,
  ProviderHistoryChat,
  HistoryOptions,
  MessageAck,
  ProviderContact
} from "../types";
import {
  handleMessage,
  handleMessageAck,
  ContactPayload,
  MessagePayload,
  MediaPayload,
  WhatsappContextPayload
} from "../../../handlers/handleWhatsappEvents";
import { killLeftoverBrowsers } from "./browserProcesses";
import { closeBrowserOnDisconnect, destroyOnce } from "./closeBrowser";
import { safeLogout, unlinkDevice } from "../SafeLogout";
import { applyPuppeteerCompat } from "../PuppeteerCompat";
import { forwardUnavailable } from "../ForwardFallback";
import { webVersionOptions } from "../WebVersion";
import { reopenIfWanted, stillWanted } from "../reopen";

// before any browser opens: whatsapp-web.js needs browser.isConnected(), which puppeteer 25 no longer has (see PuppeteerCompat)
applyPuppeteerCompat();
import { chatBehind, eachLimited, isTransientState, settledChats, stateToWrite } from "./chatSync";

interface Session extends Client {
  id?: number;
}

const sessions: Session[] = [];

const getWbot = (whatsappId: number): Session => {
  const sessionIndex = sessions.findIndex(s => s.id === whatsappId);

  if (sessionIndex === -1) {
    throw new AppError("ERR_WAPP_NOT_INITIALIZED");
  }
  return sessions[sessionIndex];
};

const mapMessageType = (wbotType: any): MessageType => {
  const typeMap: Record<string, MessageType> = {
    chat: "chat",
    audio: "audio",
    ptt: "ptt",
    video: "video",
    image: "image",
    document: "document",
    vcard: "vcard",
    sticker: "sticker",
    location: "location"
  };
  return typeMap[wbotType] || "chat";
};

const convertToProviderMessage = (
  wbotMessage: WbotMessage
): ProviderMessage => {
  return {
    id: wbotMessage.id.id,
    body: wbotMessage.body,
    fromMe: wbotMessage.fromMe,
    hasMedia: wbotMessage.hasMedia,
    type: mapMessageType(wbotMessage.type),
    timestamp: wbotMessage.timestamp,
    from: wbotMessage.from,
    to: wbotMessage.to,
    hasQuotedMsg: wbotMessage.hasQuotedMsg,
    ack: mapMessageAck(wbotMessage.ack)
  };
};

const getSerializedMessageId = (
  chatId: string,
  fromMe: boolean,
  messageId: string
): string => {
  const serializedMsgId = `${fromMe}_${chatId}_${messageId}`;

  return serializedMsgId;
};

// Fetching the profile picture is a round trip to WhatsApp for every message, which made incoming messages
// slow to show up. Pictures are cached for a few hours and a slow answer never holds the message back.
const PIC_TTL_MS = 6 * 60 * 60 * 1000;
const picCache = new Map<string, { url?: string; at: number }>();

const getProfilePic = async (
  msgContact: WbotContact
): Promise<string | undefined> => {
  const key = msgContact.id._serialized;
  const hit = picCache.get(key);
  if (hit && Date.now() - hit.at < PIC_TTL_MS) return hit.url;

  try {
    const url = await Promise.race([
      msgContact.getProfilePicUrl(),
      new Promise<undefined>(resolve => setTimeout(resolve, 1500))
    ]);
    if (url !== undefined) {
      remember(picCache, key, { url: url || undefined, at: Date.now() });
    }
    return url || undefined;
  } catch (err) {
    return undefined;
  }
};

// Many people are now known to WhatsApp only by an internal id ("...@lid"), which looks like a phone number
// but is not one. The real phone is looked up (and remembered) so contacts keep their true number.
const phoneOfLid = new Map<string, string>();
const onlyDigits = (value?: string): string => String(value || "").split("@")[0].replace(/\D/g, "");

const resolvePhones = async (
  wbot: Session,
  serializedIds: string[]
): Promise<Map<string, string>> => {
  const out = new Map<string, string>();
  const todo: string[] = [];
  serializedIds.forEach(id => {
    if (phoneOfLid.has(id)) out.set(id, phoneOfLid.get(id) as string);
    else todo.push(id);
  });
  for (let i = 0; i < todo.length; i += 50) {
    const batch = todo.slice(i, i + 50);
    try {
      // eslint-disable-next-line no-await-in-loop
      const found = await (wbot as any).getContactLidAndPhone(batch);
      batch.forEach((id, k) => {
        const digits = onlyDigits(found?.[k]?.pn);
        const phone = isPhoneNumber(digits) ? digits : "";
        remember(phoneOfLid, id, phone);
        out.set(id, phone);
      });
    } catch (err) {
      batch.forEach(id => out.set(id, ""));
    }
  }
  return out;
};

const convertToContactPayload = async (
  msgContact: WbotContact,
  wbot: Session,
  opts: { withPic?: boolean } = {}
): Promise<ContactPayload> => {
  // the history copy leaves the pictures for later (one picture is a round trip to the phone; hundreds of chats wait on them)
  const profilePicUrl = opts.withPic === false ? undefined : await getProfilePic(msgContact);
  const isLid = msgContact.id.server === "lid";

  if (isLid) {
    const phone =
      (await resolvePhones(wbot, [msgContact.id._serialized])).get(
        msgContact.id._serialized
      ) || "";
    return {
      name:
        msgContact.name ||
        msgContact.pushname ||
        phone ||
        "Contato sem telefone",
      number: phone,
      lid: msgContact.id.user,
      profilePicUrl,
      isGroup: false
    };
  }

  return {
    name: msgContact.name || msgContact.pushname || msgContact.id.user,
    number: msgContact.id.user,
    profilePicUrl,
    isGroup: msgContact.isGroup
  };
};

// Is this group a WhatsApp Community (or the announcement group of one), or a sub-group of one? WhatsApp Web keeps this in
// the group metadata; the field names changed between versions, so every known spelling is read and anything missing
// simply means "ordinary group". It never throws: a group that cannot be classified stays a group.
const serializedId = (v: any): string | null => (v && (v._serialized || (typeof v === "string" ? v : null))) || null;

const communityOf = (chat: any, wbot: any): ContactPayload["community"] => {
  try {
    const md = chat?.groupMetadata || {};
    const type = String(md.groupType || md.type || "").toUpperCase();
    const parent = serializedId(md.parentGroupId) || serializedId(md.parentGroup) || serializedId(md.parent) || serializedId(md.linkedParent) || null;
    const isParent = md.isParentGroup === true || md.isCommunity === true || type === "COMMUNITY" || type === "PARENT";
    const isAnnouncement = md.isCommunityAnnounce === true || md.isDefaultSubgroup === true || md.defaultSubgroup === true || type === "DEFAULT_SUBGROUP" || type === "COMMUNITY_ANNOUNCEMENT" || type === "LINKED_ANNOUNCEMENT_GROUP";
    const meId = wbot?.info?.wid?._serialized;
    const me = (chat.participants || []).find((p: any) => p.id?._serialized === meId);
    const adminsOnly = md.announce === true || chat.isReadOnly === true;
    const readOnly = adminsOnly && !(me && (me.isAdmin || me.isSuperAdmin));
    if (isParent) return { kind: "community", role: "parent", communityId: serializedId(chat.id), parentGroupId: null, readOnly };
    if (isAnnouncement) return { kind: "community", role: "announcement", communityId: parent, parentGroupId: parent, readOnly };
    if (parent) return { kind: "group", role: "member", communityId: parent, parentGroupId: parent, readOnly };
  } catch (e) {
    // fall through: ordinary group
  }
  return undefined;
};

// Reads every group of the number once and records which communities exist, their announcements group and the groups
// inside them (the "Comunidades" list of WhatsApp Web). A community parent has no messages, so it may not be among the
// chats: it is created from what its groups say about it.
const syncCommunities = async (wbot: Session): Promise<number> => {
  const chats: any[] = await wbot.getChats();
  const known = new Set<string>();
  const parents = new Set<string>();
  let found = 0;
  for (const chat of chats.filter(c => c.isGroup)) {
    const info = communityOf(chat, wbot);
    if (!info) continue;
    const id = serializedId(chat.id);
    if (!id) continue;
    known.add(id);
    if (info.communityId) parents.add(info.communityId);
    let pic: string | undefined;
    try { pic = (await wbot.getProfilePicUrl(id)) || undefined; } catch (e) { pic = undefined; }
    // eslint-disable-next-line no-await-in-loop
    await CreateOrUpdateContactService({ name: chat.name || chat.id.user, number: chat.id.user, isGroup: true, profilePicUrl: pic, community: info, silent: true });
    found += 1;
  }
  for (const parentId of parents) {
    if (known.has(parentId)) continue;
    let name = "Comunidade";
    let pic: string | undefined;
    try {
      const c: any = await wbot.getContactById(parentId);
      name = c?.name || c?.pushname || name;
      pic = (await wbot.getProfilePicUrl(parentId)) || undefined;
    } catch (e) { /* the name stays generic until WhatsApp tells it */ }
    // eslint-disable-next-line no-await-in-loop
    await CreateOrUpdateContactService({ name, number: parentId.split("@")[0], isGroup: true, profilePicUrl: pic, community: { kind: "community", role: "parent", communityId: parentId, parentGroupId: null, readOnly: true }, silent: true });
    found += 1;
  }
  return found;
};

// What the phone shows, the list shows the same: the chats pinned at the top, and the pictures of the chats that have
// none yet. Reads the chats once (it is a local read inside WhatsApp Web) and only writes what changed.
const photoTried = new Map<string, number>();
const syncChatTimes = async (chats: any[], whatsappId: number, key: (isGroup: boolean, number: string) => string, readAt: number = Date.now()): Promise<void> => {
  const times = new Map<string, number>();
  for (const c of chats) {
    const seconds = Number(c.timestamp) || 0;
    if (c.id?.user && seconds > 0 && !c.isNewsletter) times.set(key(!!c.isGroup, String(c.id.user)), seconds * 1000);
  }
  if (!times.size) return;
  const numbers = [...new Set([...times.keys()].map(k => k.slice(2)))];
  const byContact = new Map<number, number>();
  for (let i = 0; i < numbers.length; i += 500) {
    // eslint-disable-next-line no-await-in-loop
    const contacts = await Contact.findAll({ where: { number: { [Op.in]: numbers.slice(i, i + 500) } }, attributes: ["id", "number", "isGroup"] });
    contacts.forEach(ct => { const t = times.get(key(!!ct.isGroup, String(ct.number))); if (t) byContact.set(ct.id, t); });
  }
  if (!byContact.size) return;
  const ids = [...byContact.keys()];
  const tickets: Ticket[] = [];
  for (let i = 0; i < ids.length; i += 500) {
    // eslint-disable-next-line no-await-in-loop
    tickets.push(...(await Ticket.findAll({ where: { whatsappId, isHistorical: false, contactId: { [Op.in]: ids.slice(i, i + 500) } }, attributes: ["id", "contactId", "waChatTimestamp"] })));
  }
  let changed = 0;
  for (const t of tickets) {
    const at = byContact.get(t.contactId) as number;
    if (t.waChatTimestamp && Math.abs(new Date(t.waChatTimestamp).getTime() - at) < 1000) continue;
    // eslint-disable-next-line no-await-in-loop
    await Ticket.update({ waChatTimestamp: new Date(at) } as any, { where: { id: t.id }, silent: true } as any);
    changed += 1;
  }
  // the time and the preview of each conversation as WhatsApp has them: a time of ours newer than the chat's last activity (an old
  // reaction replayed on connecting, for one) goes back to WhatsApp's, with the last real message as the preview (ChatMirror)
  const shown: Ticket[] = [];
  for (let i = 0; i < ids.length; i += 500) {
    // eslint-disable-next-line no-await-in-loop
    shown.push(...(await Ticket.findAll({
      where: { whatsappId, contactId: { [Op.in]: ids.slice(i, i + 500) }, lastMessageAt: { [Op.ne]: null } } as any,
      attributes: ["id", "contactId", "lastMessageAt", "lastMessageType"]
    })));
  }
  for (const t of shown) {
    const chatTime = byContact.get(t.contactId) as number;
    const ours = t.lastMessageAt ? new Date(t.lastMessageAt).getTime() : null;
    if (!needsTimeFix({ lastMessageAt: ours, lastMessageType: (t as any).lastMessageType || null, chatTime, readAt })) continue;
    // eslint-disable-next-line no-await-in-loop
    const real = await Message.findOne({
      where: { ticketId: t.id, createdAt: { [Op.lte]: new Date(chatTime + 60000) } } as any,
      attributes: ["id", "body", "fromMe", "mediaType", "ack"],
      order: [["createdAt", "DESC"]]
    });
    const preview = real
      ? { lastMessage: String(real.body || "").slice(0, 1000), lastMessageId: real.id, lastMessageFromMe: !!real.fromMe, lastMessageAck: real.ack || 0, lastMessageType: real.mediaType || "chat", lastMessageAuthor: null }
      : {};
    // eslint-disable-next-line no-await-in-loop
    await Ticket.update({ lastMessageAt: new Date(chatTime), ...preview } as any, { where: { id: t.id }, silent: true } as any);
    changed += 1;
  }
  if (changed) getIO().emit("ticketsReorder", { whatsappId });
};
const syncChatState = async (wbot: Session, whatsappId: number): Promise<void> => {
  const readAt = Date.now();
  const chats: any[] = await wbot.getChats();
  const key = (isGroup: boolean, number: string) => `${isGroup ? "g" : "p"}:${number}`;
  const pinned = new Set<string>();
  chats.filter(c => c.pinned && !c.archived && c.id?.user).forEach(c => pinned.add(key(!!c.isGroup, c.id.user)));

  // the phone allows only a few pinned chats: look at those and at what is marked now, never at every ticket of the number
  const pinnedChats = chats.filter(c => c.pinned && !c.archived && c.id?.user);
  const pinnedContacts = pinnedChats.length
    ? await Contact.findAll({ where: { number: { [Op.in]: pinnedChats.map(c => String(c.id.user)) } }, attributes: ["id", "number", "isGroup"] })
    : [];
  const shouldBe = pinnedContacts.filter(ct => pinned.has(key(!!ct.isGroup, String(ct.number)))).map(ct => ct.id);
  const marked = await Ticket.findAll({ where: { whatsappId, isHistorical: false, waPinned: true }, attributes: ["id", "contactId"] });
  const wanted = shouldBe.length
    ? await Ticket.findAll({ where: { whatsappId, isHistorical: false, contactId: { [Op.in]: shouldBe } }, attributes: ["id", "waPinned"] })
    : [];
  const turnOn: number[] = wanted.filter(t => !t.waPinned).map(t => t.id);
  const wantedIds = new Set(wanted.map(t => t.id));
  const turnOff: number[] = marked.filter(t => !wantedIds.has(t.id)).map(t => t.id);
  if (turnOn.length) await Ticket.update({ waPinned: true }, { where: { id: { [Op.in]: turnOn } } });
  if (turnOff.length) await Ticket.update({ waPinned: false }, { where: { id: { [Op.in]: turnOff } } });
  if (turnOn.length || turnOff.length) getIO().emit("ticketPins", { whatsappId, pinned: turnOn, unpinned: turnOff });

  // the time WhatsApp gives each chat: the list is ordered like the phone's (only what differs is written)
  await syncChatTimes(chats, whatsappId, key, readAt).catch(err => logger.warn(`chat times (${whatsappId}) failed: ${err}`));

  // pictures: the most recent chats first, a few per round, and a chat without a picture is not asked again for hours
  const recent = [...chats].sort((a, b) => (b.timestamp || 0) - (a.timestamp || 0)).slice(0, 120).filter(c => c.id?.user);
  const contacts = await Contact.findAll({
    where: { number: { [Op.in]: recent.map(c => String(c.id.user)) } },
    attributes: ["id", "number", "isGroup", "profilePicUrl"]
  });
  const missing = new Map<string, Contact>();
  contacts.forEach(c => { if (!c.getDataValue("profilePicUrl")) missing.set(key(!!c.isGroup, String(c.number)), c); });
  let asked = 0;
  for (const chat of recent) {
    if (asked >= 25) break;
    const k = key(!!chat.isGroup, String(chat.id.user));
    const contact = missing.get(k);
    if (!contact) continue;
    const last = photoTried.get(`${whatsappId}:${k}`) || 0;
    if (Date.now() - last < 6 * 3600 * 1000) continue;
    remember(photoTried, `${whatsappId}:${k}`, Date.now());
    asked += 1;
    try {
      // eslint-disable-next-line no-await-in-loop
      const pic = await wbot.getProfilePicUrl(serializedId(chat.id) as string);
      if (pic) {
        // eslint-disable-next-line no-await-in-loop
        await contact.update({ profilePicUrl: pic });
        getIO().emit("contact", { action: "update", contact });
      }
    } catch (e) { /* no picture (privacy) or not reachable now: the placeholder stays */ }
  }
};

const communityTimers = new Map<number, NodeJS.Timeout>();
const scheduleCommunitySync = (wbot: Session, whatsappId: number, delayMs: number): void => {
  const old = communityTimers.get(whatsappId);
  if (old) clearTimeout(old);
  communityTimers.set(whatsappId, setTimeout(() => {
    communityTimers.delete(whatsappId);
    syncCommunities(wbot).catch(err => logger.warn(`communities sync (${whatsappId}) failed: ${err}`));
  }, delayMs));
};

const verifyQuotedMessage = async (
  msg: WbotMessage
): Promise<string | undefined> => {
  if (!msg.hasQuotedMsg) return undefined;

  const wbotQuotedMsg = await msg.getQuotedMessage();
  return wbotQuotedMsg.id.id;
};

const prepareLocation = (msg: WbotMessage): WbotMessage => {
  const { location } = msg as any;
  const gmapsUrl = `https://maps.google.com/maps?q=${location.latitude}%2C${location.longitude}&z=17&hl=pt-BR`;

  msg.body = `data:image/png;base64,${msg.body}|${gmapsUrl}`;
  msg.body += `|${
    location.description
      ? location.description
      : `${location.latitude}, ${location.longitude}`
  }`;

  return msg;
};

const convertToMessagePayload = async (
  msg: WbotMessage
): Promise<MessagePayload> => {
  let processedMsg = msg;
  if (msg.type === "location") {
    processedMsg = prepareLocation(msg);
  }

  const quotedMsgId = await verifyQuotedMessage(processedMsg);

  // several contacts in one message: every card is kept (one after the other), as one contact card message
  const cards = msg.type === "multi_vcard" ? vcardsOfWbot(msg as any) : "";
  const labelled = msg.type === "poll_creation" || (msg.type === "multi_vcard" && !cards);
  return {
    id: processedMsg.id.id,
    body: cards || (labelled ? `${HISTORY_LABELS[msg.type]}${(msg as any).pollName ? `: ${(msg as any).pollName}` : ""}` : processedMsg.body),
    fromMe: processedMsg.fromMe,
    hasMedia: processedMsg.hasMedia,
    type: cards ? "vcard" : labelled ? "chat" : mapMessageType(processedMsg.type),
    timestamp: processedMsg.timestamp,
    from: processedMsg.from,
    to: processedMsg.to,
    hasQuotedMsg: processedMsg.hasQuotedMsg,
    isGif: !!(processedMsg as any)._data?.isGif,
    isForwarded: !!(processedMsg as any).isForwarded,
    quotedMsgId,
    // the tick it already has (a message sent from the phone arrives as sent or delivered): without it the list shows a clock
    ack: ackOfCreated(processedMsg)
  };
};

// Why a file did not come down: the stage WhatsApp Web gives the message (REUPLOADING = waiting for the phone to send it again, ERROR_* = the file is gone from their servers...)
const whyNoMedia = async (msg: any): Promise<string> => {
  try {
    const info = await msg.client.pupPage.evaluate((id: string) => {
      const { Msg } = (window as any).require("WAWebCollections");
      const m = Msg.get(id);
      if (!m) return { missing: true };
      return { stage: m.mediaData && m.mediaData.mediaStage, type: m.type, directPath: !!m.directPath, size: m.size, hasWWebJS: !!(window as any).WWebJS && !!(window as any).WWebJS.resolveMediaBlob };
    }, msg.id._serialized);
    return JSON.stringify(info);
  } catch (err) {
    return `sem leitura (${(err as Error).message})`;
  }
};

const convertToMediaPayload = async (
  msg: WbotMessage
): Promise<MediaPayload | undefined> => {
  if (!msg.hasMedia) return undefined;

  // a download that fails (GIFs and stickers sometimes are not ready yet) must not lose the message:
  // two tries, then the message is stored without the file and can be loaded later on demand
  let media: any;
  for (let attempt = 0; attempt < 2 && !media; attempt += 1) {
    try {
      // eslint-disable-next-line no-await-in-loop
      // WhatsApp Web can hang on a file for minutes (the browser only gives up after 3): after 25 s the message is stored without it and the file is tried again later
      media = await withTimeout(msg.downloadMedia(), 25000);
    } catch (err) {
      logger.warn(`Media download failed (${msg.type}): ${err}`);
    }
    // eslint-disable-next-line no-await-in-loop
    if (!media && attempt === 0) await new Promise(r => setTimeout(r, 2500));
  }
  if (!media) {
    logger.warn(`Media not downloaded (${msg.type}, ${msg.id.id}): ${await whyNoMedia(msg)}`);
    return undefined;
  }

  return {
    filename: media.filename || "",
    mimetype: media.mimetype,
    data: media.data
  };
};

const shouldHandleMessage = (msg: WbotMessage): boolean => {
  if (msg.from === "status@broadcast" || msg.to === "status@broadcast") {
    return false;
  }

  // WhatsApp Channels (newsletters) are feeds, not conversations: no ticket, no lead, no "waiting for an answer"
  if (String(msg.from).endsWith("@newsletter") || String(msg.to).endsWith("@newsletter")) {
    return false;
  }

  if (
    !(
      msg.type === "chat" ||
      msg.type === "audio" ||
      msg.type === "ptt" ||
      msg.type === "video" ||
      msg.type === "image" ||
      msg.type === "document" ||
      msg.type === "vcard" ||
      msg.type === "sticker" ||
      msg.type === "location" ||
      // a poll and a list of contacts reach the screen as a short label, like in the imported history
      msg.type === "poll_creation" ||
      msg.type === "multi_vcard"
    )
  ) {
    return false;
  }

  // Check for Unicode direction mark (the mark of the robot's own messages); a message with no text (a file alone) is not a mark
  if (msg.body && /\u200e/.test(msg.body[0])) return false;

  // Additional validation for messages from me
  if (msg.fromMe) {
    if (
      !msg.hasMedia &&
      msg.type !== "location" &&
      msg.type !== "chat" &&
      msg.type !== "vcard"
    ) {
      return false;
    }
  }

  return true;
};

const getMessageData = async (
  msg: WbotMessage,
  wbot: Session
): Promise<{
  messagePayload: MessagePayload;
  contactPayload: ContactPayload;
  contextPayload: WhatsappContextPayload;
  mediaPayload: MediaPayload | undefined;
}> => {
  let msgContact: WbotContact;
  let groupContact: ContactPayload | undefined;

  if (msg.fromMe) {
    msgContact = await wbot.getContactById(msg.to);
  } else {
    msgContact = await msg.getContact();
  }

  const chat = await msg.getChat();

  if (chat.isGroup) {
    let msgGroupContact;

    if (msg.fromMe) {
      msgGroupContact = await wbot.getContactById(msg.to);
    } else {
      msgGroupContact = await wbot.getContactById(msg.from);
    }

    groupContact = await convertToContactPayload(msgGroupContact, wbot);
    // the group's name is the subject the chat has now (the contact entry can keep an old one after the group is renamed)
    if (chat.name && String(chat.name).trim()) groupContact.name = String(chat.name).trim();
    groupContact.community = communityOf(chat, wbot);
  }

  const unreadMessages = msg.fromMe ? 0 : chat.unreadCount;

  const contactPayload = await convertToContactPayload(msgContact, wbot);
  // someone not saved on the phone and with no profile name in the contact: the name they show on WhatsApp travels with the message
  if (!msg.fromMe) contactPayload.name = nameOrNotify(contactPayload, (msg as any)._data?.notifyName);
  const messagePayload = await convertToMessagePayload(msg);
  const mediaPayload = await convertToMediaPayload(msg);

  const contextPayload: WhatsappContextPayload = {
    whatsappId: wbot.id!,
    unreadMessages,
    groupContact
  };

  return {
    messagePayload,
    contactPayload,
    contextPayload,
    mediaPayload
  };
};

// After a (re)connection, catches up on everything that happened while the system was offline: messages newer than
// the last one it already stored, in both directions (including what was answered from the phone). A first
// connection imports nothing here (the history has its own, silent import), and a message already stored is never
// handled twice. Chats are not marked as read on the phone.
// Updates a stored message and tells the open screens.
const markMessageChanged = async (messageId: string, patch: { isDeleted?: boolean; body?: string; isEdited?: boolean }) => {
  const found = await Message.findByPk(messageId);
  if (!found) return;
  await found.update(patch);
  const message = await Message.findByPk(messageId, {
    include: ["contact", { model: Message, as: "quotedMsg", include: ["contact"] }]
  });
  getIO().to(String(found.ticketId)).emit("appMessage", { action: "update", message });
};

// One run at a time per number. `syncedAt` is when the last run STARTED: everything older was already looked at, so the next run (every few minutes) only
// needs what came after it, and the first run after a (re)connection starts from the newest message that was stored.
const syncing = new Set<number>();
const syncedAt = new Map<number, number>();
const SYNC_MARGIN_S = 120;
// per number: the chat time (and chat) already looked at because WhatsApp was ahead of the stored messages
const gapChecked = new Map<number, Map<string, number>>();

const syncUnreadMessages = async (wbot: Session, whatsappId: number, opts: { periodic?: boolean } = {}) => {
  if (syncing.has(whatsappId)) return;
  syncing.add(whatsappId);
  const startedAt = Date.now();
  try {
    let sinceSeconds: number | null = null;
    const previous = syncedAt.get(whatsappId);
    if (previous) sinceSeconds = Math.floor(previous / 1000) - SYNC_MARGIN_S;
    else {
      const last = await Message.findOne({
        attributes: ["createdAt"],
        include: [{ model: Ticket, as: "ticket", attributes: [], where: { whatsappId }, required: true }],
        order: [["createdAt", "DESC"]]
      });
      if (last) sinceSeconds = Math.floor(last.createdAt.getTime() / 1000) - 5;
    }
    const observedAt = new Date();
    const allChats = await withTimeout(wbot.getChats(), 180000);
    for (const chat of allChats) {
      if (chat.unreadCount === 0) await syncChatRead(whatsappId, chat.id._serialized, observedAt);
    }
    // a first connection imports nothing here (the history has its own, silent import)
    if (sinceSeconds === null) {
      syncedAt.set(whatsappId, startedAt);
      return;
    }
    const since = sinceSeconds;
    // besides the time window: every chat where WhatsApp is ahead of what we hold (its last activity is newer than the newest message stored for it)
    // is looked at, whatever the window says. Each chat time is looked at once (a last event we do not store, like a call, would otherwise repeat forever).
    const stored = (await sequelize.query(
      `SELECT t."contactId", MAX(m."createdAt") AS last FROM "Messages" m JOIN "Tickets" t ON t.id = m."ticketId" WHERE t."whatsappId" = :whatsappId GROUP BY t."contactId"`,
      { replacements: { whatsappId }, type: QueryTypes.SELECT }
    )) as any[];
    const lastOf = new Map<number, number>(stored.map(r => [Number(r.contactId), new Date(r.last).getTime()]));
    const numbersOf = allChats.map(c => String(c.id?.user || "")).filter(Boolean);
    const known = new Map<string, number>();
    for (let i = 0; i < numbersOf.length; i += 500) {
      // eslint-disable-next-line no-await-in-loop
      const cs = await Contact.findAll({ where: { number: { [Op.in]: numbersOf.slice(i, i + 500) } }, attributes: ["id", "number", "isGroup"] });
      cs.forEach(c => known.set(`${c.isGroup ? "g" : "p"}:${c.number}`, c.id));
    }
    const checked = (gapChecked.get(whatsappId) || new Map<string, number>());
    gapChecked.set(whatsappId, checked);
    // While the conversations of the phone were never copied, the copy brings them (silently, as history): here they would arrive as new
    // messages, ringing and opening conversations for things that are days old. After the copy, a chat with nothing stored (a group copied
    // empty) counts from the moment of the copy.
    const conn = await Whatsapp.findByPk(whatsappId, { attributes: ["id", "historyImportedAt"] });
    const copiedAt = conn?.historyImportedAt ? new Date(conn.historyImportedAt).getTime() : null;
    const behind = (chat: any): boolean => {
      const t = (chat.timestamp || 0) * 1000;
      if (!t || copiedAt === null || checked.get(chat.id._serialized) === chat.timestamp) return false;
      const cid = known.get(`${chat.isGroup ? "g" : "p"}:${chat.id.user}`);
      return chatBehind(t, copiedAt, cid && lastOf.has(cid) ? (lastOf.get(cid) as number) : null);
    };
    const chats = allChats
      .filter(chat => !chat.id._serialized.includes("@broadcast") && !chat.id._serialized.endsWith("@newsletter") && ((chat.timestamp || 0) >= since || behind(chat)))
      .sort((a, b) => (a.timestamp || 0) - (b.timestamp || 0))
      .slice(-1000);
    if (!opts.periodic || chats.length) logger.info(`Session ${whatsappId}: ${opts.periodic ? "conferindo" : "recuperando"} mensagens de ${chats.length} conversas desde ${new Date(since * 1000).toISOString()}`);

    /* eslint-disable no-restricted-syntax */
    /* eslint-disable no-await-in-loop */
    let caught = 0;
    let failed = 0;
    for (const chat of chats) {
      // one chat that fails (a deleted group, a slow page) never stops the others
      try {
        const gap = behind(chat) && (chat.timestamp || 0) < since;
        const recent = await withTimeout(chat.fetchMessages({ limit: gap ? 60 : opts.periodic ? 40 : 100 }), 45000);
        for (const msg of recent) {
          // a chat found behind is read to the end of what was fetched; a chat inside the window only from the mark
          if ((!gap && msg.timestamp < since) || !shouldHandleMessage(msg)) continue;
          if (await Message.findByPk(msg.id.id, { attributes: ["id"] })) continue;
          const { messagePayload, contactPayload, contextPayload, mediaPayload } = await getMessageData(msg, wbot);
          await handleMessage(messagePayload, contactPayload, contextPayload, mediaPayload);
          caught += 1;
        }
        checked.set(chat.id._serialized, chat.timestamp);
      } catch (err) {
        failed += 1;
        logger.warn(`Session ${whatsappId}: não consegui conferir uma conversa (${(err as Error).message})`);
      }
    }
    // only a run that looked at everything moves the mark forward; with failures the next one starts from the same point
    if (!failed) syncedAt.set(whatsappId, startedAt);
    if (caught || failed || !opts.periodic) logger.info(`Session ${whatsappId}: recuperadas ${caught} mensagens do tempo em que ficou fora${failed ? ` (${failed} conversas não conferidas, tento de novo)` : ""} em ${Math.round((Date.now() - startedAt) / 1000)}s`);
    if (caught) getIO().emit("whatsappSync", { whatsappId, caught });
  } catch (err) {
    logger.error(err, "Error syncing messages after reconnecting");
  } finally {
    syncing.delete(whatsappId);
  }
};

const removeSession = (whatsappId: number): void => {
  try {
    const sessionIndex = sessions.findIndex(s => s.id === whatsappId);
    if (sessionIndex !== -1) {
      sessions[sessionIndex].destroy().catch(() => undefined);
      sessions.splice(sessionIndex, 1);
    }
  } catch (err) {
    logger.error(err);
  }
};

const reconnectAttempts = new Map<number, number>();
const RECONNECT_MAX_ATTEMPTS = 6;

// After the QR Code is read, WhatsApp Web must finish loading ("ready"). When it never does (little memory
// for Chromium, or a WhatsApp Web update) the screen would stay on "QR CODE" forever: this timer says so and retries.
// a number with a long history takes minutes to load WhatsApp Web (it sits at 99% for a while): giving up early restarts the browser and the load begins again
const READY_TIMEOUT_MS = Number(process.env.WHATSAPP_READY_TIMEOUT_MS) || 10 * 60 * 1000;
const readyTimers = new Map<number, NodeJS.Timeout>();
// the wait for "ready" of each number and when it began (it is renewed while the page shows loading progress, up to READY_MAX_MS)
const READY_MAX_MS = Number(process.env.WHATSAPP_READY_MAX_MS) || 30 * 60 * 1000;
const readyTimeouts = new Map<number, { fire: () => Promise<void>; since: number }>();
const clearReadyTimer = (whatsappId: number) => {
  const t = readyTimers.get(whatsappId);
  if (t) clearTimeout(t);
  readyTimers.delete(whatsappId);
  readyTimeouts.delete(whatsappId);
};
const memoryNote = () => `memória do processo ${Math.round(process.memoryUsage().rss / 1048576)} MB`;

// A number must always be receiving, in real time. Three things keep it so, besides the retries above:
//  1. every browser that was started is remembered until it is closed, so a stuck one is closed before another opens;
//  2. a session that neither shows the QR Code nor becomes ready in a few minutes (the page never loaded) is closed and tried again;
//  3. a heartbeat asks the connected session for its state: one that does not answer (frozen Chromium) is restarted.
// What the watchdog worker needs to know (see workers/WhatsappWatchdog) is exported at the end.
const clients = new Map<number, Session>();
const INIT_TIMEOUT_MS = Number(process.env.WHATSAPP_INIT_TIMEOUT_MS) || 4 * 60 * 1000;
// the first sync of a number (the phone sends every conversation) and the copy of them: the browser is not restarted for being slow then
const SYNC_GRACE_MS = Number(process.env.WHATSAPP_SYNC_GRACE_MS) || 30 * 60 * 1000;
const syncGraceUntil = new Map<number, number>();
const inSyncGrace = (id: number): boolean => (syncGraceUntil.get(id) || 0) > Date.now() || historyRunning(id);
let historyRunning: (id: number) => boolean = () => false;
import("../../../services/WbotServices/ImportHistoryService").then(m => { historyRunning = m.isHistoryRunning; }).catch(() => undefined);
const HEARTBEAT_MS = Number(process.env.WHATSAPP_HEARTBEAT_MS) || 90 * 1000;
const initTimers = new Map<number, NodeJS.Timeout>();
const heartbeats = new Map<number, NodeJS.Timeout>();
// the sessions whose "ready" event came (the page finished injecting): the others are checked by the watchdog
const readySeen = new Set<number>();
const healTried = new Map<number, number>();
const readyNudges = new Map<number, NodeJS.Timeout>();
const retrying = new Set<number>();
const clearInitTimer = (id: number) => {
  const t = initTimers.get(id);
  if (t) clearTimeout(t);
  initTimers.delete(id);
};
const clearHeartbeat = (id: number) => {
  const t = heartbeats.get(id);
  if (t) clearInterval(t);
  heartbeats.delete(id);
};
const closeClient = async (id: number): Promise<void> => {
  clearInitTimer(id);
  clearQrWatcher(id);
  lastQrAt.delete(id);
  clearHeartbeat(id);
  clearReadyTimer(id);
  const c = clients.get(id);
  clients.delete(id);
  readySeen.delete(id);
  syncedAt.delete(id);
  if (c) await Promise.race([c.destroy().catch(() => undefined), new Promise(r => setTimeout(r, 15000))]);
  // a close that timed out (or a browser that crashed half open) leaves Chromium processes alive: they piled up until the container
  // could not create any process at all
  const killed = killLeftoverBrowsers(path.join(WWEBJS_AUTH_DIR, `session-bd_${id}`));
  if (killed) logger.warn(`WhatsApp ${id}: ${killed} processos do navegador que tinham ficado abertos foram encerrados`);
};
// the API is stopping (a new version, a restart): every WhatsApp Web closes properly, so the profile of the browser is not left half written
export const closeAllWwebjsClients = async (): Promise<void> => {
  await Promise.all([...clients.keys()].map(id => closeClient(id).catch(() => undefined)));
};
const withTimeout = <T>(p: Promise<T>, ms: number): Promise<T> => Promise.race([p, new Promise<T>((_, rej) => setTimeout(() => rej(new Error("timeout")), ms))]);

// the browser of this number is gone or stuck: close it and open it again, slowing down (and finally asking a person) when it keeps failing
const retryLater = async (whatsappId: number, reason: string): Promise<void> => {
  if (retrying.has(whatsappId)) return;
  retrying.add(whatsappId);
  try {
    const row = await Whatsapp.findByPk(whatsappId);
    // turned off by a person: no new try
    if (!stillWanted(row)) return;
    await closeClient(whatsappId);
    const attempt = (reconnectAttempts.get(whatsappId) || 0) + 1;
    reconnectAttempts.set(whatsappId, attempt);
    if (attempt > RECONNECT_MAX_ATTEMPTS) {
      logger.error(`Session ${row.name}: giving up after ${attempt - 1} attempts (${reason})`);
      await row.update({ status: "DISCONNECTED", qrcode: "", statusNote: `Parou de tentar depois de ${attempt - 1} tentativas (${reason}). Clique em QR CODE para abrir de novo.` });
      getIO().emit("whatsappSession", { action: "update", session: row });
      getIO().emit("whatsappAlert", { whatsappId, name: row.name, ownerId: row.ownerId, reason });
      return;
    }
    const delay = Math.min(2000 * 2 ** (attempt - 1), 60000);
    logger.warn(`Session ${row.name}: ${reason}. Opening again in ${delay / 1000}s (attempt ${attempt})`);
    await row.update({ status: "OPENING", lastAttemptAt: new Date(), statusNote: `${reason[0].toUpperCase()}${reason.slice(1)}; abrindo de novo (tentativa ${attempt}).` });
    getIO().emit("whatsappSession", { action: "update", session: row });
    await new Promise(r => setTimeout(r, delay));
  } finally {
    retrying.delete(whatsappId);
  }
  // a session opened meanwhile (the QR Code button, the person reconnecting) is not replaced by this retry
  if (clients.has(whatsappId)) return;
  await reopenIfWanted(() => Whatsapp.findByPk(whatsappId), fresh => init(fresh));
};

// state of the sessions for the watchdog worker
export const sessionWatch = (whatsappId: number): { hasClient: boolean; live: boolean; initializing: boolean; inGrace: boolean } => ({
  hasClient: clients.has(whatsappId),
  inGrace: inSyncGrace(whatsappId),
  live: sessions.some(s => s.id === whatsappId),
  initializing: initTimers.has(whatsappId) || retrying.has(whatsappId) || readyTimers.has(whatsappId)
});

// A number that is delivering messages is connected, whatever the status in the database says. The status can lag behind (a "ready" that never fired after a
// restart, an old "qrcode" event, a change_state of WhatsApp Web) and then the alert "a conexão caiu" contradicts the messages that keep arriving in real time.
// Any event of the page proves it is alive, so the status is put right (at most once a minute per number) and the screens are told.
const aliveAt = new Map<number, number>();
const markAlive = (whatsappId: number): void => {
  const now = Date.now();
  if (now - (aliveAt.get(whatsappId) || 0) < 60000) return;
  aliveAt.set(whatsappId, now);
  Whatsapp.update({ status: "CONNECTED", qrcode: "" }, { where: { id: whatsappId, status: { [Op.ne]: "CONNECTED" } } })
    .then(async ([changed]) => {
      if (!changed) return;
      const row = await Whatsapp.findByPk(whatsappId);
      if (!row) return;
      logger.warn(`Session ${row.name}: recebendo mensagens, mas o status estava desatualizado; marcada como conectada`);
      getIO().emit("whatsappSession", { action: "update", session: row });
    })
    .catch(() => undefined);
};

// A passing state of WhatsApp Web, confirmed before it reaches the screen (see change_state)
const STATE_CHECK_MS = Number(process.env.WHATSAPP_STATE_CHECK_MS) || 90 * 1000;
const stateChecks = new Set<number>();
const confirmStateLater = (whatsapp: Whatsapp, wbot: Session, seen: string): void => {
  if (stateChecks.has(whatsapp.id)) return;
  stateChecks.add(whatsapp.id);
  setTimeout(async () => {
    if (!stateChecks.delete(whatsapp.id) || clients.get(whatsapp.id) !== wbot) return;
    const grace = inSyncGrace(whatsapp.id);
    const now = await withTimeout(wbot.getState() as Promise<string>, grace ? 60000 : 20000).then(String).catch(() => null);
    const write = stateToWrite(seen, now, grace);
    if (!write) return;
    if (write === "CONNECTED") {
      aliveAt.delete(whatsapp.id);
      markAlive(whatsapp.id);
      return;
    }
    logger.warn(`Session ${whatsapp.name}: o WhatsApp Web continua em ${write}; status atualizado`);
    await whatsapp.update({ status: write }).catch(() => undefined);
    getIO().emit("whatsappSession", { action: "update", session: whatsapp });
  }, STATE_CHECK_MS);
};

// What the page of each number looks like from inside: registered for sending, "ready" seen, the state WhatsApp Web reports and whether the helpers of
// whatsapp-web.js are injected in the page (without them nothing can be read or sent, even when the page says CONNECTED). Logged by the watchdog.
export interface SessionHealth { id: number; registered: boolean; ready: boolean; state: string | null; injected: boolean | null }
export const sessionHealth = async (): Promise<SessionHealth[]> => {
  const out: SessionHealth[] = [];
  for (const [id, wbot] of clients) {
    // eslint-disable-next-line no-await-in-loop
    const state = await withTimeout(wbot.getState() as Promise<string>, inSyncGrace(id) ? 60000 : 15000).catch(() => null);
    // eslint-disable-next-line no-await-in-loop
    const injected = await withTimeout(wbot.pupPage!.evaluate(() => typeof (window as any).WWebJS !== "undefined"), 15000).catch(() => null);
    out.push({ id, registered: sessions.some(s => s.id === id), ready: readySeen.has(id), state: state ? String(state) : null, injected });
    // connected but never "ready", or ready but the page reloaded and lost the helpers: the repair runs (it logs each step)
    if (needsHeal({ state: state ? String(state) : null, ready: readySeen.has(id), injected, starting: initTimers.has(id) || retrying.has(id) })) healInjection(id, wbot).catch(() => undefined);
  }
  return out;
};

// A page that says CONNECTED but whose "ready" never came cannot read or send anything: the events are not attached. The last steps of the start of
// whatsapp-web.js are done here one by one (each one logged with its error), so the log says which one breaks and the session still comes up when it can.
// Once every 4 minutes per number.
const healInjection = async (id: number, wbot: Session): Promise<void> => {
  if (Date.now() - (healTried.get(id) || 0) < 4 * 60000) return;
  const page = wbot.pupPage!;
  const wasReady = readySeen.has(id);
  // a ready page keeps working while its helpers are there: only a reload that lost them needs the repair
  if (wasReady && await withTimeout(page.evaluate(() => typeof (window as any).WWebJS !== "undefined"), 15000).catch(() => null) !== false) return;
  healTried.set(id, Date.now());
  const step = async (name: string, fn: () => Promise<unknown>): Promise<void> => {
    try {
      await withTimeout(fn(), 60000);
      logger.info(`Session ${id}: [reparo] ${name}: ok`);
    } catch (err) {
      logger.error(`Session ${id}: [reparo] ${name}: falhou: ${String((err as Error)?.message || err).slice(0, 300)}`);
      throw err;
    }
  };
  try {
    const hasUtils = await withTimeout(page.evaluate(() => typeof (window as any).WWebJS !== "undefined"), 15000);
    if (!hasUtils) await step("carregar utilitários", () => page.evaluate(LoadUtils));
    await step("dados da conta", async () => {
      const data = await page.evaluate(() => {
        const w = window as any;
        const me = w.require("WAWebUserPrefsMeUser");
        return { ...w.require("WAWebConnModel").Conn.serialize(), wid: (me.getMaybeMePnUser && me.getMaybeMePnUser()) || (me.getMaybeMeLidUser && me.getMaybeMeLidUser()) || (me.getMeUser && me.getMeUser()) };
      });
      (wbot as any).info = new ClientInfo(wbot as any, data);
    });
    await step("interface", async () => { (wbot as any).interface = new InterfaceController(wbot as any); });
    await step("eventos de mensagem", () => (wbot as any).attachEventListeners());
    if (wasReady) {
      // the session was already up: the helpers and the listeners are back; a second "ready" would start everything again
      logger.warn(`Session ${id}: a página recarregou e perdeu as ferramentas de envio; recarregadas à mão`);
      return;
    }
    logger.warn(`Session ${id}: a página estava conectada sem o "ready"; os recursos foram carregados à mão e o "ready" foi disparado`);
    (wbot as any).emit("ready");
  } catch (err) {
    // what the page offers instead, to know what changed in WhatsApp Web
    const keys = await withTimeout(page.evaluate(() => { const w = window as any; try { return { me: Object.keys(w.require("WAWebUserPrefsMeUser") || {}).slice(0, 40), wwebjs: typeof w.WWebJS, version: w.Debug && w.Debug.VERSION }; } catch (e) { return { erro: String(e) }; } }), 15000).catch(() => null);
    logger.error(`Session ${id}: o reparo não terminou: ${JSON.stringify(keys)}`);
  }
};

// The watchdog asks the page itself (not the database) whether it is connected, and corrects the status when WhatsApp Web says CONNECTED.
export const reconcileStatuses = async (): Promise<void> => {
  for (const [id, wbot] of clients) {
    try {
      if (initTimers.has(id) || retrying.has(id)) continue;
      const row = await Whatsapp.findByPk(id);
      const registered = sessions.some(s => s.id === id);
      if (!row || (row.status === "CONNECTED" && registered)) continue;
      // eslint-disable-next-line no-await-in-loop
      const state = await withTimeout(wbot.getState(), inSyncGrace(id) ? 60000 : 15000).catch(() => null);
      if (state !== "CONNECTED") continue;
      // the page is connected but the "ready" event never came: the session is alive, so it is registered like a ready one.
      // Without this the watchdog saw "connected but no session here" and opened a SECOND browser on the same profile, which failed and restarted everything.
      if (!registered) {
        wbot.id = id;
        sessions.push(wbot);
      }
      clearReadyTimer(id);
      clearInitTimer(id);
      reconnectAttempts.set(id, 0);
      // eslint-disable-next-line no-await-in-loop
      await healInjection(id, wbot);
      if (row.status !== "CONNECTED") {
        // eslint-disable-next-line no-await-in-loop
        await row.update({ status: "CONNECTED", qrcode: "" });
        logger.warn(`Session ${row.name}: o WhatsApp Web está conectado, mas o status do banco estava desatualizado; corrigido`);
        getIO().emit("whatsappSession", { action: "update", session: row });
      }
    } catch (err) {
      logger.warn(`reconcile of session ${id} failed: ${err}`);
    }
  }
};

// WhatsApp Web no longer forwards by the module the library used (see ForwardFallback): the copy is sent the usual way, marked as
// forwarded the same way WhatsApp marks it, so the phone of the contact shows "Encaminhada"
const FORWARDED = { isForwarded: true, forwardingScore: 1 };

// the page lost the helpers of whatsapp-web.js (a reload of WhatsApp Web): nothing reached WhatsApp, so the send is refused
// (it may be tried again once the watchdog repairs the page), never "uncertain"
// and the repair starts right away, instead of waiting for the watchdog
const refuseWithoutHelpers = (sessionId: number) => (err: unknown): never => {
  if (isMissingHelpers(err)) {
    const wbot = clients.get(sessionId);
    if (wbot) healInjection(sessionId, wbot).catch(() => undefined);
    throw new AppError("ERR_WAPP_NOT_INITIALIZED", 409);
  }
  throw err;
};

// WhatsApp Web reloads its own page now and then (often right after a number is connected). whatsapp-web.js injects its helpers again,
// but that can stop half way: the page stays CONNECTED with nothing to read or send. A minute and a half after each reload of a ready
// page the helpers are checked and, when missing, put back (healInjection does nothing when they are there).
const reloadWatched = new WeakSet<object>();
const watchReload = (id: number, wbot: Session): void => {
  const page = wbot.pupPage;
  if (!page || reloadWatched.has(page)) return;
  reloadWatched.add(page);
  page.on("framenavigated", frame => {
    if (frame.parentFrame() !== null || !readySeen.has(id)) return;
    setTimeout(() => {
      if (clients.get(id) === wbot) healInjection(id, wbot).catch(() => undefined);
    }, 90000).unref?.();
  });
};

const sendMessage = async (
  sessionId: number,
  to: string,
  body: string,
  options?: SendMessageOptions
): Promise<ProviderMessage> => {
  const wbot = getWbot(sessionId);

  const quotedMsgSerializedId = options?.quotedMessageId
    ? getSerializedMessageId(
        to,
        Boolean(options?.quotedMessageFromMe),
        options?.quotedMessageId
      )
    : "";

  const sentMessage = await wbot.sendMessage(to, body, {
    quotedMessageId: quotedMsgSerializedId,
    linkPreview: options?.linkPreview,
    ...(options?.forwarded ? { extra: FORWARDED } : {})
  } as any).catch(refuseWithoutHelpers(sessionId));

  return convertToProviderMessage(sentMessage);
};

const sendPoll = async (
  sessionId: number,
  to: string,
  title: string,
  options: string[],
  multiple: boolean
): Promise<ProviderMessage> => {
  const sent = await getWbot(sessionId).sendMessage(to, new Poll(title, options, { allowMultipleAnswers: multiple } as any));
  return convertToProviderMessage(sent);
};

const sendMedia = async (
  sessionId: number,
  to: string,
  media: ProviderMediaInput,
  options?: SendMediaOptions
): Promise<ProviderMessage> => {
  const wbot = getWbot(sessionId);

  const messageMedia = media.path
    ? MessageMedia.fromFilePath(media.path)
    : new MessageMedia(
        media.mimetype,
        media.data?.toString("base64") || "",
        media.filename
      );
  if (media.displayName) messageMedia.filename = media.displayName;

  const mediaOptions: MessageSendOptions = {
    caption: options?.caption,
    sendAudioAsVoice: options?.sendAudioAsVoice,
    quotedMessageId: options?.quotedMessageId
  };

  if (options?.sendMediaAsSticker) {
    // a sticker has no caption; WhatsApp Web turns the image into the sticker format by itself
    (mediaOptions as any).sendMediaAsSticker = true;
    delete mediaOptions.caption;
  } else if (options?.sendVideoAsGif && messageMedia.mimetype.startsWith("video/")) {
    (mediaOptions as any).sendVideoAsGif = true;
  } else if (
    messageMedia.mimetype.startsWith("image/") &&
    !/^.*\.(jpe?g|png|gif)?$/i.exec(media.filename)
  ) {
    mediaOptions.sendMediaAsDocument = options?.sendMediaAsDocument || true;
  }

  if (options?.forwarded) (mediaOptions as any).extra = FORWARDED;
  const sentMessage = await wbot.sendMessage(to, messageMedia, mediaOptions).catch(refuseWithoutHelpers(sessionId));
  return convertToProviderMessage(sentMessage);
};

const checkNumber = async (
  sessionId: number,
  number: string
): Promise<string> => {
  const wbot = getWbot(sessionId);
  const validNumber = await wbot.getNumberId(`${number}@c.us`);

  return validNumber?.user || "";
};

const getProfilePicUrl = async (
  sessionId: number,
  number: string
): Promise<string> => {
  const wbot = getWbot(sessionId);
  const profilePicUrl = await wbot.getProfilePicUrl(`${number}@c.us`);
  return profilePicUrl;
};

const getChatPicUrl = async (sessionId: number, chatId: string): Promise<string | undefined> => {
  const wbot = getWbot(sessionId);
  const url = await wbot.getProfilePicUrl(chatId);
  return url || undefined;
};

const sendSeen = async (sessionId: number, chatId: string): Promise<void> => {
  const wbot = getWbot(sessionId);
  const chat = await wbot.getChatById(chatId);
  await chat.sendSeen();
};

const sendTyping = async (sessionId: number, chatId: string): Promise<void> => {
  try {
    const wbot = getWbot(sessionId);
    const chat = await wbot.getChatById(chatId);
    await chat.sendStateTyping();
  } catch (err) {
    logger.debug(`typing indicator not sent: ${err}`);
  }
};

const sendRecording = async (sessionId: number, chatId: string): Promise<void> => {
  try {
    const wbot = getWbot(sessionId);
    const chat = await wbot.getChatById(chatId);
    await chat.sendStateRecording();
  } catch (err) {
    logger.debug(`recording indicator not sent: ${err}`);
  }
};

const listGroups = async (sessionId: number) => {
  const wbot = getWbot(sessionId);
  const chats = await wbot.getChats();
  return chats
    .filter(chat => chat.isGroup)
    .map((chat: any) => ({
      id: String(chat.id.user),
      name: chat.name || chat.id.user,
      participants: (chat.participants || []).length
    }))
    .sort((a, b) => a.name.localeCompare(b.name, "pt-BR"));
};

// What a message looks like when its file is not copied: a short label, so the conversation still reads fully.
const HISTORY_LABELS: Record<string, string> = {
  image: "📷 Imagem",
  video: "🎥 Vídeo",
  audio: "🎤 Áudio",
  ptt: "🎤 Áudio",
  document: "📄 Documento",
  sticker: "Figurinha",
  location: "📍 Localização",
  vcard: "👤 Contato",
  multi_vcard: "👤 Contatos",
  poll_creation: "📊 Enquete"
};

// two chats at a time: the page also has to keep receiving the phone's sync (more than this froze it, and the phone said "sync stopped")
const IMPORT_PARALLEL = Number(process.env.WHATSAPP_IMPORT_PARALLEL || 2);
const IMPORT_CHAT_TIMEOUT_MS = Number(process.env.WHATSAPP_IMPORT_CHAT_TIMEOUT_MS || 25000);

// The pictures of the chats copied, after the copy, a few at a time (never in the way of the copy itself)
const fillPictures = async (wbot: Session, chats: any[]): Promise<void> => {
  await eachLimited(chats, 3, async chat => {
    try {
      const contact = await withTimeout(wbot.getContactById(chat.id._serialized), 10000);
      const url = await getProfilePic(contact);
      if (!url) return;
      const number = chat.isGroup ? chat.id._serialized.split("@")[0] : onlyDigits(chat.id.user);
      const found = await Contact.findOne({ where: { number } as any, attributes: ["id", "profilePicUrl"] });
      if (found && !found.getDataValue("profilePicUrl")) await found.update({ profilePicUrl: url });
    } catch (e) {
      /* a picture that does not come is not a problem */
    }
  });
};

// the preview of the choice of the history (ESP-016): the private chats of the phone with activity in the period, without reading any message
const countChatsSince = async (sessionId: number, sinceSec: number): Promise<number> => {
  const chats: any[] = await withTimeout(getWbot(sessionId).getChats(), 60000);
  return chats.filter(chat => {
    const id = chat.id._serialized;
    if (id.includes("@broadcast") || chat.id.server === "newsletter" || chat.isGroup) return false;
    return !sinceSec || (chat.timestamp || 0) >= sinceSec;
  }).length;
};

const importChats = async (
  sessionId: number,
  options: HistoryOptions,
  onChat: (chat: ProviderHistoryChat) => Promise<void>,
  onProgress?: (done: number, total: number) => void
): Promise<ImportSummary> => {
  const wbot = getWbot(sessionId);
  const only = options.onlyChatIds && options.onlyChatIds.length ? new Set(options.onlyChatIds) : null;
  // one or a few chats asked by name are read directly (the whole list of a number with hundreds of chats is heavy)
  const all: any[] = only
    ? ((await Promise.all(Array.from(only).map(id => withTimeout(wbot.getChatById(id), 20000).catch(() => null)))).filter(Boolean) as any[])
    : options.waitForSync
      ? await settledChats(wbot)
      : await withTimeout(wbot.getChats(), 9 * 60 * 1000);
  const chats = all
    .filter(chat => {
      const id = chat.id._serialized;
      if (id.includes("@broadcast") || chat.id.server === "newsletter") return false;
      if (only && !only.has(id)) return false;
      return options.includeGroups || !chat.isGroup;
    })
    .sort((a, b) => (b.timestamp || 0) - (a.timestamp || 0));

  // what one chat becomes: its contact (with the name saved on the phone), its latest messages, and for groups who wrote each one
  const read = async (chat: any): Promise<ProviderHistoryChat | null> => {
    const contact = await wbot.getContactById(chat.id._serialized);
    const payload = await convertToContactPayload(contact, wbot, { withPic: false });
    const raw: WbotMessage[] = await chat.fetchMessages({ limit: options.perChat });
    const authors = new Map<string, { name: string; number: string; lid?: string }>();
    const authorOf = async (m: WbotMessage) => {
      if (!chat.isGroup || m.fromMe) return undefined;
      const id = (m as any).author || (m as any).participant;
      if (!id) return undefined;
      if (!authors.has(id)) {
        try {
          const c = await convertToContactPayload(await wbot.getContactById(id), wbot, { withPic: false });
          authors.set(id, { name: c.name, number: c.number, lid: c.lid });
        } catch (err) {
          // the author could not be read: an internal id (LID) is kept as such, never as a phone number
          const user = String(id).split("@")[0];
          const isLid = String(id).endsWith("@lid");
          authors.set(id, { name: nameOrNotify({ name: isLid ? "" : user, number: isLid ? "" : user }, (m as any)._data?.notifyName), number: isLid ? "" : user, ...(isLid ? { lid: user } : {}) });
        }
      }
      return authors.get(id);
    };
    const messages: ProviderHistoryChat["messages"] = [];
    for (const m of raw) {
      if (m.from === "status@broadcast" || m.to === "status@broadcast") continue;
      const body = (m.body && (m.type === "chat" || m.hasMedia) ? m.body : "") || HISTORY_LABELS[m.type] || "";
      if (!body) continue;
      // eslint-disable-next-line no-await-in-loop
      messages.push({ id: m.id.id, body, fromMe: m.fromMe, timestamp: m.timestamp, ack: mapMessageAck(m.ack), type: m.type, author: await authorOf(m), forwarded: !!(m as any).isForwarded });
    }
    // a person's chat with nothing in it is left out; a group stays even empty (it is part of the number, as on the phone)
    if (!messages.length && !chat.isGroup) return null;
    return {
      chatId: chat.id._serialized,
      isGroup: chat.isGroup,
      pinned: !!(chat as any).pinned,
      archived: !!chat.archived,
      timestamp: chat.timestamp || undefined,
      unreadCount: Number(chat.unreadCount) > 0 ? Number(chat.unreadCount) : 0,
      community: chat.isGroup ? communityOf(chat, wbot) : undefined,
      name: chat.name || payload.name,
      contact: { name: chat.isGroup ? chat.name || payload.name : payload.name, number: payload.number, lid: payload.lid, isGroup: chat.isGroup },
      messages
    };
  };

  let done = 0;
  let empty = 0;
  let failed = 0;
  const later: any[] = [];
  const copy = async (chat: any, lastTry: boolean) => {
    let item: ProviderHistoryChat | null = null;
    try {
      // a slow chat (a huge group, a page that froze) never holds the others: it waits for a second try at the end
      item = await withTimeout(read(chat), IMPORT_CHAT_TIMEOUT_MS);
    } catch (err) {
      if (!lastTry) { later.push(chat); return; }
      failed += 1;
      logger.warn(`History: could not copy chat ${chat.id._serialized}: ${err}`);
      item = undefined as any;
    }
    if (item) {
      try {
        await onChat(item);
      } catch (err) {
        failed += 1;
        logger.warn(`History: could not save chat ${chat.id._serialized}: ${err}`);
      }
    } else if (item === null) {
      // a person's chat with no message in it (only WhatsApp system lines) is left out on purpose
      empty += 1;
    }
    done += 1;
    if (onProgress && (done % 10 === 0 || done === chats.length)) onProgress(done, chats.length);
  };
  // (a chat asked by name, the scroll or a contact opened by hand, is not tried again: past 25 s the reading stops there)
  await eachLimited(chats, IMPORT_PARALLEL, chat => copy(chat, !!only));
  await eachLimited(later, 2, chat => copy(chat, true));
  // the pictures come afterwards, in the background
  if (!only) fillPictures(wbot, chats.slice(0, 500)).catch(() => undefined);
  return { phoneTotal: all.length, considered: chats.length, empty, failed };
};

const sendReaction = async (
  sessionId: number,
  chatId: string,
  messageId: string,
  fromMe: boolean,
  emoji: string
): Promise<void> => {
  const wbot = getWbot(sessionId);
  // same lookup as delete/edit: direct id first, then the recent messages of the chat (history copies, lid chats...)
  const message = await findMessage(wbot, chatId, messageId, fromMe);
  if (!message) throw new AppError("ERR_MESSAGE_NOT_ON_PHONE", 404);
  try {
    await message.react(emoji);
  } catch (err) {
    throw new AppError("ERR_REACTION_FAILED", 400);
  }
};

const fetchChatMessages = async (
  sessionId: number,
  chatId: string,
  limit = 100
): Promise<ProviderMessage[]> => {
  const wbot = getWbot(sessionId);
  const chat = await wbot.getChatById(chatId);
  const messages = await chat.fetchMessages({ limit });

  return messages.map(convertToProviderMessage);
};

const getAbout = async (sessionId: number, chatId: string): Promise<string | undefined> => {
  const wbot = getWbot(sessionId);
  const contact = await wbot.getContactById(chatId);
  const about = await contact.getAbout();
  return about ? String(about) : undefined;
};

const getContacts = async (sessionId: number): Promise<ProviderContact[]> => {
  const wbot = getWbot(sessionId);
  const contacts = await wbot.getContacts();

  // People saved in the phone's address book: marked as "my contact" or carrying a name typed on the phone.
  // Groups, channels, statuses and yourself are never imported.
  const saved = contacts.filter(
    contact =>
      !contact.isGroup &&
      !contact.isMe &&
      contact.id.server !== "status" &&
      (contact.isMyContact || !!contact.name)
  );

  const lids = saved
    .filter(contact => contact.id.server === "lid")
    .map(contact => contact.id._serialized);
  const phones = await resolvePhones(wbot, lids);

  const result: ProviderContact[] = [];
  saved.forEach(contact => {
    const isLid = contact.id.server === "lid";
    const phone = isLid
      ? phones.get(contact.id._serialized) || ""
      : onlyDigits(contact.id.user);
    if (!isPhoneNumber(phone)) return;
    result.push({
      id: phone,
      name: contact.name || contact.pushname,
      pushname: contact.pushname,
      number: phone,
      lid: isLid ? contact.id.user : undefined,
      profilePicUrl: undefined,
      isGroup: false
    });
  });

  const stats = {
    total: contacts.length,
    saved: saved.length,
    lidOnly: lids.length,
    withPhone: result.length
  };
  logger.info(
    `Session ${sessionId}: ${stats.total} contacts on WhatsApp, ${stats.saved} saved in the phone, ${stats.lidOnly} identified only by the internal id, ${stats.withPhone} with a usable phone number`
  );

  return Object.assign(result, { stats });
};

// Every person this number knows, saved or not, with the names WhatsApp has for them (the address book's and the profile's). Used to
// put a name on the contacts of the system that are still only a number (CompletePhoneNames); nobody is created from this list.
const getPhoneNames = async (sessionId: number): Promise<PhoneName[]> => {
  const wbot = getWbot(sessionId);
  const contacts = await wbot.getContacts();
  return contacts
    .filter(contact => !contact.isGroup && !contact.isMe && contact.id.server !== "status" && contact.id.server !== "broadcast")
    .map(contact => {
      const isLid = contact.id.server === "lid";
      return {
        number: isLid ? undefined : onlyDigits(contact.id.user),
        lid: isLid ? contact.id.user : undefined,
        name: contact.name || undefined,
        pushname: contact.pushname || undefined,
        verifiedName: (contact as any).verifiedName || undefined
      };
    })
    .filter(p => p.name || p.pushname || p.verifiedName);
};

// When a number connects: its address book and the names of the people it talks to come to the system (CompletePhoneNames: the company's
// numbers and the administrators' bring the whole address book; the own number of a consultant or tutor only names who already talks to
// it, because its address book is personal). And while its conversations were never copied, they are: everything the phone has
// (people, groups, communities), silently, as history for whoever owns the number (ImportHistoryService.autoImportHistory waits for
// WhatsApp Web to finish receiving the chats and tries again when nothing came).
const afterConnection = async (whatsapp: Whatsapp, copyHistory: boolean) => {
  try {
    // WhatsApp Web needs a moment to load after "ready" (the copy itself waits until the list of chats stops growing)
    await new Promise(resolve => setTimeout(resolve, 5000));

    const { syncPhoneContacts } = await import("../../../services/WbotServices/CompletePhoneNames");
    await syncPhoneContacts(whatsapp).catch(err => logger.warn(`Session ${whatsapp.name}: contacts of the phone not read: ${err}`));

    if (!copyHistory) return;
    const { autoImportHistory } = await import("../../../services/WbotServices/ImportHistoryService");
    const report = await autoImportHistory(whatsapp);
    if (report) logger.info(`Session ${whatsapp.name}: ${report.chats} conversas copiadas do celular (${report.messages} mensagens)`);
  } catch (err) {
    logger.error(err, "Could not import contacts and history after connecting");
  }
};

// "desconectar" (see SafeLogout): whatever the logout of WhatsApp Web says, the browser is closed, the saved login is put aside (the next
// start shows a new QR Code) and the number is marked as disconnected
const logout = async (sessionId: number): Promise<void> => {
  const wbot: any = sessions.find(s => s.id === sessionId) || clients.get(sessionId) || null;
  // unlink first and wait for WhatsApp to confirm, so the phone drops the device too (see unlinkDevice); the cleanup closes the browser
  const unlink = wbot ? {
    logout: async () => {
      const done = await unlinkDevice(wbot.pupPage);
      if (!done) logger.warn(`Session ${sessionId}: o WhatsApp Web não confirmou a saída; se o aparelho continuar no celular, remova por lá`);
    }
  } : null;
  return safeLogout(unlink, async () => {
    loggedOut.delete(sessionId);
    removeSession(sessionId);
    reconnectAttempts.delete(sessionId);
    await closeClient(sessionId).catch(() => undefined);
    setAsideLogin(sessionId, "desconectado por uma pessoa");
    const row = await Whatsapp.findByPk(sessionId);
    if (row) {
      await row.update({ status: "DISCONNECTED", session: "", qrcode: "" } as any);
      getIO().emit("whatsappSession", { action: "update", session: row });
    }
  }, m => logger.warn(`Session ${sessionId}: ${m}`));
};

// The id WhatsApp keeps for a message depends on how the chat is addressed (phone or internal id), so building it
// by hand often misses. Fall back to searching the latest messages of the chat for the short id we store.
const findMessage = async (
  wbot: Session,
  chatId: string,
  messageId: string,
  fromMe: boolean
): Promise<WbotMessage | null> => {
  const direct = await wbot
    .getMessageById(getSerializedMessageId(chatId, fromMe, messageId))
    .catch(() => null);
  if (direct) return direct;

  const chat = await wbot.getChatById(chatId).catch(() => null);
  if (!chat) return null;
  // most of the time the message is among the last few: look there first, the long scan is the last resort
  const latest = await chat.fetchMessages({ limit: 60 });
  const quick = latest.find(m => m.id.id === messageId);
  if (quick) return quick;
  const recent = await chat.fetchMessages({ limit: 400 });
  return recent.find(m => m.id.id === messageId) || null;
};

// Who each WhatsApp id is, as the phone knows them: the phone number (an internal id, LID, is never shown as a phone) and the name
// (saved on the phone, else the profile name, else the verified business name). A few at a time: a big group has hundreds.
export interface PersonOnPhone { id: string; key: string; isLid: boolean; phone: string; name: string }
const describePeople = async (wbot: Session, ids: string[]): Promise<Map<string, PersonOnPhone>> => {
  const unique = [...new Set(ids.filter(Boolean))];
  const lids = unique.filter(id => id.endsWith("@lid"));
  const phones = lids.length ? await resolvePhones(wbot, lids) : new Map<string, string>();
  const out = new Map<string, PersonOnPhone>();
  for (let i = 0; i < unique.length; i += 25) {
    // eslint-disable-next-line no-await-in-loop
    await Promise.all(unique.slice(i, i + 25).map(async id => {
      const isLid = id.endsWith("@lid");
      const key = id.split("@")[0];
      const phone = isLid ? phones.get(id) || "" : onlyDigits(key);
      let name = "";
      try {
        const c: any = await withTimeout(wbot.getContactById(id), 5000);
        name = String(c?.name || c?.pushname || c?.verifiedName || "").trim();
      } catch (err) { /* no name: the screen shows the phone */ }
      out.set(id, { id, key, isLid, phone: isPhoneNumber(phone) ? phone : "", name });
    }));
  }
  return out;
};

const getGroupInfo = async (
  sessionId: number,
  chatId: string
): Promise<{ name: string; description: string; createdAt?: number; participants: { id: string; key: string; isLid: boolean; phone: string; name: string; isAdmin: boolean; isSuperAdmin: boolean }[] } | null> => {
  const wbot = getWbot(sessionId);
  const chat: any = await wbot.getChatById(chatId).catch(() => null);
  if (!chat || !chat.isGroup) return null;
  const list: any[] = chat.participants || [];
  const people = await describePeople(wbot, list.map((p: any) => p.id?._serialized || ""));
  return {
    name: chat.name,
    description: chat.description || "",
    createdAt: chat.createdAt ? Math.floor(new Date(chat.createdAt).getTime() / 1000) : undefined,
    participants: list.map((p: any) => {
      const id = p.id?._serialized || "";
      const who = people.get(id) || { key: id.split("@")[0], isLid: id.endsWith("@lid"), phone: "", name: "" };
      return { id, key: who.key, isLid: who.isLid, phone: who.phone, name: who.name, isAdmin: !!(p.isAdmin || p.isSuperAdmin), isSuperAdmin: !!p.isSuperAdmin };
    })
  };
};

// "Dados da mensagem" of a message sent from this number: who received it, who read it and who listened (voice), with the time of
// each, as the phone shows it (WhatsApp keeps this only for messages you sent)
const getMessageInfo = async (
  sessionId: number,
  chatId: string,
  messageId: string
): Promise<{ delivery: Array<PersonOnPhone & { t: number }>; read: Array<PersonOnPhone & { t: number }>; played: Array<PersonOnPhone & { t: number }>; deliveryRemaining: number; readRemaining: number; playedRemaining: number } | null> => {
  const wbot = getWbot(sessionId);
  const message: any = await findMessage(wbot, chatId, messageId, true).catch(() => null);
  if (!message || typeof message.getInfo !== "function") return null;
  const info: any = await withTimeout(message.getInfo(), 15000).catch(() => null);
  if (!info) return null;
  const idOf = (x: any) => (x?.id?._serialized || x?.id || "") as string;
  const all = [...(info.delivery || []), ...(info.read || []), ...(info.played || [])].map(idOf);
  const people = await describePeople(wbot, all);
  const list = (arr: any[]) => (arr || []).map(x => {
    const id = idOf(x);
    const who = people.get(id) || { id, key: id.split("@")[0], isLid: id.endsWith("@lid"), phone: "", name: "" };
    return { ...who, t: Number(x?.t) || 0 };
  });
  return {
    delivery: list(info.delivery), read: list(info.read), played: list(info.played),
    deliveryRemaining: Number(info.deliveryRemaining) || 0, readRemaining: Number(info.readRemaining) || 0, playedRemaining: Number(info.playedRemaining) || 0
  };
};

// Forwards a message the phone has to another chat of the same number, the way the phone does ("Encaminhada" on the other side, the
// file is not uploaded again). null: the message is not on the phone (nothing was sent). The id of the copy is looked up in the
// destination chat right after (the library does not return it); when it cannot be found, the copy arrives by message_create.
const forwardMessage = async (
  sessionId: number,
  fromChatId: string,
  messageId: string,
  fromMe: boolean,
  toChatId: string
): Promise<{ id: string | null } | null> => {
  const wbot = getWbot(sessionId);
  const message: any = await findMessage(wbot, fromChatId, messageId, fromMe).catch(() => null);
  if (!message || typeof message.forward !== "function") return null;
  const startedAt = Math.floor(Date.now() / 1000) - 2;
  try {
    await withTimeout(message.forward(toChatId), 30000);
  } catch (err) {
    // WhatsApp Web no longer has the module the library forwards with: nothing went, the copy is sent the usual way (see ForwardFallback)
    if (forwardUnavailable(err)) {
      logger.warn(`forward: o encaminhar do WhatsApp Web não está disponível (${(err as Error).message}); a cópia vai pelo envio comum`);
      return null;
    }
    throw err;
  }
  for (let i = 0; i < 4; i += 1) {
    // eslint-disable-next-line no-await-in-loop
    await new Promise(r => setTimeout(r, 600));
    try {
      // eslint-disable-next-line no-await-in-loop
      const chat: any = await wbot.getChatById(toChatId);
      // eslint-disable-next-line no-await-in-loop
      const last: any[] = await withTimeout(chat.fetchMessages({ limit: 5 }), 8000) as any[];
      const copy = (last || []).reverse().find(m => m.fromMe && m.isForwarded && Number(m.timestamp) >= startedAt);
      if (copy) return { id: copy.id.id };
    } catch (err) { /* the copy is stored when WhatsApp reports it */ }
  }
  return { id: null };
};

const getMessageAck = async (
  sessionId: number,
  chatId: string,
  messageId: string,
  fromMe: boolean
): Promise<number | null> => {
  const message = await findMessage(getWbot(sessionId), chatId, messageId, fromMe).catch(() => null);
  return message ? mapMessageAck(message.ack) : null;
};

const downloadMessageMedia = async (
  sessionId: number,
  chatId: string,
  messageId: string,
  fromMe: boolean
): Promise<{ filename: string; mimetype: string; data: string; isGif?: boolean } | null> => {
  const message = await findMessage(getWbot(sessionId), chatId, messageId, fromMe);
  if (!message || !message.hasMedia) {
    logger.warn(`Media on demand (${messageId}): ${!message ? "the message was not found on the phone's WhatsApp" : "the message carries no file"}`);
    return null;
  }
  let media: any = null;
  try {
    media = await withTimeout(message.downloadMedia(), 90000);
  } catch (err) {
    logger.warn(`Media on demand (${messageId}) failed: ${(err as Error).message}`);
    return null;
  }
  if (!media) {
    logger.warn(`Media on demand (${messageId}) came back empty: ${await whyNoMedia(message)}`);
    return null;
  }
  return { filename: media.filename || "", mimetype: media.mimetype, data: media.data, isGif: !!(message as any)._data?.isGif };
};

const deleteMessage = async (
  sessionId: number,
  chatId: string,
  messageId: string,
  fromMe: boolean
): Promise<void> => {
  const wbot = getWbot(sessionId);
  const message = await findMessage(wbot, chatId, messageId, fromMe);
  if (!message) throw new AppError("ERR_MESSAGE_NOT_ON_PHONE", 404);
  await message.delete(true);
};

// "apagar para mim" (whatsapp-web.js Message.delete(false) = Cmd.sendDeleteMsgs): the copy of a message this number sent leaves the history of
// this number only; the person who received it keeps it, and the record of the CRM stays (only message_revoke_everyone is handled here)
const deleteForMe = async (sessionId: number, chatId: string, messageId: string): Promise<void> => {
  const wbot = getWbot(sessionId);
  const message = await findMessage(wbot, chatId, messageId, true);
  if (!message) throw new AppError("ERR_MESSAGE_NOT_ON_PHONE", 404);
  await message.delete(false);
};

const editMessage = async (
  sessionId: number,
  chatId: string,
  messageId: string,
  fromMe: boolean,
  body: string
): Promise<void> => {
  const wbot = getWbot(sessionId);
  const message = await findMessage(wbot, chatId, messageId, fromMe);
  if (!message) throw new AppError("ERR_MESSAGE_NOT_ON_PHONE", 404);
  const edited = await message.edit(body);
  if (!edited) throw new AppError("ERR_EDIT_NOT_ALLOWED", 400);
};

// A container that was stopped (deploy, restart) leaves Chromium's "profile in use" markers behind, tied to the old
// container's hostname. The next start then refuses to open the saved session. Only one process owns each
// session here (leader lock), so the markers are always stale at this point.
const clearStaleBrowserLocks = (whatsappId: number): void => {
  const profile = path.join(WWEBJS_AUTH_DIR, `session-bd_${whatsappId}`);
  ["SingletonLock", "SingletonCookie", "SingletonSocket"].forEach(name => {
    try {
      fs.rmSync(path.join(profile, name), { force: true });
    } catch (err) {
      logger.warn(`Could not remove ${name} of session ${whatsappId}`);
    }
  });
};

const setAsideLogin = (whatsappId: number, why: string): boolean => setAsideLoginIn(WWEBJS_AUTH_DIR, whatsappId, why, (m: string) => logger.warn(m));
// numbers logged out by WhatsApp: their saved login is put aside before the next start
const loggedOut = new Set<number>();

// A QR Code that stops renewing (the page lost its connection to WhatsApp and stays on "abrindo") can no longer be read: the phone keeps "loading"
// and never connects, while the screen still shows it. A QR Code (or a pairing code, every 150 s) older than this opens the page again.
const lastQrAt = new Map<number, number>();
const qrWatchers = new Map<number, NodeJS.Timeout>();
const clearQrWatcher = (id: number) => {
  const t = qrWatchers.get(id);
  if (t) clearInterval(t);
  qrWatchers.delete(id);
};

// Two starts of the same number at once (a retry and the QR Code button, a reconnect and the watchdog) would open two browsers on the same
// login folder: the QR Code read by the phone authenticates both and WhatsApp logs the device out right away. One start at a time per number.
const starting = new Map<number, Promise<void>>();
const init = (whatsapp: Whatsapp): Promise<void> => {
  const running = starting.get(whatsapp.id);
  if (running) return running;
  const p = initOnce(whatsapp).finally(() => {
    if (starting.get(whatsapp.id) === p) starting.delete(whatsapp.id);
  });
  starting.set(whatsapp.id, p);
  return p;
};

const initOnce = async (whatsapp: Whatsapp): Promise<void> => {
  let created: Session | null = null;
  try {
    // a browser that was left behind (stuck, or from a session that never got to "ready") is closed before a new one opens
    await closeClient(whatsapp.id);
    removeSession(whatsapp.id);
    // WhatsApp logged this device out: its saved login would only keep the page on "abrindo"
    if (loggedOut.delete(whatsapp.id)) setAsideLogin(whatsapp.id, "o WhatsApp desconectou este aparelho");

    const io = getIO();
    const sessionName = whatsapp.name;

    const args: string = process.env.CHROME_ARGS || "";

    clearStaleBrowserLocks(whatsapp.id);

    const wbot: Session = new Client({
      authStrategy: new LocalAuth({ clientId: `bd_${whatsapp.id}`, dataPath: WWEBJS_AUTH_DIR }),
      // the version of WhatsApp Web pinned by WWEBJS_WEB_VERSION (nothing here without it: the live page, as before)
      ...webVersionOptions(),
      // a number typed by the person: WhatsApp gives a code to type on the phone instead of the QR Code to read
      ...(whatsapp.pairingPhone ? { pairWithPhoneNumber: { phoneNumber: whatsapp.pairingPhone, showNotification: true, intervalMs: 150000 } } : {}),
      puppeteer: {
        executablePath: process.env.CHROME_BIN || undefined,
        browserWSEndpoint: process.env.CHROME_WS || undefined,
        // a number with hundreds of chats answers the list of chats slowly while the phone is still sending them: the default 3 minutes
        // of the browser protocol cut the copy ("Runtime.callFunctionOn timed out")
        protocolTimeout: Number(process.env.WHATSAPP_PROTOCOL_TIMEOUT_MS) || 10 * 60 * 1000,
        args: [
          "--no-sandbox",
          "--disable-setuid-sandbox",
          "--disable-dev-shm-usage",
          "--disable-accelerated-2d-canvas",
          "--no-first-run",
          "--no-zygote",
          "--disable-gpu",
          // lighter and faster on a small server: nothing the WhatsApp session does not need
          "--disable-extensions",
          "--disable-background-networking",
          "--disable-default-apps",
          "--disable-sync",
          "--disable-translate",
          "--metrics-recording-only",
          "--mute-audio",
          "--no-default-browser-check",
          "--disable-features=Translate,MediaRouter,OptimizationHints,BackForwardCache",
          ...args.split(" ")
        ]
      }
    });

    // every destroy() of this browser (the library's own, the disconnection, closeClient, removeSession) closes it once
    destroyOnce(wbot);
    clients.set(whatsapp.id, wbot);
    created = wbot;
    // the page must show the QR Code or become ready: a browser that does neither in a few minutes is stuck
    initTimers.set(
      whatsapp.id,
      setTimeout(() => {
        initTimers.delete(whatsapp.id);
        logger.error(`Session: ${sessionName} não abriu em ${INIT_TIMEOUT_MS / 1000}s (${memoryNote()})`);
        whatsapp.update({ status: "TIMEOUT", statusNote: "A página do WhatsApp não abriu no servidor; abrindo de novo." }).then(() => getIO().emit("whatsappSession", { action: "update", session: whatsapp })).catch(() => undefined);
        retryLater(whatsapp.id, "a página do WhatsApp não carregou").catch(err => logger.error(err, "retry after a stuck start failed"));
      }, INIT_TIMEOUT_MS)
    );

    // the QR Code on the screen must keep renewing until it is read: one that stopped is dead, so the page is opened again
    const watchQr = () => {
      if (qrWatchers.has(whatsapp.id)) return;
      const timer: NodeJS.Timeout = setInterval(() => {
          // this browser was replaced: only its own timer stops (the new one has its own)
          if (clients.get(whatsapp.id) !== wbot) { clearInterval(timer); if (qrWatchers.get(whatsapp.id) === timer) qrWatchers.delete(whatsapp.id); return; }
          const stale = qrIsStale({ lastQrAt: lastQrAt.get(whatsapp.id), ready: readySeen.has(whatsapp.id), authenticated: readyTimers.has(whatsapp.id) || readyNudges.has(whatsapp.id), now: Date.now() });
          if (!stale || retrying.has(whatsapp.id)) return;
          clearQrWatcher(whatsapp.id);
          logger.warn(`Session: ${sessionName} o QR Code parou de se renovar há ${Math.round((Date.now() - (lastQrAt.get(whatsapp.id) || 0)) / 60000)} min; abrindo a página de novo`);
          retryLater(whatsapp.id, "o QR Code parou de se renovar (a página do WhatsApp ficou parada)").catch(err => logger.error(err, "retry after a stale QR failed"));
        }, 30000);
      qrWatchers.set(whatsapp.id, timer);
    };

    wbot.on("qr", async qr => {
      // waiting for someone to read the QR Code is normal: nothing is stuck
      clearInitTimer(whatsapp.id);
      logger.info("Session:", sessionName);
      qrCode.generate(qr, { small: true });
      lastQrAt.set(whatsapp.id, Date.now());
      watchQr();
      await whatsapp.update({ qrcode: qr, status: "qrcode", retries: 0, statusNote: "Aguardando a leitura do QR Code no celular (WhatsApp → Aparelhos conectados)." });

      const sessionIndex = sessions.findIndex(s => s.id === whatsapp.id);
      if (sessionIndex === -1) {
        wbot.id = whatsapp.id;
        sessions.push(wbot);
      }

      io.emit("whatsappSession", {
        action: "update",
        session: whatsapp
      });
    });

    // the pairing code (8 characters): the same screen of the QR Code shows it; the phone types it in WhatsApp → Aparelhos conectados
    wbot.on("code", async (code: string) => {
      clearInitTimer(whatsapp.id);
      logger.info(`Session: ${sessionName} código de pareamento gerado`);
      lastQrAt.set(whatsapp.id, Date.now());
      watchQr();
      await whatsapp.update({ qrcode: `code:${code}`, status: "qrcode", retries: 0, statusNote: "Aguardando o código no celular (WhatsApp → Aparelhos conectados → Conectar com número)." });
      if (sessions.findIndex(s => s.id === whatsapp.id) === -1) {
        wbot.id = whatsapp.id;
        sessions.push(wbot);
      }
      io.emit("whatsappSession", { action: "update", session: whatsapp });
    });

    wbot.on("authenticated", async () => {
      logger.info(`Session: ${sessionName} AUTHENTICATED (QR Code lido, carregando o WhatsApp Web; ${memoryNote()})`);
      try {
        clearQrWatcher(whatsapp.id);
        await whatsapp.update({ status: "OPENING", lastAttemptAt: new Date(), qrcode: "", statusNote: "QR Code lido; carregando as conversas do WhatsApp Web (pode levar alguns minutos)." });
        io.emit("whatsappSession", { action: "update", session: whatsapp });
      } catch (err) {
        logger.error(err, "Error on whatsapp authenticated event");
      }
      // the login was accepted: from here only the "ready" timer (minutes, a long history sits at 99%) may restart the session; the 4-minute start timer used to kill it in the middle of the load
      clearInitTimer(whatsapp.id);
      clearReadyTimer(whatsapp.id);
      // when the page is connected but the library never says "ready", finish the start by hand after 60 s (the watchdog only comes every 3 minutes)
      const nudgeOld = readyNudges.get(whatsapp.id);
      if (nudgeOld) clearTimeout(nudgeOld);
      readyNudges.set(whatsapp.id, setTimeout(() => {
        readyNudges.delete(whatsapp.id);
        if (!readySeen.has(whatsapp.id) && clients.get(whatsapp.id) === wbot) {
          healTried.delete(whatsapp.id);
          healInjection(whatsapp.id, wbot).catch(() => undefined);
        }
      }, 60000));
      const readyTimeout = async () => {
          readyTimers.delete(whatsapp.id);
          logger.error(
            `Session: ${sessionName} não ficou pronta em ${READY_TIMEOUT_MS / 1000}s depois de autenticar (${memoryNote()}). ` +
              "Causas comuns: pouca memória no servidor para o Chromium, ou o WhatsApp Web mudou. Reiniciando a sessão."
          );
          try {
            await whatsapp.update({ status: "TIMEOUT", statusNote: "O QR Code foi lido, mas o WhatsApp Web não terminou de carregar; abrindo de novo." });
            io.emit("whatsappSession", { action: "update", session: whatsapp });
            await wbot.destroy().catch(() => undefined);
          } catch (err) {
            logger.error(err, "Error closing a session that did not become ready");
          }
          const attempt = (reconnectAttempts.get(whatsapp.id) || 0) + 1;
          reconnectAttempts.set(whatsapp.id, attempt);
          if (attempt > RECONNECT_MAX_ATTEMPTS) {
            await whatsapp.update({ status: "DISCONNECTED" }).catch(() => undefined);
            io.emit("whatsappSession", { action: "update", session: whatsapp });
            return;
          }
          if (clients.get(whatsapp.id) !== wbot) return;
          init(whatsapp);
      };
      readyTimeouts.set(whatsapp.id, { fire: readyTimeout, since: Date.now() });
      readyTimers.set(whatsapp.id, setTimeout(readyTimeout, READY_TIMEOUT_MS));
    });

    wbot.on("loading_screen", (percent: any, message: any) => {
      logger.info(`Session: ${sessionName} carregando ${percent}% ${message || ""}`);
      // a big history keeps loading for a long time: while the page shows progress, the wait for "ready" starts again (up to READY_MAX_MS)
      const pending = readyTimeouts.get(whatsapp.id);
      const timer = readyTimers.get(whatsapp.id);
      if (pending && timer && Date.now() - pending.since < READY_MAX_MS) {
        clearTimeout(timer);
        readyTimers.set(whatsapp.id, setTimeout(pending.fire, READY_TIMEOUT_MS));
      }
    });

    wbot.on("auth_failure", async msg => {
      clearReadyTimer(whatsapp.id);
      console.error(
        `Session: ${sessionName} AUTHENTICATION FAILURE! Reason: ${msg}`
      );

      if (whatsapp.retries > 1) {
        await whatsapp.update({ session: "", retries: 0 });
      }

      await whatsapp.update({
        status: "DISCONNECTED",
        retries: whatsapp.retries + 1,
        statusNote: "O WhatsApp recusou o login salvo. Clique em QR CODE e leia o código de novo."
      });

      io.emit("whatsappSession", {
        action: "update",
        session: whatsapp
      });
    });

    wbot.on("ready", async () => {
      readySeen.add(whatsapp.id);
      watchReload(whatsapp.id, wbot);
      clearQrWatcher(whatsapp.id);
      clearReadyTimer(whatsapp.id);
      clearInitTimer(whatsapp.id);
      logger.info(`Session: ${sessionName} READY (${memoryNote()})`);
      // ESP-021 2C (C-03): the number read from the phone (a new one pauses the slips of the connection)
      import("../../../services/BilletServices/QrChannel").then(m => m.recordPairing(whatsapp.id, (wbot as any).info?.wid?.user)).catch(() => undefined);
      reconnectAttempts.set(whatsapp.id, 0);
      // ESP-019 C2: the session is complete now; the server's cron copies it out (encrypted) on its next round
      markSessionForCopy(whatsapp.id).catch(() => undefined);
      // "digitando…" of the lead for the team (best effort: see ChatState.ts)
      watchChatState(wbot, whatsapp.id).catch(() => undefined);
      // heartbeat: a frozen browser does not answer, and then no message would arrive until somebody noticed
      clearHeartbeat(whatsapp.id);
      let missed = 0;
      // While the phone is still sending its conversations (the first minutes after a QR Code, and while they are copied), the page is busy and
      // slow to answer: restarting the browser then cuts the sync ("Syncing with WhatsApp ... stopped" on the phone) and it starts over, again
      // and again. In that window the heartbeat waits longer and tolerates more silence before restarting.
      if (!whatsapp.historyImportedAt) syncGraceUntil.set(whatsapp.id, Date.now() + SYNC_GRACE_MS);
      heartbeats.set(
        whatsapp.id,
        setInterval(async () => {
          const syncing = inSyncGrace(whatsapp.id);
          try {
            await withTimeout(wbot.getState(), syncing ? 60000 : 20000);
            missed = 0;
          } catch (err) {
            missed += 1;
            const limit = syncing ? 8 : 2;
            logger.warn(`Session: ${sessionName} did not answer the heartbeat (${missed}/${limit}${syncing ? ", sincronizando" : ""}): ${(err as Error).message}`);
            if (missed >= limit) {
              clearHeartbeat(whatsapp.id);
              retryLater(whatsapp.id, "a sessão parou de responder").catch(e => logger.error(e, "retry after a frozen session failed"));
            }
          }
        }, HEARTBEAT_MS)
      );

      const firstConnection = !whatsapp.connectedSince;

      try {
        await whatsapp.update({
          status: "CONNECTED",
          qrcode: "",
          retries: 0,
          statusNote: "",
          ...(whatsapp.connectedSince ? {} : { connectedSince: new Date() })
        });

        io.emit("whatsappSession", {
          action: "update",
          session: whatsapp
        });

        const sessionIndex = sessions.findIndex(s => s.id === whatsapp.id);
        if (sessionIndex === -1) {
          wbot.id = whatsapp.id;
          sessions.push(wbot);
        }

        wbot.sendPresenceAvailable();
        // the catch-up runs in the background (it can take minutes on a big number): the rest of the start does not wait for it
        syncUnreadMessages(wbot, whatsapp.id).catch(() => undefined);
        // and every 5 minutes a light check brings what the live events may have missed (a throttled page, a dropped event)
        const catchUp = setInterval(() => {
          if (clients.get(whatsapp.id) !== wbot) { clearInterval(catchUp); return; }
          syncUnreadMessages(wbot, whatsapp.id, { periodic: true }).catch(() => undefined);
        }, 5 * 60 * 1000);
        // the conversations of the phone, copied silently while they never were (the first QR Code, or a copy that did not finish)
        // and the names of the phone, on every connection (a contact saved on the phone since the last one gets its name)
        // (on every connection: autoImportHistory itself decides whether the last 30 days still need copying)
        afterConnection(whatsapp, true);
        // the communities of this number, a little after WhatsApp Web finished loading and then every 15 minutes
        scheduleCommunitySync(wbot, whatsapp.id, 30000);
        // the pins and pictures as the phone has them: a little after loading, then every 3 minutes
        const chatState = () => syncChatState(wbot, whatsapp.id).catch(err => logger.warn(`chat state sync (${whatsapp.id}) failed: ${err}`));
        setTimeout(chatState, 20000);
        const stateTimer = setInterval(() => {
          if (!sessions.some(x => x.id === whatsapp.id)) { clearInterval(stateTimer); return; }
          chatState();
        }, 3 * 60 * 1000);
        const again = setInterval(() => {
          if (!sessions.some(x => x.id === whatsapp.id)) { clearInterval(again); return; }
          scheduleCommunitySync(wbot, whatsapp.id, 1000);
        }, 15 * 60 * 1000);
      } catch (err) {
        logger.error(err, "Error on whatsapp ready event");
      }
    });

    wbot.on("change_state", async newState => {
      logger.info(`Monitor session: ${sessionName}, ${newState}`);
      const state = String(newState);
      // WhatsApp Web passes through OPENING / PAIRING / TIMEOUT while it syncs or the phone's network blinks; a ready session is not shown as fallen
      // for that: the page is asked again a little later, and only a state that lasts (and a page that does not answer) is written
      if (isTransientState(state) && readySeen.has(whatsapp.id)) {
        confirmStateLater(whatsapp, wbot, state);
        return;
      }
      if (state === "CONNECTED") stateChecks.delete(whatsapp.id);
      try {
        await whatsapp.update({ status: newState });

        io.emit("whatsappSession", {
          action: "update",
          session: whatsapp
        });
      } catch (err) {
        logger.error(err, "Error on whatsapp change state event");
      }
    });

    wbot.on("disconnected", async reason => {
      // a browser that was already replaced (closed by a new start) says nothing about the session: restarting from it would open a second
      // browser on the same login, and WhatsApp logs out a device that shows up twice
      if (clients.get(whatsapp.id) !== wbot) {
        logger.info(`Session ${sessionName}: disconnected from a browser already replaced (${reason}), ignored`);
        return;
      }
      clearReadyTimer(whatsapp.id);
      clearHeartbeat(whatsapp.id);
      logger.info(`Disconnected session: ${sessionName}, reason: ${reason}`);
      if (isLogoutReason(String(reason))) loggedOut.add(whatsapp.id);
      // the browser of a disconnected session is closed now: after a LOGOUT the library leaves it open, and when the retries run out no
      // new start would ever close it (see closeBrowser); it never fails and the status below does not wait for it
      closeBrowserOnDisconnect(wbot);
      try {
        await whatsapp.update({ status: "OPENING", session: "", statusNote: disconnectNote(String(reason)) });

        io.emit("whatsappSession", {
          action: "update",
          session: whatsapp
        });

        onDisconnected(whatsapp.id, String(reason));

        // exponential backoff: hammering WhatsApp with reconnects is itself a
        // ban signal, so give up after a few tries and wait for a person
        const attempt = (reconnectAttempts.get(whatsapp.id) || 0) + 1;
        reconnectAttempts.set(whatsapp.id, attempt);
        if (attempt > RECONNECT_MAX_ATTEMPTS) {
          logger.error(`Session ${sessionName}: giving up after ${attempt - 1} reconnect attempts`);
          await whatsapp.update({ status: "DISCONNECTED", qrcode: "", statusNote: `${disconnectNote(String(reason))} Parou de tentar sozinho depois de ${attempt - 1} tentativas.` });
          io.emit("whatsappSession", { action: "update", session: whatsapp });
          // WhatsApp also unlinks linked devices when the phone stays offline for about 14 days
          io.emit("whatsappAlert", { whatsappId: whatsapp.id, name: whatsapp.name, ownerId: whatsapp.ownerId, reason: String(reason) });
          return;
        }
        const delay = Math.min(2000 * 2 ** (attempt - 1), 60000);
        logger.warn(
          `Session ${sessionName} disconnected. Restarting in ${delay / 1000}s (attempt ${attempt})...`
        );

        await new Promise(r => setTimeout(r, delay));

        // someone opened the session again meanwhile (the QR Code button, the watchdog): that one stays
        if (clients.get(whatsapp.id) !== wbot) return;
        init(whatsapp);
      } catch (err) {
        logger.error(err, "Error on whatsapp disconnected event");
      }
    });

    wbot.on("message_create", async msg => {
      markAlive(whatsapp.id);
      if (!shouldHandleMessage(msg)) return;

      try {
        const { messagePayload, contactPayload, contextPayload, mediaPayload } =
          await getMessageData(msg, wbot);

        await handleMessage(
          messagePayload,
          contactPayload,
          contextPayload,
          mediaPayload
        );
      } catch (err) {
        logger.error(err, "Error on whatsapp message create event");
      }
    });

    wbot.on("media_uploaded", async msg => {
      if (!shouldHandleMessage(msg)) return;

      try {
        const { messagePayload, contactPayload, contextPayload, mediaPayload } =
          await getMessageData(msg, wbot);

        await handleMessage(
          messagePayload,
          contactPayload,
          contextPayload,
          mediaPayload
        );
      } catch (err) {
        logger.error(err, "Error on whatsapp media uploaded event");
      }
    });

    wbot.on("message_reaction", async (reaction: any) => {
      try {
        const sender = String(reaction.senderId || "");
        const mine = sender === (wbot as any).info?.wid?._serialized;
        // the name the person shows on WhatsApp, for the list of a group ("Ana reagiu com ...") when no contact of them is stored here
        let shown: string | null = null;
        if (!mine && sender) {
          const c: any = await withTimeout(wbot.getContactById(sender), 5000).catch(() => null);
          shown = c ? String(c.pushname || c.name || c.shortName || "").trim() || null : null;
        }
        const at = Number(reaction.timestamp) > 0 ? new Date(Number(reaction.timestamp) * 1000) : null;
        await applyReaction(reaction.msgId?.id, reaction.reaction || "", mine, mine ? "me" : sender, shown, at);
      } catch (err) {
        logger.error(err, "Error on whatsapp reaction event");
      }
    });

    // the other person deleted a message for everyone
    wbot.on("message_revoke_everyone", async (after: WbotMessage, before?: WbotMessage) => {
      try {
        const id = (before || after)?.id?.id || after?.id?.id;
        if (id) await markMessageChanged(id, { isDeleted: true });
      } catch (err) {
        logger.error(err, "Error on whatsapp message revoke event");
      }
    });

    // a message was edited (by the person or from the phone)
    wbot.on("message_edit", async (msg: WbotMessage, newBody: string) => {
      try {
        if (msg?.id?.id) await markMessageChanged(msg.id.id, { body: newBody, isEdited: true });
      } catch (err) {
        logger.error(err, "Error on whatsapp message edit event");
      }
    });

    // a call nobody answered here: it becomes a line in the conversation, so it is never missed
    wbot.on("call", async (call: any) => {
      try {
        if (call.isGroup || !call.from) return;
        const contact = await wbot.getContactById(call.from);
        const contactPayload = await convertToContactPayload(contact, wbot);
        await handleMessage(
          {
            id: `call-${call.id}`,
            body: `📞 Ligação ${call.isVideo ? "de vídeo " : ""}recebida, não atendida por aqui.`,
            fromMe: false,
            hasMedia: false,
            type: "chat",
            timestamp: call.timestamp || Math.floor(Date.now() / 1000),
            from: call.from,
            to: ""
          } as any,
          contactPayload,
          { whatsappId: whatsapp.id, unreadMessages: 1 } as any,
          undefined
        );
      } catch (err) {
        logger.error(err, "Error on whatsapp call event");
      }
    });

    // a group changed (someone joined, left, a community was linked): look at the communities again
    ["group_join", "group_leave", "group_update", "group_admin_changed"].forEach(evt => wbot.on(evt as any, () => scheduleCommunitySync(wbot, whatsapp.id, 8000)));
    // a group renamed on the phone (or by anyone in it): the conversation here takes the new name right away
    wbot.on("group_update", async (n: any) => {
      try {
        const chatId = n?.chatId || n?.id?.remote;
        if (!chatId) return;
        const chat: any = await wbot.getChatById(chatId);
        if (!chat?.isGroup || !chat.name) return;
        const { default: CreateOrUpdate } = await import("../../../services/ContactServices/CreateOrUpdateContactService");
        await CreateOrUpdate({ name: String(chat.name).trim(), number: chat.id.user, isGroup: true } as any);
      } catch (err) {
        logger.warn(`Group rename not applied: ${(err as Error).message}`);
      }
    });

    // The event uses either a phone id, group id or LID depending on the account.
    wbot.on("unread_count", async (chat: any) => {
      const observedAt = new Date();
      try {
        if (Number(chat?.unreadCount) !== 0) return;
        await syncChatRead(whatsapp.id, chat.id?._serialized || chat.id?.user || "", observedAt);
      } catch (err) { logger.warn(`unread_count sync failed: ${err.message}`); }
    });

    wbot.on("message_ack", async (msg, ack) => {
      handleMessageAck(msg.id.id, mapMessageAck(ack));
    });

    await wbot.initialize();
  } catch (err) {
    // this browser was closed on purpose by a newer start: that one carries on, nothing to retry here
    if (created && clients.get(whatsapp.id) !== created) return;
    logger.error(err, "Error on whatsapp session");
    // the screen must not stay on "QR CODE" when the browser could not even start: say so, and try again by itself
    try {
      await whatsapp.update({ status: "DISCONNECTED", qrcode: "", statusNote: "O navegador do servidor não conseguiu abrir o WhatsApp Web; tentando de novo." });
      getIO().emit("whatsappSession", { action: "update", session: whatsapp });
    } catch (e) {
      logger.error(e, "Error saving the failed session status");
    }
    retryLater(whatsapp.id, "o navegador da sessão não conseguiu iniciar").catch(e => logger.error(e, "retry after a failed start failed"));
  }
};

// deleting or logging out a connection also stops its timers and closes its browser
const removeSessionFully = (whatsappId: number): void => {
  removeSession(whatsappId);
  reconnectAttempts.delete(whatsappId);
  closeClient(whatsappId).catch(() => undefined);
};

export const WhatsappWebJsProvider: WhatsappProvider = {
  // a start asked from outside (the QR CODE button, the server starting, the watchdog) gets the full count of automatic retries again
  init: (whatsapp: Whatsapp) => {
    reconnectAttempts.set(whatsapp.id, 0);
    return init(whatsapp);
  },
  removeSession: removeSessionFully,
  logout,
  sendMessage,
  sendMedia,
  deleteMessage,
  deleteForMe,
  editMessage,
  checkNumber,
  getProfilePicUrl,
  getChatPicUrl,
  getAbout,
  getContacts,
  getPhoneNames,
  sendSeen,
  sendTyping,
  sendRecording,
  listGroups,
  importChats,
  countChatsSince,
  sendPoll,
  getGroupInfo,
  getMessageAck,
  forwardMessage,
  getMessageInfo,
  getChatUnreadCount: async (sessionId, chatId) => {
    const chat = await getWbot(sessionId).getChatById(chatId);
    return Number.isFinite(chat.unreadCount) ? chat.unreadCount : null;
  },
  downloadMessageMedia,
  sendReaction,
  fetchChatMessages
};
