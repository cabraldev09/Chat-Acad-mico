import { Op } from "sequelize";

import User from "../models/User";

// The name of the person of the team who sent each message (the voice note shows their initials, as WhatsApp shows the photo of who
// recorded it). Only the first name and the initial go to the screen; system and robot messages (author 0 or none) have no name.
type WithAuthor = { fromMe: boolean; authorUserId?: number | null; setDataValue: (k: any, v: any) => void };
export const withAuthorNames = async <T extends WithAuthor>(messages: T[]): Promise<T[]> => {
  const ids = Array.from(new Set(messages.filter(m => m.fromMe && Number(m.authorUserId) > 0).map(m => Number(m.authorUserId))));
  if (!ids.length) return messages;
  const users = await User.findAll({ where: { id: { [Op.in]: ids } }, attributes: ["id", "name"] }).catch(() => [] as User[]);
  const names = new Map(users.map(u => [u.id, String(u.name || "").trim()]));
  messages.forEach(m => {
    const name = m.fromMe ? names.get(Number(m.authorUserId)) : undefined;
    if (name) m.setDataValue("authorName", name);
  });
  return messages;
};
