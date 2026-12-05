import fs from "fs";
import path from "path";
import { randomBytes } from "crypto";

import AppError from "../errors/AppError";
import { getSetting, setSetting } from "./AppSettings";
import { getAppTz, isValidTz, setAppTz } from "./AppTime";
import { PUBLIC_DIR } from "../config/paths";

// The company that runs this installation (the network of polos that bought the system): its name, legal data, brand, time zone and
// support contacts. Each client has an installation of its own (same code, its own database), so these are plain settings: nothing here
// mixes two companies. A new installation starts EMPTY (no brand of any other client) and is filled by the administrator (Configurações →
// Empresa, or the setup assistant); the installation that existed before keeps its values (migration 20270212000001-company-profile).
export const COMPANY_KEYS = {
  name: "company_name",
  legalName: "company_legal_name",
  cnpj: "company_cnpj",
  logo: "company_logo",
  color: "company_color",
  colorAccent: "company_color_accent",
  footer: "company_footer",
  supportEmail: "support_email",
  supportPhone: "support_phone",
  // the social networks of the company, shown in the footer of the public site (Configurações → Empresa e marca)
  socialInstagram: "social_instagram",
  socialFacebook: "social_facebook",
  socialLinkedin: "social_linkedin",
  // the article of the name in the texts: "a" (da Rede X), "o" (do Grupo X) or "" (de Rede X)
  article: "company_article"
} as const;
export type CompanyField = keyof typeof COMPANY_KEYS;

// the shipped logo of the installation that existed before this setting (a marker: never a path given by a person)
export const BUILTIN_LOGO = "builtin";
const BUILTIN_LOGO_FILE = path.join(__dirname, "..", "..", "assets", "brand", "logo-cruzeiro-color.svg");

export interface Company {
  name: string;
  legalName: string;
  cnpj: string;
  logo: string;
  color: string;
  colorAccent: string;
  footer: string;
  supportEmail: string;
  supportPhone: string;
  socialInstagram: string;
  socialFacebook: string;
  socialLinkedin: string;
  article: string;
  timezone: string;
}

export const readCompany = async (): Promise<Company> => {
  const out: any = {};
  for (const [field, key] of Object.entries(COMPANY_KEYS)) {
    // eslint-disable-next-line no-await-in-loop
    out[field] = String((await getSetting(key, "")) || "").trim();
  }
  out.timezone = getAppTz();
  return out as Company;
};

// The company kept in memory for the texts written without waiting (e-mails, pages, messages): loaded when the server starts and after
// every change made through the system (saveCompany, the logo).
const EMPTY: Company = { name: "", legalName: "", cnpj: "", logo: "", color: "", colorAccent: "", footer: "", supportEmail: "", supportPhone: "", socialInstagram: "", socialFacebook: "", socialLinkedin: "", article: "", timezone: "" };
// COMPANY_PROFILE=atual (the test suites, without a database to read): the company starts as the installation that existed before
const CURRENT_PROFILE: Company = { ...EMPTY, name: "Cruzeiro do Sul Virtual", footer: "Educação a distância", logo: BUILTIN_LOGO, article: "o" };
let snapshot: Company = process.env.COMPANY_PROFILE === "atual" ? CURRENT_PROFILE : EMPTY;
let mecOn = process.env.COMPANY_PROFILE === "atual";
export const loadCompany = async (): Promise<Company> => {
  try {
    snapshot = await readCompany();
    mecOn = (await getSetting("mec_rules_enabled", "false")) === "true";
    currentOperation = (await getSetting("company_profile", "")) === "atual";
  } catch (e) { /* the settings table may not exist yet */ }
  return snapshot;
};
// the rules of the MEC and the other educational content of the current operation (its polos, fees, calendar): only where the setting
// mec_rules_enabled is "true" (written for the installation that existed before; a new installation starts without them)
export const mecRulesOn = (): boolean => mecOn;
// the installation that existed before this setting (company_profile "atual", migration 20270212000002): only it gets the data of the
// spreadsheets of the current operation (polos, goals, cities) and keeps its public pages as they were
let currentOperation = process.env.COMPANY_PROFILE === "atual";
export const companyIsCurrentOperation = (): boolean => currentOperation;
export const setMecRules = async (on: boolean): Promise<void> => {
  await setSetting("mec_rules_enabled", on ? "true" : "false");
  mecOn = on;
};
export const companyNow = (): Company => snapshot;
// for the unit tests, which run without a database: the company they check
export const useCompanyForTests = (c: Partial<Company>, mec = false): void => {
  snapshot = { ...EMPTY, ...c };
  mecOn = mec;
};
// the name to show where the brand of the company goes; an installation not configured yet shows the name of the product
export const PRODUCT_NAME = "Plataforma Ingressa";
export const brandName = (): string => snapshot.name || PRODUCT_NAME;
// the name with its preposition: ofBrand() "da Rede X" / "do Grupo X" / "de Rede X"; inBrand() "na Rede X" / "no Grupo X" / "em Rede X"
export const ofBrand = (): string => `${snapshot.article === "a" ? "da" : snapshot.article === "o" ? "do" : "de"} ${brandName()}`;
export const inBrand = (): string => `${snapshot.article === "a" ? "na" : snapshot.article === "o" ? "no" : "em"} ${brandName()}`;
// "Cruzeiro do Sul Virtual · Educação a distância": the name and the line of the footer, when there is one
export const brandFooter = (): string => [brandName(), snapshot.footer].filter(Boolean).join(" · ");

// configured = the administrator already said who the company is (the setup assistant shows while it is not)
export const companyConfigured = (c: Pick<Company, "name">): boolean => !!c.name;

// what any page may read, with no login (the login page, the public pages): the brand and the contacts, never anything else
export const publicCompany = (c: Company) => ({
  configured: companyConfigured(c),
  name: c.name,
  legalName: c.legalName,
  cnpj: c.cnpj,
  footer: c.footer,
  color: c.color,
  colorAccent: c.colorAccent,
  supportEmail: c.supportEmail,
  supportPhone: c.supportPhone,
  socialInstagram: c.socialInstagram,
  socialFacebook: c.socialFacebook,
  socialLinkedin: c.socialLinkedin,
  article: c.article,
  timezone: c.timezone,
  // "builtin": the screens show the logo they ship; "custom": GET /company/logo; "": no logo (the name is shown)
  logo: c.logo === BUILTIN_LOGO ? "builtin" : c.logo ? "custom" : ""
});

// ------------------------------------------------------------------ validation of what the administrator types
const digits = (v: string) => v.replace(/\D/g, "");
export const validCnpj = (value: string): boolean => {
  const d = digits(value);
  if (d.length !== 14 || /^(\d)\1{13}$/.test(d)) return false;
  const calc = (len: number) => {
    const weights = len === 12 ? [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2] : [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2];
    const sum = weights.reduce((acc, w, i) => acc + Number(d[i]) * w, 0);
    const r = sum % 11;
    return r < 2 ? 0 : 11 - r;
  };
  return calc(12) === Number(d[12]) && calc(13) === Number(d[13]);
};
const formatCnpj = (value: string): string => digits(value).replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/, "$1.$2.$3/$4-$5");
const COLOR = /^#[0-9a-fA-F]{6}$/;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const clean = (v: unknown, max: number): string => String(v ?? "").replace(/\s+/g, " ").trim().slice(0, max);

export const validSocialUrl = (value: string, hosts: readonly string[]): boolean => {
  try {
    const u = new URL(value);
    if (u.protocol !== "https:" || u.username || u.password) return false;
    const host = u.hostname.toLowerCase();
    return hosts.some((h) => host === h || host.endsWith(`.${h}`));
  } catch (e) {
    return false;
  }
};

export interface CompanyInput extends Partial<Company> {}

// checks every field that came; a field that did not come is left as it is. Errors are codes the screen translates (pt.js).
export const cleanCompanyInput = (body: any): Record<string, string> => {
  const b = body || {};
  const out: Record<string, string> = {};
  const has = (k: string) => Object.prototype.hasOwnProperty.call(b, k);
  if (has("name")) {
    const v = clean(b.name, 80);
    if (v.length < 2) throw new AppError("ERR_COMPANY_NAME", 400);
    out[COMPANY_KEYS.name] = v;
  }
  if (has("legalName")) out[COMPANY_KEYS.legalName] = clean(b.legalName, 120);
  if (has("cnpj")) {
    const v = clean(b.cnpj, 20);
    if (v && !validCnpj(v)) throw new AppError("ERR_COMPANY_CNPJ", 400);
    out[COMPANY_KEYS.cnpj] = v ? formatCnpj(v) : "";
  }
  for (const [field, key] of [["color", COMPANY_KEYS.color], ["colorAccent", COMPANY_KEYS.colorAccent]] as const) {
    if (!has(field)) continue;
    const v = clean(b[field], 7);
    if (v && !COLOR.test(v)) throw new AppError("ERR_COMPANY_COLOR", 400);
    out[key] = v.toLowerCase();
  }
  if (has("footer")) out[COMPANY_KEYS.footer] = clean(b.footer, 120);
  if (has("supportEmail")) {
    const v = clean(b.supportEmail, 120).toLowerCase();
    if (v && !EMAIL.test(v)) throw new AppError("ERR_COMPANY_EMAIL", 400);
    out[COMPANY_KEYS.supportEmail] = v;
  }
  if (has("supportPhone")) {
    const v = digits(clean(b.supportPhone, 24));
    if (v && (v.length < 10 || v.length > 13)) throw new AppError("ERR_COMPANY_PHONE", 400);
    out[COMPANY_KEYS.supportPhone] = v;
  }
  // the address of a social network: https only, and on the domain of that network (the link goes to the public site, so no other address)
  for (const [field, key, hosts] of [
    ["socialInstagram", COMPANY_KEYS.socialInstagram, ["instagram.com"]],
    ["socialFacebook", COMPANY_KEYS.socialFacebook, ["facebook.com", "fb.com", "fb.me"]],
    ["socialLinkedin", COMPANY_KEYS.socialLinkedin, ["linkedin.com", "lnkd.in"]]
  ] as const) {
    if (!has(field)) continue;
    const v = clean(b[field], 200);
    if (v && !validSocialUrl(v, hosts)) throw new AppError("ERR_COMPANY_SOCIAL", 400);
    out[key] = v;
  }
  if (has("article")) {
    const v = clean(b.article, 1).toLowerCase();
    if (!["", "a", "o"].includes(v)) throw new AppError("ERR_COMPANY_ARTICLE", 400);
    out[COMPANY_KEYS.article] = v;
  }
  if (has("timezone")) {
    const v = clean(b.timezone, 64);
    if (!v || !isValidTz(v)) throw new AppError("ERR_INVALID_TIMEZONE", 400);
    out.appTimezone = v;
  }
  return out;
};

export const saveCompany = async (body: any): Promise<Company> => {
  const values = cleanCompanyInput(body);
  if (body && typeof body.mecRules === "boolean") await setMecRules(body.mecRules);
  for (const [key, value] of Object.entries(values)) {
    // eslint-disable-next-line no-await-in-loop
    await setSetting(key, value);
  }
  if (values.appTimezone) setAppTz(values.appTimezone);
  return loadCompany();
};

// ------------------------------------------------------------------ the logo
// Only raster images (PNG, JPEG, WebP), checked by their first bytes: an SVG may carry a script, and the logo is served to anyone.
export const MAX_LOGO_BYTES = 1024 * 1024;
const kindOf = (buf: Buffer): "png" | "jpg" | "webp" | null => {
  if (buf.length > 8 && buf.slice(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return "png";
  if (buf.length > 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return "jpg";
  if (buf.length > 12 && buf.slice(0, 4).toString("ascii") === "RIFF" && buf.slice(8, 12).toString("ascii") === "WEBP") return "webp";
  return null;
};
export const saveCompanyLogo = async (buf: Buffer | undefined): Promise<void> => {
  if (!buf || !buf.length) throw new AppError("ERR_COMPANY_LOGO", 400);
  if (buf.length > MAX_LOGO_BYTES) throw new AppError("ERR_COMPANY_LOGO_SIZE", 400);
  const kind = kindOf(buf);
  if (!kind) throw new AppError("ERR_COMPANY_LOGO", 400);
  const name = `company-logo-${randomBytes(8).toString("hex")}.${kind}`;
  fs.mkdirSync(PUBLIC_DIR, { recursive: true });
  fs.writeFileSync(path.join(PUBLIC_DIR, name), buf);
  const before = await getSetting(COMPANY_KEYS.logo, "");
  await setSetting(COMPANY_KEYS.logo, name);
  await loadCompany();
  // the previous uploaded logo is removed (never the shipped one)
  if (before && before !== BUILTIN_LOGO && before !== name) fs.promises.unlink(path.join(PUBLIC_DIR, path.basename(before))).catch(() => undefined);
};
export const removeCompanyLogo = async (): Promise<void> => {
  const before = await getSetting(COMPANY_KEYS.logo, "");
  await setSetting(COMPANY_KEYS.logo, "");
  await loadCompany();
  if (before && before !== BUILTIN_LOGO) fs.promises.unlink(path.join(PUBLIC_DIR, path.basename(before))).catch(() => undefined);
};

// the logo as bytes, for the e-mails and the pages that carry it inside (a PNG or JPEG: the mail apps do not all show SVG or WebP). The
// shipped logo of the installation that existed before has its own PNG (assets/mail/logo.png).
const MAIL_LOGO = path.join(__dirname, "..", "..", "assets", "mail", "logo.png");
export const companyLogoBytes = (): { bytes: Buffer; type: string; ext: string } | null => {
  const logo = snapshot.logo;
  try {
    if (logo === BUILTIN_LOGO) return { bytes: fs.readFileSync(MAIL_LOGO), type: "image/png", ext: "png" };
    if (!logo) return null;
    const ext = path.extname(logo).slice(1).toLowerCase();
    if (ext !== "png" && ext !== "jpg") return null;
    return { bytes: fs.readFileSync(path.join(PUBLIC_DIR, path.basename(logo))), type: ext === "jpg" ? "image/jpeg" : "image/png", ext };
  } catch (e) {
    return null;
  }
};

// the file to serve at GET /company/logo (null: no logo)
export const companyLogoFile = async (): Promise<{ file: string; type: string } | null> => {
  const logo = await getSetting(COMPANY_KEYS.logo, "");
  if (!logo) return null;
  if (logo === BUILTIN_LOGO) return fs.existsSync(BUILTIN_LOGO_FILE) ? { file: BUILTIN_LOGO_FILE, type: "image/svg+xml" } : null;
  const file = path.join(PUBLIC_DIR, path.basename(logo));
  if (!fs.existsSync(file)) return null;
  const ext = path.extname(file).slice(1).toLowerCase();
  return { file, type: ext === "jpg" ? "image/jpeg" : `image/${ext}` };
};
