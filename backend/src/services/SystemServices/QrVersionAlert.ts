import { getSetting, setSetting } from "../../helpers/AppSettings";
import { todayInAppTz } from "../../helpers/AppTime";
import { disconnectNote } from "../../providers/WhatsApp/SessionNotes";
import { logger } from "../../utils/logger";
import { notifyManagers } from "../NotificationServices/Notify";

// A WhatsApp update can break the page the QR Code numbers open (see providers/WhatsApp/WebVersion). When a number drops right after the
// server started (or after WWEBJS_WEB_VERSION changed, which needs a restart), the management hears it in the bell with a hint to check the
// version. Once a day for each number (dedupeKey). A number the phone itself unlinked, or whose QR Code was not read, is not a version problem.
export const QR_DOWN_WINDOW_MS = 15 * 60 * 1000;

export interface QrDownInput {
  name: string;
  channel: string;
  status: string;
  previous?: string;
  note?: string | null;
  now: number;
  startedAt: number;
  versionChanged: boolean;
  pinned: string;
}
export interface QrDownNotice { key: string; title: string; body: string; level: "warning"; link: string }

export const qrDisconnectNotice = (o: QrDownInput): QrDownNotice | null => {
  if (o.channel !== "whatsapp" || o.status !== "DISCONNECTED" || o.previous === "DISCONNECTED") return null;
  if (o.now - o.startedAt > QR_DOWN_WINDOW_MS) return null;
  const note = String(o.note || "");
  if (note === disconnectNote("LOGOUT") || note === disconnectNote("max qrcode")) return null;
  return {
    key: "wwebjs_down",
    level: "warning",
    title: `O número ${o.name} caiu logo depois de o servidor subir.`,
    body: o.versionChanged
      ? `A versão do WhatsApp Web foi trocada para ${o.pinned || "outra"} nesta subida. Se vários números caírem, volte para a versão anterior em WWEBJS_WEB_VERSION (docs/WHATSAPP-NUMEROS.md).`
      : `Se vários números QR caírem depois de uma atualização, pode ser a versão do WhatsApp Web. Confira WWEBJS_WEB_VERSION (docs/WHATSAPP-NUMEROS.md).`,
    link: "/connections"
  };
};

let versionChanged = false;
const startedAt = (): number => Date.now() - Math.round(process.uptime() * 1000);

// at the start of the server: was the pinned version changed since the last start? (kept in Settings; the value is a public version number)
export const recordWebVersion = async (): Promise<void> => {
  try {
    const now = String(process.env.WWEBJS_WEB_VERSION || "").trim();
    const before = await getSetting("wwebjs_web_version_seen", "");
    if (before !== now) {
      versionChanged = true;
      await setSetting("wwebjs_web_version_seen", now);
    }
  } catch (err) {
    logger.warn(`Versão do WhatsApp Web não registrada: ${(err as Error).message}`);
  }
};

// called when a connection goes to DISCONNECTED (the hook of the Whatsapp model)
export const onQrDisconnected = async (w: { id: number; name: string; channel: string; status: string; statusNote?: string | null }, previous?: string): Promise<void> => {
  const notice = qrDisconnectNotice({ name: w.name, channel: w.channel, status: w.status, previous, note: w.statusNote, now: Date.now(), startedAt: startedAt(), versionChanged, pinned: String(process.env.WWEBJS_WEB_VERSION || "").trim() });
  if (!notice) return;
  try {
    await notifyManagers({ kind: "operation", level: notice.level, title: notice.title, body: notice.body, link: notice.link, dedupeKey: `${notice.key}:${w.id}:${todayInAppTz()}` });
  } catch (err) {
    logger.warn(`Aviso de número caído não registrado: ${(err as Error).message}`);
  }
};
