import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

// The readers of link previews (WhatsApp, Facebook, Instagram, Telegram...) never run the app: on /p, /l and /curso the Vercel sends only
// them to the small page of the API with the title, the description and the image of that page (backend MarketingServices/PublicPagePreview).
// The vercel.json cannot read variables, so the address of the API is written in it, the same one of the Content-Security-Policy: when
// the API moves, both change together (this test fails if only one does).
const root = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const vercel = JSON.parse(readFileSync(resolve(root, "vercel.json"), "utf8"));

const agentOf = (rule) => (rule.has || []).find((h) => h.type === "header" && h.key === "user-agent");
const apiOrigin = () => {
  const csp = vercel.headers.find((h) => h.source === "/(.*)").headers.find((h) => h.key === "Content-Security-Policy").value;
  const connect = csp.split(";").map((s) => s.trim()).find((s) => s.startsWith("connect-src"));
  return connect.split(/\s+/).find((s) => s.startsWith("https://"));
};

describe("prévia de link das páginas públicas (vercel.json)", () => {
  const siteRule = vercel.redirects.find((r) => r.source === "/" && r.destination === "/site");

  for (const kind of ["p", "l", "curso"]) {
    it(`/${kind}/:slug: só os leitores de prévia vão para a API; o navegador fica no app`, () => {
      const i = vercel.rewrites.findIndex((r) => r.source === `/${kind}/:slug`);
      expect(i).toBeGreaterThanOrEqual(0);
      const rule = vercel.rewrites[i];
      // the same rule of /site, exactly
      expect(rule.has).toEqual([agentOf(siteRule)]);
      expect(rule.destination).toBe(`${apiOrigin()}/public/og/${kind}/:slug`);
      // never /p of the API (that one is the proposal)
      expect(new URL(rule.destination.replace(":slug", "x")).pathname).toBe(`/public/og/${kind}/x`);
      // before the fallback of the app
      expect(i).toBeLessThan(vercel.rewrites.length - 1);
      const bot = new RegExp(agentOf(rule).value);
      expect(bot.test("WhatsApp/2.23.20.0 A")).toBe(true);
      expect(bot.test("facebookexternalhit/1.1 (+http://www.facebook.com/externalhit_uatext.php)")).toBe(true);
      expect(bot.test("TelegramBot (like TwitterBot)")).toBe(true);
      expect(bot.test("Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 Safari/604.1")).toBe(false);
      expect(bot.test("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/120.0 Safari/537.36")).toBe(false);
    });
  }

  it("sem a regra do navegador, essas páginas continuam no app", () => {
    const plain = vercel.rewrites.filter((r) => ["/p/:slug", "/l/:slug", "/curso/:slug"].includes(r.source) && !agentOf(r));
    expect(plain).toEqual([]);
    expect(vercel.rewrites[vercel.rewrites.length - 1]).toEqual({ source: "/(.*)", destination: "/index.html" });
  });
});
