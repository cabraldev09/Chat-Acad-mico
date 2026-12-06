import axios from "axios";
import { Op } from "sequelize";

import AutomationTrigger from "../../models/AutomationTrigger";
import ChatFlow from "../../models/ChatFlow";
import InstagramCommentAction from "../../models/InstagramCommentAction";
import Ticket from "../../models/Ticket";
import Whatsapp from "../../models/Whatsapp";
import { getConfig } from "../../channels/types";
import { IG_GRAPH } from "../../helpers/MetaApp";
import { logger } from "../../utils/logger";

// Instagram comments: a person comments on a post, the trigger "Comentário no Instagram" that fits (connection, post, words) answers in
// public, sends one private message (the "private reply" the Meta allows once per comment, within 7 days) and, when the person
// answers that message, starts the chosen flow in the conversation. Story mentions run their flow by the common triggers (Events.ts).

export const COMMENT_EVENT = "instagram.comment";
export const STORY_EVENT = "instagram.story_mention";
// the text a story mention is kept as in the conversation (channels/meta.ts)
export const STORY_TEXT = "Mencionou você em um story";
// the Meta accepts the private reply up to 7 days after the comment; the flow waits the same time for the answer
const DM_WINDOW_MS = 7 * 86400000;

export interface CommentContext {
  whatsappId: number;
  mediaId: string;
  text: string;
}

// lower case and no accents: "Matrícula" and "matricula" are the same word
export const normalize = (s: unknown): string => String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();

// one word or expression per line or comma; empty = any comment
export const keywordsOf = (raw: unknown): string[] =>
  [...new Set(String(raw || "").split(/[\n,;]/).map(normalize).filter(Boolean))].slice(0, 30);

const escape = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

// a keyword matches a whole word (or expression) of the comment, wherever it is
export const hasKeyword = (text: string, keywords: string[]): boolean => {
  if (!keywords.length) return true;
  const t = normalize(text);
  return keywords.some(k => new RegExp(`(^|[^a-z0-9])${escape(k)}([^a-z0-9]|$)`).test(t));
};

// the variations of the public reply, one per line; one of them is drawn each time, so the answers do not all look the same
export const variantsOf = (raw: unknown): string[] => String(raw || "").split("\n").map(s => s.trim()).filter(Boolean).slice(0, 10);
export const pickVariant = (raw: unknown, random: () => number = Math.random): string => {
  const list = variantsOf(raw);
  return list.length ? list[Math.min(list.length - 1, Math.floor(random() * list.length))] : "";
};

const parse = (raw: string): Record<string, any> => {
  try {
    return JSON.parse(raw || "{}");
  } catch (e) {
    return {};
  }
};

// The trigger for a comment: of the active ones that fit, the most specific (a chosen post, then words), then the oldest.
export const pickCommentTrigger = <T extends { id: number; config: string }>(triggers: T[], ctx: CommentContext): T | null => {
  const fits = triggers
    .map(t => ({ t, c: parse(t.config) }))
    .filter(({ c }) => (!c.whatsappId || Number(c.whatsappId) === Number(ctx.whatsappId))
      && (!c.mediaId || String(c.mediaId) === String(ctx.mediaId))
      && hasKeyword(ctx.text, keywordsOf(c.keywords)))
    .sort((a, b) => (b.c.mediaId ? 1 : 0) - (a.c.mediaId ? 1 : 0) || (keywordsOf(b.c.keywords).length ? 1 : 0) - (keywordsOf(a.c.keywords).length ? 1 : 0) || a.t.id - b.t.id);
  return fits.length ? fits[0].t : null;
};

// a trigger of comments must do something: answer in public, send the private message, or both
export const commentTriggerProblem = (config: Record<string, any>): string | null =>
  !variantsOf(config.publicReplies).length && !String(config.dmText || "").trim() ? "ERR_TRIGGER_IG_NO_ACTION" : null;

export const graphOf = async (whatsapp: Whatsapp): Promise<string> => {
  if (getConfig(whatsapp).mode === "oauth") return IG_GRAPH;
  const { GRAPH } = await import("../../channels/meta");
  return GRAPH;
};

// the reason the Meta gave, short and without the token
const reasonOf = (err: any): string => String(err?.response?.data?.error?.message || err?.message || err).replace(/access_token=[^&\s]+/g, "access_token=…").slice(0, 300);

// The webhook "comments" of an Instagram account (entry.changes[].value). Own comments (the replies of this system) are ignored.
export const handleInstagramComment = async (whatsapp: Whatsapp, value: any): Promise<void> => {
  const config = getConfig(whatsapp);
  const commentId = String(value?.id || "");
  const fromId = String(value?.from?.id || "");
  const username = String(value?.from?.username || "").slice(0, 64);
  const text = String(value?.text || "");
  const mediaId = String(value?.media?.id || "");
  if (!commentId || !fromId) return;
  if (fromId === String(config.igUserId || "") || (username && username === String(config.username || ""))) return;

  const triggers = await AutomationTrigger.findAll({ where: { event: COMMENT_EVENT, active: true } as any, order: [["id", "ASC"]] });
  const trigger = pickCommentTrigger(triggers, { whatsappId: whatsapp.id, mediaId, text });
  if (!trigger) return;
  const c = parse(trigger.config);

  // the row is the lock: a comment delivered twice (or by two workers) is answered once
  let action: InstagramCommentAction;
  try {
    action = await InstagramCommentAction.create({ whatsappId: whatsapp.id, triggerId: trigger.id, commentId, mediaId: mediaId || null, fromId, username: username || null, text: text.slice(0, 1000), flowId: trigger.flowId || null } as any);
  } catch (err) {
    if ((err as any)?.name === "SequelizeUniqueConstraintError") return;
    throw err;
  }

  const base = await graphOf(whatsapp);
  const params = { access_token: config.accessToken };
  const patch: Record<string, any> = {};
  const errors: string[] = [];

  const reply = pickVariant(c.publicReplies);
  if (reply) {
    try {
      await axios.post(`${base}/${commentId}/replies`, null, { params: { ...params, message: reply }, timeout: 15000 });
      Object.assign(patch, { publicReply: reply, publicStatus: "sent" });
    } catch (err) {
      Object.assign(patch, { publicReply: reply, publicStatus: "failed" });
      errors.push(`resposta pública: ${reasonOf(err)}`);
    }
  }
  const dm = String(c.dmText || "").trim().slice(0, 1000);
  if (dm) {
    try {
      await axios.post(`${base}/me/messages`, { recipient: { comment_id: commentId }, message: { text: dm } }, { params, timeout: 15000 });
      patch.dmStatus = "sent";
    } catch (err) {
      patch.dmStatus = "failed";
      errors.push(`mensagem privada: ${reasonOf(err)}`);
    }
  }
  if (errors.length) {
    patch.error = errors.join(" | ").slice(0, 300);
    logger.warn(`Instagram comment ${commentId} (trigger ${trigger.id}): ${patch.error}`);
  }
  await action.update(patch);
  await trigger.update({ runCount: trigger.runCount + 1, lastRunAt: new Date() });
};

// The person answered the private message of a comment (Instagram, or a Facebook Page by the Messenger, FacebookComments.ts): the flow of
// that trigger starts in this conversation (once).
export const runCommentFlow = async (ticket: Ticket): Promise<boolean> => {
  const number = String((ticket as any).contact?.number || "");
  if (!number.startsWith("ig_") && !number.startsWith("fb_")) return false;
  const pending = await InstagramCommentAction.findOne({
    where: { whatsappId: ticket.whatsappId, fromId: number.slice(3), dmStatus: "sent", flowId: { [Op.ne]: null }, flowStartedAt: null, createdAt: { [Op.gt]: new Date(Date.now() - DM_WINDOW_MS) } } as any,
    order: [["createdAt", "DESC"]]
  });
  if (!pending) return false;
  const [claimed] = await InstagramCommentAction.update({ flowStartedAt: new Date() } as any, { where: { id: pending.id, flowStartedAt: null } as any });
  if (!claimed) return false;
  const flow = await ChatFlow.findByPk(pending.flowId, { attributes: ["id", "status"] });
  if (!flow || flow.status !== "published") return false;
  const { startFlowForTicket } = await import("../FlowServices/Runner");
  return startFlowForTicket(flow.id, ticket.id);
};

// the last comments a trigger handled (the "Execuções" of the trigger)
export const commentActionsOf = async (triggerId: number, limit = 50) =>
  (await InstagramCommentAction.findAll({ where: { triggerId } as any, order: [["createdAt", "DESC"]], limit })).map(a => ({
    id: a.id,
    username: a.username,
    text: a.text,
    publicReply: a.publicReply,
    publicStatus: a.publicStatus,
    dmStatus: a.dmStatus,
    error: a.error,
    flowStarted: !!a.flowStartedAt,
    createdAt: a.createdAt
  }));

// a story mention of a connection with an active "Menção em story" trigger: that trigger answers, not the agent or the other flows
export const storyTriggerAnswers = async (ticket: Ticket, body: string): Promise<boolean> => {
  if (body !== STORY_TEXT || !String((ticket as any).contact?.number || "").startsWith("ig_")) return false;
  const triggers = await AutomationTrigger.findAll({ where: { event: STORY_EVENT, active: true, flowId: { [Op.ne]: null } } as any, attributes: ["id", "config"] });
  return triggers.some(t => { const c = parse(t.config); return !c.whatsappId || Number(c.whatsappId) === Number(ticket.whatsappId); });
};

// The health of an Instagram connection, in plain terms: the account answers, the access is valid for how long, the comments
// permission was given, the webhook brings comments, and when the last message and comment arrived.
export const COMMENTS_PERMISSION = "instagram_business_manage_comments";
export const instagramHealth = async (whatsapp: Whatsapp) => {
  const config = getConfig(whatsapp);
  const oauth = config.mode === "oauth";
  let account: { ok: boolean; username?: string; reason?: string };
  try {
    const { data } = await axios.get(`${await graphOf(whatsapp)}/me`, { params: { access_token: config.accessToken, fields: oauth ? "user_id,username" : "id,name" }, timeout: 10000 });
    account = { ok: true, username: data.username ? `@${data.username}` : data.name || String(data.id || "") };
  } catch (err) {
    account = { ok: false, reason: reasonOf(err) };
  }
  const expires = config.tokenExpiresAt ? new Date(config.tokenExpiresAt) : null;
  const daysLeft = expires && !Number.isNaN(expires.getTime()) ? Math.floor((expires.getTime() - Date.now()) / 86400000) : null;
  const permissions: string[] = Array.isArray(config.permissions) ? config.permissions : [];
  const fields = String(config.subscribedFields || "");
  const [row] = (await InstagramCommentAction.sequelize!.query(
    `SELECT (SELECT MAX(m."createdAt") FROM "Messages" m JOIN "Tickets" t ON t.id = m."ticketId" WHERE t."whatsappId" = :id AND m."fromMe" = false) AS "lastMessageAt",
            (SELECT MAX("createdAt") FROM "InstagramCommentActions" WHERE "whatsappId" = :id) AS "lastCommentAt"`,
    { replacements: { id: whatsapp.id }, plain: false }
  )) as any[];
  const last = (row && row[0]) || {};
  return {
    status: whatsapp.status,
    mode: oauth ? "login" : "manual",
    account,
    tokenExpiresAt: expires ? expires.toISOString() : null,
    daysLeft,
    // unknown: connected before this system read the permissions (reconnect to know)
    comments: !oauth ? "unknown" : permissions.length ? (permissions.includes(COMMENTS_PERMISSION) ? "ok" : "missing") : "unknown",
    webhookComments: !oauth ? "unknown" : fields ? (fields.split(",").includes("comments") ? "ok" : "missing") : config.subscribed === false ? "missing" : "unknown",
    lastMessageAt: last.lastMessageAt || null,
    lastCommentAt: last.lastCommentAt || null
  };
};

// the latest posts of the account, to choose the post of a trigger
export const recentMedia = async (whatsapp: Whatsapp) => {
  const config = getConfig(whatsapp);
  const owner = config.mode === "oauth" ? "me" : String(config.igUserId || config.instagramId || "me");
  const { data } = await axios.get(`${await graphOf(whatsapp)}/${owner}/media`, {
    params: { access_token: config.accessToken, fields: "id,caption,media_type,thumbnail_url,media_url,permalink,timestamp", limit: 24 },
    timeout: 15000
  });
  return (Array.isArray(data?.data) ? data.data : []).map((m: any) => ({
    id: String(m.id),
    caption: String(m.caption || "").slice(0, 140),
    type: m.media_type || null,
    image: m.thumbnail_url || (m.media_type === "VIDEO" ? null : m.media_url) || null,
    permalink: m.permalink || null,
    timestamp: m.timestamp || null
  }));
};
