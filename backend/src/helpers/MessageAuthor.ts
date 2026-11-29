// WHO WROTE A MESSAGE THAT LEFT THIS SIDE (Messages.authorUserId): the person who sent it from the system, the owner of a WhatsApp by
// QR Code for what was typed on the phone, or 0 for what the system sent by itself (AI, robots, campaigns, reminders). The statistics
// count the work of a person by it. A send of the system is remembered here for a few minutes, because the phone's own report of the
// same message (the "echo") can be stored before the send is.
const KEEP_MS = 10 * 60 * 1000;
export const SYSTEM_AUTHOR = 0;
const pending = new Map<string, { author: number; at: number }>();

export const rememberAuthor = (messageId: string | undefined | null, author: number | null | undefined, now = Date.now()): void => {
  if (!messageId) return;
  if (pending.size > 2000) pending.forEach((v, k) => { if (now - v.at > KEEP_MS) pending.delete(k); });
  pending.set(messageId, { author: Number(author) > 0 ? Number(author) : SYSTEM_AUTHOR, at: now });
};

export const takeAuthor = (messageId: string | undefined | null, now = Date.now()): number | null => {
  if (!messageId) return null;
  const hit = pending.get(messageId);
  if (!hit) return null;
  pending.delete(messageId);
  return now - hit.at > KEEP_MS ? null : hit.author;
};
