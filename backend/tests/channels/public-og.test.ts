import fs from "fs";
import path from "path";
import express from "express";
import request from "supertest";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

// the logos live in a throw-away folder
const uploadDir = vi.hoisted(() => {
  const d = `${String(process.env.TMPDIR || "/tmp").replace(/\/$/, "")}/og-logos-${process.pid}-${Date.now()}`;
  process.env.UPLOAD_DIR = d;
  return d;
});

const { pages, courses, insts, company } = vi.hoisted(() => ({
  pages: {} as Record<string, any>,
  courses: {} as Record<number, any>,
  insts: {} as Record<number, any>,
  company: { logo: null as null | { file: string; type: string } }
}));

vi.mock("../../src/services/MarketingServices/PoloPages", () => ({
  pagePreview: vi.fn(async (slug: string, part: string) => {
    const p = pages[slug];
    return p && p.parts.includes(part) ? p.view : null;
  })
}));
vi.mock("../../src/models/Course", () => ({ default: { findByPk: vi.fn(async (id: number) => courses[id] || null) } }));
vi.mock("../../src/helpers/Institution", () => ({
  // like the real one: an unknown id gives the default university
  institutionById: vi.fn(async (id: number | null) => (id && insts[id]) || insts[1])
}));
vi.mock("../../src/helpers/Company", () => ({
  brandName: () => "Plataforma Ingressa",
  companyLogoFile: vi.fn(async () => company.logo)
}));

import { escapeHtml, previewOf, renderPreview, shortLine } from "../../src/services/MarketingServices/PublicPagePreview";
import routes from "../../src/routes/publicOgRoutes";

const app = express();
app.use("/public/og", routes);

const uni = (id: number, extra: any = {}) => ({ id, name: `Universidade ${id}`, shortName: null, logoFile: null, active: true, isDefault: id === 1, ...extra });
const view = (extra: any = {}) => ({
  title: "Graduação no Polo Centro", intro: "", polo: { name: "Polo Centro", city: "Porto Velho", state: "RO" }, coverPath: null, institution: uni(1), ...extra
});
const metaOf = (html: string, prop: string): string | null => {
  const m = html.match(new RegExp(`<meta (?:property|name)="${prop}" content="([^"]*)">`));
  return m ? m[1] : null;
};

beforeEach(() => {
  Object.keys(pages).forEach(k => delete pages[k]);
  Object.keys(courses).forEach(k => delete courses[Number(k)]);
  Object.keys(insts).forEach(k => delete insts[Number(k)]);
  insts[1] = uni(1);
  company.logo = null;
  process.env.FRONTEND_URL = "https://app.exemplo.test/,https://outro.exemplo.test";
  process.env.PUBLIC_URL = "https://api.exemplo.test";
});

afterAll(() => {
  delete process.env.FRONTEND_URL;
  delete process.env.PUBLIC_URL;
  fs.rmSync(uploadDir, { recursive: true, force: true });
});

describe("prévia de link das páginas públicas", () => {
  it("página de captura: título, descrição, capa absoluta, endereço público e canonical", async () => {
    pages["polo-centro"] = { parts: ["capture", "links"], view: view({ intro: "Estude perto de casa.", coverPath: "/public/polo-pages/polo-centro/capa?v=abc123" }) };
    const res = await request(app).get("/public/og/p/polo-centro");
    expect(res.status).toBe(200);
    expect(res.headers["content-type"]).toMatch(/text\/html/);
    expect(res.headers["content-security-policy"]).toContain("default-src 'none'");
    expect(res.text).toContain("<title>Graduação no Polo Centro</title>");
    expect(metaOf(res.text, "og:title")).toBe("Graduação no Polo Centro");
    expect(metaOf(res.text, "description")).toBe("Estude perto de casa.");
    expect(metaOf(res.text, "og:description")).toBe("Estude perto de casa.");
    expect(metaOf(res.text, "og:image")).toBe("https://api.exemplo.test/public/polo-pages/polo-centro/capa?v=abc123");
    expect(metaOf(res.text, "og:url")).toBe("https://app.exemplo.test/p/polo-centro");
    expect(metaOf(res.text, "twitter:card")).toBe("summary_large_image");
    expect(res.text).toContain('<link rel="canonical" href="https://app.exemplo.test/p/polo-centro">');
    expect(res.text).toContain('<a href="https://app.exemplo.test/p/polo-centro">');
    expect(res.text).not.toMatch(/<script/i);
  });

  it("sem introdução, a descrição fala do polo e da cidade; a página de links tem a sua", async () => {
    pages["polo-centro"] = { parts: ["capture", "links"], view: view() };
    const p = await previewOf("p", "polo-centro");
    expect(p!.description).toContain("Polo Centro em Porto Velho/RO");
    const l = await previewOf("l", "polo-centro");
    expect(l!.description).toContain("Os links do Polo Centro");
    expect(l!.url).toBe("https://app.exemplo.test/l/polo-centro");
  });

  it("sem capa: logo da universidade (PNG); sem ela, a logo da empresa; SVG nunca", async () => {
    fs.mkdirSync(uploadDir, { recursive: true });
    fs.writeFileSync(path.join(uploadDir, "inst-2.png"), Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0]));
    fs.writeFileSync(path.join(uploadDir, "inst-3.svg"), "<svg/>");
    insts[2] = uni(2, { shortName: "Uni2", logoFile: "inst-2.png" });
    insts[3] = uni(3, { logoFile: "inst-3.svg" });
    pages.a = { parts: ["capture"], view: view({ institution: insts[2] }) };
    pages.b = { parts: ["capture"], view: view({ institution: insts[3] }) };
    expect((await previewOf("p", "a"))!.image).toBe("https://api.exemplo.test/public/og/universidade/2/logo");
    expect((await previewOf("p", "a"))!.siteName).toBe("Uni2");
    expect((await previewOf("p", "b"))!.image).toBeNull();
    company.logo = { file: "/x/logo.png", type: "image/png" };
    expect((await previewOf("p", "b"))!.image).toBe("https://api.exemplo.test/company/logo");
    company.logo = { file: "/x/logo.svg", type: "image/svg+xml" };
    expect((await previewOf("p", "b"))!.image).toBeNull();
    const html = renderPreview(await previewOf("p", "b"));
    expect(metaOf(html, "og:image")).toBeNull();
    expect(metaOf(html, "twitter:card")).toBe("summary");
    // the logo itself: only of that university, only raster
    const ok = await request(app).get("/public/og/universidade/2/logo");
    expect(ok.status).toBe(200);
    expect(ok.headers["content-type"]).toBe("image/png");
    expect((await request(app).get("/public/og/universidade/3/logo")).status).toBe(404);
    expect((await request(app).get("/public/og/universidade/99/logo")).status).toBe(404);
    expect((await request(app).get("/public/og/universidade/abc/logo")).status).toBe(404);
  });

  it("página do curso: nome, formato, universidade e o endereço /curso", async () => {
    insts[2] = uni(2, { shortName: "Uni2" });
    courses[11] = { id: 11, name: "Pedagogia", modality: "EAD", active: true, institutionId: 2 };
    courses[12] = { id: 12, name: "Antigo", modality: null, active: false, institutionId: null };
    const res = await request(app).get("/public/og/curso/11-pedagogia");
    expect(res.status).toBe(200);
    expect(metaOf(res.text, "og:title")).toBe("Pedagogia (EAD)");
    expect(metaOf(res.text, "og:description")).toContain("da Uni2");
    expect(metaOf(res.text, "og:url")).toBe("https://app.exemplo.test/curso/11-pedagogia");
    expect((await request(app).get("/public/og/curso/12-antigo")).status).toBe(404);
    expect((await request(app).get("/public/og/curso/pedagogia")).status).toBe(404);
  });

  it("desconhecida, desligada ou tipo estranho: 404 com marcas neutras, sem nada da página", async () => {
    pages["so-links"] = { parts: ["links"], view: view({ title: "Segredo do polo" }) };
    for (const url of ["/public/og/p/nao-existe", "/public/og/p/so-links", "/public/og/x/so-links", "/public/og/proposta/so-links"]) {
      const res = await request(app).get(url);
      expect(res.status).toBe(404);
      expect(res.headers["content-type"]).toMatch(/text\/html/);
      expect(metaOf(res.text, "og:title")).toBe("Página indisponível");
      expect(metaOf(res.text, "og:url")).toBeNull();
      expect(metaOf(res.text, "og:image")).toBeNull();
      expect(res.text).not.toContain("Segredo");
    }
  });

  it("escapa tudo o que vem do banco", async () => {
    pages.x = { parts: ["capture"], view: view({ title: 'Polo "Centro" <script>alert(1)</script>', intro: "a & b 'c' <img src=x onerror=alert(1)>" }) };
    const res = await request(app).get("/public/og/p/x");
    expect(res.text).not.toContain("<script>");
    expect(res.text).not.toContain("<img");
    expect(res.text).toContain("Polo &quot;Centro&quot; &lt;script&gt;alert(1)&lt;/script&gt;");
    expect(res.text).toContain("a &amp; b &#39;c&#39; &lt;img src=x onerror=alert(1)&gt;");
    expect(escapeHtml(`<"'&>`)).toBe("&lt;&quot;&#39;&amp;&gt;");
  });

  it("encurta descrição longa numa linha", () => {
    const long = `${"palavra ".repeat(60)}\n\nfim`;
    const out = shortLine(long);
    expect(out.length).toBeLessThanOrEqual(200);
    expect(out.endsWith("...")).toBe(true);
    expect(out).not.toContain("\n");
  });
});
