import axios from "axios";

import Whatsapp from "../../models/Whatsapp";
import { getConfig } from "../../channels/types";
import { getSetting } from "../../helpers/AppSettings";
import { getPublicUrl } from "../../helpers/PublicUrl";
import { signedFileUrl } from "../../helpers/SignedFile";
import { graphOf } from "../ChannelServices/InstagramComments";
import { toJpeg } from "./Jpeg";
import { PostMedia } from "./Posts";
import { Progress, PublishContext, PublishError, Publisher, PublishResult } from "./PublishTypes";

// Instagram Content Publishing API (docs/PUBLICACOES.md). Three steps: create a container with the public address of the file
// (POST /{ig-user-id}/media), wait until its status_code is FINISHED and publish it (POST /{ig-user-id}/media_publish). A carousel is
// one container per item plus the carousel container. The network has no scheduling of its own: the schedule is ours (the queue).
//
// SWITCHED OFF by default (posts_instagram_enabled): the owner turns it on after the Meta approves instagram_business_content_publish
// and each account logs in again. While off, the posts stay scheduled and nothing is sent.

export const POSTS_IG_ENABLED = "posts_instagram_enabled";
export const PUBLISH_PERMISSION = "instagram_business_content_publish";
// a container the network did not finish in this time is given up (a new one is created on the next attempt)
const CONTAINER_MAX_MS = 15 * 60000;
// a picture is usually ready in seconds: a few quick checks before leaving it for the next turn of the queue
const QUICK_CHECKS = 3;
const QUICK_WAIT_MS = 3000;
// the subcodes of the Meta that are worth another attempt (server busy, time out, file expired); any other 2207xxx is about the file
const TRANSIENT_SUBCODES = [2207001, 2207003, 2207020];
const LIMIT_SUBCODE = 2207042;

export const instagramEnabled = async (): Promise<boolean> => String(await getSetting(POSTS_IG_ENABLED, "false")) === "true";

const clean = (s: unknown): string => String(s || "").replace(/access_token=[^&\s]+/g, "access_token=…").slice(0, 300);

// the error of the Meta in words the team understands, and whether trying again helps
export const classify = (err: any): PublishError => {
  if (err instanceof PublishError) return err;
  if (!err?.response) return new PublishError(`O Instagram não respondeu (${clean(err?.message)}).`);
  const meta = err.response.data?.error || {};
  const code = Number(meta.code);
  const sub = Number(meta.error_subcode);
  const text = clean(meta.message || `HTTP ${err.response.status}`);
  if (code === 190) return new PublishError("O acesso da conta do Instagram venceu ou foi retirado. Use Entrar de novo na conexão.", { retry: false });
  if (code === 10 || code === 200 || code === 3) {
    return new PublishError(`A conta não deu ao Instagram a permissão de publicar (${PUBLISH_PERMISSION}). Depois que a Meta aprovar, use Entrar de novo na conexão.`, { retry: false });
  }
  if (sub === LIMIT_SUBCODE) return new PublishError("O Instagram diz que a conta chegou ao limite de publicações de 24 h. O sistema tenta de novo em 1 hora.", { limit: true });
  if (String(sub).startsWith("2207") && !TRANSIENT_SUBCODES.includes(sub)) return new PublishError(`O Instagram recusou o arquivo: ${text}`, { retry: false });
  return new PublishError(`O Instagram recusou: ${text}${code ? ` (código ${code})` : ""}`);
};

// the address the Meta downloads the file from: the public address of the system, signed (valid for one to two hours)
export const publicMediaUrl = (file: string, who = "o Instagram"): string => {
  const base = getPublicUrl();
  if (!/^https:\/\//.test(base)) throw new PublishError(`O endereço público do sistema não é https: ${who} não consegue buscar o arquivo. Ajuste PUBLIC_URL no servidor.`, { retry: false });
  const signed = signedFileUrl(file);
  return `${base}${signed.slice(signed.indexOf("/public/"))}`;
};

interface Account { base: string; igId: string; token: string }
const accountOf = async (connection: Whatsapp): Promise<Account> => {
  const cfg = getConfig(connection);
  const igId = String((cfg.mode === "oauth" ? cfg.igUserId : cfg.igUserId || cfg.instagramId) || "");
  const token = String(cfg.accessToken || "");
  if (!igId || !token) throw new PublishError("A conexão do Instagram está sem acesso. Use Entrar de novo na conexão.", { retry: false });
  return { base: await graphOf(connection), igId, token };
};
const get = async (a: Account, path: string, params: Record<string, any> = {}) =>
  (await axios.get(`${a.base}/${path}`, { params: { ...params, access_token: a.token }, timeout: 15000 })).data;
const post = async (a: Account, path: string, params: Record<string, any>) =>
  (await axios.post(`${a.base}/${path}`, null, { params: { ...params, access_token: a.token }, timeout: 20000 })).data;

const urlOf = async (m: PostMedia): Promise<Record<string, string>> =>
  m.type === "video" ? { video_url: publicMediaUrl(m.file) } : { image_url: publicMediaUrl(await toJpeg(m.file)) };

// what goes in the container of each type (the caption only where the network shows one)
const containerParams = async (ctx: PublishContext, m: PostMedia): Promise<Record<string, any>> => {
  const caption = ctx.caption ? { caption: ctx.caption } : {};
  if (ctx.kind === "reel") {
    // the cover chosen for the Reels (an image of the public folder, as JPEG): cover_url
    const cover = typeof ctx.options.coverFile === "string" && ctx.options.coverFile ? { cover_url: publicMediaUrl(await toJpeg(ctx.options.coverFile)) } : {};
    return { media_type: "REELS", ...(await urlOf(m)), ...caption, share_to_feed: ctx.options.shareToFeed !== false, ...cover };
  }
  if (ctx.kind === "story") return { media_type: "STORIES", ...(await urlOf(m)) };
  // the description of the image for who cannot see it (alt_text: image posts only)
  const alt = ctx.kind === "image" && typeof ctx.options.altText === "string" && ctx.options.altText ? { alt_text: ctx.options.altText } : {};
  return { ...(await urlOf(m)), ...caption, ...alt };
};

const statusOf = async (a: Account, id: string): Promise<{ code: string; text: string }> => {
  const d = await get(a, id, { fields: "status_code,status" });
  return { code: String(d?.status_code || ""), text: clean(d?.status) };
};

const containerFailed = (text: string) => new PublishError(`O Instagram não conseguiu preparar o arquivo${text ? `: ${text}` : ""}.`);

const run = async (ctx: PublishContext): Promise<PublishResult> => {
  const a = await accountOf(ctx.connection);
  const p: Progress = { ...ctx.progress };
  const reset = async () => {
    ["containerId", "containerAt", "children", "childrenAt", "publishStartedAt"].forEach(k => delete p[k]);
    await ctx.save(p);
  };

  const publish = async (): Promise<PublishResult> => {
    // remembered BEFORE the call: if the process stops in the middle, the next turn asks the container before publishing again
    p.publishStartedAt = ctx.now.toISOString();
    await ctx.save(p);
    let id: string;
    try {
      id = String((await post(a, `${a.igId}/media_publish`, { creation_id: p.containerId })).id || "");
    } catch (err) {
      if (!(err as any)?.response) {
        throw new PublishError("O Instagram não respondeu ao pedido de publicação. Confira no Instagram se o post saiu antes de tentar de novo.", { retry: false, uncertain: true });
      }
      throw classify(err);
    }
    p.mediaId = id;
    await ctx.save(p);
    let permalink: string | null = null;
    try {
      permalink = (await get(a, id, { fields: "permalink" }))?.permalink || null;
    } catch (e) {
      permalink = null;
    }
    return { state: "published", externalId: id || null, permalink };
  };

  // the container decides: published already (never again), ready (publish), still working (wait) or failed (start over)
  const followContainer = async (checks: number): Promise<PublishResult> => {
    for (let i = 0; i < checks; i += 1) {
      // eslint-disable-next-line no-await-in-loop
      const st = await statusOf(a, p.containerId);
      if (st.code === "PUBLISHED") return { state: "published", externalId: p.mediaId || null, permalink: null };
      if (st.code === "FINISHED") return publish();
      if (st.code !== "IN_PROGRESS") {
        // eslint-disable-next-line no-await-in-loop
        await reset();
        throw containerFailed(st.text);
      }
      // eslint-disable-next-line no-await-in-loop
      if (i < checks - 1) await ctx.sleep(QUICK_WAIT_MS);
    }
    if (ctx.now.getTime() - new Date(p.containerAt || ctx.now).getTime() > CONTAINER_MAX_MS) {
      await reset();
      throw new PublishError("O Instagram demorou demais para preparar o arquivo.");
    }
    return { state: "wait" };
  };

  try {
    if (p.mediaId) return { state: "published", externalId: p.mediaId, permalink: null };
    if (p.containerId) return await followContainer(1);

    const quota = await publishingQuota(ctx.connection);
    if (quota && quota.used >= quota.total) {
      throw new PublishError(`A conta chegou ao limite de publicações de 24 h (${quota.used} de ${quota.total}). O sistema tenta de novo em 1 hora.`, { limit: true });
    }

    let params: Record<string, any>;
    if (ctx.kind === "carousel") {
      if (!p.children) {
        const ids: string[] = [];
        for (const m of ctx.media) {
          // eslint-disable-next-line no-await-in-loop
          const item = m.type === "video" ? { media_type: "VIDEO", ...(await urlOf(m)) } : await urlOf(m);
          // eslint-disable-next-line no-await-in-loop
          ids.push(String((await post(a, `${a.igId}/media`, { is_carousel_item: true, ...item })).id));
        }
        p.children = ids;
        p.childrenAt = ctx.now.toISOString();
        await ctx.save(p);
      }
      // the carousel container is created only when every item is ready
      for (const child of p.children as string[]) {
        // eslint-disable-next-line no-await-in-loop
        const st = await statusOf(a, child);
        if (st.code === "IN_PROGRESS") {
          if (ctx.now.getTime() - new Date(p.childrenAt || ctx.now).getTime() > CONTAINER_MAX_MS) {
            // eslint-disable-next-line no-await-in-loop
            await reset();
            throw new PublishError("O Instagram demorou demais para preparar os arquivos do carrossel.");
          }
          return { state: "wait" };
        }
        if (st.code !== "FINISHED") {
          // eslint-disable-next-line no-await-in-loop
          await reset();
          throw containerFailed(st.text);
        }
      }
      params = { media_type: "CAROUSEL", children: (p.children as string[]).join(","), ...(ctx.caption ? { caption: ctx.caption } : {}) };
    } else {
      params = await containerParams(ctx, ctx.media[0]);
    }
    p.containerId = String((await post(a, `${a.igId}/media`, params)).id);
    p.containerAt = ctx.now.toISOString();
    await ctx.save(p);
    return await followContainer(ctx.media.some(m => m.type === "video") ? 1 : QUICK_CHECKS);
  } catch (err) {
    throw classify(err);
  }
};

// how much of the 24-hour limit of publications by the API the account used (the Meta answers per account; null = unknown)
export const publishingQuota = async (connection: Whatsapp): Promise<{ used: number; total: number } | null> => {
  try {
    const a = await accountOf(connection);
    const d = await get(a, `${a.igId}/content_publishing_limit`, { fields: "quota_usage,config" });
    const row = Array.isArray(d?.data) ? d.data[0] : null;
    const total = Number(row?.config?.quota_total);
    if (!row || !Number.isFinite(total) || total <= 0) return null;
    return { used: Number(row.quota_usage) || 0, total };
  } catch (err) {
    return null;
  }
};

const comment = async (connection: Whatsapp, externalId: string, text: string): Promise<void> => {
  const a = await accountOf(connection);
  try {
    await post(a, `${externalId}/comments`, { message: text });
  } catch (err) {
    throw classify(err);
  }
};

export const instagramPublisher: Publisher = { enabled: instagramEnabled, run, comment, quota: publishingQuota };
