import { Request, Response } from "express";
import { Op } from "sequelize";

import AppError from "../errors/AppError";
import SocialPost from "../models/SocialPost";
import Whatsapp from "../models/Whatsapp";
import Polo from "../models/Polo";
import User from "../models/User";
import { roleOf } from "../helpers/Roles";
import { coordinationReachesConnection, polosOfCoordination } from "../helpers/PoloAccess";
import { signedFileUrl } from "../helpers/SignedFile";
import { getConfig } from "../channels/types";
import { automationProblem, canTouch, normalizeAutomation, normalizePost, parseJson, postProblem, postScope, PostMedia } from "../services/PostServices/Posts";
import ChatFlow from "../models/ChatFlow";
import { PUBLISH_PERMISSION, POSTS_IG_ENABLED, instagramEnabled, publishingQuota } from "../services/PostServices/Instagram";
import { getPublicUrl } from "../helpers/PublicUrl";
import { setSetting } from "../helpers/AppSettings";

// Publicações (docs/PUBLICACOES.md): the posts of the social networks, for the administration and the coordination (routes with
// isManager). The coordination sees and changes the posts of its polos and the ones it created; it schedules only on the connections it
// reaches on the Conexões screen (helpers/PoloAccess.ts).

const me = (req: Request) => Number(req.user.id);
const scopeOf = async (req: Request) => {
  const role = roleOf(req.user);
  const polos = await polosOfCoordination(req);
  return { role, polos, me: me(req) };
};

// what the screen shows of a post: the media with a link the browser can open (signed, for the preview)
export const postView = (p: SocialPost, extra: { connectionName?: string | null; createdByName?: string | null } = {}) => {
  const media = parseJson<PostMedia[]>(p.media, []);
  return {
    id: p.id,
    network: p.network,
    kind: p.kind,
    whatsappId: p.whatsappId || null,
    connectionName: extra.connectionName || null,
    caption: p.caption || "",
    firstComment: p.firstComment || "",
    media: media.map(m => ({ ...m, url: signedFileUrl(m.file) })),
    options: parseJson<Record<string, any>>(p.options, {}),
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
    poloId: p.poloId || null,
    createdBy: p.createdBy || null,
    createdByName: extra.createdByName || null,
    createdAt: p.createdAt,
    updatedAt: p.updatedAt
  };
};

const viewsOf = async (rows: SocialPost[]) => {
  const conns = await Whatsapp.findAll({ where: { id: { [Op.in]: [...new Set(rows.map(r => r.whatsappId).filter(Boolean))] } } as any, attributes: ["id", "name"] });
  const users = await User.findAll({ where: { id: { [Op.in]: [...new Set(rows.map(r => r.createdBy).filter(Boolean))] } } as any, attributes: ["id", "name"] });
  const connName = new Map(conns.map(c => [c.id, c.name]));
  const userName = new Map(users.map(u => [u.id, u.name]));
  return rows.map(r => postView(r, { connectionName: connName.get(r.whatsappId) || null, createdByName: userName.get(r.createdBy) || null }));
};

// the Instagram connections this person may publish on (the same ones the Conexões screen shows them)
const reachableConnections = async (req: Request): Promise<Whatsapp[]> => {
  const all = await Whatsapp.findAll({ where: { channel: "instagram" } as any, order: [["name", "ASC"]] });
  const out: Whatsapp[] = [];
  // eslint-disable-next-line no-await-in-loop
  for (const w of all) if (await coordinationReachesConnection(req, w.ownerId)) out.push(w);
  return out;
};

const loadOwn = async (req: Request): Promise<SocialPost> => {
  const post = await SocialPost.findByPk(Number(req.params.id));
  const { role, polos } = await scopeOf(req);
  if (!post || !canTouch(post, role, me(req), polos)) throw new AppError("ERR_NOT_FOUND", 404);
  return post;
};

// the connection and the polo a person chose must be theirs to choose
const checkChoices = async (req: Request, input: { whatsappId: number | null; poloId: number | null }): Promise<void> => {
  if (input.whatsappId) {
    const w = await Whatsapp.findByPk(input.whatsappId, { attributes: ["id", "channel", "ownerId"] });
    if (!w || w.channel !== "instagram") throw new AppError("ERR_POST_CONNECTION", 400);
    if (!(await coordinationReachesConnection(req, w.ownerId))) throw new AppError("ERR_NO_PERMISSION", 403);
  }
  if (input.poloId) {
    const { polos } = await scopeOf(req);
    if (polos && !polos.includes(input.poloId)) throw new AppError("ERR_NO_PERMISSION", 403);
    if (!(await Polo.findByPk(input.poloId, { attributes: ["id"] }))) throw new AppError("ERR_NOT_FOUND", 404);
  }
};

// "scheduled" asks for a post ready to go out; anything else keeps it a draft
const fieldsFrom = async (req: Request) => {
  const body = req.body || {};
  const input = normalizePost(body);
  const schedule = body.status === "scheduled";
  const problem = postProblem(input, { schedule });
  if (problem) throw new AppError(problem, 400);
  await checkChoices(req, input);
  // the comment automation that starts when the post goes out (optional)
  const automation = normalizeAutomation(body.automation);
  const automationIssue = automationProblem(automation, input.kind);
  if (automationIssue) throw new AppError(automationIssue, 400);
  if (automation?.flowId && !(await ChatFlow.findByPk(automation.flowId, { attributes: ["id"] }))) throw new AppError("ERR_NOT_FOUND", 404);
  return {
    network: input.network,
    kind: input.kind,
    whatsappId: input.whatsappId,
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

// the posts between two dates (the week of the calendar) and the drafts without a date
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
  const rows = await SocialPost.findAll({ where, order: [["scheduledAt", "ASC"], ["id", "DESC"]], limit: 500 });
  return res.json(await viewsOf(rows));
};

export const show = async (req: Request, res: Response): Promise<Response> => {
  const post = await loadOwn(req);
  return res.json((await viewsOf([post]))[0]);
};

export const store = async (req: Request, res: Response): Promise<Response> => {
  const fields = await fieldsFrom(req);
  const post = await SocialPost.create({ ...fields, createdBy: me(req), progress: "{}" } as any);
  return res.status(201).json((await viewsOf([post]))[0]);
};

// a post being published or already published is not changed (it would no longer match what is on the network)
export const update = async (req: Request, res: Response): Promise<Response> => {
  const post = await loadOwn(req);
  if (["publishing", "published"].includes(post.status)) throw new AppError("ERR_POST_LOCKED", 409);
  const fields = await fieldsFrom(req);
  // a changed post starts over: containers created for the old media are not reused
  post.set({ ...fields, progress: "{}" } as any);
  await post.save();
  return res.json((await viewsOf([post]))[0]);
};

// a published post leaves only this list (it stays on the network); one being published waits for the end
export const remove = async (req: Request, res: Response): Promise<Response> => {
  const post = await loadOwn(req);
  if (post.status === "publishing") throw new AppError("ERR_POST_LOCKED", 409);
  await post.destroy();
  return res.status(204).send();
};

// what the screen needs to open: the accounts it may publish on and the polos it may choose
export const overview = async (req: Request, res: Response): Promise<Response> => {
  const { polos } = await scopeOf(req);
  const conns = await reachableConnections(req);
  const poloRows = await Polo.findAll({ where: polos ? ({ id: { [Op.in]: polos.length ? polos : [0] } } as any) : {}, attributes: ["id", "name"], order: [["name", "ASC"]] });
  return res.json({
    isAdmin: roleOf(req.user) === "admin",
    // the switch of the network (off: scheduling works, nothing goes out) and whether the Meta can download the files
    publishing: { instagram: await instagramEnabled() },
    publicUrlOk: /^https:\/\//.test(getPublicUrl()),
    connections: conns.map(w => {
      const c = getConfig(w);
      const permissions: string[] = Array.isArray(c.permissions) ? c.permissions : [];
      // "unknown": a connection by pasted key, or one connected before the system read the permissions
      const canPublish = c.mode !== "oauth" || !permissions.length ? "unknown" : permissions.includes(PUBLISH_PERMISSION) ? "ok" : "missing";
      return { id: w.id, name: w.name, username: c.username ? `@${c.username}` : null, status: w.status, canPublish };
    }),
    polos: poloRows.map(p => ({ id: p.id, name: p.name }))
  });
};

// a post that failed goes back to the queue now (the publisher asks the network about what it already created, so it never goes out twice)
export const retry = async (req: Request, res: Response): Promise<Response> => {
  const post = await loadOwn(req);
  if (post.status !== "failed") throw new AppError("ERR_POST_NOT_FAILED", 409);
  const problem = postProblem(normalizePost({ ...post.toJSON(), media: parseJson(post.media, []), options: parseJson(post.options, {}), scheduledAt: new Date() }), { schedule: true });
  if (problem) throw new AppError(problem, 400);
  post.set({ status: "scheduled", attempts: 0, nextAttemptAt: new Date(), claimedAt: null, error: null } as any);
  await post.save();
  return res.json((await viewsOf([post]))[0]);
};

// how much of the 24-hour limit of publications the account used (asked to the network now; unknown when it does not answer)
export const limit = async (req: Request, res: Response): Promise<Response> => {
  const w = await Whatsapp.findByPk(Number(req.params.whatsappId));
  if (!w || w.channel !== "instagram") throw new AppError("ERR_NOT_FOUND", 404);
  if (!(await coordinationReachesConnection(req, w.ownerId))) throw new AppError("ERR_NO_PERMISSION", 403);
  const quota = await publishingQuota(w);
  return res.json(quota || { unknown: true });
};

// the switch of the publishing on Instagram: the administrator alone (route with isSystemAdmin), after the Meta approves the permission
export const saveSettings = async (req: Request, res: Response): Promise<Response> => {
  const on = req.body?.instagram === true || req.body?.instagram === "true";
  await setSetting(POSTS_IG_ENABLED, on ? "true" : "false");
  return res.json({ instagram: on });
};
