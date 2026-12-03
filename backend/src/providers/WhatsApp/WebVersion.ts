// WHICH VERSION OF WHATSAPP WEB THE QR CODE NUMBERS OPEN. whatsapp-web.js opens the page that web.whatsapp.com serves, and a WhatsApp update can
// break it (the numbers drop and do not come back). WWEBJS_WEB_VERSION pins one version: the library asks the address below for the saved page of that
// version and opens it in place of the live one. Without the variable nothing changes (the live page, as before).
//   WWEBJS_WEB_VERSION        the version, as in the list of the archive (for example 2.3000.1017054665)
//   WWEBJS_WEB_VERSION_URL    (optional) another address of the saved pages, https, with {version} where the version goes
//   WWEBJS_WEB_VERSION_DIR    (optional) a folder with the pages saved as <version>.html: used instead of an address (local cache of the library)
//   WWEBJS_WEB_VERSION_STRICT (optional) "true": a version that cannot be loaded stops the number from starting, instead of opening the live page
export const WEB_VERSION_REMOTE = "https://raw.githubusercontent.com/wppconnect-team/wa-version/main/html/{version}.html";

export interface WebVersionOptions {
  webVersion?: string;
  webVersionCache?: { type: "remote"; remotePath: string; strict: boolean } | { type: "local"; path: string; strict: boolean };
}

export const webVersionOptions = (env: Record<string, string | undefined> = process.env): WebVersionOptions => {
  const version = String(env.WWEBJS_WEB_VERSION || "").trim();
  // the version goes into an address and a file name: only digits, letters, dots and hyphens
  if (!version || !/^[0-9][0-9A-Za-z.-]{1,40}$/.test(version)) return {};
  const strict = String(env.WWEBJS_WEB_VERSION_STRICT || "").trim().toLowerCase() === "true";
  const dir = String(env.WWEBJS_WEB_VERSION_DIR || "").trim();
  if (dir) return { webVersion: version, webVersionCache: { type: "local", path: dir, strict } };
  const url = String(env.WWEBJS_WEB_VERSION_URL || "").trim();
  const remotePath = /^https:\/\/[^\s{}]+\{version\}[^\s{}]*$/.test(url) ? url : WEB_VERSION_REMOTE;
  return { webVersion: version, webVersionCache: { type: "remote", remotePath, strict } };
};
