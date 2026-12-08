import fs from "fs";
import path from "path";
import { createHash, randomBytes } from "crypto";
import { Op } from "sequelize";

import AppError from "../../errors/AppError";
import { PUBLIC_DIR } from "../../config/paths";
import { getSetting } from "../../helpers/AppSettings";
import { startOfTodayApp } from "../../helpers/AppTime";
import { courseInstitutionWhere, institutionById, runAsInstitution, type InstitutionView } from "../../helpers/Institution";
import { logoDataUri } from "../../helpers/LogoFile";
import { normalizePhone } from "../../helpers/Phone";
import { getFrontendUrl } from "../../helpers/PublicUrl";
import Course from "../../models/Course";
import Lead from "../../models/Lead";
import Polo from "../../models/Polo";
import PoloCourseOffer from "../../models/PoloCourseOffer";
import PoloMember from "../../models/PoloMember";
import PoloPage from "../../models/PoloPage";
import PoloPageLink from "../../models/PoloPageLink";
import PoloPageSubmission from "../../models/PoloPageSubmission";
import Queue from "../../models/Queue";
import User from "../../models/User";
import Whatsapp from "../../models/Whatsapp";
import WhatsappQueue from "../../models/WhatsappQueue";

// THE PUBLIC PAGES OF A POLO (Configurações > Captação > Páginas dos polos).
//   Capture  /p/<endereço>: name, WhatsApp, course of interest and the consent (LGPD). The person becomes a lead of THAT polo (pinned, the city
//            never moves it) in the first open column of the funnel of the course, with the origin "Página de captura" and the UTM of the
//            visit, and goes to a consultant of the polo. The same person again completes the lead that exists (never a second contact).
//   Links    /l/<endereço>: the links of the polo for the bio (WhatsApp of the polo, the capture page, the university site, others). Each
//            click adds 1 to a counter: who clicked is never kept.
// The administration manages every polo; the coordination only the polos it belongs to (scope = the polo ids; null = every polo).
// Páginas do polo 2.0: a cover photo (POST /polo-pages/:id/cover, served at GET /public/polo-pages/<slug>/capa), the address, hours and map
// of the polo, up to 4 highlights and 6 questions, the courses grouped by modality, the WhatsApp of the polo and a counter of visits.
// The welcome message by WhatsApp is OFF by default and goes only through an official number with an approved template (WelcomeTemplate).

export const CAPTURE_SOURCE = "Página de captura";
export const PHONE_DAILY_MAX = 3;
export const PAGE_DAILY_CAP = 300;
export const MAX_LINKS = 12;
export const LINK_KINDS = ["whatsapp", "capture", "site", "custom"] as const;
export type LinkKind = typeof LINK_KINDS[number];
export const CONSENT_TEXT =
  "Autorizo o uso do meu nome e WhatsApp para receber contato sobre cursos e matrícula, conforme a LGPD. Posso pedir a exclusão dos meus dados a qualquer momento.";

export type PoloScope = number[] | null;

export const MAX_HIGHLIGHTS = 4;
export const MAX_HIGHLIGHT_CHARS = 80;
export const MAX_FAQ = 6;
export const MAX_QUESTION_CHARS = 160;
export const MAX_ANSWER_CHARS = 600;
export const MAX_COVER_BYTES = 2 * 1024 * 1024;

export const phoneHash = (phone: string): string => createHash("sha256").update(`polo-page:${phone}`).digest("hex");

export const slugify = (text: string): string =>
  String(text || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60).replace(/-+$/g, "");

// 3 to 60 characters: lowercase letters, digits and hyphens, never starting or ending with a hyphen
export const validSlug = (slug: unknown): boolean => typeof slug === "string" && /^[a-z0-9][a-z0-9-]{1,58}[a-z0-9]$/.test(slug);

const validColor = (c: unknown): boolean => typeof c === "string" && /^#[0-9a-fA-F]{6}$/.test(c);

// the address of a link, by its kind; null = refused
export const cleanLinkUrl = (kind: LinkKind, raw: unknown): string | null | undefined => {
  if (kind === "capture") return null;
  if (kind === "whatsapp") {
    const n = normalizePhone(String(raw || ""));
    return n && n.length >= 12 && n.length <= 15 ? n : undefined;
  }
  const text = String(raw || "").trim();
  if (text.length > 500) return undefined;
  try {
    const u = new URL(text);
    return u.protocol === "https:" || u.protocol === "http:" ? u.toString() : undefined;
  } catch (e) {
    return undefined;
  }
};

// where a link takes the person (the capture page is an address of the site itself)
export const hrefOf = (link: { kind: string; url: string | null }, slug: string): string =>
  link.kind === "whatsapp" ? `https://wa.me/${link.url}` : link.kind === "capture" ? `/p/${slug}` : String(link.url || "");

const inScope = (poloId: number, scope: PoloScope): boolean => !scope || scope.includes(Number(poloId));

const assertPolo = async (poloId: unknown, scope: PoloScope): Promise<Polo> => {
  const id = Number(poloId);
  const polo = Number.isInteger(id) && id > 0 ? await Polo.findByPk(id) : null;
  if (!polo) throw new AppError("ERR_POLO_PAGE_POLO_REQUIRED", 400);
  if (!inScope(polo.id, scope)) throw new AppError("ERR_POLO_PAGE_POLO", 403);
  return polo;
};

// a page of another polo is answered as if it did not exist
const pageInScope = async (id: unknown, scope: PoloScope): Promise<PoloPage> => {
  const page = await PoloPage.findByPk(Number(id));
  if (!page || !inScope(page.poloId, scope)) throw new AppError("ERR_POLO_PAGE_NOT_FOUND", 404);
  return page;
};

export interface PageInput {
  poloId?: unknown;
  institutionId?: unknown;
  slug?: unknown;
  title?: unknown;
  intro?: unknown;
  courseId?: unknown;
  color?: unknown;
  captureEnabled?: unknown;
  linksEnabled?: unknown;
  welcomeEnabled?: unknown;
  welcomeTemplate?: unknown;
  welcomeLanguage?: unknown;
  whatsapp?: unknown;
  address?: unknown;
  hours?: unknown;
  mapsUrl?: unknown;
  highlights?: unknown;
  faq?: unknown;
}

// a short text of the page: trimmed, empty = null, longer than `max` = refused with `code`
const shortText = (v: unknown, max: number, code: string): string | null => {
  const text = String(v ?? "").trim();
  if (text.length > max) throw new AppError(code, 400);
  return text || null;
};

// the link of the map: only https (never http, javascript: or similar); empty = none
export const cleanMapsUrl = (v: unknown): string | null => {
  const text = String(v ?? "").trim();
  if (!text) return null;
  if (text.length > 500) throw new AppError("ERR_POLO_PAGE_MAPS", 400);
  try {
    const u = new URL(text);
    if (u.protocol !== "https:") throw new Error("not https");
    return u.toString();
  } catch (e) {
    throw new AppError("ERR_POLO_PAGE_MAPS", 400);
  }
};

// up to 4 short highlights; the empty ones are dropped
export const cleanHighlights = (v: unknown): string[] => {
  if (v === null || v === "") return [];
  if (!Array.isArray(v)) throw new AppError("ERR_POLO_PAGE_HIGHLIGHTS", 400);
  const list = v.map(x => (typeof x === "string" ? x.trim() : "")).filter(Boolean);
  if (list.length > MAX_HIGHLIGHTS || list.some(x => x.length > MAX_HIGHLIGHT_CHARS)) throw new AppError("ERR_POLO_PAGE_HIGHLIGHTS", 400);
  return list;
};

// up to 6 questions, each with its answer; a pair left fully empty is dropped, a half-filled one is refused
export const cleanFaq = (v: unknown): Array<{ q: string; a: string }> => {
  if (v === null || v === "") return [];
  if (!Array.isArray(v)) throw new AppError("ERR_POLO_PAGE_FAQ", 400);
  const list = v
    .map(x => ({ q: String((x && (x as any).q) || "").trim(), a: String((x && (x as any).a) || "").trim() }))
    .filter(x => x.q || x.a);
  if (list.length > MAX_FAQ) throw new AppError("ERR_POLO_PAGE_FAQ", 400);
  if (list.some(x => !x.q || !x.a || x.q.length > MAX_QUESTION_CHARS || x.a.length > MAX_ANSWER_CHARS)) throw new AppError("ERR_POLO_PAGE_FAQ", 400);
  return list;
};

const bool = (v: unknown): boolean => v === true || v === "true";

// the fields of the page that came, checked; `id` = the page being changed (its own address is not "taken")
const cleanInput = async (input: PageInput, id: number | null): Promise<Record<string, unknown>> => {
  const out: Record<string, unknown> = {};
  if (input.title !== undefined) {
    const title = String(input.title || "").trim();
    if (title.length < 2 || title.length > 120) throw new AppError("ERR_POLO_PAGE_TITLE", 400);
    out.title = title;
  }
  if (input.intro !== undefined) {
    const intro = String(input.intro || "").trim();
    if (intro.length > 1000) throw new AppError("ERR_POLO_PAGE_INTRO", 400);
    out.intro = intro || null;
  }
  if (input.slug !== undefined) {
    const slug = String(input.slug || "").trim().toLowerCase();
    if (!validSlug(slug)) throw new AppError("ERR_POLO_PAGE_SLUG_INVALID", 400);
    const twin = await PoloPage.findOne({ where: { slug }, attributes: ["id"] });
    if (twin && twin.id !== id) throw new AppError("ERR_POLO_PAGE_SLUG_TAKEN", 409);
    out.slug = slug;
  }
  if (input.color !== undefined) {
    if (input.color && !validColor(input.color)) throw new AppError("ERR_POLO_PAGE_COLOR", 400);
    out.color = input.color || null;
  }
  if (input.institutionId !== undefined) {
    if (input.institutionId === null || input.institutionId === "") out.institutionId = null;
    else {
      const inst = await institutionById(Number(input.institutionId));
      if (!inst || inst.id !== Number(input.institutionId)) throw new AppError("ERR_POLO_PAGE_INSTITUTION", 400);
      out.institutionId = inst.id;
    }
  }
  if (input.courseId !== undefined) {
    if (input.courseId === null || input.courseId === "") out.courseId = null;
    else {
      const course = await Course.findByPk(Number(input.courseId), { attributes: ["id", "active"] });
      if (!course || !course.active) throw new AppError("ERR_POLO_PAGE_COURSE", 400);
      out.courseId = course.id;
    }
  }
  if (input.welcomeTemplate !== undefined) {
    const name = String(input.welcomeTemplate || "").trim();
    if (name && !/^[a-z0-9_]{1,512}$/.test(name)) throw new AppError("ERR_POLO_PAGE_TEMPLATE_INVALID", 400);
    out.welcomeTemplate = name || null;
  }
  if (input.address !== undefined) out.address = shortText(input.address, 200, "ERR_POLO_PAGE_ADDRESS");
  if (input.hours !== undefined) out.hours = shortText(input.hours, 200, "ERR_POLO_PAGE_HOURS");
  if (input.mapsUrl !== undefined) out.mapsUrl = cleanMapsUrl(input.mapsUrl);
  if (input.highlights !== undefined) out.highlights = cleanHighlights(input.highlights);
  if (input.faq !== undefined) out.faq = cleanFaq(input.faq);
  if (input.welcomeLanguage !== undefined) out.welcomeLanguage = String(input.welcomeLanguage || "pt_BR").trim().slice(0, 12) || "pt_BR";
  (["captureEnabled", "linksEnabled", "welcomeEnabled"] as const).forEach(k => {
    if (input[k] !== undefined) out[k] = bool(input[k]);
  });
  // the welcome only with a template chosen
  const template = out.welcomeTemplate !== undefined ? out.welcomeTemplate : id ? (await PoloPage.findByPk(id, { attributes: ["welcomeTemplate"] }))?.welcomeTemplate : null;
  if (out.welcomeEnabled === true && !template) throw new AppError("ERR_POLO_PAGE_TEMPLATE_REQUIRED", 400);
  return out;
};

const linkView = (l: PoloPageLink) => ({ id: l.id, kind: l.kind, label: l.label, url: l.url, position: l.position, active: l.active, clicks: l.clicks || 0 });

// the address of the cover photo (the page's own, with the name of the file so a new photo is never served from an old cache)
const coverPathOf = (p: { slug: string; coverUrl?: string | null }): string | null =>
  p.coverUrl ? `/public/polo-pages/${p.slug}/capa?v=${createHash("sha256").update(p.coverUrl).digest("hex").slice(0, 12)}` : null;

const listOf = <T>(v: unknown): T[] => (Array.isArray(v) ? (v as T[]) : []);

const pageView = (p: PoloPage, polo: { id: number; name: string } | undefined, counts: { total: number; today: number }) => ({
  id: p.id,
  poloId: p.poloId,
  poloName: polo ? polo.name : null,
  institutionId: p.institutionId || null,
  slug: p.slug,
  title: p.title,
  intro: p.intro || "",
  courseId: p.courseId || null,
  color: p.color || null,
  captureEnabled: !!p.captureEnabled,
  linksEnabled: !!p.linksEnabled,
  welcomeEnabled: !!p.welcomeEnabled,
  welcomeTemplate: p.welcomeTemplate || "",
  welcomeLanguage: p.welcomeLanguage || "pt_BR",
  coverUrl: coverPathOf(p),
  address: p.address || null,
  hours: p.hours || null,
  mapsUrl: p.mapsUrl || null,
  highlights: listOf<string>(p.highlights),
  faq: listOf<{ q: string; a: string }>(p.faq),
  views: Number(p.views) || 0,
  links: [...(p.links || [])].sort((a, b) => a.position - b.position || a.id - b.id).map(linkView),
  clicks: (p.links || []).reduce((sum, l) => sum + (l.clicks || 0), 0),
  submissions: counts
});

export const listPages = async (scope: PoloScope) => {
  const where = scope ? { poloId: { [Op.in]: scope.length ? scope : [0] } } : {};
  const pages = await PoloPage.findAll({ where: where as any, include: [{ model: PoloPageLink, as: "links" }], order: [["id", "DESC"]] });
  const poloIds = [...new Set(pages.map(p => p.poloId))];
  const polos = poloIds.length ? await Polo.findAll({ where: { id: { [Op.in]: poloIds } } as any, attributes: ["id", "name"] }) : [];
  const ids = pages.map(p => p.id);
  const since = startOfTodayApp();
  const counted = async (extra: any) => ids.length
    ? ((await PoloPageSubmission.count({ where: { pageId: { [Op.in]: ids }, ...extra }, group: ["pageId"] } as any)) as unknown as Array<{ pageId: number; count: number }>)
    : [];
  const [total, today] = await Promise.all([counted({}), counted({ createdAt: { [Op.gte]: since } })]);
  const of = (rows: Array<{ pageId: number; count: number }>, id: number) => Number((rows.find(r => Number(r.pageId) === id) || { count: 0 }).count) || 0;
  return pages.map(p => pageView(p, polos.find(x => x.id === p.poloId), { total: of(total, p.id), today: of(today, p.id) }));
};

// the polos this person may choose for a page (the active ones; the coordination only its own)
export const allowedPolos = async (scope: PoloScope) => {
  const where: any = { active: true };
  if (scope) where.id = { [Op.in]: scope.length ? scope : [0] };
  return (await Polo.findAll({ where, attributes: ["id", "name"], order: [["name", "ASC"]] })).map(p => ({ id: p.id, name: p.name }));
};

const reload = async (id: number, scope: PoloScope) => (await listPages(scope)).find(p => p.id === id);

// an address not taken yet, from the title ("polo-centro", "polo-centro-2", ...)
const freeSlug = async (text: string): Promise<string> => {
  let base = slugify(text).slice(0, 54).replace(/-+$/g, "");
  if (base.length < 3) base = `polo-${base || "pagina"}`;
  for (let n = 1; n < 50; n++) {
    const slug = n === 1 ? base : `${base}-${n}`;
    if (!(await PoloPage.findOne({ where: { slug }, attributes: ["id"] }))) return slug;
  }
  return `${base}-${Date.now().toString(36)}`;
};

export const createPage = async (input: PageInput, scope: PoloScope) => {
  const polo = await assertPolo(input.poloId, scope);
  const asked = input.slug !== undefined && input.slug !== null && input.slug !== "";
  const fields = await cleanInput({ ...input, slug: asked ? input.slug : await freeSlug(String(input.title || polo.name)), title: input.title ?? "" }, null);
  const page = await PoloPage.create({ ...fields, poloId: polo.id } as any);
  // the links every polo has; the person edits, hides or reorders them after
  const inst = await institutionById(page.institutionId || null);
  const seeds: Array<{ kind: LinkKind; label: string; url: string | null }> = [];
  const wa = input.whatsapp ? cleanLinkUrl("whatsapp", input.whatsapp) : undefined;
  if (wa) seeds.push({ kind: "whatsapp", label: "Falar com o polo no WhatsApp", url: wa });
  seeds.push({ kind: "capture", label: "Quero receber contato de um consultor", url: null });
  const site = inst?.site ? cleanLinkUrl("site", /^https?:\/\//i.test(inst.site) ? inst.site : `https://${inst.site}`) : undefined;
  if (site) seeds.push({ kind: "site", label: `Site da ${inst?.shortName || inst?.name || "universidade"}`.slice(0, 80), url: site });
  await PoloPageLink.bulkCreate(seeds.map((s, i) => ({ ...s, pageId: page.id, position: i })) as any);
  return reload(page.id, scope);
};

export const updatePage = async (id: unknown, input: PageInput, scope: PoloScope) => {
  const page = await pageInScope(id, scope);
  const fields = await cleanInput(input, page.id);
  if (input.poloId !== undefined && Number(input.poloId) !== page.poloId) fields.poloId = (await assertPolo(input.poloId, scope)).id;
  page.set(fields as any);
  await page.save();
  return reload(page.id, scope);
};

export const deletePage = async (id: unknown, scope: PoloScope): Promise<void> => {
  const page = await pageInScope(id, scope);
  const cover = page.coverUrl;
  await page.destroy();
  if (cover) dropCoverFile(cover);
};

// ---------- the cover photo ----------
// Only raster images (PNG, JPEG, WebP), checked by their first bytes (an SVG may carry a script, and the photo is served to anyone), up to
// 2 MB. Saved in the uploads folder with a random name; the column keeps only that name. The same as the logo of the company.
const coverKindOf = (buf: Buffer): "png" | "jpg" | "webp" | null => {
  if (buf.length > 8 && buf.slice(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return "png";
  if (buf.length > 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return "jpg";
  if (buf.length > 12 && buf.slice(0, 4).toString("ascii") === "RIFF" && buf.slice(8, 12).toString("ascii") === "WEBP") return "webp";
  return null;
};
const COVER_NAME = /^polo-cover-\d+-[0-9a-f]{16}\.(png|jpg|webp)$/;
const dropCoverFile = (name: string): void => {
  if (COVER_NAME.test(name)) fs.promises.unlink(path.join(PUBLIC_DIR, name)).catch(() => undefined);
};

export const saveCover = async (id: unknown, buf: Buffer | undefined, scope: PoloScope) => {
  const page = await pageInScope(id, scope);
  if (!buf || !buf.length) throw new AppError("ERR_POLO_PAGE_COVER", 400);
  if (buf.length > MAX_COVER_BYTES) throw new AppError("ERR_POLO_PAGE_COVER_SIZE", 400);
  const kind = coverKindOf(buf);
  if (!kind) throw new AppError("ERR_POLO_PAGE_COVER", 400);
  const name = `polo-cover-${page.id}-${randomBytes(8).toString("hex")}.${kind}`;
  fs.mkdirSync(PUBLIC_DIR, { recursive: true });
  fs.writeFileSync(path.join(PUBLIC_DIR, name), buf);
  const before = page.coverUrl;
  page.set({ coverUrl: name } as any);
  await page.save();
  if (before && before !== name) dropCoverFile(before);
  return reload(page.id, scope);
};

export const removeCover = async (id: unknown, scope: PoloScope) => {
  const page = await pageInScope(id, scope);
  const before = page.coverUrl;
  page.set({ coverUrl: null } as any);
  await page.save();
  if (before) dropCoverFile(before);
  return reload(page.id, scope);
};

// the file to serve at GET /public/polo-pages/<slug>/capa: only of a page with one of its two pages on the air (null: none)
export const coverFileOf = async (slug: string): Promise<{ file: string; type: string } | null> => {
  if (!validSlug(slug)) return null;
  const page = await PoloPage.findOne({ where: { slug }, attributes: ["id", "coverUrl", "captureEnabled", "linksEnabled"] });
  if (!page || !page.coverUrl || !COVER_NAME.test(page.coverUrl) || (!page.captureEnabled && !page.linksEnabled)) return null;
  const file = path.join(PUBLIC_DIR, page.coverUrl);
  if (!fs.existsSync(file)) return null;
  const ext = path.extname(file).slice(1).toLowerCase();
  return { file, type: ext === "jpg" ? "image/jpeg" : `image/${ext}` };
};

export interface LinkInput { id?: unknown; kind?: unknown; label?: unknown; url?: unknown; active?: unknown }

// the whole list at once, in the order it came: a link kept by its id keeps its clicks
export const saveLinks = async (id: unknown, list: unknown, scope: PoloScope) => {
  const page = await pageInScope(id, scope);
  if (!Array.isArray(list)) throw new AppError("ERR_POLO_PAGE_LINK_INVALID", 400);
  if (list.length > MAX_LINKS) throw new AppError("ERR_POLO_PAGE_LINKS_MAX", 400);
  const clean = (list as LinkInput[]).map((l, position) => {
    const kind = String(l?.kind || "") as LinkKind;
    if (!(LINK_KINDS as readonly string[]).includes(kind)) throw new AppError("ERR_POLO_PAGE_LINK_INVALID", 400);
    const label = String(l?.label || "").trim();
    if (!label || label.length > 80) throw new AppError("ERR_POLO_PAGE_LINK_INVALID", 400);
    const url = cleanLinkUrl(kind, l?.url);
    if (url === undefined) throw new AppError("ERR_POLO_PAGE_LINK_INVALID", 400);
    return { id: Number(l?.id) || null, kind, label, url, position, active: l?.active === undefined ? true : bool(l.active) };
  });
  const existing = await PoloPageLink.findAll({ where: { pageId: page.id } });
  const kept = new Set<number>();
  for (const l of clean) {
    const row = l.id ? existing.find(e => e.id === l.id) : undefined;
    if (row) {
      kept.add(row.id);
      row.set({ kind: l.kind, label: l.label, url: l.url, position: l.position, active: l.active } as any);
      await row.save();
    } else {
      await PoloPageLink.create({ pageId: page.id, kind: l.kind, label: l.label, url: l.url, position: l.position, active: l.active } as any);
    }
  }
  const gone = existing.filter(e => !kept.has(e.id)).map(e => e.id);
  if (gone.length) await PoloPageLink.destroy({ where: { id: { [Op.in]: gone } } as any });
  return reload(page.id, scope);
};

// the last submissions of a page; a lead of another polo (the person was already a lead there) is not shown to the coordination
export const listSubmissions = async (id: unknown, scope: PoloScope) => {
  const page = await pageInScope(id, scope);
  const rows = await PoloPageSubmission.findAll({ where: { pageId: page.id }, order: [["createdAt", "DESC"]], limit: 100 });
  const leadIds = [...new Set(rows.map(r => r.leadId).filter(Boolean))];
  const leads = leadIds.length ? await Lead.findAll({ where: { id: { [Op.in]: leadIds } } as any, attributes: ["id", "name", "poloId", "courseId"] }) : [];
  return rows.map(r => {
    const lead = leads.find(l => l.id === r.leadId);
    const visible = !!lead && (!scope || scope.includes(Number(lead.poloId)));
    return { id: r.id, createdAt: r.createdAt, created: !!r.created, welcome: r.welcome, leadId: visible ? lead!.id : null, name: visible ? lead!.name : null, otherPolo: !!lead && !visible };
  });
};

// ---------- public side ----------

interface PublicPage { page: PoloPage; polo: Polo; inst: InstitutionView | null }

const publicPageOf = async (slug: string, part: "capture" | "links"): Promise<PublicPage | null> => {
  if (!validSlug(slug)) return null;
  const page = await PoloPage.findOne({ where: { slug } });
  if (!page || !(part === "capture" ? page.captureEnabled : page.linksEnabled)) return null;
  const polo = await Polo.findByPk(page.poloId);
  if (!polo || polo.active === false) return null;
  return { page, polo, inst: await institutionById(page.institutionId || null) };
};

const brandOf = async ({ page, polo, inst }: PublicPage) => ({
  title: page.title,
  intro: page.intro || "",
  polo: { name: polo.name, city: polo.city || null, state: polo.state || null },
  institution: inst ? { name: inst.shortName || inst.name, logo: logoDataUri(inst.logoFile), site: inst.site || null } : null,
  color: page.color || inst?.brandColor || (await getSetting("crm_form_color", "#0B4279")),
  coverUrl: coverPathOf(page),
  address: page.address || null,
  hours: page.hours || null,
  mapsUrl: page.mapsUrl || null
});

// the modality of a course as the page shows it ("ead" and "EAD" are the same group); none = "Outros cursos"
const modalityLabel = (m: string | null): string => {
  const key = String(m || "").trim().toLowerCase();
  if (!key) return "Outros cursos";
  if (key === "ead") return "EAD";
  return key.charAt(0).toUpperCase() + key.slice(1);
};

export const groupCourses = (courses: Array<{ id: number; name: string; modality: string | null }>) => {
  const groups: Array<{ modality: string; courses: typeof courses }> = [];
  courses.forEach(c => {
    const label = modalityLabel(c.modality);
    let g = groups.find(x => x.modality === label);
    if (!g) groups.push((g = { modality: label, courses: [] }));
    g.courses.push(c);
  });
  // the courses without a modality last
  return [...groups.filter(g => g.modality !== "Outros cursos"), ...groups.filter(g => g.modality === "Outros cursos")];
};

// the courses offered on the page: the course of the page, else the active ones of the university that the polo may offer
export const pageCourses = async (page: PoloPage, inst: InstitutionView | null): Promise<Array<{ id: number; name: string; modality: string | null }>> => {
  const offers = (await PoloCourseOffer.findAll({ where: { poloId: page.poloId }, attributes: ["courseId"], raw: true })) as unknown as Array<{ courseId: number }>;
  const offered = (id: number) => !offers.length || offers.some(o => Number(o.courseId) === id);
  if (page.courseId) {
    const course = await Course.findByPk(page.courseId, { attributes: ["id", "name", "modality", "active"] });
    return course && course.active && offered(course.id) ? [{ id: course.id, name: course.name, modality: course.modality || null }] : [];
  }
  const list = await runAsInstitution(inst, async () =>
    Course.findAll({ where: { active: true, ...(await courseInstitutionWhere()) } as any, order: [["name", "ASC"]], attributes: ["id", "name", "modality"] })
  );
  return list.filter(c => offered(c.id)).map(c => ({ id: c.id, name: c.name, modality: c.modality || null }));
};

const THANKS = "Recebemos seus dados! Em breve um consultor do polo fala com você pelo WhatsApp.";

export const publicCapture = async (slug: string) => {
  const found = await publicPageOf(slug, "capture");
  if (!found) return null;
  const courses = await pageCourses(found.page, found.inst);
  // the WhatsApp of the polo: the first active WhatsApp link of the page
  const wa = await PoloPageLink.findOne({ where: { pageId: found.page.id, kind: "whatsapp", active: true }, order: [["position", "ASC"], ["id", "ASC"]] });
  return {
    ...(await brandOf(found)),
    highlights: listOf<string>(found.page.highlights),
    faq: listOf<{ q: string; a: string }>(found.page.faq),
    courses,
    courseGroups: groupCourses(courses),
    fixedCourseId: found.page.courseId && courses.length ? courses[0].id : null,
    whatsapp: wa && wa.url ? wa.url : null,
    consent: CONSENT_TEXT
  };
};

export const publicLinks = async (slug: string) => {
  const found = await publicPageOf(slug, "links");
  if (!found) return null;
  const links = await PoloPageLink.findAll({ where: { pageId: found.page.id, active: true }, order: [["position", "ASC"], ["id", "ASC"]] });
  return {
    ...(await brandOf(found)),
    links: links
      .filter(l => l.kind !== "capture" || found.page.captureEnabled)
      .map(l => ({ id: l.id, kind: l.kind, label: l.label, href: hrefOf(l, found.page.slug) }))
  };
};

// what a link preview shows of a page (WhatsApp, Facebook, Instagram, Telegram...): see MarketingServices/PublicPagePreview. Null: off or unknown.
export const pagePreview = async (slug: string, part: "capture" | "links") => {
  const found = await publicPageOf(slug, part);
  if (!found) return null;
  const { page, polo, inst } = found;
  return {
    title: page.title,
    intro: page.intro || "",
    polo: { name: polo.name, city: polo.city || null, state: polo.state || null },
    coverPath: coverPathOf(page),
    institution: inst
  };
};

// one click of a link: only the counter goes up (nothing about the person is kept)
export const countClick = async (slug: string, linkId: unknown): Promise<boolean> => {
  if (!validSlug(slug) || !Number(linkId)) return false;
  const page = await PoloPage.findOne({ where: { slug, linksEnabled: true }, attributes: ["id"] });
  if (!page) return false;
  const link = await PoloPageLink.findOne({ where: { id: Number(linkId), pageId: page.id, active: true } });
  if (!link) return false;
  await link.increment("clicks");
  return true;
};

// one visit of the capture page: only the counter goes up (nothing about the person is kept)
export const countVisit = async (slug: string): Promise<boolean> => {
  if (!validSlug(slug)) return false;
  const page = await PoloPage.findOne({ where: { slug, captureEnabled: true }, attributes: ["id", "views"] });
  if (!page) return false;
  await page.increment("views");
  return true;
};

// the consultants of the polo: the round robin gives the new lead to one of them (none = the management distributes it)
const consultantsOf = async (poloId: number): Promise<number[]> => {
  const members = (await PoloMember.findAll({ where: { poloId }, attributes: ["userId"] })).map(m => m.userId);
  if (!members.length) return [];
  return (await User.findAll({ where: { id: { [Op.in]: members }, [Op.or]: [{ role: "consultor" }, { role: null }, { role: "" }] } as any, attributes: ["id"] })).map(u => u.id);
};

// the official number of the polo (a number whose queue is of the polo), else the default official number
const officialNumberOf = async (poloId: number): Promise<Whatsapp | null> => {
  const numbers = await Whatsapp.findAll({ where: { channel: "whatsapp_cloud", status: "CONNECTED", ownerId: null } as any, order: [["isDefault", "DESC"], ["id", "ASC"]] });
  if (!numbers.length) return null;
  const queues = (await Queue.findAll({ where: { poloId }, attributes: ["id"] })).map(q => q.id);
  const ofPolo = queues.length ? (await WhatsappQueue.findAll({ where: { queueId: { [Op.in]: queues } } as any, attributes: ["whatsappId"] })).map(w => w.whatsappId) : [];
  return numbers.find(n => ofPolo.includes(n.id)) || numbers[0];
};

export interface CaptureInput {
  name?: unknown;
  phone?: unknown;
  courseId?: unknown;
  consent?: unknown;
  website?: unknown;
  utm_source?: unknown;
  utm_medium?: unknown;
  utm_campaign?: unknown;
  utm_content?: unknown;
  utm_term?: unknown;
  fbclid?: unknown;
  gclid?: unknown;
}

export interface CaptureResult { status: number; message?: string; error?: string; leadId?: number }

const clip = (v: unknown, n = 120): string | undefined => (v ? String(v).trim().slice(0, n) || undefined : undefined);

// After the route limited the requests of the address (IP): the checks, the daily caps, the lead, the record and the optional welcome.
// `visit.userAgent`: the browser of the person, only for the Lead event of the Meta (MetaConversions.queueWebsiteLead); never stored.
export const submitCapture = async (slug: string, body: CaptureInput, visit: { userAgent?: string | null } = {}): Promise<CaptureResult> => {
  const found = await publicPageOf(slug, "capture");
  if (!found) return { status: 404, error: "Página indisponível" };
  const { page, polo, inst } = found;
  const b = body || {};
  // honeypot: a robot fills the hidden field; it is told everything went well and nothing is saved
  if (b.website) return { status: 200, message: "Recebido" };
  const name = String(b.name || "").trim();
  if (name.length < 2) return { status: 400, error: "Informe seu nome." };
  const phone = normalizePhone(typeof b.phone === "string" ? b.phone : String(b.phone || ""));
  if (!phone || phone.length < 12 || phone.length > 15) return { status: 400, error: "Informe um WhatsApp válido com DDD." };
  if (b.consent !== true && b.consent !== "true") return { status: 400, error: "É preciso aceitar o contato para continuar." };
  const courses = await pageCourses(page, inst);
  const courseId = page.courseId || Number(b.courseId) || null;
  if (courses.length && !courseId) return { status: 400, error: "Escolha o curso de interesse." };
  const course = courseId ? courses.find(c => c.id === Number(courseId)) : null;
  if (courseId && !course) return { status: 400, error: "Este curso não está disponível neste polo." };

  const hash = phoneHash(phone);
  const since = startOfTodayApp();
  if ((await PoloPageSubmission.count({ where: { phoneHash: hash, createdAt: { [Op.gte]: since } } as any })) >= PHONE_DAILY_MAX) {
    return { status: 429, error: "Este WhatsApp já enviou o cadastro hoje. Um consultor vai falar com você." };
  }
  if ((await PoloPageSubmission.count({ where: { pageId: page.id, createdAt: { [Op.gte]: since } } as any })) >= PAGE_DAILY_CAP) {
    return { status: 429, error: "Recebemos muitos cadastros hoje. Tente de novo amanhã." };
  }

  const { upsertLead } = await import("../CrmServices/LeadCore");
  const { lead, created } = await upsertLead({
    institutionId: inst?.id || null,
    pinPolo: polo.id,
    ownerPool: await consultantsOf(polo.id),
    name: name.slice(0, 120),
    phone,
    courseId: course ? course.id : null,
    modality: course?.modality || undefined,
    source: CAPTURE_SOURCE,
    channel: "form",
    utmSource: clip(b.utm_source),
    utmMedium: clip(b.utm_medium),
    utmCampaign: clip(b.utm_campaign),
    utmContent: clip(b.utm_content),
    utmTerm: clip(b.utm_term),
    fbclid: clip(b.fbclid),
    gclid: clip(b.gclid),
    notes: `Página de captura do polo ${polo.name}: ${page.title}`,
    consentAt: new Date()
  });

  let welcome = "off";
  if (page.welcomeEnabled && page.welcomeTemplate) {
    const { sendApprovedTemplate } = await import("./WelcomeTemplate");
    welcome = await sendApprovedTemplate(lead, await officialNumberOf(polo.id), page.welcomeTemplate, page.welcomeLanguage || "pt_BR", "Página de captura");
  }
  await PoloPageSubmission.create({ pageId: page.id, leadId: lead.id, phoneHash: hash, created, welcome } as any);
  // the Meta learns of the lead of the site (only with the API of Conversions on; the consent was given just above)
  const { queueWebsiteLead } = await import("./MetaConversions");
  await queueWebsiteLead(lead.id, { sourceUrl: `${getFrontendUrl()}/p/${page.slug}`, userAgent: visit.userAgent });
  return { status: 200, message: THANKS, leadId: lead.id };
};
