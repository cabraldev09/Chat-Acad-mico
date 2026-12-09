import { randomUUID } from "crypto";
import fs from "fs";
import { Request, Response } from "express";
import { Op } from "sequelize";

import AppError from "../errors/AppError";
import SocialPost from "../models/SocialPost";
import Whatsapp from "../models/Whatsapp";
import SocialAccount from "../models/SocialAccount";
import Polo from "../models/Polo";
import User from "../models/User";
import { roleOf } from "../helpers/Roles";
import { coordinationReachesConnection, polosOfCoordination } from "../helpers/PoloAccess";
import { signedFileUrl } from "../helpers/SignedFile";
import { getConfig } from "../channels/types";
import {
  automationProblem, canTouch, channelOf, destinationBody, destinationsProblem, isLocked, normalizeAutomation, normalizeDestinations, normalizePost, parseJson,
  postProblem, postScope, PostMedia, summarize
} from "../services/PostServices/Posts";
import { POSTS_TIKTOK_ENABLED, TIKTOK_PUBLISH_SCOPE, getTiktokApp, isTiktokAppReady, tiktokAudited, tiktokEnabled } from "../helpers/TiktokApp";
import { tiktokOptionsProblem } from "../services/PostServices/TiktokRules";
import { openConfig } from "../helpers/Secrets";
import ChatFlow from "../models/ChatFlow";
import { PUBLISH_PERMISSION, POSTS_IG_ENABLED, instagramEnabled, publishingQuota } from "../services/PostServices/Instagram";
import { getPublicUrl } from "../helpers/PublicUrl";
import { setSetting } from "../helpers/AppSettings";
import { FB_PUBLISH_PERMISSION, POSTS_FB_ENABLED, facebookEnabled } from "../services/PostServices/Facebook";
import { FB_LOGIN_MODE } from "../helpers/FacebookApp";
import { FB_COMMENTS_PERMISSION } from "../services/ChannelServices/FacebookFeatures";
import { publicFile } from "../helpers/PublicFile";

// Publicações (docs/PUBLICACOES.md): the posts of the social networks, for the administration and the coordination (routes with
// isManager). The coordination sees and changes the posts of its polos and the ones it created; it schedules only on the connections it
// reaches on the Conexões screen (helpers/PoloAccess.ts).

const me = (req: Request) => Number(req.user.id);
// the posts of one publication are written together: all or none (the connection the model is registered on)
const together = <T>(fn: (transaction: any) => Promise<T>): Promise<T> => SocialPost.sequelize!.transaction(fn);
const scopeOf = async (req: Request) => {
  const role = roleOf(req.user);
  const polos = await polosOfCoordination(req);
  return { role, polos, me: me(req) };
};

// the cover of a Reels goes with a signed link, for the preview (the link is not saved: optionsOf drops it)
const optionsView = (o: Record<string, any>) => (o.coverFile ? { ...o, coverUrl: signedFileUrl(o.coverFile) } : o);

// what the screen shows of a post: the media with a link the browser can open (signed, for the preview)
export const postView = (p: SocialPost, extra: { connectionName?: string | null; createdByName?: string | null } = {}) => {
  const media = parseJson<PostMedia[]>(p.media, []);
  const progress = parseJson<Record<string, any>>(p.progress, {});
  return {
    id: p.id,
    groupId: p.groupId || null,
    network: p.network,
    kind: p.kind,
    whatsappId: p.whatsappId || null,
    accountId: p.accountId || null,
    connectionName: extra.connectionName || null,
    caption: p.caption || "",
    firstComment: p.firstComment || "",
    media: media.map(m => ({ ...m, url: signedFileUrl(m.file) })),
    options: optionsView(parseJson<Record<string, any>>(p.options, {})),
    status: p.status,
    scheduledAt: p.scheduledAt || null,
    publishedAt: p.publishedAt || null,
    externalId: p.externalId || null,
    permalink: p.permalink || null,
    error: p.error || null,
    firstCommentStatus: p.firstCommentStatus || "none",
    automation: parseJson(p.automation, null),
    triggerId: p.triggerId || null,
    attempts: p.attempts || 0,
    // the network did not answer the publish call: the post may have gone out (editing or sending again asks to confirm)
    uncertain: p.status === "failed" && !!progress.uncertain,
    // published, but the network gave no id back (no link, no first comment, no automation)
    missingId: p.status === "published" && !!progress.missingId,
    poloId: p.poloId || null,
    createdBy: p.createdBy || null,
    createdByName: extra.createdByName || null,
    createdAt: p.createdAt,
    updatedAt: p.updatedAt
  };
};

const viewsOf = async (rows: SocialPost[]) => {
  const conns = await Whatsapp.findAll({ where: { id: { [Op.in]: [...new Set(rows.map(r => r.whatsappId).filter(Boolean))] } } as any, attributes: ["id", "name"] });
  const accs = await SocialAccount.findAll({ where: { id: { [Op.in]: [...new Set(rows.map(r => r.accountId).filter(Boolean))] } } as any, attributes: ["id", "name"] });
  const accName = new Map(accs.map(a => [a.id, a.name]));
  const users = await User.findAll({ where: { id: { [Op.in]: [...new Set(rows.map(r => r.createdBy).filter(Boolean))] } } as any, attributes: ["id", "name"] });
  const connName = new Map(conns.map(c => [c.id, c.name]));
  const userName = new Map(users.map(u => [u.id, u.name]));
  return rows.map(r => postView(r, { connectionName: (r.accountId ? accName.get(r.accountId) : connName.get(r.whatsappId)) || null, createdByName: userName.get(r.createdBy) || null }));
};

// the Instagram and Facebook Page connections this person may publish on (the same ones the Conexões screen shows them)
const reachableConnections = async (req: Request): Promise<Whatsapp[]> => {
  const all = await Whatsapp.findAll({ where: { channel: { [Op.in]: ["instagram", "messenger"] } } as any, order: [["name", "ASC"]] });
  const out: Whatsapp[] = [];
  // eslint-disable-next-line no-await-in-loop
  for (const w of all) if (await coordinationReachesConnection(req, w.ownerId)) out.push(w);
  return out;
};

// the TikTok accounts this person may publish on: the administration, all; the coordination, the ones of its polos (the same rule as
// the connections: the account belongs to the person who connected it, null = the management)
export const reachableAccounts = async (req: Request): Promise<SocialAccount[]> => {
  const all = await SocialAccount.findAll({ where: { network: "tiktok" } as any, order: [["name", "ASC"]] });
  const out: SocialAccount[] = [];
  // eslint-disable-next-line no-await-in-loop
  for (const a of all) if (await coordinationReachesConnection(req, a.ownerId)) out.push(a);
  return out;
};

const loadOwn = async (req: Request): Promise<SocialPost> => {
  const post = await SocialPost.findByPk(Number(req.params.id));
  const { role, polos } = await scopeOf(req);
  if (!post || !canTouch(post, role, me(req), polos)) throw new AppError("ERR_NOT_FOUND", 404);
  return post;
};

// a post that may have gone out (the network did not answer the publish call): changing it or sending it again could publish it twice, so
// the person confirms first that they checked the network (`confirm: true` in the body; without it, 409 ERR_POST_UNCERTAIN)
const isUncertain = (p: SocialPost): boolean => p.status === "failed" && !!parseJson<Record<string, any>>(p.progress, {}).uncertain;
const confirmed = (req: Request): boolean => req.body?.confirm === true || req.body?.confirm === "true";
const needsConfirm = (req: Request, posts: SocialPost[]): void => {
  if (posts.some(isUncertain) && !confirmed(req)) throw new AppError("ERR_POST_UNCERTAIN", 409);
};

// whether a Page may write the first comment (pages_manage_engagement): "missing" only when it entered by the login and the Meta said which
// permissions it gave; a connection by pasted key (or one that does not say) is "unknown" and is not refused
const commentPermission = (w: Whatsapp): "ok" | "missing" | "unknown" => {
  const c = getConfig(w);
  const permissions: string[] = Array.isArray(c.permissions) ? c.permissions : [];
  if (c.mode !== FB_LOGIN_MODE || !permissions.length) return "unknown";
  return permissions.includes(FB_COMMENTS_PERMISSION) ? "ok" : "missing";
};

// the size of the file on the disk (what the network will download), when it is there
const sizeOnDisk = (file: string): number | null => {
  try {
    return fs.statSync(publicFile(file)).size;
  } catch (e) {
    return null;
  }
};

// the connection and the polo a person chose must be theirs to choose
const checkChoices = async (req: Request, input: { network: string; whatsappId: number | null; accountId: number | null; poloId: number | null }): Promise<void> => {
  if (input.accountId) {
    const a = await SocialAccount.findByPk(input.accountId, { attributes: ["id", "network", "ownerId"] });
    if (!a || a.network !== input.network) throw new AppError("ERR_POST_CONNECTION", 400);
    if (!(await coordinationReachesConnection(req, a.ownerId))) throw new AppError("ERR_NO_PERMISSION", 403);
  }
  if (input.whatsappId) {
    const w = await Whatsapp.findByPk(input.whatsappId, { attributes: ["id", "channel", "ownerId"] });
    if (!w || w.channel !== channelOf(input.network)) throw new AppError("ERR_POST_CONNECTION", 400);
    if (!(await coordinationReachesConnection(req, w.ownerId))) throw new AppError("ERR_NO_PERMISSION", 403);
  }
  if (input.poloId) {
    const { polos } = await scopeOf(req);
    if (polos && !polos.includes(input.poloId)) throw new AppError("ERR_NO_PERMISSION", 403);
    if (!(await Polo.findByPk(input.poloId, { attributes: ["id"] }))) throw new AppError("ERR_NOT_FOUND", 404);
  }
};

// "scheduled" asks for a post ready to go out; anything else keeps it a draft. `body` is the post of one network (the request itself, or
// one destination of a publication for several networks)
const fieldsFrom = async (req: Request, body: any = req.body || {}) => {
  const input = normalizePost(body);
  input.media = input.media.map(m => {
    const size = sizeOnDisk(m.file);
    return size ? { ...m, size } : m;
  });
  const schedule = body.status === "scheduled";
  const problem = postProblem(input, { schedule });
  if (problem) throw new AppError(problem, 400);
  // TikTok, before the audit of the app: only private posts (the queue checks it again)
  if (schedule && input.network === "tiktok") {
    const tiktokIssue = tiktokOptionsProblem(input.options, { audited: await tiktokAudited() });
    if (tiktokIssue) throw new AppError(tiktokIssue, 400);
  }
  await checkChoices(req, input);
  // the first comment of a Page needs pages_manage_engagement (the screen hides it; without it the post would go out with a warning)
  if (input.network === "facebook" && input.firstComment && input.whatsappId) {
    const page = await Whatsapp.findByPk(input.whatsappId);
    if (page && commentPermission(page) === "missing") throw new AppError("ERR_POST_FIRST_COMMENT_PERMISSION", 400);
  }
  // the comment automation that starts when the post goes out (optional)
  const automation = normalizeAutomation(body.automation);
  const automationIssue = automationProblem(automation, input.kind, input.network);
  if (automationIssue) throw new AppError(automationIssue, 400);
  if (automation?.flowId && !(await ChatFlow.findByPk(automation.flowId, { attributes: ["id"] }))) throw new AppError("ERR_NOT_FOUND", 404);
  return {
    network: input.network,
    kind: input.kind,
    whatsappId: input.whatsappId,
    accountId: input.accountId,
    caption: input.caption,
    firstComment: input.firstComment,
    media: JSON.stringify(input.media),
    options: JSON.stringify(input.options),
    scheduledAt: input.scheduledAt,
    poloId: input.poloId,
    automation: automation ? JSON.stringify(automation) : null,
    status: schedule ? "scheduled" : "draft",
    // a (re)scheduled post starts a clean queue: due at its time, no attempts, no error
    nextAttemptAt: schedule ? input.scheduledAt : null,
    attempts: 0,
    claimedAt: null,
    error: null
  };
};

const PAGE_SIZE = 200;
const PAGE_MAX = 500;

// the posts between two dates (the week or the month of the calendar) and the drafts without a date
export const index = async (req: Request, res: Response): Promise<Response> => {
  const { role, polos } = await scopeOf(req);
  const scope = postScope(role, me(req), polos);
  const from = req.query.from ? new Date(String(req.query.from)) : null;
  const to = req.query.to ? new Date(String(req.query.to)) : null;
  const when: any[] = [];
  if (from && to && !Number.isNaN(from.getTime()) && !Number.isNaN(to.getTime())) {
    // a published post sits on the day it went out; the others on the day they are scheduled for
    when.push({ publishedAt: { [Op.gte]: from, [Op.lt]: to } }, { publishedAt: null, scheduledAt: { [Op.gte]: from, [Op.lt]: to } }, { scheduledAt: null, publishedAt: null });
  }
  const where: any = { [Op.and]: [scope || {}, when.length ? { [Op.or]: when } : {}] };
  const order: any = [["scheduledAt", "ASC"], ["id", "DESC"]];
  // by pages: `page` (from 1) and `pageSize` (up to 500); the answer says whether there is more. Without `page`, the list of before (the
  // screens that are older than this API)
  if (req.query.page !== undefined) {
    const page = Math.max(1, Math.floor(Number(req.query.page)) || 1);
    const pageSize = Math.min(PAGE_MAX, Math.max(1, Math.floor(Number(req.query.pageSize)) || PAGE_SIZE));
    const rows = await SocialPost.findAll({ where, order, limit: pageSize + 1, offset: (page - 1) * pageSize });
    return res.json({ posts: await viewsOf(rows.slice(0, pageSize)), page, pageSize, hasMore: rows.length > pageSize });
  }
  const rows = await SocialPost.findAll({ where, order, limit: PAGE_MAX });
  return res.json(await viewsOf(rows));
};

export const show = async (req: Request, res: Response): Promise<Response> => {
  const post = await loadOwn(req);
  return res.json((await viewsOf([post]))[0]);
};

// a publication for several networks: one post per destination, all checked before any is saved and saved together (groupId)
const groupFields = async (req: Request) => {
  const body = req.body || {};
  const destinations = normalizeDestinations(body.destinations);
  const problem = destinationsProblem(destinations);
  if (problem) throw new AppError(problem, 400);
  const out: { id: number | null; fields: any }[] = [];
  // eslint-disable-next-line no-await-in-loop
  for (const d of destinations) out.push({ id: d.id, fields: await fieldsFrom(req, destinationBody(body, d)) });
  return out;
};

export const store = async (req: Request, res: Response): Promise<Response> => {
  if (Array.isArray(req.body?.destinations)) {
    const list = await groupFields(req);
    const groupId = randomUUID();
    const rows = await together(async transaction => {
      const created: SocialPost[] = [];
      // eslint-disable-next-line no-await-in-loop
      for (const { fields } of list) created.push(await SocialPost.create({ ...fields, groupId, createdBy: me(req), progress: "{}" } as any, { transaction }));
      return created;
    });
    return res.status(201).json({ groupId, posts: await viewsOf(rows) });
  }
  const fields = await fieldsFrom(req);
  const post = await SocialPost.create({ ...fields, createdBy: me(req), progress: "{}" } as any);
  return res.status(201).json((await viewsOf([post]))[0]);
};

// a post being published or already published is not changed (it would no longer match what is on the network)
export const update = async (req: Request, res: Response): Promise<Response> => {
  const post = await loadOwn(req);
  if (["publishing", "published"].includes(post.status)) throw new AppError("ERR_POST_LOCKED", 409);
  needsConfirm(req, [post]);
  const fields = await fieldsFrom(req);
  // a changed post starts over: containers created for the old media are not reused. The write is conditional: if the queue reserved the post
  // (or published it) between the reading above and now, nothing is written, or the post would go back to "scheduled" and go out twice
  const [changed] = await SocialPost.update({ ...fields, progress: "{}" } as any, {
    where: { id: post.id, claimedAt: null, status: { [Op.notIn]: ["publishing", "published"] } } as any
  });
  if (!changed) throw new AppError("ERR_POST_LOCKED", 409);
  return res.json((await viewsOf([(await SocialPost.findByPk(post.id)) || post]))[0]);
};

// a published post leaves only this list (it stays on the network); one being published waits for the end
export const remove = async (req: Request, res: Response): Promise<Response> => {
  const post = await loadOwn(req);
  if (post.status === "publishing") throw new AppError("ERR_POST_LOCKED", 409);
  // conditional too: a post the queue reserved a moment ago is not deleted from under the publisher
  const gone = await SocialPost.destroy({ where: { id: post.id, claimedAt: null, status: { [Op.ne]: "publishing" } } as any });
  if (!gone) throw new AppError("ERR_POST_LOCKED", 409);
  return res.status(204).send();
};

// ---- the publication as a whole (all its networks). `key` is the groupId, or the id of a post made before the groups (a publication of one
// network). Every post of it must be this person's to touch.
const loadGroup = async (req: Request): Promise<SocialPost[]> => {
  const key = String(req.params.key || "");
  const { role, polos } = await scopeOf(req);
  let rows: SocialPost[] = [];
  if (/^\d+$/.test(key)) {
    const p = await SocialPost.findByPk(Number(key));
    rows = p && !p.groupId ? [p] : [];
  } else if (/^[0-9a-f-]{36}$/i.test(key)) {
    rows = await SocialPost.findAll({ where: { groupId: key } as any, order: [["id", "ASC"]] });
  }
  if (!rows.length || rows.some(p => !canTouch(p, role, me(req), polos))) throw new AppError("ERR_NOT_FOUND", 404);
  return rows;
};

const conflict = () => new AppError("ERR_POST_GROUP_LOCKED", 409);

// edits the networks that have not gone out: each destination with the id of one of its posts changes that post; one without id is a new
// network; a post left out is removed. A post the queue holds or that already went out is not part of an edit: sent in it, the answer is
// 409; left out, it stays as it is. Everything is written together and conditionally: if the queue reserved any of the others in the
// meantime, nothing changes (409).
export const updateGroup = async (req: Request, res: Response): Promise<Response> => {
  const rows = await loadGroup(req);
  const list = await groupFields(req);
  const byId = new Map(rows.map(r => [r.id, r]));
  for (const d of list) {
    if (d.id && !byId.has(d.id)) throw new AppError("ERR_NOT_FOUND", 404);
    if (d.id && isLocked(byId.get(d.id) as SocialPost)) throw conflict();
  }
  needsConfirm(req, list.filter(d => d.id).map(d => byId.get(d.id as number) as SocialPost));
  const kept = new Set(list.map(d => d.id).filter(Boolean));
  const removed = rows.filter(r => !kept.has(r.id) && !isLocked(r));
  const groupId = rows[0].groupId || randomUUID();
  const free = { claimedAt: null, status: { [Op.notIn]: ["publishing", "published"] } };
  await together(async transaction => {
    for (const d of list) {
      if (d.id) {
        // eslint-disable-next-line no-await-in-loop
        const [changed] = await SocialPost.update({ ...d.fields, groupId, progress: "{}" } as any, { where: { id: d.id, ...free } as any, transaction });
        if (!changed) throw conflict();
      } else {
        // eslint-disable-next-line no-await-in-loop
        await SocialPost.create({ ...d.fields, groupId, createdBy: me(req), progress: "{}" } as any, { transaction });
      }
    }
    for (const r of removed) {
      // eslint-disable-next-line no-await-in-loop
      const gone = await SocialPost.destroy({ where: { id: r.id, ...free } as any, transaction });
      if (!gone) throw conflict();
    }
    // a post of before the groups that gained networks joins the new group
    if (!rows[0].groupId) await SocialPost.update({ groupId } as any, { where: { id: rows.map(r => r.id) } as any, transaction });
  });
  const fresh = await SocialPost.findAll({ where: { groupId } as any, order: [["id", "ASC"]] });
  return res.json({ groupId, posts: await viewsOf(fresh) });
};

// removes the whole publication from the list (what went out stays on the network); a network going out right now blocks it (409), and
// nothing is removed unless all are
export const removeGroup = async (req: Request, res: Response): Promise<Response> => {
  const rows = await loadGroup(req);
  if (rows.some(r => r.status === "publishing" || (r.claimedAt && r.status !== "published"))) throw conflict();
  await together(async transaction => {
    const gone = await SocialPost.destroy({ where: { id: rows.map(r => r.id), [Op.or]: [{ claimedAt: null }, { status: "published" }], status: { [Op.ne]: "publishing" } } as any, transaction });
    if (gone !== rows.length) throw conflict();
  });
  return res.status(204).send();
};

// the numbers of the top of the screen (by publication, in the scope of the person); `from` and `to` are the week on the screen
export const summary = async (req: Request, res: Response): Promise<Response> => {
  const { role, polos } = await scopeOf(req);
  const scope = postScope(role, me(req), polos);
  const from = req.query.from ? new Date(String(req.query.from)) : null;
  const to = req.query.to ? new Date(String(req.query.to)) : null;
  const ok = (d: Date | null) => (d && !Number.isNaN(d.getTime()) ? d : null);
  // everything that is not published, and the published of the week (no cut in the number of rows: only these four columns)
  const range = ok(from) || ok(to) ? { publishedAt: { ...(ok(from) ? { [Op.gte]: from } : {}), ...(ok(to) ? { [Op.lt]: to } : {}) } } : {};
  const where = { [Op.and]: [scope || {}, { [Op.or]: [{ status: { [Op.ne]: "published" } }, { status: "published", ...range }] }] };
  const rows = await SocialPost.findAll({ where: where as any, attributes: ["id", "groupId", "status", "publishedAt"], order: [["id", "DESC"]] });
  return res.json(summarize(rows, ok(from), ok(to)));
};

// what the screen needs to open: the accounts it may publish on and the polos it may choose
export const overview = async (req: Request, res: Response): Promise<Response> => {
  const { polos } = await scopeOf(req);
  const conns = await reachableConnections(req);
  const accounts = await reachableAccounts(req);
  const tiktokApp = await getTiktokApp();
  const poloRows = await Polo.findAll({ where: polos ? ({ id: { [Op.in]: polos.length ? polos : [0] } } as any) : {}, attributes: ["id", "name"], order: [["name", "ASC"]] });
  return res.json({
    isAdmin: roleOf(req.user) === "admin",
    // the switch of the network (off: scheduling works, nothing goes out) and whether the Meta can download the files
    publishing: { instagram: await instagramEnabled(), facebook: await facebookEnabled(), tiktok: await tiktokEnabled() },
    // TikTok: whether the app is registered and audited (before the audit, only private posts)
    tiktok: { configured: isTiktokAppReady(tiktokApp), audited: await tiktokAudited() },
    publicUrlOk: /^https:\/\//.test(getPublicUrl()),
    connections: conns.map(w => {
      const c = getConfig(w);
      const permissions: string[] = Array.isArray(c.permissions) ? c.permissions : [];
      const page = w.channel === "messenger";
      // "unknown": a connection by pasted key, or one connected before the system read the permissions
      const byLogin = page ? c.mode === FB_LOGIN_MODE : c.mode === "oauth";
      const needed = page ? FB_PUBLISH_PERMISSION : PUBLISH_PERMISSION;
      const canPublish = !byLogin || !permissions.length ? "unknown" : permissions.includes(needed) ? "ok" : "missing";
      return {
        id: w.id, network: page ? "facebook" : "instagram", name: w.name,
        username: page ? (c.pageName || null) : c.username ? `@${c.username}` : null, status: w.status, canPublish,
        // the first comment of a Page (pages_manage_engagement): the screen hides it where it is missing
        ...(page ? { canComment: commentPermission(w) } : {})
      };
    }),
    // the accounts of the networks that are only for publishing (TikTok): their ids are of SocialAccounts, not of connections
    accounts: accounts.map(a => {
      let scopes: string[] = [];
      try {
        const c = openConfig(JSON.parse(a.config || "{}"));
        scopes = Array.isArray(c.scopes) ? c.scopes : [];
      } catch (e) {
        scopes = [];
      }
      return { id: a.id, network: a.network, name: a.name, status: a.status, canPublish: scopes.includes(TIKTOK_PUBLISH_SCOPE) ? "ok" : "missing" };
    }),
    polos: poloRows.map(p => ({ id: p.id, name: p.name }))
  });
};

// a post that failed goes back to the queue now (the publisher asks the network about what it already created, so it never goes out twice)
export const retry = async (req: Request, res: Response): Promise<Response> => {
  const post = await loadOwn(req);
  if (post.status !== "failed") throw new AppError("ERR_POST_NOT_FAILED", 409);
  needsConfirm(req, [post]);
  const problem = postProblem(normalizePost({ ...post.toJSON(), media: parseJson(post.media, []), options: parseJson(post.options, {}), scheduledAt: new Date() }), { schedule: true });
  if (problem) throw new AppError(problem, 400);
  // only a post still failed and not reserved goes back to the queue: a second click, or the queue answering first, changes nothing (409)
  // confirmed (the person checked the network and the post did not go out): the mark of the call without answer goes away, so the publisher
  // tries again; what it created before (the container, the video) is still asked about first
  const again: Record<string, any> = {};
  if (isUncertain(post)) {
    const progress = parseJson<Record<string, any>>(post.progress, {});
    delete progress.uncertain;
    delete progress.publishStartedAt;
    again.progress = JSON.stringify(progress);
  }
  const [changed] = await SocialPost.update({ status: "scheduled", attempts: 0, nextAttemptAt: new Date(), claimedAt: null, error: null, ...again } as any, {
    where: { id: post.id, status: "failed", claimedAt: null } as any
  });
  if (!changed) throw new AppError("ERR_POST_NOT_FAILED", 409);
  return res.json((await viewsOf([(await SocialPost.findByPk(post.id)) || post]))[0]);
};

// how much of the 24-hour limit of publications the account used (asked to the network now; unknown when it does not answer)
export const limit = async (req: Request, res: Response): Promise<Response> => {
  const w = await Whatsapp.findByPk(Number(req.params.whatsappId));
  if (!w || w.channel !== "instagram") throw new AppError("ERR_NOT_FOUND", 404);
  if (!(await coordinationReachesConnection(req, w.ownerId))) throw new AppError("ERR_NO_PERMISSION", 403);
  const quota = await publishingQuota(w);
  return res.json(quota || { unknown: true });
};

// the switches of the publishing on each network: the administrator alone (route with isSystemAdmin), after the network approves the
// permission. Only the networks sent are changed.
const SWITCHES: Record<string, string> = { instagram: POSTS_IG_ENABLED, facebook: POSTS_FB_ENABLED, tiktok: POSTS_TIKTOK_ENABLED };
export const saveSettings = async (req: Request, res: Response): Promise<Response> => {
  const body = req.body || {};
  const out: Record<string, boolean> = {};
  for (const [network, key] of Object.entries(SWITCHES)) {
    if (body[network] === undefined) continue;
    const on = body[network] === true || body[network] === "true";
    // eslint-disable-next-line no-await-in-loop
    await setSetting(key, on ? "true" : "false");
    out[network] = on;
  }
  return res.json(out);
};
