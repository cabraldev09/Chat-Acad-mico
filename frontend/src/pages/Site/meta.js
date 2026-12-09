// What the link of /site shows when it is shared (WhatsApp, Instagram, Facebook) and in the search results. Those readers do not run the
// page, so the build writes these tags into site.html (vite.config.js), served only at /site (vercel.json). The other links of the system
// (login, the enrolment form a lead receives) keep index.html, with no advertising of the product in their preview.

export const SITE_META = {
  title: "Plataforma Ingressa: seu polo atende e matricula pelo WhatsApp",
  description: "Para polos de EAD e semipresencial: a assistente virtual responde a qualquer hora e passa ao consultor com o resumo, que envia a grade, a proposta de bolsa e a taxa de matrícula com Pix na conversa. Planos a partir de R$ 497 por mês.",
  image: "/site-og.jpg",
  imageAlt: "Plataforma Ingressa: seu polo atende e matricula pelo WhatsApp, a qualquer hora",
};

// the pages of each subject (/site/captacao...) and of the plans: their own title and description in the link preview (vite.config.js
// writes one site-<slug>.html for each, vercel.json serves it)
export const TOPIC_META = {
  captacao: { title: "Captação e comercial | Plataforma Ingressa", description: "A assistente virtual atende a qualquer hora, o consultor recebe o lead com o resumo da conversa e envia a grade e a proposta de bolsa sem sair do atendimento." },
  whatsapp: { title: "Números de WhatsApp | Plataforma Ingressa", description: "O número oficial da Meta e o WhatsApp por QR Code na mesma caixa de entrada, com a conversa seguindo de um número para o outro com o histórico." },
  cobranca: { title: "Cobrança | Plataforma Ingressa", description: "Os boletos das mensalidades emitidos no SIAA, conferidos e enviados ao aluno pelo WhatsApp, e a taxa de matrícula com Pix gerada dentro da conversa." },
  alunos: { title: "Alunos e tutoria | Plataforma Ingressa", description: "Ambientação em etapas, aviso ao tutor de quem está se afastando, rematrícula e lembretes de atividade e prova pelo número da tutoria." },
  gestao: { title: "Gestão do polo | Plataforma Ingressa", description: "Meta e ritmo de cada polo, fila e desempenho de cada consultor e a leitura das conversas pela IA, num painel só." },
  redes: { title: "Redes sociais | Plataforma Ingressa", description: "Postagens agendadas no Instagram, na Página do Facebook e no TikTok, com legenda por rede, primeiro comentário e comentário que vira conversa." },
  planos: { title: "Planos e valores | Plataforma Ingressa", description: "Os planos da Plataforma Ingressa para polos de EAD e semipresencial: usuários, polos, números de WhatsApp e IA de cada um, lado a lado." },
};

// what the search engines read about the product (schema.org SoftwareApplication): name, kind, the lowest monthly price of the plans
// (pricing.js, docs/PLANOS.md) and the page. No rating, review or client is ever written here.
export const jsonLd = (base, meta = SITE_META, path = "/site") => {
  const root = String(base || "").replace(/\/+$/, "");
  const data = {
    "@context": "https://schema.org",
    "@type": "SoftwareApplication",
    name: "Plataforma Ingressa",
    applicationCategory: "BusinessApplication",
    operatingSystem: "Web",
    inLanguage: "pt-BR",
    description: meta.description,
    offers: { "@type": "Offer", price: "497.00", priceCurrency: "BRL", description: "Plano Captação, por mês. Implantação à parte." },
  };
  if (root) data.url = `${root}${path}`;
  // "<" never closes the script tag
  return JSON.stringify(data).replace(/</g, "\\u003c");
};

const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

// index.html with the title and the tags of /site (or of `path`, a page of the site); `base` is the address of the site (https://...), or "" when the build does not know it
export const siteHtml = (html, base, meta = SITE_META, path = "/site") => {
  const root = String(base || "").replace(/\/+$/, "");
  const image = `${root}${meta.image || SITE_META.image}`;
  const title = esc(meta.title);
  const description = esc(meta.description);
  const tags = [
    `<meta name="description" content="${description}" />`,
    root ? `<link rel="canonical" href="${root}${path}" />` : "",
    `<meta property="og:type" content="website" />`,
    `<meta property="og:locale" content="pt_BR" />`,
    `<meta property="og:site_name" content="Plataforma Ingressa" />`,
    `<meta property="og:title" content="${title}" />`,
    `<meta property="og:description" content="${description}" />`,
    root ? `<meta property="og:url" content="${root}${path}" />` : "",
    `<meta property="og:image" content="${esc(image)}" />`,
    `<meta property="og:image:width" content="1200" />`,
    `<meta property="og:image:height" content="630" />`,
    `<meta property="og:image:alt" content="${esc(meta.imageAlt || SITE_META.imageAlt)}" />`,
    `<meta name="twitter:card" content="summary_large_image" />`,
    `<script type="application/ld+json">${jsonLd(base, meta, path)}</script>`,
  ].filter(Boolean).join("\n    ");
  return html.replace(/<title>[\s\S]*?<\/title>/, `<title>${title}</title>\n    ${tags}`);
};
