import { Request, Response } from "express";
import axios from "axios";

import AppError from "../errors/AppError";
import SocialAccount from "../models/SocialAccount";
import SocialPost from "../models/SocialPost";
import { roleOf } from "../helpers/Roles";
import { isMasked, maskSecret, openConfig } from "../helpers/Secrets";
import { setSetting } from "../helpers/AppSettings";
import { readState } from "../helpers/MetaApp";
import { coordinationReachesConnection } from "../helpers/PoloAccess";
import {
  TIKTOK_API,
  TIKTOK_AUDITED,
  TIKTOK_SCOPES,
  TIKTOK_UPLOAD_MODE,
  getTiktokApp,
  isTiktokAppReady,
  saveTiktokApp,
  tiktokAudited,
  tiktokEnabled,
  tiktokRedirectUri,
  tiktokUploadMode
} from "../helpers/TiktokApp";
import { connectTiktok, creatorInfo, tiktokAuthorizeUrl } from "../services/PostServices/Tiktok";
import { reachableAccounts } from "./PostController";
import { frontBase } from "../services/MailServices/Notify";
import { logger } from "../utils/logger";

// TikTok (docs/PUBLICACOES.md): the app (client key, client secret, how the video is sent, whether TikTok audited it) is the
// administrator's alone; the management connects the accounts and sees the data of the creator before each post; TikTok sends the
// person back to the public callback, which checks the signed state.

const reason = (err: any): string => String(err?.message || err || "").replace(/(access_token|refresh_token|code)=[^&\s]+/gi, "$1=…").slice(0, 200);

const appView = async () => {
  const app = await getTiktokApp();
  return {
    clientKey: app.clientKey,
    clientSecret: maskSecret(app.clientSecret) || "",
    configured: isTiktokAppReady(app),
    enabled: await tiktokEnabled(),
    audited: await tiktokAudited(),
    uploadMode: await tiktokUploadMode(),
    redirectUri: tiktokRedirectUri(),
    scopes: TIKTOK_SCOPES,
    publicUrlIsHttps: tiktokRedirectUri().startsWith("https://")
  };
};

export const getApp = async (_req: Request, res: Response): Promise<Response> => res.json(await appView());

export const putApp = async (req: Request, res: Response): Promise<Response> => {
  const { clientKey, clientSecret, audited, uploadMode } = req.body || {};
  if (clientKey !== undefined && clientKey !== "" && !/^[A-Za-z0-9_-]{6,64}$/.test(String(clientKey).trim())) throw new AppError("ERR_TIKTOK_CLIENT_KEY", 400);
  await saveTiktokApp({
    clientKey: clientKey === undefined ? undefined : String(clientKey),
    clientSecret: typeof clientSecret === "string" && !isMasked(clientSecret) ? clientSecret : undefined
  });
  if (audited !== undefined) await setSetting(TIKTOK_AUDITED, audited === true || audited === "true" ? "true" : "false");
  if (uploadMode !== undefined) await setSetting(TIKTOK_UPLOAD_MODE, uploadMode === "url" ? "url" : "file");
  return res.json(await appView());
};

export const authorize = async (req: Request, res: Response): Promise<Response> => res.json({ url: await tiktokAuthorizeUrl(Number(req.user.id)) });

// the accounts this person may publish on (no token ever leaves the server)
export const accounts = async (req: Request, res: Response): Promise<Response> => {
  const app = await getTiktokApp();
  const rows = await reachableAccounts(req);
  return res.json({
    configured: isTiktokAppReady(app),
    enabled: await tiktokEnabled(),
    audited: await tiktokAudited(),
    canConfigure: roleOf(req.user) === "admin",
    accounts: rows.map(a => {
      let scopes: string[] = [];
      try {
        const c = openConfig(JSON.parse(a.config || "{}"));
        scopes = Array.isArray(c.scopes) ? c.scopes : [];
      } catch (e) {
        scopes = [];
      }
      return { id: a.id, name: a.name, avatarUrl: a.avatarUrl || null, status: a.status, missing: TIKTOK_SCOPES.filter(s => !scopes.includes(s)) };
    })
  });
};

const loadAccount = async (req: Request): Promise<SocialAccount> => {
  const a = await SocialAccount.findByPk(Number(req.params.accountId));
  if (!a || a.network !== "tiktok") throw new AppError("ERR_NOT_FOUND", 404);
  if (!(await coordinationReachesConnection(req, a.ownerId))) throw new AppError("ERR_NO_PERMISSION", 403);
  return a;
};

// what TikTok allows this account right now: the screen shows the nickname, the privacy options (no default), the interactions the
// creator turned off and the longest video
export const creator = async (req: Request, res: Response): Promise<Response> => {
  const a = await loadAccount(req);
  try {
    const c = await creatorInfo(a);
    return res.json({
      nickname: c.creator_nickname || a.name,
      username: c.creator_username || null,
      avatarUrl: c.creator_avatar_url || null,
      privacyOptions: c.privacy_level_options,
      commentDisabled: c.comment_disabled,
      duetDisabled: c.duet_disabled,
      stitchDisabled: c.stitch_disabled,
      maxDurationSec: c.max_video_post_duration_sec,
      audited: await tiktokAudited()
    });
  } catch (err) {
    logger.warn(`TikTok creator info of account ${a.id} failed: ${reason(err)}`);
    if ((err as any)?.limit) throw new AppError("ERR_TIKTOK_LIMIT", 429);
    throw new AppError("ERR_TIKTOK_CREATOR", 502);
  }
};

// removes the account: the access is revoked at TikTok (best effort) and the scheduled posts of it go back to drafts
export const removeAccount = async (req: Request, res: Response): Promise<Response> => {
  const a = await loadAccount(req);
  const app = await getTiktokApp();
  try {
    const c = openConfig(JSON.parse(a.config || "{}"));
    if (c.accessToken && isTiktokAppReady(app)) {
      await axios.post(`${TIKTOK_API}/v2/oauth/revoke/`, new URLSearchParams({ client_key: app.clientKey, client_secret: app.clientSecret, token: String(c.accessToken) }).toString(), {
        headers: { "Content-Type": "application/x-www-form-urlencoded" }, timeout: 15000
      });
    }
  } catch (err) {
    logger.warn(`TikTok revoke of account ${a.id} failed (removed anyway)`);
  }
  await SocialPost.update({ status: "draft", nextAttemptAt: null } as any, { where: { accountId: a.id, status: "scheduled" } as any });
  await a.destroy();
  return res.status(204).send();
};

// TikTok sends the person back here (a page, not the API): the account is saved and the person goes back to Publicações
export const callback = async (req: Request, res: Response): Promise<void> => {
  const back = (query: Record<string, string>) => res.redirect(`${frontBase()}/publicacoes?${new URLSearchParams(query).toString()}`);
  const state = readState(String(req.query.state || ""), "tiktok");
  if (req.query.error) return back({ tiktok: "erro", motivo: String(req.query.error_description || "O acesso foi negado no TikTok.").slice(0, 200) });
  if (!state || !req.query.code) return back({ tiktok: "erro", motivo: "Link de conexão expirado. Tente conectar de novo." });
  try {
    if (!(await tiktokEnabled())) return back({ tiktok: "erro", motivo: "A publicação no TikTok está desligada." });
    const result = await connectTiktok(String(req.query.code), state);
    // the name of the account does not travel in the address (it would stay in the history, the logs and the referrer)
    const query: Record<string, string> = { tiktok: "ok" };
    if (result.missing.length) query.faltou = result.missing.join(",");
    return back(query);
  } catch (err) {
    logger.error(`TikTok login failed: ${reason(err)}`);
    return back({ tiktok: "erro", motivo: reason(err) });
  }
};
