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
  sendMedia: async (sessionId, to, media) => {
    const id = idOf();
    // what arrived: the size of the file (by path or inline) and its name, so the test proves the file came through
    const size = media.data ? media.data.length : media.path && fs.existsSync(media.path) ? fs.statSync(media.path).size : -1;
    note({ call: "sendMedia", sessionId, to, filename: media.filename, mimetype: media.mimetype, size, inline: !!media.data, id });
    return { id, body: "", fromMe: true, hasMedia: true, type: "document", timestamp: Math.floor(Date.now() / 1000), from: "fake", to, ack: 1 };
  },
  deleteMessage: async () => undefined,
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
