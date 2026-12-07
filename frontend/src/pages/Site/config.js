// What identifies who is behind the site. The public pages (privacy, terms, data deletion) and the contact buttons read it. A VITE_SITE_* variable of
// the deploy (Vercel → Settings → Environment Variables) wins; then, in a new installation, the company of Configurações → Empresa e marca (setCompany,
// called by the site pages); the values written below are the ones the owner gave (MEI certificate and contact), kept only for the installation that
// existed before (company "legacy").
const env = (name, fallback = "") => String(import.meta.env[name] || (typeof window !== "undefined" && window.ENV && window.ENV[name]) || fallback).trim();

const LEGACY = {
  company: "65.694.680 João Vitor Cardoso Cabral", // razão social (certificado MEI)
  cnpj: "65.694.680/0001-36",
  email: "atendimento@ingressa.site",
  whatsapp: "5569981003497",
};

const build = (company) => {
  const own = company && !company.legacy ? {
    company: company.legalName || company.name || "",
    cnpj: company.cnpj || "",
    email: company.supportEmail || "",
    whatsapp: company.supportPhone ? (company.supportPhone.length <= 11 ? `55${company.supportPhone}` : company.supportPhone) : "",
  } : company && company.legacy ? LEGACY : { company: "", cnpj: "", email: "", whatsapp: "" };
  return {
    name: "Plataforma Ingressa",
    company: env("VITE_SITE_COMPANY", own.company),
    cnpj: env("VITE_SITE_CNPJ", own.cnpj),
    email: env("VITE_SITE_EMAIL", own.email),
    whatsapp: env("VITE_SITE_WHATSAPP", own.whatsapp).replace(/\D/g, ""), // only digits, with country code
    address: env("VITE_SITE_ADDRESS"),
    updatedAt: "29 de outubro de 2026",
  };
};

// read by the site pages; setCompany() keeps it in step with the company of the installation (the site pages call it on every render)
export const SITE = build(null);
export let hasContact = false;
export const setCompany = (company) => {
  Object.assign(SITE, build(company));
  hasContact = !!(SITE.whatsapp || SITE.email);
};

export const contactHref = (subject = "Quero conhecer a Plataforma Ingressa") => {
  if (SITE.whatsapp) return `https://wa.me/${SITE.whatsapp}?text=${encodeURIComponent(subject)}`;
  if (SITE.email) return `mailto:${SITE.email}?subject=${encodeURIComponent(subject)}`;
  return "/login";
};

// The public site and the system live on different addresses: ingressa.site (and www) show the site, app.ingressa.site is the system.
// On the public address the links to the system (login) point to the system's address; anywhere else they stay on the same address.
export const PUBLIC_HOSTS = ["ingressa.site", "www.ingressa.site"];
export const APP_ORIGIN = "https://app.ingressa.site";
export const isPublicHost = (host = typeof window !== "undefined" ? window.location.hostname : "") => PUBLIC_HOSTS.includes(host);
export const appHref = (path, host) => (isPublicHost(host) ? `${APP_ORIGIN}${path}` : path);

// the address with "www." is the one of the public site: its "/" shows the site, not the login (the system is on the other address)
export const isSiteHost = (hostname) => /^www\.[a-z0-9-]+(\.[a-z0-9-]+)+$/i.test(String(hostname || ""));
