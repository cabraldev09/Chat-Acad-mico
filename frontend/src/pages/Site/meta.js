// What the link of /site shows when it is shared (WhatsApp, Instagram, Facebook) and in the search results. Those readers do not run the
// page, so the build writes these tags into site.html (vite.config.js), served only at /site (vercel.json). The other links of the system
// (login, the enrolment form a lead receives) keep index.html, with no advertising of the product in their preview.

export const SITE_META = {
  title: "Plataforma Ingressa — atendimento e matrículas para polos de EAD e semipresencial",
  description: "A plataforma do mantenedor de polo: WhatsApp, Instagram, Messenger e Telegram numa caixa de entrada, funil de matrículas, metas do polo e uma assistente virtual que atende 24 horas e passa para o consultor certo.",
  image: "/site-og.jpg",
  imageAlt: "Plataforma Ingressa: atendimento, proposta de bolsa e matrícula pelo WhatsApp",
};

const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

// index.html with the title and the tags of /site; `base` is the address of the site (https://...), or "" when the build does not know it
export const siteHtml = (html, base, meta = SITE_META) => {
  const root = String(base || "").replace(/\/+$/, "");
  const image = `${root}${meta.image || SITE_META.image}`;
  const title = esc(meta.title);
  const description = esc(meta.description);
  const tags = [
    `<meta name="description" content="${description}" />`,
    root ? `<link rel="canonical" href="${root}/site" />` : "",
    `<meta property="og:type" content="website" />`,
    `<meta property="og:locale" content="pt_BR" />`,
    `<meta property="og:site_name" content="Plataforma Ingressa" />`,
    `<meta property="og:title" content="${title}" />`,
    `<meta property="og:description" content="${description}" />`,
    root ? `<meta property="og:url" content="${root}/site" />` : "",
    `<meta property="og:image" content="${esc(image)}" />`,
    `<meta property="og:image:width" content="1200" />`,
    `<meta property="og:image:height" content="630" />`,
    `<meta property="og:image:alt" content="${esc(meta.imageAlt || SITE_META.imageAlt)}" />`,
    `<meta name="twitter:card" content="summary_large_image" />`,
  ].filter(Boolean).join("\n    ");
  return html.replace(/<title>[\s\S]*?<\/title>/, `<title>${title}</title>\n    ${tags}`);
};
