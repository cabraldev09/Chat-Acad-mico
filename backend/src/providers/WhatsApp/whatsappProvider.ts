import Whatsapp from "../../models/Whatsapp";
import {
  ProviderMessage,
  ProviderMediaInput,
  ProviderContact,
  SendMessageOptions,
  SendMediaOptions,
  ProviderHistoryChat,
  HistoryOptions
} from "./types";
import { WhatsappWebJsProvider } from "./Implementations/wwebjs";
import { ZapoProvider } from "./Implementations/zapo";
import { usesRemoteProvider } from "../../config/appRole";
import { createRemoteProvider } from "./RemoteProvider";

// what a copy of the phone found: every chat of the phone, the ones considered (no status, no channels), and why some did not come
export interface ImportSummary { phoneTotal: number; considered: number; empty: number; failed: number }

export interface WhatsappProvider {
  init(whatsapp: Whatsapp): Promise<void>;
  removeSession(whatsappId: number): void;
  logout(sessionId: number): Promise<void>;
  sendMessage(
    sessionId: number,
    to: string,
    body: string,
    options?: SendMessageOptions
  ): Promise<ProviderMessage>;
  sendMedia(
    sessionId: number,
    to: string,
    media: ProviderMediaInput,
    options?: SendMediaOptions
  ): Promise<ProviderMessage>;
  deleteMessage(
    sessionId: number,
    chatId: string,
    messageId: string,
    fromMe: boolean
  ): Promise<void>;
  // "apagar para mim": removes a message sent by this number from THIS number's own history (the phone of the tutor), never from the
  // person who received it (ESP-021 2C, R-03; whatsapp-web.js Message.delete(false)). QR Code only.
  deleteForMe?(sessionId: number, chatId: string, messageId: string): Promise<void>;
  // changes the text of a message already sent (WhatsApp allows it for about 15 minutes)
  editMessage?(
    sessionId: number,
    chatId: string,
    messageId: string,
    fromMe: boolean,
    body: string
  ): Promise<void>;
  checkNumber(sessionId: number, number: string): Promise<string>;
  getProfilePicUrl(sessionId: number, number: string): Promise<string>;
  // the picture of any chat (person or group), addressed by its full WhatsApp id
  getChatPicUrl?(sessionId: number, chatId: string): Promise<string | undefined>;
  getContacts(sessionId: number): Promise<ProviderContact[]>;
  // every person the number knows, saved or not, with the names WhatsApp has for them (QR Code only)
  getPhoneNames?(sessionId: number): Promise<import("../../helpers/PhoneNames").PhoneName[]>;
  // the "recado" of the profile (about), when the person shows it
  getAbout?(sessionId: number, chatId: string): Promise<string | undefined>;
  getChatUnreadCount?(sessionId: number, chatId: string): Promise<number | null>;
  sendSeen(sessionId: number, chatId: string): Promise<void>;
  // shows "typing…" to the contact (optional, used to humanize bot replies)
  sendTyping?(sessionId: number, chatId: string): Promise<void>;
  // shows "gravando áudio…" to the contact while the agent records
  sendRecording?(sessionId: number, chatId: string): Promise<void>;
  // groups this connection belongs to (used to pick which ones become conversations)
  listGroups?(sessionId: number): Promise<{ id: string; name: string; participants: number }[]>;
  // how many private conversations of the phone had activity since `sinceSec` (seconds; 0 = all): the preview of the choice of the history
  countChatsSince?(sessionId: number, sinceSec: number): Promise<number>;
  // walks over the existing conversations of the phone (most recent first), calling `onChat` for each one
  importChats?(
    sessionId: number,
    options: HistoryOptions,
    onChat: (chat: ProviderHistoryChat) => Promise<void>,
    onProgress?: (done: number, total: number) => void
  ): Promise<void | ImportSummary>;
  // reacts to a message with an emoji ("" removes the reaction)
  sendReaction?(
    sessionId: number,
    chatId: string,
    messageId: string,
    fromMe: boolean,
    emoji: string
  ): Promise<void>;
  // current delivery state of a message as the phone knows it (null: not found)
  getMessageAck?(sessionId: number, chatId: string, messageId: string, fromMe: boolean): Promise<number | null>;
  // downloads the file of a message again (media that did not arrive, or history copied without files)
  downloadMessageMedia?(
    sessionId: number,
    chatId: string,
    messageId: string,
    fromMe: boolean
  ): Promise<{ filename: string; mimetype: string; data: string; isGif?: boolean } | null>;
  // a poll (title, options)
  sendPoll?(sessionId: number, chatId: string, title: string, options: string[], multiple: boolean): Promise<ProviderMessage>;
  // group description and members, as the phone shows them
  getGroupInfo?(
    sessionId: number,
    chatId: string
  ): Promise<{ name: string; description: string; createdAt?: number; participants: { id: string; key?: string; isLid?: boolean; phone?: string; name?: string; isAdmin: boolean; isSuperAdmin?: boolean }[] } | null>;
  // who received, read and listened to a message sent from this number (QR Code only)
  getMessageInfo?(
    sessionId: number,
    chatId: string,
    messageId: string
  ): Promise<{ delivery: PersonSeen[]; read: PersonSeen[]; played: PersonSeen[]; deliveryRemaining: number; readRemaining: number; playedRemaining: number } | null>;
  // forwards a message of the phone to another chat of the same number, as the phone does (QR Code only); null = not on the phone
  forwardMessage?(sessionId: number, fromChatId: string, messageId: string, fromMe: boolean, toChatId: string): Promise<{ id: string | null } | null>;
  fetchChatMessages(
    sessionId: number,
    chatId: string,
    limit: number
  ): Promise<ProviderMessage[]>;
}

export interface PersonSeen { id: string; key: string; isLid: boolean; phone: string; name: string; t: number }

const provider = process.env.WHATSAPP_PROVIDER || "wwebjs";

// The operations of each real provider. Only the "api" container (APP_ROLE=api) uses these lists: there the provider is a client of the
// "whatsapp" container (the implementation modules are loaded, as always, but no browser or session is ever opened). A test keeps them equal to the real objects.
const ALL_METHODS = [
  "init", "removeSession", "logout", "sendMessage", "sendMedia", "deleteMessage", "editMessage", "checkNumber", "getProfilePicUrl", "getChatPicUrl", "getAbout",
  "getContacts", "getPhoneNames", "sendSeen", "sendTyping", "sendRecording", "listGroups", "importChats", "sendPoll", "getGroupInfo", "getMessageAck",
  "forwardMessage", "getMessageInfo", "getChatUnreadCount", "downloadMessageMedia", "sendReaction", "fetchChatMessages",
  // ESP-016: how many chats of the phone have a message since a date (the preview of the choice of the history)
  "countChatsSince",
  // ESP-021 2C: "apagar para mim" of a slip on the tutor's phone
  "deleteForMe"
];
const BASIC_METHODS = ["init", "removeSession", "logout", "sendMessage", "sendMedia", "deleteMessage", "checkNumber", "getProfilePicUrl", "getContacts", "sendSeen", "fetchChatMessages"];
// "fake": a provider that talks to nobody, only for the automated tests (Implementations/fake.ts); it does not exist outside NODE_ENV=test
const FAKE_METHODS = ["init", "removeSession", "logout", "sendMessage", "sendMedia", "deleteMessage", "deleteForMe", "checkNumber", "getProfilePicUrl", "getContacts", "sendSeen", "sendTyping", "importChats", "fetchChatMessages"];
export const PROVIDER_METHODS: Record<string, string[]> = { wwebjs: ALL_METHODS, zapo: BASIC_METHODS, whaileys: BASIC_METHODS, ...(process.env.NODE_ENV === "test" ? { fake: FAKE_METHODS } : {}) };

const providersMap: Record<string, WhatsappProvider> = {
  wwebjs: WhatsappWebJsProvider,
  zapo: ZapoProvider,
  whaileys: ZapoProvider
};
// the fake one is loaded only by the tests (the file is not even read in any other case)
const loadLocal = (): WhatsappProvider => {
  if (provider === "fake" && process.env.NODE_ENV === "test") {
    // eslint-disable-next-line global-require
    return require("./Implementations/fake").FakeProvider;
  }
  return providersMap[provider];
};

const whatsappProvider: WhatsappProvider = usesRemoteProvider()
  ? createRemoteProvider({
    baseUrl: process.env.WHATSAPP_INTERNAL_URL || "http://whatsapp:8081",
    secret: () => String(process.env.INTERNAL_API_SECRET || ""),
    methods: PROVIDER_METHODS[provider] || BASIC_METHODS,
    sharedDir: process.env.INTERNAL_SHARED_DIR || "/data"
  })
  : loadLocal();

export { whatsappProvider };
