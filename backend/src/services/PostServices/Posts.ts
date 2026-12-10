import path from "path";
import { Op } from "sequelize";

import { commentTriggerProblem } from "../ChannelServices/InstagramComments";
import { tiktokOptionsOf, tiktokOptionsProblem } from "./TiktokRules";
import { mediaRuleProblem } from "./MediaRules";

// Publicações (docs/PUBLICACOES.md): the rules of a post, the same for every network. What only one network checks (Instagram wants
// JPEG, MP4 or MOV) is in its publisher (Publishers.ts). A draft may be incomplete; a scheduled post must be ready to go out.

// the networks the screen offers; a new one is a new key here, its kinds and a publisher in Networks.ts
export const NETWORKS = ["instagram", "facebook", "tiktok"] as const;
// what each network publishes. Facebook (Page): a text (with or without a link), 1 to 10 photos, or a video. TikTok: one video.
export const NETWORK_KINDS: Record<string, string[]> = {
  instagram: ["image", "carousel", "reel", "story"],
  facebook: ["text", "image", "video"],
  tiktok: ["video"]
};
// a network that is only for publishing: the post goes out by an account of its own (SocialAccounts, accountId), not by a connection
export const ACCOUNT_NETWORKS = ["tiktok"];
export const usesAccount = (network: string): boolean => ACCOUNT_NETWORKS.includes(network);
export const KINDS = ["image", "carousel", "reel", "story", "text", "video"] as const;
// the channel of the connection a post goes out by (Whatsapps.channel): the Page is the Messenger connection of it
const CHANNEL_OF: Record<string, string> = { instagram: "instagram", facebook: "messenger" };
export const channelOf = (network: string): string => CHANNEL_OF[network] || network;
export const STATUSES = ["draft", "scheduled", "publishing", "published", "failed"] as const;
export type MediaType = "image" | "video";
// width, height, durationSec and size: what the screen measured of the file (for the check of each network, MediaRules.ts)
export interface PostMedia { file: string; type: MediaType; name: string | null; width?: number; height?: number; durationSec?: number; size?: number }
const MEASURES = ["width", "height", "durationSec", "size"] as const;
const measuresOf = (m: any): Partial<PostMedia> => {
  const out: Record<string, number> = {};
  MEASURES.forEach(k => {
    const v = Number(m?.[k]);
    if (m?.[k] !== undefined && m?.[k] !== null && Number.isFinite(v) && v > 0 && v < 1e12) out[k] = k === "durationSec" ? Math.round(v * 10) / 10 : Math.round(v);
  });
  return out;
};
// a plain file name of the public folder (never a path)
const plainFile = (v: unknown): string | null => {
  const f = String(v ?? "");
  return f && f === path.basename(f) && !/[\\/\x00]/.test(f) ? f : null;
};

// the Instagram limits: 2,200 characters, 30 hashtags, up to 10 items in a carousel. The caption limit is of each network (the title of
// a TikTok video also takes 2,200; a Page post, 63,206); the first comment, 2,200 everywhere.
export const CAPTION_MAX = 2200;
export const CAPTION_LIMITS: Record<string, number> = { instagram: 2200, facebook: 63206, tiktok: 2200 };
export const captionMax = (network: string): number => CAPTION_LIMITS[network] || CAPTION_MAX;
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

export const ALT_TEXT_MAX = 1000;
// what only one network uses, in the shape it expects (anything else the screen sends is dropped)
export const optionsOf = (network: string, raw: any): Record<string, any> => {
  const o = raw && typeof raw === "object" && !Array.isArray(raw) ? raw : {};
  const out: Record<string, any> = {};
  if (network === "instagram") {
    // Reels: also show it on the feed (the API takes share_to_feed); the description of the image for who cannot see it (alt_text); the
    // cover of a Reels (an image of the public folder, cover_url)
    if (typeof o.shareToFeed === "boolean") out.shareToFeed = o.shareToFeed;
    const alt = String(o.altText ?? "").replace(/\s+/g, " ").trim().slice(0, ALT_TEXT_MAX);
    if (alt) out.altText = alt;
    const cover = plainFile(o.coverFile);
    if (cover) out.coverFile = cover;
  }
  if (network === "tiktok") return { ...tiktokOptionsOf(o) };
  if (network === "facebook" && o.link !== undefined && o.link !== null && String(o.link).trim()) out.link = String(o.link).trim().slice(0, 1001);
  return out;
};

export interface PostInput {
  network: string;
  kind: string;
  whatsappId: number | null;
  accountId: number | null;
  caption: string | null;
  firstComment: string | null;
  media: PostMedia[];
  options: Record<string, any>;
  scheduledAt: Date | null;
  poloId: number | null;
}

// what comes from the screen, in the shape the rules read. A file name that is not a plain name of the public folder is dropped;
// one with an extension the networks do not take stays, so the check can say why.
// TikTok has no first comment (its API does not write comments): it is dropped there.
export const normalizePost = (raw: any): PostInput => ({
  network: String(raw?.network || "instagram"),
  kind: String(raw?.kind || "image"),
  whatsappId: usesAccount(String(raw?.network)) ? null : id(raw?.whatsappId),
  accountId: usesAccount(String(raw?.network)) ? id(raw?.accountId) : null,
  caption: text(raw?.caption, captionMax(String(raw?.network || "instagram"))),
  firstComment: usesAccount(String(raw?.network)) ? null : text(raw?.firstComment, CAPTION_MAX),
  media: (Array.isArray(raw?.media) ? raw.media : [])
    .slice(0, MEDIA_MAX + 1)
    .map((m: any) => ({ file: String(m?.file || ""), name: m?.name ? String(m.name).slice(0, 120) : null, measures: measuresOf(m) }))
    .filter((m: any) => m.file && m.file === path.basename(m.file) && !/[\\/\x00]/.test(m.file))
    .map((m: any) => ({ file: m.file, type: mediaTypeOf(m.file) as MediaType, name: m.name, ...m.measures })),
  options: optionsOf(String(raw?.network || "instagram"), raw?.options),
  scheduledAt: date(raw?.scheduledAt),
  poloId: id(raw?.poloId)
});

const hashtags = (s: string | null): number => (String(s || "").match(/(^|\s)#[^\s#]+/g) || []).length;

// what is wrong with the post (an error code with a text in pt.js), or null. `schedule`: it must be ready to be published.
// a link of a Page post: http or https, nothing else
const linkOf = (v: unknown): string | null => {
  const s = String(v ?? "").trim();
  if (!s) return null;
  try {
    const u = new URL(s);
    return ["http:", "https:"].includes(u.protocol) && s.length <= 1000 ? s : "";
  } catch (e) {
    return "";
  }
};

export const postProblem = (p: PostInput, { schedule, now = new Date() }: { schedule: boolean; now?: Date }): string | null => {
  if (!(NETWORKS as readonly string[]).includes(p.network)) return "ERR_POST_NETWORK";
  if (!(NETWORK_KINDS[p.network] || []).includes(p.kind)) return "ERR_POST_KIND";
  if ((p.caption || "").length > captionMax(p.network) || (p.firstComment || "").length > CAPTION_MAX) return "ERR_POST_CAPTION_LONG";
  if (p.network === "instagram" && hashtags(p.caption) > HASHTAGS_MAX) return "ERR_POST_HASHTAGS";
  if (p.media.length > MEDIA_MAX) return "ERR_POST_MEDIA_COUNT";
  if (p.media.some(m => !m.type)) return "ERR_POST_MEDIA_TYPE";
  if (p.network === "facebook" && linkOf(p.options.link) === "") return "ERR_POST_LINK";
  if (!schedule) return null;
  if (usesAccount(p.network) ? !p.accountId : !p.whatsappId) return "ERR_POST_CONNECTION";
  if (p.network === "tiktok") {
    const problem = tiktokOptionsProblem(p.options);
    if (problem) return problem;
  }
  const n = p.media.length;
  if (p.kind === "text") {
    if (n) return "ERR_POST_MEDIA_COUNT";
    if (!p.caption && !linkOf(p.options.link)) return "ERR_POST_TEXT_EMPTY";
  } else {
    // a carousel takes 2 to 10 files, the photos of a Page 1 to 10, everything else exactly 1
    const many = p.kind === "carousel" || (p.network === "facebook" && p.kind === "image");
    if (n < (p.kind === "carousel" ? 2 : 1) || (!many && n > 1)) return "ERR_POST_MEDIA_COUNT";
  }
  if (p.kind === "image" && p.media.some(m => m.type !== "image")) return "ERR_POST_MEDIA_TYPE";
  if ((p.kind === "reel" || p.kind === "video") && p.media[0].type !== "video") return "ERR_POST_MEDIA_TYPE";
  // the files each network takes: proportion, duration and size (MediaRules.ts); the cover of a Reels is an image
  const mediaIssue = mediaRuleProblem(p.network, p.kind, p.media);
  if (mediaIssue) return mediaIssue;
  if (p.options.coverFile && (p.kind !== "reel" || mediaTypeOf(p.options.coverFile) !== "image")) return "ERR_POST_COVER";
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

// it must answer in public, in private or both; a story receives no comments; the networks without the comment trigger do not take it
// (the video of a Page comes back as a video id, not the id of the post its comments carry: no automation for it)
export const AUTOMATION_NETWORKS = ["instagram", "facebook"];
export const automationProblem = (a: PostAutomation | null, kind: string, network = "instagram"): string | null => {
  if (!a) return null;
  if (!AUTOMATION_NETWORKS.includes(network)) return "ERR_POST_AUTOMATION_NETWORK";
  if (network === "facebook" && kind === "video") return "ERR_POST_AUTOMATION_FB_VIDEO";
  if (kind === "story") return "ERR_POST_AUTOMATION_STORY";
  return commentTriggerProblem(a);
};

// ---- one publication for several networks (docs/PUBLICACOES.md): each destination is one SocialPost of its own, all with the same
// groupId. What they share (the files, the day and time, the polo, the first comment, the automation) comes once; each destination says
// its network, its account and its type, and may bring its own caption (and the options of its network).
export const DESTINATIONS_MAX = 10;
export interface Destination { id: number | null; network: string; whatsappId: number | null; accountId: number | null; kind: string | null; caption: string | null | undefined; firstComment: string | undefined; options: any }

export const normalizeDestinations = (raw: unknown): Destination[] =>
  (Array.isArray(raw) ? raw : []).slice(0, DESTINATIONS_MAX + 1).map((d: any) => ({
    id: id(d?.id),
    network: String(d?.network || ""),
    whatsappId: usesAccount(String(d?.network)) ? null : id(d?.whatsappId),
    accountId: usesAccount(String(d?.network)) ? id(d?.accountId) : null,
    kind: d?.kind ? String(d.kind) : null,
    // undefined or null: the shared caption; a string (even empty): the caption of this network alone
    caption: typeof d?.caption === "string" ? d.caption : undefined,
    // a string (even empty): the first comment of this network alone (the screen leaves it out of a Page without the permission)
    firstComment: typeof d?.firstComment === "string" ? d.firstComment : undefined,
    options: d?.options
  }));

// at least one destination, at most 10, all of known networks and none repeated (the same account twice would publish twice)
export const destinationsProblem = (list: Destination[]): string | null => {
  if (!list.length || list.length > DESTINATIONS_MAX) return "ERR_POST_DESTINATIONS";
  if (list.some(d => !(NETWORKS as readonly string[]).includes(d.network))) return "ERR_POST_NETWORK";
  const seen = new Set<string>();
  for (const d of list) {
    const account = usesAccount(d.network) ? d.accountId : d.whatsappId;
    // a draft may still have a network without the account: once only per network
    const key = `${d.network}:${account || "none"}`;
    if (seen.has(key)) return "ERR_POST_DESTINATIONS";
    seen.add(key);
  }
  return null;
};

// the body of one network, from the shared fields and its destination (what the rules of a single post read)
export const destinationBody = (shared: any, d: Destination): any => ({
  ...shared,
  network: d.network,
  whatsappId: d.whatsappId,
  accountId: d.accountId,
  kind: d.kind || shared?.kind,
  caption: d.caption !== undefined ? d.caption : shared?.caption,
  firstComment: d.firstComment !== undefined ? d.firstComment : shared?.firstComment,
  options: d.options !== undefined ? d.options : {},
  // the comment automation goes only where the network has the comment trigger and the type receives comments
  automation: AUTOMATION_NETWORKS.includes(d.network) && d.kind !== "story" && !(d.network === "facebook" && d.kind === "video") ? shared?.automation : null
});

// a post the queue holds (reserved or going out) or that already went out is not changed by an edit of its publication
export const isLocked = (p: { status?: string | null; claimedAt?: Date | null }): boolean => ["publishing", "published"].includes(String(p.status)) || !!p.claimedAt;

// the key of a publication on the screen: its group, or the post alone (posts made before the groups)
export const groupKeyOf = (p: { id: number; groupId?: string | null }): string => p.groupId || String(p.id);

// the numbers of the top of the screen, counted by publication (a post for three networks is one): scheduled (and going out), failed,
// drafts, and published between `from` and `to` (the week on the screen)
export const summarize = (rows: { id: number; groupId?: string | null; status: string; publishedAt?: Date | null }[], from: Date | null, to: Date | null) => {
  const sets: Record<string, Set<string>> = { scheduled: new Set(), failed: new Set(), draft: new Set(), publishedWeek: new Set() };
  rows.forEach(r => {
    const k = groupKeyOf(r);
    if (r.status === "scheduled" || r.status === "publishing") sets.scheduled.add(k);
    else if (r.status === "failed") sets.failed.add(k);
    else if (r.status === "draft") sets.draft.add(k);
    else if (r.status === "published" && r.publishedAt && (!from || new Date(r.publishedAt) >= from) && (!to || new Date(r.publishedAt) < to)) sets.publishedWeek.add(k);
  });
  return { scheduled: sets.scheduled.size, failed: sets.failed.size, draft: sets.draft.size, publishedWeek: sets.publishedWeek.size };
};
