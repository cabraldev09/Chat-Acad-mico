import fs from "fs";
import path from "path";

import { PUBLIC_DIR } from "../../config/paths";
import { brandName, companyLogoFile } from "../../helpers/Company";
import { institutionById, type InstitutionView } from "../../helpers/Institution";
import { getFrontendUrl, getPublicUrl } from "../../helpers/PublicUrl";
import Course from "../../models/Course";
import { pagePreview } from "./PoloPages";

// THE LINK PREVIEW OF THE PUBLIC PAGES (GET /public/og/<p|l|curso>/<endereço>).
// The site is a single page app: the readers of link previews (WhatsApp, Facebook, Instagram, Telegram...) never run it, so they would see
// only the title of the app. The Vercel sends those readers (by the user agent, the same rule as /site in frontend/vercel.json) to this
// small page with the title, the description and the image of THAT page; people keep opening the app. Everything written is escaped.
// The image: the cover of the polo, else the logo of the university, else the logo of the company (only PNG, JPEG or WebP: the readers
// do not show SVG). A page switched off or unknown answers 404 with neutral tags (nothing of a page that is not on the air).

export const PREVIEW_KINDS = ["p", "l", "curso"] as const;
export type PreviewKind = typeof PREVIEW_KINDS[number];

export interface Preview {
  title: string;
  description: string;
  url: string;
  image: string | null;
  siteName: string;
}

export const escapeHtml = (v: unknown): string =>
  String(v ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");

// one line, at most `max` characters (cut at a word, with "...")
export const shortLine = (text: string, max = 200): string => {
  const flat = String(text || "").replace(/\s+/g, " ").trim();
  if (flat.length <= max) return flat;
  const cut = flat.slice(0, max - 3);
  return `${cut.slice(0, Math.max(cut.lastIndexOf(" "), max / 2)).trim()}...`;
};

// "12-pedagogia" -> the course 12, only an active one (the course page reads it too)
export const courseOf = async (slug: string): Promise<Course | null> => {
  const m = String(slug || "").match(/^(\d+)(?:-.*)?$/);
  if (!m) return null;
  const course = await Course.findByPk(Number(m[1]));
  return course && course.active ? course : null;
};

const RASTER = /\.(png|jpe?g|webp)$/i;

// the logo file of a university, when it is a PNG, JPEG or WebP that exists (served at /public/og/universidade/<id>/logo)
export const universityLogoFile = (inst: InstitutionView | null): { file: string; type: string } | null => {
  if (!inst || !inst.active || !inst.logoFile || !RASTER.test(inst.logoFile)) return null;
  const file = path.join(PUBLIC_DIR, path.basename(inst.logoFile));
  if (!fs.existsSync(file)) return null;
  const ext = path.extname(file).slice(1).toLowerCase();
  return { file, type: ext === "jpg" || ext === "jpeg" ? "image/jpeg" : `image/${ext}` };
};

// the university of /public/og/universidade/<id>/logo: only the one with that id (never the default one in its place)
export const universityLogoById = async (id: unknown): Promise<{ file: string; type: string } | null> => {
  const n = Number(id);
  if (!Number.isInteger(n) || n <= 0) return null;
  const inst = await institutionById(n);
  return inst && inst.id === n ? universityLogoFile(inst) : null;
};

// the image of the preview, as an absolute address of the API: the cover, else the logo of the university, else the one of the company
const imageOf = async (coverPath: string | null, inst: InstitutionView | null): Promise<string | null> => {
  const api = getPublicUrl();
  if (coverPath) return `${api}${coverPath}`;
  if (universityLogoFile(inst)) return `${api}/public/og/universidade/${inst!.id}/logo`;
  const company = await companyLogoFile().catch(() => null);
  if (company && company.type !== "image/svg+xml") return `${api}/company/logo`;
  return null;
};

const placeOf = (polo: { city: string | null; state: string | null }): string =>
  polo.city ? ` em ${polo.city}${polo.state ? `/${polo.state}` : ""}` : "";

// the preview of one public page; null = unknown or off
export const previewOf = async (kind: string, slug: string): Promise<Preview | null> => {
  if (!(PREVIEW_KINDS as readonly string[]).includes(kind)) return null;
  const front = getFrontendUrl();
  if (kind === "p" || kind === "l") {
    const page = await pagePreview(slug, kind === "p" ? "capture" : "links");
    if (!page) return null;
    const inst = page.institution;
    const description = kind === "p"
      ? page.intro.trim() || `${page.polo.name}${placeOf(page.polo)}: deixe seu contato e um consultor do polo fala com você pelo WhatsApp.`
      : `Os links do ${page.polo.name}${placeOf(page.polo)}: fale com o polo, conheça os cursos e deixe seu contato.`;
    return {
      title: shortLine(page.title, 120),
      description: shortLine(description),
      url: `${front}/${kind}/${slug}`,
      image: await imageOf(page.coverPath, inst),
      siteName: inst ? inst.shortName || inst.name : brandName()
    };
  }
  const course = await courseOf(slug);
  if (!course) return null;
  const inst = await institutionById(course.institutionId || null);
  const instName = inst ? inst.shortName || inst.name : null;
  return {
    title: shortLine(`${course.name}${course.modality ? ` (${course.modality})` : ""}`, 120),
    description: shortLine(`Conheça o curso de ${course.name}${instName ? ` da ${instName}` : ""}. Deixe seu contato e um consultor fala com você.`),
    url: `${front}/curso/${encodeURIComponent(slug)}`,
    image: await imageOf(null, inst),
    siteName: instName || brandName()
  };
};

// the small page the readers of link previews receive; null = the neutral one (404)
export const renderPreview = (p: Preview | null): string => {
  if (!p) {
    return [
      "<!doctype html>",
      '<html lang="pt-BR"><head><meta charset="utf-8">',
      "<title>Página indisponível</title>",
      '<meta name="robots" content="noindex">',
      '<meta property="og:title" content="Página indisponível">',
      '<meta name="twitter:card" content="summary">',
      "</head><body><p>Página indisponível.</p></body></html>"
    ].join("\n");
  }
  const t = escapeHtml(p.title);
  const d = escapeHtml(p.description);
  const u = escapeHtml(p.url);
  const img = p.image ? escapeHtml(p.image) : null;
  return [
    "<!doctype html>",
    '<html lang="pt-BR"><head><meta charset="utf-8">',
    '<meta name="viewport" content="width=device-width, initial-scale=1">',
    `<title>${t}</title>`,
    `<meta name="description" content="${d}">`,
    `<link rel="canonical" href="${u}">`,
    '<meta property="og:type" content="website">',
    '<meta property="og:locale" content="pt_BR">',
    `<meta property="og:site_name" content="${escapeHtml(p.siteName)}">`,
    `<meta property="og:title" content="${t}">`,
    `<meta property="og:description" content="${d}">`,
    `<meta property="og:url" content="${u}">`,
    ...(img ? [`<meta property="og:image" content="${img}">`, `<meta name="twitter:image" content="${img}">`] : []),
    `<meta name="twitter:card" content="${img ? "summary_large_image" : "summary"}">`,
    `<meta name="twitter:title" content="${t}">`,
    `<meta name="twitter:description" content="${d}">`,
    "</head><body>",
    `<h1>${t}</h1>`,
    `<p>${d}</p>`,
    `<p><a href="${u}">Abrir a página</a></p>`,
    "</body></html>"
  ].join("\n");
};
