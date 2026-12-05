import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { appHref, isPublicHost } from "../pages/Site/config";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const vercel = JSON.parse(readFileSync(resolve(root, "vercel.json"), "utf8"));
const host = (v) => [{ type: "host", value: v }];

describe("site público e sistema em endereços diferentes", () => {
  it("o endereço principal (e o www) é o do site; o resto é o do sistema", () => {
    expect(isPublicHost("ingressa.site")).toBe(true);
    expect(isPublicHost("www.ingressa.site")).toBe(true);
    expect(isPublicHost("app.ingressa.site")).toBe(false);
    expect(isPublicHost("localhost")).toBe(false);
  });

  it("do site, o login vai para o endereço do sistema; no sistema ele fica onde está", () => {
    expect(appHref("/login", "ingressa.site")).toBe("https://app.ingressa.site/login");
    expect(appHref("/login", "app.ingressa.site")).toBe("/login");
    expect(appHref("/login", "localhost")).toBe("/login");
  });

  it("a Vercel abre o site na raiz do endereço principal e leva login e /site para o lugar certo", () => {
    // with or without "www", the main address opens the site at the root, without changing the address
    expect(vercel.rewrites[0]).toEqual({ source: "/", has: host("ingressa.site"), destination: "/site.html" });
    expect(vercel.rewrites[1]).toEqual({ source: "/", has: host("www.ingressa.site"), destination: "/site.html" });
    // people stay on the root; only the readers of link previews (WhatsApp, Facebook, Instagram, Telegram...) go to /site, because on the
    // root the Vercel serves the file index.html before any rewrite, and those readers never run the page
    const toSite = vercel.redirects.filter((r) => r.source === "/" && r.destination === "/site");
    expect(toSite.map((r) => r.has.find((h) => h.type === "host").value).sort()).toEqual(["ingressa.site", "www.ingressa.site"]);
    for (const r of toSite) {
      const agent = r.has.find((h) => h.type === "header" && h.key === "user-agent");
      expect(agent).toBeTruthy();
      const bot = new RegExp(agent.value);
      expect(bot.test("WhatsApp/2.23.20.0 A")).toBe(true);
      expect(bot.test("facebookexternalhit/1.1 (+http://www.facebook.com/externalhit_uatext.php)")).toBe(true);
      expect(bot.test("TelegramBot (like TwitterBot)")).toBe(true);
      expect(bot.test("Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 Safari/604.1")).toBe(false);
      expect(r.permanent).toBe(false);
    }
    expect(vercel.redirects).toContainEqual({ source: "/login", has: host("www.ingressa.site"), destination: "https://app.ingressa.site/login", permanent: false });
    expect(vercel.redirects).toContainEqual({ source: "/login", has: host("ingressa.site"), destination: "https://app.ingressa.site/login", permanent: false });
    expect(vercel.redirects).toContainEqual({ source: "/site", has: host("app.ingressa.site"), destination: "https://ingressa.site/site", permanent: false });
    // everything else still falls back to the app
    expect(vercel.rewrites[vercel.rewrites.length - 1].destination).toBe("/index.html");
  });
});
