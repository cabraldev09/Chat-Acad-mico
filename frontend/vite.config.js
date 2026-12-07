import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { fileURLToPath } from "node:url";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { TOPIC_META, siteHtml } from "./src/pages/Site/meta.js";
import iconMap from "./src/icons/map.js";
import dropThinWeight from "./src/icons/dropThinWeight.js";

// Every `lucide-react` import (named, or one icon file) is served by the Phosphor duotone shim (src/icons/phosphor-shim.js): one place changes all the icons.
const phosphorForLucide = () => {
  const SHIM = fileURLToPath(new URL("./src/icons/phosphor-shim.js", import.meta.url));
  return {
    name: "phosphor-for-lucide",
    enforce: "pre",
    resolveId(id) {
      if (id === "lucide-react") return SHIM;
      const m = id.match(/^lucide-react\/dist\/esm\/icons\/([a-z0-9-]+)$/);
      if (m) return `\0lucide-one:${m[1].split("-").map((w) => w[0].toUpperCase() + w.slice(1)).join("")}`;
      return null;
    },
    load(id) {
      if (id.startsWith("\0lucide-one:")) {
        const name = id.slice("\0lucide-one:".length);
        return `import { ${name} } from "${SHIM.replace(/\\/g, "/")}";\nexport default ${name};`;
      }
      return null;
    },
  };
};

// Each Phosphor icon carries its drawing in 6 weights; no screen draws "thin", so the build leaves it out (src/icons/dropThinWeight.js).
const phosphorWithoutThin = () => ({
  name: "phosphor-without-thin",
  transform(code, id) {
    if (!/@phosphor-icons[\\/]react[\\/]dist[\\/]defs[\\/][A-Za-z0-9]+\.mjs$/.test(id)) return null;
    return { code: dropThinWeight(code), map: null };
  },
});

// Serve every `@material-ui/icons/<Name>` import (and the barrel) from Lucide.
const lucideForMaterialIcons = () => {
  const BARREL = "\0md-icons-barrel";
  return {
    name: "lucide-for-material-icons",
    enforce: "pre",
    resolveId(id) {
      if (id === "@material-ui/icons") return BARREL;
      const m = id.match(/^@material-ui\/icons\/([A-Za-z0-9]+)$/);
      if (m && iconMap[m[1]]) return `\0md-icon:${m[1]}`;
      return null;
    },
    load(id) {
      if (id.startsWith("\0md-icon:")) {
        const name = id.slice("\0md-icon:".length);
        const target = iconMap[name];
        if (target.startsWith("@brand/")) {
          return `import { ${target.slice(7)} as I } from "/src/icons/brands.js";
import wrap from "/src/icons/wrap.js";
export default wrap(I);`;
        }
        return `import { ${target} as I } from "lucide-react";
import wrap from "/src/icons/wrap.js";
export default wrap(I);`;
      }
      if (id === BARREL) {
        return [
          `import * as L from "lucide-react";`,
          `import * as B from "/src/icons/brands.js";`,
          `import wrap from "/src/icons/wrap.js";`,
          ...Object.entries(iconMap).map(([k, v]) =>
            v.startsWith("@brand/")
              ? `export const ${k} = /*#__PURE__*/ wrap(B.${v.slice(7)});`
              : `export const ${k} = /*#__PURE__*/ wrap(L.${v});`
          ),
        ].join("\n");
      }
      return null;
    },
  };
};

// which version of the code this build is: the browser compares it with /version.json to know when it is out of date
const BUILD_ID = (process.env.VERCEL_GIT_COMMIT_SHA || "").slice(0, 8) || Date.now().toString(36);
const versionFile = () => ({
  name: "version-file",
  apply: "build",
  generateBundle() {
    this.emitFile({ type: "asset", fileName: "version.json", source: JSON.stringify({ id: BUILD_ID }) });
  },
});

// /site gets its own copy of index.html with the title, description and image that link previews read (src/pages/Site/meta.js); the
// address comes from SITE_URL, else from the production domain Vercel gives the build, else the image stays relative
const siteBase = () => process.env.SITE_URL || (process.env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : "");
const sitePage = () => ({
  name: "site-page",
  apply: "build",
  writeBundle(opts) {
    const dir = opts.dir || "build";
    const index = readFileSync(join(dir, "index.html"), "utf8");
    writeFileSync(join(dir, "site.html"), siteHtml(index, siteBase()));
    // one copy for each page of the site (/site/captacao, /site/planos...), with its own title and description (vercel.json serves it)
    Object.entries(TOPIC_META).forEach(([slug, meta]) => writeFileSync(join(dir, `site-${slug}.html`), siteHtml(index, siteBase(), meta, `/site/${slug}`)));
  },
});

const previewHeaders = () => {
  try {
    const vercel = JSON.parse(readFileSync(new URL("./vercel.json", import.meta.url), "utf8"));
    const all = (vercel.headers.find((h) => h.source === "/(.*)") || { headers: [] }).headers;
    const csp = all.find((h) => h.key === "Content-Security-Policy");
    if (!csp) return {};
    const api = new URL(process.env.VITE_BACKEND_URL || "http://localhost:8080/");
    const value = csp.value
      .replace(/https:\/\/187-53-126-152\.sslip\.io/g, api.origin)
      .replace(/wss:\/\/187-53-126-152\.sslip\.io/g, `${api.protocol === "https:" ? "wss" : "ws"}://${api.host}`);
    return { "Content-Security-Policy": value };
  } catch (e) {
    return {};
  }
};

export default defineConfig({
  plugins: [
    phosphorForLucide(),
    phosphorWithoutThin(),
    versionFile(),
    sitePage(),
    // the screens ported from the original analysis system use its Tailwind classes (see src/styles/orig.css)
    tailwindcss(),
    lucideForMaterialIcons(),
    react({
      jsxRuntime: "classic",
    }),
  ],
  server: {
    port: 3000,
    open: true,
  },
  // the preview serves the same Content-Security-Policy as production (vercel.json), with the API of the test in place of the server's: the
  // sweep of the screens (scripts/smoke-pages.js, the "telas" check) then fails on anything the policy would block on the site
  // `open: false`: without it the preview inherits server.open and every test that starts it opens a tab in the browser of the machine
  preview: { open: false, headers: previewHeaders() },
  build: {
    outDir: "build",
    sourcemap: false,  // the maps would publish the source of the whole screen (about 17 MB)
    rollupOptions: {
      output: {
        // keep this split as it is: separating react / jss / clsx from material-ui creates a circular chunk and the
        // production page stays blank ("Cannot access before initialization"). Pages are already split by route.
        manualChunks: {
          "material-ui": [
            "@material-ui/core",
            "lucide-react",
            "@material-ui/lab",
          ],
        },
      },
    },
  },
  envPrefix: "VITE_",
  esbuild: {
    // real component names in the error reports of the screens (instead of one-letter names)
    keepNames: true,
    loader: "jsx",
    include: /src\/.*\.[jt]sx?$/,
    exclude: [],
  },
  define: {
    global: "globalThis",
    __BUILD_ID__: JSON.stringify(BUILD_ID),
  },
  optimizeDeps: {
    esbuildOptions: {
      loader: {
        ".js": "jsx",
      },
    },
    include: [
      "@material-ui/core",
      "lucide-react",
      "@material-ui/lab",
    ],
    exclude: [],
  },
  resolve: {
    alias: {
      "jss-plugin-globalThis": "jss-plugin-global",
    },
  },
});
