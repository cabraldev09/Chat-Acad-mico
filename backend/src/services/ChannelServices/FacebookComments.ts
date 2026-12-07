import axios from "axios";

import AutomationTrigger from "../../models/AutomationTrigger";
import InstagramCommentAction from "../../models/InstagramCommentAction";
import Whatsapp from "../../models/Whatsapp";
import { getConfig } from "../../channels/types";
import { getSetting } from "../../helpers/AppSettings";
import { FB_GRAPH } from "../../helpers/FacebookApp";
import { logger } from "../../utils/logger";
import { FB_COMMENTS_ENABLED, FB_COMMENTS_PERMISSION } from "./FacebookFeatures";
import { pickCommentTrigger, pickVariant } from "./InstagramComments";

// Comments on the Facebook Page (docs/PUBLICACOES.md): the same model as the Instagram comments (InstagramComments.ts). A person comments
// on a post of the Page, the "Comentário na Página do Facebook" trigger that fits (Page, post, words) answers in public, sends ONE
// private reply by the Messenger (Send API with recipient.comment_id, allowed once per comment within 7 days) and, when the person
// answers, starts the chosen flow in the Messenger conversation (runCommentFlow). The same table keeps what was done with each comment
// (InstagramCommentActions, one row per comment id: a webhook delivered twice is answered once).
//
// SWITCHED OFF by default (facebook_comments_enabled): the Page only sends the "feed" field, and the login only asks
// pages_read_engagement and pages_manage_engagement, after the owner turns it on (Conexões > Conectar Página do Facebook).

export const FB_COMMENT_EVENT = "facebook.comment";
export { FB_COMMENTS_ENABLED, FB_COMMENTS_PERMISSION };

export const facebookCommentsEnabled = async (): Promise<boolean> => String(await getSetting(FB_COMMENTS_ENABLED, "false")) === "true";

const parse = (raw: string): Record<string, any> => {
  try {
    return JSON.parse(raw || "{}");
  } catch (e) {
    return {};
  }
};
const reasonOf = (err: any): string => String(err?.response?.data?.error?.message || err?.message || err).replace(/access_token=[^&\s]+/g, "access_token=…").slice(0, 300);

// The "feed" change of a Page (entry.changes[].value). Only a new comment of someone else counts: the comments of the Page itself (the
// replies of this system), edits, removals, reactions and new posts are ignored.
export const handleFacebookFeed = async (whatsapp: Whatsapp, pageId: string, value: any): Promise<void> => {
  if (value?.item !== "comment" || value?.verb !== "add") return;
  const config = getConfig(whatsapp);
  const commentId = String(value.comment_id || "");
  const fromId = String(value.from?.id || "");
  const postId = String(value.post_id || "");
  const text = String(value.message || "");
  if (!commentId || !fromId) return;
  if (fromId === String(pageId || "") || fromId === String(config.pageId || "")) return;
  if (!(await facebookCommentsEnabled())) return;

  const triggers = await AutomationTrigger.findAll({ where: { event: FB_COMMENT_EVENT, active: true } as any, order: [["id", "ASC"]] });
  const trigger = pickCommentTrigger(triggers, { whatsappId: whatsapp.id, mediaId: postId, text });
  if (!trigger) return;
  const c = parse(trigger.config);

  // the row is the lock: a comment delivered twice (or by two workers) is answered once
  let action: InstagramCommentAction;
  try {
    action = await InstagramCommentAction.create({
      whatsappId: whatsapp.id, triggerId: trigger.id, commentId, mediaId: postId || null, fromId, username: String(value.from?.name || "").slice(0, 64) || null,
      text: text.slice(0, 1000), flowId: trigger.flowId || null
    } as any);
  } catch (err) {
    if ((err as any)?.name === "SequelizeUniqueConstraintError") return;
    throw err;
  }

  const params = { access_token: config.accessToken };
  const patch: Record<string, any> = {};
  const errors: string[] = [];
  const reply = pickVariant(c.publicReplies);
  if (reply) {
    try {
      await axios.post(`${FB_GRAPH}/${commentId}/comments`, null, { params: { ...params, message: reply }, timeout: 15000 });
      Object.assign(patch, { publicReply: reply, publicStatus: "sent" });
    } catch (err) {
      Object.assign(patch, { publicReply: reply, publicStatus: "failed" });
      errors.push(`resposta pública: ${reasonOf(err)}`);
    }
  }
  const dm = String(c.dmText || "").trim().slice(0, 1000);
  if (dm) {
    try {
      const { data } = await axios.post(`${FB_GRAPH}/me/messages`, { recipient: { comment_id: commentId }, message: { text: dm } }, { params, timeout: 15000 });
      patch.dmStatus = "sent";
      // the person answers by the Messenger with another id (the one of the Page conversation): that is the one the flow waits for
      if (data?.recipient_id) patch.fromId = String(data.recipient_id);
    } catch (err) {
      patch.dmStatus = "failed";
      errors.push(`mensagem privada: ${reasonOf(err)}`);
    }
  }
  if (errors.length) {
    patch.error = errors.join(" | ").slice(0, 300);
    logger.warn(`Facebook comment ${commentId} (trigger ${trigger.id}): ${patch.error}`);
  }
  await action.update(patch);
  await trigger.update({ runCount: trigger.runCount + 1, lastRunAt: new Date() });
};
