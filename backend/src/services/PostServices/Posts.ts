import path from "path";
import { Op } from "sequelize";

import { commentTriggerProblem } from "../ChannelServices/InstagramComments";

// Publicações (docs/PUBLICACOES.md): the rules of a post, the same for every network. What only one network checks (Instagram wants
// JPEG, MP4 or MOV) is in its publisher (Publishers.ts). A draft may be incomplete; a scheduled post must be ready to go out.

// the networks the screen offers; a new one (Facebook Page, TikTok) is a new key here and a publisher in Publishers.ts
export const NETWORKS = ["instagram"] as const;
export const KINDS = ["image", "carousel", "reel", "story"] as const;
export const STATUSES = ["draft", "scheduled", "publishing", "published", "failed"] as const;
export type MediaType = "image" | "video";
export interface PostMedia { file: string; type: MediaType; name: string | null }

// the Instagram limits (the strictest network today): 2,200 characters, 30 hashtags, up to 10 items in a carousel
export const CAPTION_MAX = 2200;
export const HASHTAGS_MAX = 30;
export const MEDIA_MAX = 10;
const IMAGE_EXT = [".jpg", ".jpeg", ".png", ".webp"];
const VIDEO_EXT = [".mp4", ".mov"];

// a file of the public folder (a name, never a path) and what it is, by its extension
export const mediaTypeOf = (file: unknown): MediaType | null => {
  const name = String(file || "");
  if (!name || name !== path.basename(name) || /[\\/\x00]/.test(name)) return null;
  const ext = path.extname(name).toLowerCase();
  if (IMAGE_EXT.includes(ext)) return "image";
  if (VIDEO_EXT.includes(ext)) return "video";
  return null;
};

const text = (v: unknown, n: number): string | null => {
  const s = String(v ?? "").replace(/\r/g, "").trim();
  return s ? s.slice(0, n + 1) : null;
};
const id = (v: unknown): number | null => (Number.isInteger(Number(v)) && Number(v) > 0 ? Number(v) : null);
const date = (v: unknown): Date | null => {
  if (!v) return null;
  const d = new Date(String(v));
  return Number.isNaN(d.getTime()) ? null : d;
};

export interface PostInput {
  network: string;
  kind: string;
  whatsappId: number | null;
  caption: string | null;
  firstComment: string | null;
  media: PostMedia[];
  options: Record<string, any>;
  scheduledAt: Date | null;
  poloId: number | null;
}

// what comes from the screen, in the shape the rules read. A file name that is not a plain name of the public folder is dropped;
// one with an extension the networks do not take stays, so the check can say why.
export const normalizePost = (raw: any): PostInput => ({
  network: String(raw?.network || "instagram"),
  kind: String(raw?.kind || "image"),
  whatsappId: id(raw?.whatsappId),
  caption: text(raw?.caption, CAPTION_MAX),
  firstComment: text(raw?.firstComment, CAPTION_MAX),
  media: (Array.isArray(raw?.media) ? raw.media : [])
    .slice(0, MEDIA_MAX + 1)
    .map((m: any) => ({ file: String(m?.file || ""), name: m?.name ? String(m.name).slice(0, 120) : null }))
    .filter((m: any) => m.file && m.file === path.basename(m.file) && !/[\\/\x00]/.test(m.file))
    .map((m: any) => ({ file: m.file, type: mediaTypeOf(m.file) as MediaType, name: m.name })),
  options: raw?.options && typeof raw.options === "object" && !Array.isArray(raw.options) ? raw.options : {},
  scheduledAt: date(raw?.scheduledAt),
  poloId: id(raw?.poloId)
});

const hashtags = (s: string | null): number => (String(s || "").match(/(^|\s)#[^\s#]+/g) || []).length;

// what is wrong with the post (an error code with a text in pt.js), or null. `schedule`: it must be ready to be published.
export const postProblem = (p: PostInput, { schedule, now = new Date() }: { schedule: boolean; now?: Date }): string | null => {
  if (!(NETWORKS as readonly string[]).includes(p.network)) return "ERR_POST_NETWORK";
  if (!(KINDS as readonly string[]).includes(p.kind)) return "ERR_POST_KIND";
  if ((p.caption || "").length > CAPTION_MAX || (p.firstComment || "").length > CAPTION_MAX) return "ERR_POST_CAPTION_LONG";
  if (hashtags(p.caption) > HASHTAGS_MAX) return "ERR_POST_HASHTAGS";
  if (p.media.length > MEDIA_MAX) return "ERR_POST_MEDIA_COUNT";
  if (p.media.some(m => !m.type)) return "ERR_POST_MEDIA_TYPE";
  if (!schedule) return null;
  if (!p.whatsappId) return "ERR_POST_CONNECTION";
  const n = p.media.length;
  if (p.kind === "carousel" ? n < 2 : n !== 1) return "ERR_POST_MEDIA_COUNT";
  if (p.kind === "image" && p.media[0].type !== "image") return "ERR_POST_MEDIA_TYPE";
  if (p.kind === "reel" && p.media[0].type !== "video") return "ERR_POST_MEDIA_TYPE";
  if (!p.scheduledAt) return "ERR_POST_DATE";
  if (p.scheduledAt.getTime() < now.getTime() - 60000) return "ERR_POST_DATE_PAST";
  return null;
};

// ---- who sees and changes a post: the administration, all of them; the coordination, the posts of its polos and the ones it created
// (the same rule as the analyses, helpers/PoloAccess.ts). `polos` is null for the administration.
export const postScope = (role: string, me: number, polos: number[] | null): any =>
  role === "admin" || !polos ? null : { [Op.or]: [{ createdBy: me }, { poloId: { [Op.in]: polos.length ? polos : [0] } }] };

export const canTouch = (post: { poloId?: number | null; createdBy?: number | null }, role: string, me: number, polos: number[] | null): boolean => {
  if (role === "admin" || !polos) return true;
  if (Number(post.createdBy) === me) return true;
  return !!post.poloId && polos.includes(Number(post.poloId));
};

export const parseJson = <T>(raw: unknown, fallback: T): T => {
  try {
    const v = JSON.parse(String(raw || ""));
    return v === null || v === undefined ? fallback : v;
  } catch (e) {
    return fallback;
  }
};

// ---- the comment automation of a post (the "Comentário em post" trigger of services/ChannelServices/InstagramComments.ts, created for
// the post when it goes out). The same fields and limits as that trigger (controllers/TriggerController.configFor).
export interface PostAutomation { keywords: string; publicReplies: string; dmText: string; flowId: number | null }

export const normalizeAutomation = (raw: any): PostAutomation | null => {
  if (!raw || typeof raw !== "object" || raw.enabled === false) return null;
  const area = (v: unknown) => String(v ?? "").replace(/\r/g, "").trim().slice(0, 1000);
  return { keywords: String(raw.keywords ?? "").trim().slice(0, 300), publicReplies: area(raw.publicReplies), dmText: area(raw.dmText), flowId: id(raw.flowId) };
};

// it must answer in public, in private or both; a story receives no comments
export const automationProblem = (a: PostAutomation | null, kind: string): string | null => {
  if (!a) return null;
  if (kind === "story") return "ERR_POST_AUTOMATION_STORY";
  return commentTriggerProblem(a);
};
