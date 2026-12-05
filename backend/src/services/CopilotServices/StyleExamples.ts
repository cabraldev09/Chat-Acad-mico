import { Op } from "sequelize";

import Message from "../../models/Message";
import Ticket from "../../models/Ticket";
import Lead from "../../models/Lead";
import { maskNamedPerson, maskPii } from "../AiServices/ChatExport";

// The way each consultant writes, taken from his own messages: a few short ones he already sent, which the model reads as STYLE only
// (tone, length, how he opens and closes), never as facts. Only his messages (authorUserId), only text, no value, link or number
// (personal data goes through maskPii and the contact's name through maskNamedPerson). Messages from conversations that became an
// enrollment come first. Nothing is stored: it is read when the suggestion is asked.
export const MIN_LEN = 25;
export const MAX_LEN = 280;
const SINCE_DAYS = 120;

// a message that carries a fact the model must not copy: money, a link, a date, a number with 3+ digits
const hasFact = (t: string): boolean => /R\$|https?:\/\/|www\.|\d{3,}|\d{1,2}\/\d{1,2}/i.test(t);

export const cleanExample = (raw: string, contactName?: string | null): string | null => {
  const text = maskPii(maskNamedPerson(String(raw || "").replace(/\s+/g, " ").trim(), contactName));
  if (text.length < MIN_LEN || text.length > MAX_LEN) return null;
  if (hasFact(text) || /\[(cpf|email|telefone)\]/.test(text)) return null;
  return text;
};

export const styleExamplesOf = async (userId: number, limit = 6): Promise<string[]> => {
  if (!Number.isInteger(userId) || userId <= 0) return [];
  const since = new Date(Date.now() - SINCE_DAYS * 24 * 3600 * 1000);
  const rows = await Message.findAll({
    where: { authorUserId: userId, fromMe: true, isDeleted: false, financeBilletId: null, mediaType: { [Op.or]: [null, "chat", "conversation", "extendedTextMessage", "text"] }, body: { [Op.ne]: "" }, createdAt: { [Op.gte]: since } } as any,
    attributes: ["id", "body", "ticketId", "createdAt"], order: [["createdAt", "DESC"]], limit: 300, raw: true
  }) as any[];
  if (!rows.length) return [];
  const ticketIds = [...new Set(rows.map(r => Number(r.ticketId)))];
  const tickets = await Ticket.findAll({ where: { id: ticketIds, isGroup: false } as any, attributes: ["id", "contactId"], include: [{ association: "contact", attributes: ["name"], required: false }] });
  const info = new Map(tickets.map(t => [t.id, { contactId: t.contactId, name: (t as any).contact?.name as string | undefined }]));
  const won = new Set((await Lead.findAll({ where: { contactId: [...new Set(tickets.map(t => t.contactId))], enrolledAt: { [Op.ne]: null } } as any, attributes: ["contactId"], raw: true }) as any[]).map(l => Number(l.contactId)));
  const picked: { text: string; won: boolean }[] = [];
  const seen = new Set<string>();
  for (const r of rows) {
    const t = info.get(Number(r.ticketId));
    if (!t) continue;
    const text = cleanExample(r.body, t.name);
    const key = text ? text.toLowerCase() : "";
    if (!text || seen.has(key)) continue;
    seen.add(key);
    picked.push({ text, won: won.has(Number(t.contactId)) });
  }
  // the ones of enrolled conversations first, each group from the most recent
  return [...picked.filter(p => p.won), ...picked.filter(p => !p.won)].slice(0, limit).map(p => p.text);
};

export const styleGuide = (examples: string[]): string =>
  examples.length ? `Jeito de escrever deste consultor (copie só o estilo: tamanho, tom, como abre e fecha; nunca os fatos, nomes ou valores):\n${examples.map(e => `- ${e}`).join("\n")}` : "";
