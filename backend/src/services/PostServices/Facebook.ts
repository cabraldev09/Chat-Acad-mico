import axios from "axios";

import Whatsapp from "../../models/Whatsapp";
import { getConfig } from "../../channels/types";
import { getSetting } from "../../helpers/AppSettings";
import { FB_GRAPH, FB_LOGIN_MODE } from "../../helpers/FacebookApp";
import { FB_PUBLISH_PERMISSION, POSTS_FB_ENABLED } from "../ChannelServices/FacebookFeatures";
import { publicMediaUrl } from "./Instagram";
import { Progress, PublishContext, PublishError, Publisher, PublishResult } from "./PublishTypes";

// The Facebook Page (Pages API, docs/PUBLICACOES.md): a text (with or without a link) goes to POST /{page-id}/feed; one photo to
// POST /{page-id}/photos; several photos are sent unpublished (published=false) and then one post on /feed with them (attached_media);
// a video to POST /{page-id}/videos with the public address of the file, and the Facebook processes it. The schedule is ours (the queue):
// the native scheduling of the Page (scheduled_publish_time) would need its own cancel and edit paths for the same result.
//
// SWITCHED OFF by default (posts_facebook_enabled): the owner turns it on after the Meta approves pages_manage_posts and each Page uses
// Entrar de novo (Conexões > Conectar Página do Facebook). While off, the posts stay scheduled and nothing is sent.

export { POSTS_FB_ENABLED, FB_PUBLISH_PERMISSION };
// a video the Facebook did not finish in this time: nobody knows whether it will still go out, so the person checks (no new upload)
const VIDEO_MAX_MS = 30 * 60000;

export const facebookEnabled = async (): Promise<boolean> => String(await getSetting(POSTS_FB_ENABLED, "false")) === "true";

const clean = (s: unknown): string => String(s || "").replace(/access_token=[^&\s]+/g, "access_token=…").slice(0, 300);
const CHECK = "Confira na Página se o post saiu antes de tentar de novo.";

// the error of the Meta in words the team understands, and whether trying again helps
export const classifyFacebook = (err: any): PublishError => {
  if (err instanceof PublishError) return err;
  if (!err?.response) return new PublishError(`O Facebook não respondeu (${clean(err?.message)}).`);
  const meta = err.response.data?.error || {};
  const code = Number(meta.code);
  const text = clean(meta.message || `HTTP ${err.response.status}`);
  if (code === 190) return new PublishError("O acesso da Página venceu ou foi retirado. Use Entrar de novo em Conexões > Conectar Página do Facebook.", { retry: false });
  if (code === 10 || code === 200 || code === 3 || (code === 100 && /permission/i.test(text))) {
    return new PublishError(`A Página não deu a permissão de publicar (${FB_PUBLISH_PERMISSION}) ou a pessoa que entrou não tem a tarefa de criar conteúdo nela. Depois que a Meta aprovar, use Entrar de novo na Página.`, { retry: false });
  }
  if (code === 368) return new PublishError(`O Facebook bloqueou a publicação desta Página por um tempo: ${text}`, { retry: false });
  if ([4, 17, 32, 613].includes(code)) return new PublishError("O Facebook diz que a Página chegou ao limite de chamadas. O sistema tenta de novo em 1 hora.", { limit: true });
  if (code === 100) return new PublishError(`O Facebook recusou: ${text}`, { retry: false });
  return new PublishError(`O Facebook recusou: ${text}${code ? ` (código ${code})` : ""}`);
};

interface Page { node: string; token: string }
const pageOf = (connection: Whatsapp): Page => {
  const c = getConfig(connection);
  const token = String(c.accessToken || "");
  if (!token) throw new PublishError("A conexão da Página está sem acesso. Use Entrar de novo na conexão.", { retry: false });
  // a connection by pasted token does not know the id of its Page: the Page token answers for it as "me"
  if (c.mode === FB_LOGIN_MODE) {
    const granted: string[] = Array.isArray(c.permissions) ? c.permissions : [];
    if (granted.length && !granted.includes(FB_PUBLISH_PERMISSION)) {
      throw new PublishError(`A Página não deu a permissão de publicar (${FB_PUBLISH_PERMISSION}). Depois que a Meta aprovar, use Entrar de novo na Página.`, { retry: false });
    }
  }
  return { node: String(c.pageId || "me"), token };
};

const get = async (pg: Page, path: string, params: Record<string, any> = {}) =>
  (await axios.get(`${FB_GRAPH}/${path}`, { params: { ...params, access_token: pg.token }, timeout: 15000 })).data;
const post = async (pg: Page, path: string, params: Record<string, any>) =>
  (await axios.post(`${FB_GRAPH}/${path}`, null, { params: { ...params, access_token: pg.token }, timeout: 30000 })).data;

const fileUrl = (file: string) => publicMediaUrl(file, "o Facebook");
const permalinkOf = async (pg: Page, id: string): Promise<string | null> => {
  try {
    const link = String((await get(pg, id, { fields: "permalink_url" }))?.permalink_url || "");
    if (!link) return null;
    return link.startsWith("http") ? link : `https://www.facebook.com${link.startsWith("/") ? "" : "/"}${link}`;
  } catch (e) {
    return null;
  }
};

const run = async (ctx: PublishContext): Promise<PublishResult> => {
  const pg = pageOf(ctx.connection);
  const p: Progress = { ...ctx.progress };
  const message = ctx.caption ? { message: ctx.caption } : {};

  // the call that makes the post: remembered BEFORE (a turn that stops in the middle never sends it again); refused for sure (the Meta
  // answered with an error), it may be tried again; no answer at all, nobody knows whether it went out, so the person checks
  const publishCall = async (call: () => Promise<any>): Promise<any> => {
    p.publishStartedAt = ctx.now.toISOString();
    await ctx.save(p);
    try {
      return await call();
    } catch (err) {
      if (!(err as any)?.response) throw new PublishError(`O Facebook não respondeu ao pedido de publicação. ${CHECK}`, { retry: false, uncertain: true });
      delete p.publishStartedAt;
      await ctx.save(p);
      throw classifyFacebook(err);
    }
  };
  const done = async (id: string): Promise<PublishResult> => {
    p.postId = id;
    await ctx.save(p);
    return { state: "published", externalId: id || null, permalink: await permalinkOf(pg, id) };
  };

  // the video was sent: the Facebook processes it and publishes it by itself; an error there means it did not go out (send again)
  const followVideo = async (): Promise<PublishResult> => {
    const st = String((await get(pg, p.videoId, { fields: "status" }))?.status?.video_status || "");
    if (st === "ready") {
      p.postId = p.videoId;
      await ctx.save(p);
      return { state: "published", externalId: p.videoId, permalink: await permalinkOf(pg, p.videoId) };
    }
    if (st === "error") {
      ["videoId", "videoAt", "publishStartedAt"].forEach(k => delete p[k]);
      await ctx.save(p);
      throw new PublishError("O Facebook não conseguiu processar o vídeo.");
    }
    if (ctx.now.getTime() - new Date(p.videoAt || ctx.now).getTime() > VIDEO_MAX_MS) {
      throw new PublishError(`O Facebook ainda está processando o vídeo depois de 30 minutos. ${CHECK}`, { retry: false, uncertain: true });
    }
    return { state: "wait" };
  };

  try {
    if (p.postId) return { state: "published", externalId: p.postId, permalink: null };
    if (p.videoId) return await followVideo();
    if (p.publishStartedAt) throw new PublishError(`A publicação anterior parou no meio. ${CHECK}`, { retry: false, uncertain: true });

    if (ctx.kind === "text") {
      const link = typeof ctx.options.link === "string" && ctx.options.link ? { link: ctx.options.link } : {};
      return await done(String((await publishCall(() => post(pg, `${pg.node}/feed`, { ...message, ...link })))?.id || ""));
    }
    if (ctx.kind === "video") {
      const d = await publishCall(() => post(pg, `${pg.node}/videos`, { file_url: fileUrl(ctx.media[0].file), ...(ctx.caption ? { description: ctx.caption } : {}) }));
      p.videoId = String(d?.id || "");
      p.videoAt = ctx.now.toISOString();
      await ctx.save(p);
      return await followVideo();
    }
    if (ctx.media.length === 1) {
      const d = await publishCall(() => post(pg, `${pg.node}/photos`, { url: fileUrl(ctx.media[0].file), ...message }));
      return await done(String(d?.post_id || d?.id || ""));
    }
    // several photos: each one unpublished (nothing shows on the Page), then one post with all of them, in the chosen order
    if (!Array.isArray(p.photos)) {
      const ids: string[] = [];
      for (const m of ctx.media) {
        // eslint-disable-next-line no-await-in-loop
        ids.push(String((await post(pg, `${pg.node}/photos`, { url: fileUrl(m.file), published: false }))?.id || ""));
      }
      p.photos = ids;
      await ctx.save(p);
    }
    const attached = (p.photos as string[]).map(id => ({ media_fbid: id }));
    return await done(String((await publishCall(() => post(pg, `${pg.node}/feed`, { ...message, attached_media: JSON.stringify(attached) })))?.id || ""));
  } catch (err) {
    throw classifyFacebook(err);
  }
};

// the first comment, written by the Page right after the post (needs pages_manage_engagement)
const comment = async (connection: Whatsapp, externalId: string, text: string): Promise<void> => {
  const pg = pageOf(connection);
  try {
    await post(pg, `${externalId}/comments`, { message: text });
  } catch (err) {
    throw classifyFacebook(err);
  }
};

export const facebookPublisher: Publisher = { enabled: facebookEnabled, run, comment };
