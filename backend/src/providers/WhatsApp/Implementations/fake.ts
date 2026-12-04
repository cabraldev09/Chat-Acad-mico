import fs from "fs";

import Whatsapp from "../../../models/Whatsapp";
import { getIO } from "../../../libs/socket";
import { WhatsappProvider } from "../whatsappProvider";

// A provider that talks to nobody, ONLY for the automated tests (WHATSAPP_PROVIDER=fake with NODE_ENV=test; whatsappProvider.ts refuses it otherwise).
// It exists to prove the separation of the containers with real processes (scripts/separate-e2e.js): what it does is written to the file in
// FAKE_PROVIDER_LOG (one JSON line per call, with the pid of the process that did it), so the test can tell WHICH container acted.
const note = (entry: Record<string, unknown>): void => {
  const file = process.env.FAKE_PROVIDER_LOG;
  if (file) fs.appendFileSync(file, `${JSON.stringify({ pid: process.pid, role: process.env.APP_ROLE || "all", ...entry })}\n`);
};

// what the test asks of the "phone" (a JSON file in FAKE_PROVIDER_CONTROL, read on every call so the test can change it on the fly):
// echo = the send comes back as message_create with the file (as WhatsApp Web does), before the send returns; sendDelayMs = how long a send
// takes; failTo = numbers whose send fails; noAck = numbers that never get the "delivered" tick; paired = the number read from each phone;
// echoOther = numbers whose echo comes as from another contact and with another file name (an echo the CRM does not recognize)
interface Control { echo?: boolean; sendDelayMs?: number; failTo?: string[]; noAck?: string[]; paired?: Record<string, string>; deleteForMeFail?: string[]; echoOther?: string[] }
const control = (): Control => {
  const file = process.env.FAKE_PROVIDER_CONTROL;
  try {
    return file && fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, "utf8")) : {};
  } catch (e) {
    return {};
  }
};
const digitsOf = (to: string): string => String(to || "").split("@")[0].replace(/\D/g, "");

let counter = 0;
const idOf = (): string => `FAKE_${process.pid}_${Date.now()}_${(counter += 1)}`;

const init = async (whatsapp: Whatsapp): Promise<void> => {
  note({ call: "init", sessionId: whatsapp.id });
  const row = await Whatsapp.findByPk(whatsapp.id);
  if (!row) return;
  // the QR Code appears, and a second later "the phone reads it"
  await row.update({ status: "qrcode", qrcode: `FAKE-QR-${row.id}` });
  getIO().emit("whatsappSession", { action: "update", session: row });
  setTimeout(async () => {
    const fresh = await Whatsapp.findByPk(whatsapp.id);
    if (!fresh) return;
    await fresh.update({ status: "CONNECTED", qrcode: "", session: "fake" });
    getIO().emit("whatsappSession", { action: "update", session: fresh });
    // the number of the "phone" (ESP-021 2C, C-03)
    const { recordPairing } = await import("../../../services/BilletServices/QrChannel");
    await recordPairing(fresh.id, control().paired?.[String(fresh.id)] || `55690000000${fresh.id}`);
  }, 1000);
};

export const FakeProvider: WhatsappProvider = {
  init,
  removeSession: (id: number) => { note({ call: "removeSession", sessionId: id }); },
  logout: async (id: number) => { note({ call: "logout", sessionId: id }); },
  sendMessage: async (sessionId, to, body) => {
    const id = idOf();
    note({ call: "sendMessage", sessionId, to, body, id });
    // a body that starts with "/eco " is answered by the "person": the reply arrives as an incoming message, through the real inbound path of the channels
    // "/responder <texto>": the person answers exactly <texto> (an opt-out "SAIR", for example)
    if (body.startsWith("/responder ")) {
      setTimeout(async () => {
        const row = await Whatsapp.findByPk(sessionId);
        if (!row) return;
        const { default: HandleChannelMessage } = await import("../../../services/InboundServices/HandleChannelMessage");
        await HandleChannelMessage({ whatsapp: row, contactNumber: digitsOf(to), contactName: "Pessoa do teste", messageId: `IN_${id}`, body: body.slice(11) });
        note({ call: "inbound", sessionId, id: `IN_${id}` });
      }, 300);
    }
    if (body.startsWith("/eco ")) {
      setTimeout(async () => {
        const row = await Whatsapp.findByPk(sessionId);
        if (!row) return;
        const { default: HandleChannelMessage } = await import("../../../services/InboundServices/HandleChannelMessage");
        await HandleChannelMessage({ whatsapp: row, contactNumber: String(to).replace(/\D/g, ""), contactName: "Pessoa do teste", messageId: `IN_${id}`, body: `eco: ${body.slice(5)}` });
        note({ call: "inbound", sessionId, id: `IN_${id}` });
      }, 300);
    }
    return { id, body, fromMe: true, hasMedia: false, type: "chat", timestamp: Math.floor(Date.now() / 1000), from: "fake", to, ack: 1 };
  },
  sendMedia: async (sessionId, to, media, options) => {
    const id = idOf();
    const ctl = control();
    const number = digitsOf(to);
    // the open and the end of each send, with the time: the test proves there is never more than one open send per number
    note({ call: "sendMedia:start", sessionId, to, id, at: Date.now() });
    if (ctl.sendDelayMs) await new Promise(r => setTimeout(r, ctl.sendDelayMs));
    // what arrived: the size of the file (by path or inline) and its name, so the test proves the file came through
    const size = media.data ? media.data.length : media.path && fs.existsSync(media.path) ? fs.statSync(media.path).size : -1;
    const data = media.path && fs.existsSync(media.path) ? fs.readFileSync(media.path) : media.data || null;
    if ((ctl.failTo || []).includes(number)) {
      note({ call: "sendMedia:end", sessionId, to, id, at: Date.now(), failed: true });
      throw new (require("../../../errors/AppError").default)("ERR_PROVIDER_REFUSED", 409);
    }
    note({ call: "sendMedia", sessionId, to, filename: media.filename, displayName: media.displayName || null, mimetype: media.mimetype, size, inline: !!media.data, id, caption: options?.caption || "" });
    if (ctl.echo && data) {
      // the phone shows what it sent (message_create), with the file, before the send returns: the hardest order for the CRM
      const { handleMessage, handleMessageAck } = await import("../../../handlers/handleWhatsappEvents");
      const other = (ctl.echoOther || []).includes(number);
      const shown = other ? `${number}9` : number;
      await handleMessage(
        { id, body: options?.caption || "", fromMe: true, hasMedia: true, type: "document", timestamp: Math.floor(Date.now() / 1000), from: "fake", to, ack: 1 } as any,
        { name: shown, number: shown, isGroup: false },
        { whatsappId: sessionId, unreadMessages: 0 },
        { filename: other ? "documento.pdf" : media.displayName || media.filename, mimetype: media.mimetype, data: Buffer.from(data).toString("base64") }
      );
      if (!(ctl.noAck || []).includes(number)) setTimeout(() => { void handleMessageAck(id, 2); }, 300);
    }
    note({ call: "sendMedia:end", sessionId, to, id, at: Date.now() });
    return { id, body: "", fromMe: true, hasMedia: true, type: "document", timestamp: Math.floor(Date.now() / 1000), from: "fake", to, ack: 1 };
  },
  deleteMessage: async (sessionId, chatId, messageId, fromMe) => { note({ call: "deleteMessage", sessionId, chatId, messageId, fromMe, everyone: true }); },
  // "apagar para mim": the copy leaves only this phone (the test proves it is called once and "apagar para todos" never)
  deleteForMe: async (sessionId, chatId, messageId) => {
    const failed = (control().deleteForMeFail || []).includes(digitsOf(chatId));
    note({ call: "deleteForMe", sessionId, chatId, messageId, failed });
    if (failed) throw new (require("../../../errors/AppError").default)("ERR_MESSAGE_NOT_ON_PHONE", 404);
  },
  checkNumber: async (sessionId, number) => {
    note({ call: "checkNumber", sessionId, number });
    if (number.endsWith("0000")) throw new (require("../../../errors/AppError").default)("ERR_WAPP_INVALID_CONTACT", 400);
    return `${number}@c.us`;
  },
  getProfilePicUrl: async () => "",
  getContacts: async () => [{ id: "5569999990001@c.us", name: "Contato do teste", number: "5569999990001", isGroup: false }],
  sendSeen: async () => undefined,
  sendTyping: async (sessionId, chatId) => { note({ call: "sendTyping", sessionId, chatId }); },
  importChats: async (sessionId, _options, onChat, onProgress) => {
    note({ call: "importChats", sessionId });
    const chats = [1, 2].map(n => ({
      isGroup: false, chatId: `55699999900${n}@c.us`, pinned: false, archived: false, name: `Chat ${n}`,
      contact: { name: `Chat ${n}`, number: `55699999900${n}`, isGroup: false },
      messages: [{ id: `HIST_${sessionId}_${n}`, body: `mensagem antiga ${n}`, fromMe: false, timestamp: Math.floor(Date.now() / 1000) - 60, ack: 3 }]
    }));
    for (let i = 0; i < chats.length; i += 1) {
      // eslint-disable-next-line no-await-in-loop
      await onChat(chats[i] as any);
      onProgress?.(i + 1, chats.length);
    }
    return { phoneTotal: 2, considered: 2, empty: 0, failed: 0 };
  },
  fetchChatMessages: async () => []
};
