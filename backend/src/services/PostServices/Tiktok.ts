import fs from "fs";
import path from "path";
import axios from "axios";

import AppError from "../../errors/AppError";
import SocialAccount from "../../models/SocialAccount";
import User from "../../models/User";
import { OAuthState, signState } from "../../helpers/MetaApp";
import { roleOf } from "../../helpers/Roles";
import { coordinationReachesConnection } from "../../helpers/PoloAccess";
import { openConfig, sealConfig } from "../../helpers/Secrets";
import { publicFile } from "../../helpers/PublicFile";
import {
  TIKTOK_API,
  TIKTOK_AUTH_URL,
  TIKTOK_PUBLISH_SCOPE,
  TIKTOK_SCOPES,
  getTiktokApp,
  isTiktokAppReady,
  tiktokAudited,
  tiktokEnabled,
  tiktokRedirectUri,
  tiktokUploadMode
} from "../../helpers/TiktokApp";
import { logger } from "../../utils/logger";
import { publicMediaUrl } from "./Instagram";
import { Progress, PublishContext, PublishError, Publisher, PublishResult } from "./PublishTypes";
import { TIKTOK_PROBLEM_TEXT, tiktokOptionsOf, tiktokOptionsProblem } from "./TiktokRules";

// TikTok (docs/PUBLICACOES.md): Login Kit (OAuth v2, scopes user.info.basic and video.publish) gives the account; the Content
// Posting API (Direct Post) publishes: creator_info (who posts, which privacy options, the longest video, what the creator turned off)
// -> video/init (the file sent by us, FILE_UPLOAD, or downloaded by TikTok from our public address, PULL_FROM_URL) -> status/fetch until
// PUBLISH_COMPLETE. The access token lasts 24 h and is renewed with the refresh token (365 days); both are sealed in SocialAccount.config.
//
// SWITCHED OFF by default (posts_tiktok_enabled). Before TikTok audits the app, posts can only be private (SELF_ONLY).

export { tiktokOptionsProblem };
const REFRESH_BEFORE_MS = 5 * 60000;
// TikTok still processing after this: nobody knows whether it will go out, the person checks (no new upload)
const PROCESSING_MAX_MS = 30 * 60000;
// one chunk up to 64 MB; above it, chunks of 10 MB (the last one takes the rest, as the API asks)
const SINGLE_CHUNK_MAX = 64 * 1024 * 1024;
const CHUNK = 10 * 1024 * 1024;
const CHECK = "Confira no TikTok (no perfil da conta) se o vídeo saiu antes de tentar de novo.";
const RECONNECT = "Entre de novo com a conta em Publicações > Contas do TikTok.";

const clean = (s: unknown): string => String(s || "").replace(/(access_token|refresh_token|token)=[^&\s]+/gi, "$1=…").slice(0, 300);

interface TiktokConfig {
  accessToken?: string;
  refreshToken?: string;
  tokenExpiresAt?: string;
  refreshExpiresAt?: string;
  scopes?: string[];
  username?: string;
}

const configOf = (account: SocialAccount): TiktokConfig => {
  try {
    return openConfig(JSON.parse(account.config || "{}")) as TiktokConfig;
  } catch (e) {
    return {};
  }
};

const form = (fields: Record<string, string>): string => new URLSearchParams(fields).toString();
const FORM_HEADERS = { "Content-Type": "application/x-www-form-urlencoded", "Cache-Control": "no-cache" };

// the answer of /v2/oauth/token/ as the config keeps it
const tokensOf = (d: any, now: Date): TiktokConfig => ({
  accessToken: String(d.access_token),
  refreshToken: String(d.refresh_token || ""),
  tokenExpiresAt: new Date(now.getTime() + Number(d.expires_in || 86400) * 1000).toISOString(),
  refreshExpiresAt: new Date(now.getTime() + Number(d.refresh_expires_in || 31536000) * 1000).toISOString(),
  scopes: String(d.scope || "").split(",").map(s => s.trim()).filter(Boolean)
});

// ------------------------------------------------------------------ login

export const tiktokAuthorizeUrl = async (userId: number): Promise<string> => {
  if (!(await tiktokEnabled())) throw new AppError("ERR_TIKTOK_OFF", 400);
  const app = await getTiktokApp();
  if (!isTiktokAppReady(app)) throw new AppError("ERR_TIKTOK_APP_NOT_CONFIGURED", 400);
  const q = new URLSearchParams({
    client_key: app.clientKey,
    scope: TIKTOK_SCOPES.join(","),
    response_type: "code",
    redirect_uri: tiktokRedirectUri(),
    state: signState(userId, null, undefined, "tiktok")
  });
  return `${TIKTOK_AUTH_URL}?${q.toString()}`;
};

export interface TiktokConnectResult { name: string; missing: string[] }

export const connectTiktok = async (code: string, state: OAuthState, now = new Date()): Promise<TiktokConnectResult> => {
  const app = await getTiktokApp();
  if (!isTiktokAppReady(app)) throw new Error("O app do TikTok não está configurado.");
  let d: any;
  try {
    d = (await axios.post(`${TIKTOK_API}/v2/oauth/token/`, form({
      client_key: app.clientKey, client_secret: app.clientSecret, code, grant_type: "authorization_code", redirect_uri: tiktokRedirectUri()
    }), { headers: FORM_HEADERS, timeout: 20000 })).data;
  } catch (err) {
    throw new Error(`O TikTok recusou o login (${clean((err as any)?.response?.data?.error_description || (err as any)?.response?.data?.error || (err as Error).message)}).`);
  }
  if (!d?.access_token || !d?.open_id) throw new Error(`O TikTok não devolveu o acesso (${clean(d?.error_description || d?.error || "sem resposta")}).`);
  const tokens = tokensOf(d, now);

  let user: any = {};
  try {
    user = (await axios.get(`${TIKTOK_API}/v2/user/info/?fields=open_id,display_name,avatar_url`, { headers: { Authorization: `Bearer ${tokens.accessToken}` }, timeout: 15000 })).data?.data?.user || {};
  } catch (err) {
    logger.warn(`TikTok user info failed: ${clean((err as any)?.response?.data?.error?.code || (err as Error).message)}`);
  }
  const name = String(user.display_name || "Conta do TikTok").slice(0, 80);
  const owner = await User.findByPk(state.userId);
  // the administration leaves the account with no owner (it is everyone's); the coordination stays the owner of what it connects (A-2), or it would lose it
  const isAdmin = !!owner && roleOf(owner as any) === "admin";
  const config = sealConfig(JSON.stringify(tokens)) as string;
  const avatarUrl = typeof user.avatar_url === "string" ? user.avatar_url.slice(0, 500) : null;

  const existing = await SocialAccount.findOne({ where: { network: "tiktok", externalId: String(d.open_id) } as any });
  // A-1: the coordination does not take over an account of another polo (or of the institution) by logging in with it
  if (existing && !(await coordinationReachesConnection({ user: owner } as any, existing.ownerId))) throw new Error("Você não tem permissão para reconectar esta conta: ela é de outro polo.");
  if (existing) {
    await existing.update({ name, avatarUrl, config, status: "CONNECTED" } as any);
  } else {
    await SocialAccount.create({ network: "tiktok", externalId: String(d.open_id), name, avatarUrl, config, status: "CONNECTED", ownerId: isAdmin ? null : state.userId } as any);
  }
  return { name, missing: TIKTOK_SCOPES.filter(s => !tokens.scopes!.includes(s)) };
};

// ------------------------------------------------------------------ tokens

const saveConfig = async (account: SocialAccount, cfg: TiktokConfig): Promise<void> => {
  await account.update({ config: sealConfig(JSON.stringify(cfg)) } as any);
};

// a new access token from the refresh token; refused (revoked, expired): the account is disconnected and the person logs in again
const refresh = async (account: SocialAccount, cfg: TiktokConfig, now: Date): Promise<TiktokConfig> => {
  const app = await getTiktokApp();
  if (!isTiktokAppReady(app)) throw new PublishError("O app do TikTok não está configurado (Publicações > Contas do TikTok).", { retry: false });
  let d: any;
  try {
    d = (await axios.post(`${TIKTOK_API}/v2/oauth/token/`, form({
      client_key: app.clientKey, client_secret: app.clientSecret, grant_type: "refresh_token", refresh_token: String(cfg.refreshToken || "")
    }), { headers: FORM_HEADERS, timeout: 20000 })).data;
  } catch (err) {
    if (!(err as any)?.response) throw new PublishError(`O TikTok não respondeu ao renovar o acesso (${clean((err as Error).message)}).`);
    d = (err as any).response.data || {};
  }
  if (!d?.access_token) {
    logger.warn(`TikTok account ${account.id}: refresh refused (${clean(d?.error || "sem motivo")})`);
    await account.update({ status: "DISCONNECTED" } as any);
    throw new PublishError(`O acesso à conta ${account.name} no TikTok venceu ou foi retirado. ${RECONNECT}`, { retry: false });
  }
  const next = { ...cfg, ...tokensOf(d, now) };
  if (!next.scopes?.length) next.scopes = cfg.scopes;
  await saveConfig(account, next);
  return next;
};

const isTokenError = (err: any): boolean => err?.response?.status === 401 || err?.response?.data?.error?.code === "access_token_invalid";

// a call with the access token: renewed before it expires, and once more if TikTok refuses it in the middle
const authed = async <T>(account: SocialAccount, now: Date, call: (token: string) => Promise<T>): Promise<T> => {
  let cfg = configOf(account);
  if (!cfg.accessToken) throw new PublishError(`A conta do TikTok está sem acesso. ${RECONNECT}`, { retry: false });
  if (!cfg.tokenExpiresAt || new Date(cfg.tokenExpiresAt).getTime() - now.getTime() < REFRESH_BEFORE_MS) cfg = await refresh(account, cfg, now);
  try {
    return await call(String(cfg.accessToken));
  } catch (err) {
    if (!isTokenError(err)) throw err;
    cfg = await refresh(account, cfg, now);
    return call(String(cfg.accessToken));
  }
};

const apiPost = async (token: string, p: string, body: any, timeout = 20000) =>
  (await axios.post(`${TIKTOK_API}${p}`, body, { headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json; charset=UTF-8" }, timeout })).data;

// ------------------------------------------------------------------ errors

// the error of TikTok in words the team understands, and whether trying again helps
export const classifyTiktok = (err: any): PublishError => {
  if (err instanceof PublishError) return err;
  if (!err?.response) return new PublishError(`O TikTok não respondeu (${clean(err?.message)}).`);
  const e = err.response.data?.error || {};
  const code = String(typeof e === "string" ? e : e.code || "");
  const text = clean((typeof e === "object" && e.message) || `HTTP ${err.response.status}`);
  if (code === "access_token_invalid") return new PublishError(`O acesso à conta do TikTok foi recusado. ${RECONNECT}`, { retry: false });
  if (code === "scope_not_authorized") return new PublishError(`A conta não deu a permissão de publicar (${TIKTOK_PUBLISH_SCOPE}). ${RECONNECT}`, { retry: false });
  if (code === "unaudited_client_can_only_post_to_private_accounts") {
    return new PublishError("Até a auditoria do app no TikTok, só dá para publicar em contas privadas e como privado (Só eu). Deixe a conta privada no TikTok ou aguarde a auditoria.", { retry: false });
  }
  if (code === "privacy_level_option_mismatch") return new PublishError("A privacidade escolhida não é aceita por esta conta no TikTok. Escolha outra e agende de novo.", { retry: false });
  if (code === "url_ownership_unverified") return new PublishError("O domínio do sistema não está verificado no TikTok. Verifique o domínio ou use o envio do arquivo (configuração do app do TikTok).", { retry: false });
  if (code === "spam_risk_user_banned_from_posting") return new PublishError("O TikTok bloqueou esta conta de publicar por um tempo.", { retry: false });
  if (["spam_risk_too_many_posts", "spam_risk_too_many_pending_share", "rate_limit_exceeded", "reached_active_user_cap"].includes(code)) {
    return new PublishError("O TikTok diz que a conta chegou ao limite de posts por agora. O sistema tenta de novo em 1 hora.", { limit: true });
  }
  if (err.response.status >= 500 || code === "internal_error") return new PublishError(`O TikTok teve um erro passageiro (${text}).`);
  return new PublishError(`O TikTok recusou: ${text}${code ? ` (${code})` : ""}`, { retry: false });
};

// ------------------------------------------------------------------ creator

export interface CreatorInfo {
  creator_avatar_url?: string;
  creator_username?: string;
  creator_nickname?: string;
  privacy_level_options: string[];
  comment_disabled: boolean;
  duet_disabled: boolean;
  stitch_disabled: boolean;
  max_video_post_duration_sec: number;
}

// who posts and what the account allows now (the screen and the publisher ask right before; TikTok asks for it every time)
export const creatorInfo = async (account: SocialAccount, now = new Date()): Promise<CreatorInfo> => {
  const d = await authed(account, now, token => apiPost(token, "/v2/post/publish/creator_info/query/", {}));
  const c = d?.data || {};
  return {
    ...c,
    privacy_level_options: Array.isArray(c.privacy_level_options) ? c.privacy_level_options.map(String) : [],
    comment_disabled: !!c.comment_disabled,
    duet_disabled: !!c.duet_disabled,
    stitch_disabled: !!c.stitch_disabled,
    max_video_post_duration_sec: Number(c.max_video_post_duration_sec) || 0
  };
};

// ------------------------------------------------------------------ publisher

const loadAccount = async (post: { accountId?: number | null }): Promise<SocialAccount | null> => {
  if (!post.accountId) return null;
  const a = await SocialAccount.findByPk(post.accountId);
  return a && a.network === "tiktok" ? a : null;
};

const TYPES: Record<string, string> = { ".mp4": "video/mp4", ".mov": "video/quicktime", ".webm": "video/webm" };

// sends the file in the chunks announced in video/init (one PUT per chunk)
const upload = async (uploadUrl: string, file: string, size: number, chunk: number, count: number): Promise<void> => {
  const type = TYPES[path.extname(file).toLowerCase()] || "video/mp4";
  const fd = await fs.promises.open(file, "r");
  try {
    for (let i = 0; i < count; i += 1) {
      const start = i * chunk;
      const end = i === count - 1 ? size - 1 : start + chunk - 1;
      const buf = Buffer.alloc(end - start + 1);
      // eslint-disable-next-line no-await-in-loop
      await fd.read(buf, 0, buf.length, start);
      // eslint-disable-next-line no-await-in-loop
      await axios.put(uploadUrl, buf, {
        headers: { "Content-Range": `bytes ${start}-${end}/${size}`, "Content-Type": type, "Content-Length": String(buf.length) },
        maxBodyLength: Infinity, maxContentLength: Infinity, timeout: 120000
      });
    }
  } finally {
    await fd.close();
  }
};

const run = async (ctx: PublishContext<SocialAccount>): Promise<PublishResult> => {
  const account = ctx.connection;
  const p: Progress = { ...ctx.progress };
  const reset = async () => {
    ["publishStartedAt", "publishId", "uploadUrl", "uploaded", "startedAt"].forEach(k => delete p[k]);
    await ctx.save(p);
  };

  // the upload refused (TikTok answered): this publish_id is dropped by TikTok, a new one is safe; no answer: the file may have arrived
  const uploadFailed = async (err: any): Promise<never> => {
    if (!err?.response && !(err instanceof PublishError) && !(err instanceof AppError)) {
      throw new PublishError(`O TikTok não respondeu ao envio do vídeo. ${CHECK}`, { retry: false, uncertain: true });
    }
    await reset();
    throw classifyTiktok(err instanceof AppError ? new PublishError("O arquivo do vídeo não existe mais. Envie o vídeo de novo e agende.", { retry: false }) : err);
  };

  // TikTok processes the video and publishes it by itself: ask until it says complete (or failed: then it did not go out, send again)
  const follow = async (): Promise<PublishResult> => {
    const d = await authed(account, ctx.now, token => apiPost(token, "/v2/post/publish/status/fetch/", { publish_id: p.publishId }));
    const st = d?.data || {};
    const status = String(st.status || "");
    if (status === "PUBLISH_COMPLETE") {
      const ids = Array.isArray(st.publicaly_available_post_id) ? st.publicaly_available_post_id : [];
      const id = ids.length ? String(ids[0]) : String(p.publishId);
      p.postId = id;
      await ctx.save(p);
      return { state: "published", externalId: id, permalink: ids.length && p.username ? `https://www.tiktok.com/@${p.username}/video/${id}` : null };
    }
    if (status === "FAILED") {
      await reset();
      throw new PublishError(`O TikTok não publicou o vídeo (${clean(st.fail_reason || "sem motivo")}).`);
    }
    if (ctx.now.getTime() - new Date(p.startedAt || ctx.now).getTime() > PROCESSING_MAX_MS) {
      throw new PublishError(`O TikTok ainda está processando o vídeo depois de 30 minutos. ${CHECK}`, { retry: false, uncertain: true });
    }
    return { state: "wait" };
  };

  try {
    if (p.postId) return { state: "published", externalId: p.postId, permalink: null };
    if (p.publishId && p.uploaded) return await follow();
    if (p.publishId && p.uploadUrl) {
      // the turn stopped between the init and the end of the upload: send the file again to the same address (TikTok waits for it 1 h)
      try {
        const file = publicFile(ctx.media[0]?.file);
        const size = fs.statSync(file).size;
        await upload(p.uploadUrl, file, size, p.chunk || size, p.chunks || 1);
      } catch (err) {
        await uploadFailed(err);
      }
      p.uploaded = true;
      await ctx.save(p);
      return await follow();
    }
    if (p.publishStartedAt) throw new PublishError(`A publicação anterior parou no meio. ${CHECK}`, { retry: false, uncertain: true });

    const cfg = configOf(account);
    if (!(cfg.scopes || []).includes(TIKTOK_PUBLISH_SCOPE)) {
      throw new PublishError(`A conta ${account.name} não deu a permissão de publicar (${TIKTOK_PUBLISH_SCOPE}). ${RECONNECT}`, { retry: false });
    }
    if (account.status === "DISCONNECTED") throw new PublishError(`A conta ${account.name} está desconectada do TikTok. ${RECONNECT}`, { retry: false });
    const options = tiktokOptionsOf(ctx.options);
    const problem = tiktokOptionsProblem(options, { audited: await tiktokAudited() });
    if (problem) throw new PublishError(TIKTOK_PROBLEM_TEXT[problem], { retry: false });
    const media = ctx.media[0];
    if (!media || ctx.kind !== "video") throw new PublishError("O TikTok recebe um vídeo por post.", { retry: false });

    // what the account allows right now (it may have changed since the post was scheduled)
    const creator = await creatorInfo(account, ctx.now);
    if (!creator.privacy_level_options.includes(options.privacyLevel)) {
      throw new PublishError("A privacidade escolhida não está mais entre as opções desta conta no TikTok. Edite o post e escolha outra.", { retry: false });
    }
    if (options.durationSec && creator.max_video_post_duration_sec && options.durationSec > creator.max_video_post_duration_sec) {
      throw new PublishError(`O vídeo tem ${Math.round(options.durationSec)} segundos e esta conta do TikTok aceita até ${creator.max_video_post_duration_sec} segundos.`, { retry: false });
    }
    if (creator.creator_username) p.username = String(creator.creator_username);

    const postInfo = {
      title: (ctx.caption || "").slice(0, 2200),
      privacy_level: options.privacyLevel,
      // what the creator turned off in TikTok stays off
      disable_comment: !options.allowComment || creator.comment_disabled,
      disable_duet: !options.allowDuet || creator.duet_disabled,
      disable_stitch: !options.allowStitch || creator.stitch_disabled,
      brand_content_toggle: options.commercial.branded,
      brand_organic_toggle: options.commercial.yourBrand
    };
    let source: Record<string, any>;
    let file = "";
    let size = 0;
    if ((await tiktokUploadMode()) === "url") {
      source = { source: "PULL_FROM_URL", video_url: publicMediaUrl(media.file, "o TikTok") };
    } else {
      try {
        file = publicFile(media.file);
        size = fs.statSync(file).size;
      } catch (e) {
        throw new PublishError("O arquivo do vídeo não existe mais. Envie o vídeo de novo e agende.", { retry: false });
      }
      const chunks = size <= SINGLE_CHUNK_MAX ? 1 : Math.floor(size / CHUNK);
      const chunk = chunks === 1 ? size : CHUNK;
      p.chunk = chunk;
      p.chunks = chunks;
      source = { source: "FILE_UPLOAD", video_size: size, chunk_size: chunk, total_chunk_count: chunks };
    }

    // the call that creates the post: remembered BEFORE (a turn that stops in the middle never sends it again); refused for sure (TikTok
    // answered with an error), it may be tried again; no answer at all, nobody knows whether it went out, so the person checks
    p.publishStartedAt = ctx.now.toISOString();
    await ctx.save(p);
    let init: any;
    try {
      init = await authed(account, ctx.now, token => apiPost(token, "/v2/post/publish/video/init/", { post_info: postInfo, source_info: source }, 30000));
    } catch (err) {
      if (!(err as any)?.response && !(err instanceof PublishError)) throw new PublishError(`O TikTok não respondeu ao pedido de publicação. ${CHECK}`, { retry: false, uncertain: true });
      delete p.publishStartedAt;
      await ctx.save(p);
      throw classifyTiktok(err);
    }
    p.publishId = String(init?.data?.publish_id || "");
    p.startedAt = ctx.now.toISOString();
    if (!p.publishId) throw new PublishError(`O TikTok não devolveu o número da publicação. ${CHECK}`, { retry: false, uncertain: true });
    if (source.source === "FILE_UPLOAD") {
      p.uploadUrl = String(init?.data?.upload_url || "");
      await ctx.save(p);
      try {
        await upload(p.uploadUrl, file, size, p.chunk, p.chunks);
      } catch (err) {
        await uploadFailed(err);
      }
      delete p.uploadUrl;
    }
    p.uploaded = true;
    await ctx.save(p);
    return await follow();
  } catch (err) {
    throw classifyTiktok(err);
  }
};

export const tiktokPublisher: Publisher<SocialAccount> = { enabled: tiktokEnabled, loadAccount, run };
