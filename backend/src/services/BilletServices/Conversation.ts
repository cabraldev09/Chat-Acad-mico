import fs from "fs";
import path from "path";
import { Op } from "sequelize";

import { PUBLIC_DIR } from "../../config/paths";
import { insideFolder } from "../../helpers/SafeFile";
import BilletSend from "../../models/BilletSend";
import Message from "../../models/Message";
import Ticket from "../../models/Ticket";
import { logger } from "../../utils/logger";

// ESP-021 2C: a slip in a conversation of the tutor's QR number, as the rest of the CRM sees it.

// P-01: the message of the conversation becomes the slip: it points to the Billet and has NO public file (a file the echo may have stored
// in the public folder is erased, and the link is gone: the PDF opens only by the authenticated route)
export const markBilletMessage = async (messageId: string, billetId: number): Promise<void> => {
  const msg = await Message.findByPk(messageId, { attributes: ["id", "mediaUrl", "financeBilletId"] });
  if (!msg) return;
  const stored = msg.getDataValue("mediaUrl") as unknown as string | null;
  if (stored) {
    try {
      fs.rmSync(insideFolder(PUBLIC_DIR, path.basename(String(stored))), { force: true });
    } catch (err) {
      logger.warn(`billet message ${messageId}: the public copy could not be erased (${(err as Error)?.message || err})`);
    }
  }
  await Message.update({ financeBilletId: billetId, mediaUrl: null, mediaType: "document" } as any, { where: { id: messageId } });
};

// P-03: what the student writes in the 48 hours after a slip sent by a number stays out of every reading by the AI (the agent's history,
// the tutoring's pending items): the windows of one contact on one number
const QUIET_MS = 48 * 3600 * 1000;
export type QuietWindow = [number, number];
export const billetQuietWindows = async (contactId: number | null | undefined, whatsappId: number | null | undefined): Promise<QuietWindow[]> => {
  if (!contactId || !whatsappId) return [];
  const sends = await BilletSend.findAll({ where: { contactId, whatsappId, sentAt: { [Op.ne]: null } } as any, attributes: ["sentAt"] });
  return sends.map(s => {
    const at = new Date(s.sentAt as any).getTime();
    return [at, at + QUIET_MS] as QuietWindow;
  });
};
export const billetQuietWindowsOfTicket = async (ticketId: number): Promise<QuietWindow[]> => {
  const t = await Ticket.findByPk(ticketId, { attributes: ["id", "contactId", "whatsappId"] });
  return t ? billetQuietWindows(t.contactId, t.whatsappId) : [];
};
// an answer of the student inside a window (the system's own messages are not answers)
export const inBilletQuiet = (windows: QuietWindow[], m: { fromMe?: boolean | number | null; createdAt?: Date | string | null }): boolean => {
  if (!windows.length || m.fromMe === true || Number(m.fromMe) === 1 || !m.createdAt) return false;
  const at = new Date(m.createdAt as any).getTime();
  return windows.some(([from, to]) => at >= from && at < to);
};
