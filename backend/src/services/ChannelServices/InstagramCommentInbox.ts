import axios from "axios";
import { Op } from "sequelize";

import AppError from "../../errors/AppError";
import InstagramComment from "../../models/InstagramComment";
import InstagramCommentAction from "../../models/InstagramCommentAction";
import Whatsapp from "../../models/Whatsapp";
import { getConfig } from "../../channels/types";
import { logger } from "../../utils/logger";
import { graphOf, reasonOf, recentMedia } from "./InstagramComments";

// THE "COMENTÁRIOS" OF AN INSTAGRAM CONNECTION: the latest comments the webhook brought (InstagramComments), with what was done with
// each one, and the answers from the screen: in public (a reply on the post) or in private (the "private reply" of the Meta: ONE per
// comment, within 7 days of the comment; a trigger that already sent its private message used it).

export const PRIVATE_WINDOW_MS = 7 * 86400000;
const TEXT_MAX = 1000;

export interface CommentView {
  id: number;
  commentId: string;
  mediaId: string | null;
  username: string | null;
  text: string;
  createdAt: Date;
  hidden: boolean;
  hiddenReason: string | null;
  publicReply: string | null;
  publicReplyAt: Date | null;
  // the private reply: "sent" (from the screen or by a trigger), "available" (until privateUntil) or "expired"
  privateState: "sent" | "available" | "expired";
  privateUntil: string;
}

export const privateStateOf = (createdAt: Date, sent: boolean, now = Date.now()): CommentView["privateState"] =>
  sent ? "sent" : now - new Date(createdAt).getTime() <= PRIVATE_WINDOW_MS ? "available" : "expired";

// the comments of a connection, newest first, with the posts they are on (best effort: the posts come from the Meta)
export const listComments = async (whatsapp: Whatsapp, limit = 50) => {
  const rows = await InstagramComment.findAll({ where: { whatsappId: whatsapp.id } as any, order: [["createdAt", "DESC"]], limit: Math.min(Math.max(limit, 1), 100) });
  const ids = rows.map(r => r.commentId);
  const byTrigger = new Set(
    ids.length
      ? (await InstagramCommentAction.findAll({ where: { commentId: { [Op.in]: ids }, dmStatus: "sent" } as any, attributes: ["commentId"] })).map(a => a.commentId)
      : []
  );
  const comments: CommentView[] = rows.map(r => ({
    id: r.id,
    commentId: r.commentId,
    mediaId: r.mediaId || null,
    username: r.username || null,
    text: r.text || "",
    createdAt: r.createdAt,
    hidden: r.hideStatus === "hidden",
    hiddenReason: r.hideStatus === "hidden" ? r.hiddenReason || null : null,
    publicReply: r.publicReply || null,
    publicReplyAt: r.publicReplyAt || null,
    privateState: privateStateOf(r.createdAt, !!r.privateReplyAt || byTrigger.has(r.commentId)),
    privateUntil: new Date(new Date(r.createdAt).getTime() + PRIVATE_WINDOW_MS).toISOString()
  }));
  let posts: Array<{ id: string; caption: string; image: string | null; permalink: string | null }> = [];
  let postsError = false;
  if (rows.some(r => r.mediaId)) {
    try {
      posts = (await recentMedia(whatsapp)).map((p: any) => ({ id: p.id, caption: p.caption, image: p.image, permalink: p.permalink }));
    } catch (err) {
      postsError = true;
    }
  }
  return { comments, posts, postsError };
};

const commentOf = async (whatsapp: Whatsapp, commentId: string): Promise<InstagramComment> => {
  const row = await InstagramComment.findOne({ where: { whatsappId: whatsapp.id, commentId } as any });
  if (!row) throw new AppError("ERR_IG_COMMENT_NOT_FOUND", 404);
  return row;
};

const cleanText = (raw: unknown): string => {
  const text = String(raw || "").replace(/\r/g, "").trim();
  if (!text || text.length > TEXT_MAX) throw new AppError("ERR_IG_REPLY_TEXT", 400);
  return text;
};

// an answer on the post, below the comment (as many as the team wants)
export const replyInPublic = async (whatsapp: Whatsapp, commentId: string, raw: unknown, userId: number) => {
  const text = cleanText(raw);
  const row = await commentOf(whatsapp, commentId);
  try {
    await axios.post(`${await graphOf(whatsapp)}/${commentId}/replies`, null, { params: { message: text, access_token: getConfig(whatsapp).accessToken }, timeout: 15000 });
  } catch (err) {
    logger.warn(`Instagram comment ${commentId}: public reply failed (${reasonOf(err)})`);
    throw new AppError("ERR_IG_REPLY_FAILED", 502);
  }
  row.set({ publicReply: text, publicReplyAt: new Date(), repliedBy: userId });
  await row.save();
  return row;
};

// THE private reply: one per comment, within 7 days. The lock is taken before the call (two clicks or two people never send two); when the
// Meta refuses, it is given back so the team can try again.
export const replyInPrivate = async (whatsapp: Whatsapp, commentId: string, raw: unknown, userId: number) => {
  const text = cleanText(raw);
  const row = await commentOf(whatsapp, commentId);
  if (row.privateReplyAt || (await InstagramCommentAction.count({ where: { commentId, dmStatus: "sent" } as any }))) throw new AppError("ERR_IG_PRIVATE_REPLY_USED", 409);
  if (privateStateOf(row.createdAt, false) === "expired") throw new AppError("ERR_IG_PRIVATE_REPLY_EXPIRED", 409);
  const now = new Date();
  const [claimed] = await InstagramComment.update({ privateReplyAt: now, repliedBy: userId } as any, { where: { id: row.id, privateReplyAt: null } as any });
  if (!claimed) throw new AppError("ERR_IG_PRIVATE_REPLY_USED", 409);
  try {
    await axios.post(`${await graphOf(whatsapp)}/me/messages`, { recipient: { comment_id: commentId }, message: { text } }, { params: { access_token: getConfig(whatsapp).accessToken }, timeout: 15000 });
  } catch (err) {
    await InstagramComment.update({ privateReplyAt: null } as any, { where: { id: row.id, privateReplyAt: now } as any });
    logger.warn(`Instagram comment ${commentId}: private reply failed (${reasonOf(err)})`);
    throw new AppError("ERR_IG_REPLY_FAILED", 502);
  }
  row.set({ privateReplyAt: now, repliedBy: userId });
  return row;
};

// show again a comment the moderation hid (or hide one by hand): the management
export const setHidden = async (whatsapp: Whatsapp, commentId: string, hidden: boolean) => {
  const row = await commentOf(whatsapp, commentId);
  try {
    await axios.post(`${await graphOf(whatsapp)}/${commentId}`, null, { params: { hide: hidden, access_token: getConfig(whatsapp).accessToken }, timeout: 15000 });
  } catch (err) {
    logger.warn(`Instagram comment ${commentId}: visibility not changed (${reasonOf(err)})`);
    throw new AppError("ERR_IG_REPLY_FAILED", 502);
  }
  row.set(hidden ? { hideStatus: "hidden", hiddenReason: row.hiddenReason || "manual" } : { hideStatus: "none", hiddenReason: null });
  await row.save();
  return row;
};
