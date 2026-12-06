import { readFileSync, existsSync } from "fs";
import { dirname, resolve } from "path";
import { fileURLToPath } from "url";
import { afterEach, describe, expect, it } from "vitest";

// The first loading ring (index.html) follows the theme and the company color saved by the last visit. The Content-Security-Policy of the site
// (vercel.json, the same in vite preview) has script-src 'self' only: a script written inside index.html is blocked and never runs. So the ring
// code lives in a file of the site itself (public/boot.js).
const root = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const html = readFileSync(resolve(root, "index.html"), "utf8");
const bootFile = resolve(root, "public/boot.js");
const csp = JSON.parse(readFileSync(resolve(root, "vercel.json"), "utf8")).headers
  .flatMap((h) => h.headers).find((h) => h.key === "Content-Security-Policy").value;

const runBoot = (store) => {
  document.body.innerHTML = '<div id="root"><div class="boot"></div></div>';
  localStorage.clear();
  Object.entries(store).forEach(([k, v]) => localStorage.setItem(k, v));
  window.matchMedia = (q) => ({ matches: false, media: q });
  // eslint-disable-next-line no-new-func
  new Function(readFileSync(bootFile, "utf8"))();
  return document.querySelector(".boot");
};

afterEach(() => { document.body.innerHTML = ""; localStorage.clear(); });

describe("anel do carregamento (index.html)", () => {
  it("nenhum script escrito dentro do index.html, que a CSP bloquearia", () => {
    expect(csp).toMatch(/script-src 'self'/);
    expect(csp).not.toMatch(/script-src[^;]*unsafe-inline/);
    const inline = [...html.matchAll(/<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/g)].filter((m) => m[1].trim());
    expect(inline).toEqual([]);
  });

  it("o anel vem de um arquivo do próprio site, antes do app", () => {
    expect(existsSync(bootFile)).toBe(true);
    const boot = html.indexOf('<script src="/boot.js"></script>');
    expect(boot).toBeGreaterThan(html.indexOf('class="boot"'));
    expect(boot).toBeLessThan(html.indexOf('src="/src/index.js"'));
  });

  it("segue o tema escuro salvo", () => {
    expect(runBoot({ theme: "dark" }).className).toContain("is-dark");
    expect(runBoot({ theme: "light" }).className).not.toContain("is-dark");
  });

  it("no tema claro usa a cor da empresa salva, e ignora uma cor que não é cor", () => {
    expect(runBoot({ theme: "light", company: JSON.stringify({ color: "#c2185b" }) }).style.color).toBe("rgb(194, 24, 91)");
    expect(runBoot({ theme: "light", company: JSON.stringify({ color: "red;background:url(x)" }) }).style.color).toBe("");
    expect(runBoot({ theme: "light", company: "não é json" }).style.color).toBe("");
  });

  it("sem o anel na página não dá erro", () => {
    document.body.innerHTML = "";
    expect(() => new Function(readFileSync(bootFile, "utf8"))()).not.toThrow();
  });
});
