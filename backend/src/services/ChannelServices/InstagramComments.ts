import axios from "axios";
import { Op } from "sequelize";

import AutomationTrigger from "../../models/AutomationTrigger";
import ChatFlow from "../../models/ChatFlow";
import InstagramCommentAction from "../../models/InstagramCommentAction";
import Ticket from "../../models/Ticket";
import Whatsapp from "../../models/Whatsapp";
import { getConfig } from "../../channels/types";
import { IG_GRAPH } from "../../helpers/MetaApp";
import { CardButton, LinkButton, cleanLinkButtons } from "../../helpers/LinkButtons";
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

// how a keyword matches the comment: "word" (default) a whole word or expression anywhere, "contains" any part of it, "starts" the
// beginning of the comment, "exact" the whole comment (punctuation and repeated spaces do not count)
export type MatchMode = "word" | "contains" | "starts" | "exact";
export const MATCH_MODES: MatchMode[] = ["word", "contains", "starts", "exact"];
const plain = (s: string): string => normalize(s).replace(/[^a-z0-9\s]/g, " ").replace(/\s+/g, " ").trim();

export const hasKeyword = (text: string, keywords: string[], mode: MatchMode | string = "word"): boolean => {
  if (!keywords.length) return true;
  const t = normalize(text);
  switch (mode) {
    case "contains":
      return keywords.some(k => t.includes(k));
    case "starts":
      return keywords.some(k => t.startsWith(k) || plain(t).startsWith(plain(k)));
    case "exact":
      return keywords.some(k => plain(t) === plain(k));
    default:
      return keywords.some(k => new RegExp(`(^|[^a-z0-9])${escape(k)}([^a-z0-9]|$)`).test(t));
  }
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
      && hasKeyword(ctx.text, keywordsOf(c.keywords), c.matchMode))
    .sort((a, b) => (b.c.mediaId ? 1 : 0) - (a.c.mediaId ? 1 : 0) || (keywordsOf(b.c.keywords).length ? 1 : 0) - (keywordsOf(a.c.keywords).length ? 1 : 0) || a.t.id - b.t.id);
  return fits.length ? fits[0].t : null;
};

// a trigger of comments must do something: answer in public, send the private message, or both
export const commentTriggerProblem = (config: Record<string, any>): string | null => {
  const dm = !!String(config.dmText || "").trim();
  if (!variantsOf(config.publicReplies).length && !dm) return "ERR_TRIGGER_IG_NO_ACTION";
  // the buttons go after the person answers the private message: without it they never go
  if (config.dmLinks && !dm) return "ERR_TRIGGER_IG_LINKS_NEED_DM";
  return null;
};

export const graphOf = async (whatsapp: Whatsapp): Promise<string> => {
  if (getConfig(whatsapp).mode === "oauth") return IG_GRAPH;
  const { GRAPH } = await import("../../channels/meta");
  return GRAPH;
};

// the reason the Meta gave, short and without the token
export const reasonOf = (err: any): string => String(err?.response?.data?.error?.message || err?.message || err).replace(/access_token=[^&\s]+/g, "access_token=…").slice(0, 300);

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

  // every comment is kept (the "Comentários" of the connection) and the moderation of the connection hides the ones with personal data;
  // a failure here never stops the trigger
  try {
    const { recordComment } = await import("./InstagramModeration");
    await recordComment(whatsapp, { commentId, mediaId, fromId, username, text });
  } catch (err) {
    logger.warn(`Instagram comment ${commentId}: not kept (${(err as any)?.message || err})`);
  }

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

// the buttons of a trigger, sent in the message after the private reply (the Meta documents the private reply with text only)
export const linksOfConfig = (config: Record<string, any>): { text: string; buttons: LinkButton[] } | null => {
  const raw = config && config.dmLinks;
  const buttons = raw ? cleanLinkButtons(raw.buttons) : null;
  const text = String(raw?.text || "").trim();
  return buttons && buttons.length && text ? { text, buttons } : null;
};

// "Exigir seguir o perfil": the Meta lets the account read whether the person follows it only after the person writes to it (the
// user profile of the messaging API, field is_user_follow_business), so the check happens when the person answers the private message.
export const FOLLOW_BUTTON = "Já sigo";
export const FOLLOW_PAYLOAD = "IG_FOLLOW_CHECK";
export const DEFAULT_FOLLOW_TEXT = "Para receber o link, siga o nosso perfil e depois toque em Já sigo.";
export const NOT_FOLLOWING_YET = "Ainda não encontramos o seu follow. Siga o perfil e toque em Já sigo de novo.";

// true or false as the Meta answers; null when it could not be read (the delivery then goes on: a failure of the Meta never holds the lead)
export const followsBusiness = async (whatsapp: Whatsapp, igsid: string): Promise<boolean | null> => {
  try {
    const { data } = await axios.get(`${await graphOf(whatsapp)}/${igsid}`, { params: { fields: "is_user_follow_business", access_token: getConfig(whatsapp).accessToken }, timeout: 10000 });
    return typeof data?.is_user_follow_business === "boolean" ? data.is_user_follow_business : null;
  } catch (err) {
    logger.warn(`Instagram follow check failed (connection ${whatsapp.id}): ${reasonOf(err)}`);
    return null;
  }
};

// the profile of the account, for the button "Abrir o perfil"
const profileUrlOf = (whatsapp: Whatsapp): string | null => {
  const name = String(getConfig(whatsapp).username || String(whatsapp.session || "").replace(/^@/, "")).trim();
  return /^[A-Za-z0-9._]{1,30}$/.test(name) ? `https://www.instagram.com/${name}` : null;
};

const sendOnTicket = async (ticketId: number, body: string, links: CardButton[]): Promise<void> => {
  const { default: SendWhatsAppMessage } = await import("../WbotServices/SendWhatsAppMessage");
  const { default: ShowTicketService } = await import("../TicketServices/ShowTicketService");
  // the conversation with its connection and contact (the send picks the channel by them)
  await SendWhatsAppMessage({ body, ticket: await ShowTicketService(ticketId), automated: true, links });
};

// The person answered the private message of a comment (Instagram, or a Facebook Page by the Messenger, FacebookComments.ts). When the trigger requires following the account and the person does not follow
// it, the system asks once (with "Abrir o perfil" and "Já sigo") and delivers when the person taps "Já sigo" and the Meta confirms the
// follow. Then the link buttons of the trigger go (once) and its flow starts in this conversation. The private reply itself goes as text
// only (the Meta documents it with a text message), so the buttons wait for this answer. `body`: what the person wrote or tapped.
export const runCommentFlow = async (ticket: Ticket, body = ""): Promise<boolean> => {
  const number = String((ticket as any).contact?.number || "");
  if (!number.startsWith("ig_") && !number.startsWith("fb_")) return false;
  const pending = await InstagramCommentAction.findOne({
    where: { whatsappId: ticket.whatsappId, fromId: number.slice(3), dmStatus: "sent", flowStartedAt: null, createdAt: { [Op.gt]: new Date(Date.now() - DM_WINDOW_MS) } } as any,
    order: [["createdAt", "DESC"]]
  });
  if (!pending) return false;
  const trigger = pending.triggerId ? await AutomationTrigger.findByPk(pending.triggerId, { attributes: ["id", "config"] }) : null;
  const c = trigger ? parse(trigger.config) : {};
  const links = linksOfConfig(c);
  if (!pending.flowId && !links) return false;

  if (c.requireFollow === "yes") {
    const whatsapp = await Whatsapp.findByPk(ticket.whatsappId);
    if (whatsapp && (await followsBusiness(whatsapp, number.slice(3))) === false) {
      const tapped = normalize(body) === normalize(FOLLOW_BUTTON);
      // asked already and the person wrote something else: the conversation goes on with the agent or the team (the delivery waits)
      if (pending.followAskedAt && !tapped) return false;
      // the first ask is claimed (a webhook delivered twice asks once); a tap always gets an answer
      const where: any = { id: pending.id, flowStartedAt: null };
      if (!pending.followAskedAt) where.followAskedAt = null;
      const [asked] = await InstagramCommentAction.update({ followAskedAt: new Date() } as any, { where });
      if (!asked) return true;
      const profile = profileUrlOf(whatsapp);
      const text = tapped && pending.followAskedAt ? NOT_FOLLOWING_YET : String(c.followText || "").trim().slice(0, 1000) || DEFAULT_FOLLOW_TEXT;
      try {
        await sendOnTicket(ticket.id, text, [...(profile ? [{ label: "Abrir o perfil", url: profile }] : []), { label: FOLLOW_BUTTON, payload: FOLLOW_PAYLOAD }]);
      } catch (err) {
        logger.warn(`Instagram comment ${pending.id}: follow request not sent: ${(err as any)?.message || err}`);
      }
      return true;
    }
  }

  const [claimed] = await InstagramCommentAction.update({ flowStartedAt: new Date() } as any, { where: { id: pending.id, flowStartedAt: null } as any });
  if (!claimed) return false;
  if (links) {
    try {
      await sendOnTicket(ticket.id, links.text, links.buttons);
    } catch (err) {
      logger.warn(`Instagram comment ${pending.id}: link buttons not sent: ${(err as any)?.message || err}`);
    }
  }
  if (!pending.flowId) return true;
  const flow = await ChatFlow.findByPk(pending.flowId, { attributes: ["id", "status"] });
  if (!flow || flow.status !== "published") return !!links;
  const { startFlowForTicket } = await import("../FlowServices/Runner");
  return (await startFlowForTicket(flow.id, ticket.id)) || !!links;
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
    followAsked: !!a.followAskedAt,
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
