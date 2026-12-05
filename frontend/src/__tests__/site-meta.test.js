import { describe, expect, it } from "vitest";

import { SITE_META, siteHtml } from "../pages/Site/meta";

const INDEX = '<!DOCTYPE html><html lang="pt-BR"><head><meta charset="utf-8" /><title>Plataforma Ingressa</title></head><body><div id="root"></div></body></html>';

describe("prévia do link do /site (WhatsApp, Instagram, buscadores)", () => {
  it("a página do /site sai com título, descrição e imagem que as prévias leem sem rodar o site", () => {
    const html = siteHtml(INDEX, "https://exemplo.com.br/");
    expect(html).toContain(`<title>${SITE_META.title}</title>`);
    expect(html).toContain(`<meta name="description" content="${SITE_META.description}" />`);
    expect(html).toContain('<meta property="og:type" content="website" />');
    expect(html).toContain(`<meta property="og:title" content="${SITE_META.title}" />`);
    expect(html).toContain('<meta property="og:url" content="https://exemplo.com.br/site" />');
    expect(html).toContain('<meta property="og:image" content="https://exemplo.com.br/site-og.jpg" />');
    expect(html).toContain('<meta property="og:image:width" content="1200" />');
    expect(html).toContain('<meta name="twitter:card" content="summary_large_image" />');
    expect(html).toContain('<link rel="canonical" href="https://exemplo.com.br/site" />');
    // only one title, and the rest of the page as it was
    expect(html.match(/<title>/g)).toHaveLength(1);
    expect(html).toContain('<div id="root"></div>');
  });

  it("a prévia fala da Ingressa, não do nome antigo", () => {
    const html = siteHtml(INDEX, "https://ingressa.site");
    expect(SITE_META.title).toMatch(/Ingressa/);
    expect(html).toContain('<meta property="og:site_name" content="Plataforma Ingressa" />');
    expect(html).not.toMatch(/Chat Acadêmico —|og:site_name" content="Chat Acadêmico/);
  });

  it("sem o endereço do site, a imagem fica no caminho do próprio site (sem inventar domínio)", () => {
    const html = siteHtml(INDEX, "");
    expect(html).toContain('<meta property="og:image" content="/site-og.jpg" />');
    expect(html).not.toContain("og:url");
    expect(html).not.toContain("canonical");
  });

  it("aspas e sinais no texto não quebram a etiqueta", () => {
    const html = siteHtml(INDEX, "", { title: 'A "B" & <C>', description: "d" });
    expect(html).toContain("<title>A &quot;B&quot; &amp; &lt;C&gt;</title>");
  });
});
