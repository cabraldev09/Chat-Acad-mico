import axios from "axios";

import InstagramComment from "../../models/InstagramComment";
import Whatsapp from "../../models/Whatsapp";
import { getConfig } from "../../channels/types";
import { isValidCpf } from "../../helpers/Cpf";
import { IG_GRAPH } from "../../helpers/MetaApp";
import { logger } from "../../utils/logger";
import { adminIds, managerIdsOfUser, notify } from "../NotificationServices/Notify";
import { hasKeyword, keywordsOf } from "./InstagramComments";

// MODERATION OF THE COMMENTS of an Instagram connection (off by default, one rule per connection, in Conexões → Moderação):
// a comment with a phone number, a CPF, an e-mail or a word of the list is hidden on the post (the endpoint "hide" of the comments,
// permission instagram_business_manage_comments, the same the comment triggers use) and the team is told in the bell. The notice
// says why (telefone, CPF, e-mail, palavra) and never copies the comment or the data.

export interface ModerationRule {
  enabled: boolean;
  phone: boolean;
  cpf: boolean;
  email: boolean;
  // one word or expression per line or comma (the same rule as the keywords of the triggers: whole words, accents do not matter)
  words: string;
}

export type ModerationReason = "telefone" | "cpf" | "email" | "palavra";
export const REASON_LABEL: Record<ModerationReason, string> = { telefone: "um telefone", cpf: "um CPF", email: "um e-mail", palavra: "uma palavra da lista" };

// the rule as stored in the connection (missing = off; when turned on, the three kinds of personal data start checked)
export const moderationOf = (config: Record<string, any>): ModerationRule => {
  const raw = (config && config.commentModeration) || {};
  return {
    enabled: raw.enabled === true,
    phone: raw.phone !== false,
    cpf: raw.cpf !== false,
    email: raw.email !== false,
    words: String(raw.words || "").replace(/\r/g, "").slice(0, 2000)
  };
};
export const cleanModeration = (raw: any): ModerationRule => moderationOf({ commentModeration: raw || {} });

const EMAIL = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i;
const CPF_FORMATTED = /(^|[^\d])\d{3}\.\d{3}\.\d{3}-\d{2}([^\d]|$)/;
// a run of digits with the separators people type in a phone ("(11) 98765-4321", "+55 11 9 8765 4321", "98765.4321")
const DIGIT_RUNS = /\+?\d[\d\s().-]{6,}\d/g;

// why this comment must be hidden (null: it stays). The order is the most sensitive first.
export const moderationReason = (text: string, rule: ModerationRule): ModerationReason | null => {
  if (!rule.enabled) return null;
  const t = String(text || "");
  if (rule.email && EMAIL.test(t)) return "email";
  const runs = (t.match(DIGIT_RUNS) || []).map(r => r.replace(/\D/g, ""));
  const cpf = CPF_FORMATTED.test(t) || runs.some(d => d.length === 11 && isValidCpf(d));
  if (rule.cpf && cpf) return "cpf";
  // 8 or 9 digits (a number without the area code) up to 13 (with 55 and the area code); a CPF is not counted as a phone
  if (rule.phone && runs.some(d => d.length >= 8 && d.length <= 13 && !(d.length === 11 && isValidCpf(d)))) return "telefone";
  if (rule.words.trim() && hasKeyword(t, keywordsOf(rule.words))) return "palavra";
  return null;
};

const graphOf = async (whatsapp: Whatsapp): Promise<string> => {
  if (getConfig(whatsapp).mode === "oauth") return IG_GRAPH;
  const { GRAPH } = await import("../../channels/meta");
  return GRAPH;
};

// who hears about it: the management that reaches this connection (helpers/PoloAccess: the coordination of the owner's polos; a connection
// with no owner is the administration's)
const audienceOf = async (whatsapp: Whatsapp): Promise<number[]> =>
  whatsapp.ownerId ? managerIdsOfUser(whatsapp.ownerId) : adminIds();

export interface IncomingComment {
  commentId: string;
  mediaId: string;
  fromId: string;
  username: string;
  text: string;
}

// Keeps the comment (once: the unique commentId) and applies the moderation of the connection. A comment delivered twice is not
// hidden or notified twice. Returns the row (null when it was already kept).
export const recordComment = async (whatsapp: Whatsapp, c: IncomingComment): Promise<InstagramComment | null> => {
  let row: InstagramComment;
  try {
    row = await InstagramComment.create({ whatsappId: whatsapp.id, commentId: c.commentId, mediaId: c.mediaId || null, fromId: c.fromId, username: c.username || null, text: c.text.slice(0, 2000) } as any);
  } catch (err) {
    if ((err as any)?.name === "SequelizeUniqueConstraintError") return null;
    throw err;
  }
  const config = getConfig(whatsapp);
  const reason = moderationReason(c.text, moderationOf(config));
  if (!reason) return row;
  try {
    await axios.post(`${await graphOf(whatsapp)}/${c.commentId}`, null, { params: { hide: true, access_token: config.accessToken }, timeout: 15000 });
    row.set({ hideStatus: "hidden", hiddenReason: reason });
  } catch (err) {
    row.set({ hideStatus: "failed", hiddenReason: reason });
    // the reason of the Meta, never the comment
    logger.warn(`Instagram comment ${c.commentId}: could not hide (${String((err as any)?.response?.data?.error?.message || (err as any)?.message || err).slice(0, 200)})`);
  }
  await row.save();
  const hidden = row.hideStatus === "hidden";
  await notify(await audienceOf(whatsapp), {
    kind: "instagram_moderation",
    level: hidden ? "info" : "warning",
    title: hidden ? "Comentário ocultado no Instagram" : "Comentário com dado pessoal no Instagram",
    body: hidden
      ? `Na conta ${whatsapp.name}, um comentário foi ocultado por ter ${REASON_LABEL[reason]}. Ele continua visível só para quem comentou.`
      : `Na conta ${whatsapp.name}, um comentário tem ${REASON_LABEL[reason]} e não foi possível ocultá-lo. Confira a permissão de comentários em Conexões.`,
    link: `/instagram/comentarios?conexao=${whatsapp.id}`,
    dedupeKey: `ig-moderation:${c.commentId}`
  });
  return row;
};
