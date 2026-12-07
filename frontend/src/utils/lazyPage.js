import { lazy } from "react";

// A new version was published while this tab was open: the page files it knows by name no longer exist and a lazy page
// would stay blank. The first failure reloads the tab (it then loads the new version); a second one within 20 seconds
// is passed on so the error screen can say so instead of looping.
const KEY = "chunk-reload-at";

export const reloadForNewVersion = () => {
  try {
    const last = Number(sessionStorage.getItem(KEY) || 0);
    if (Date.now() - last < 20000) return false;
    sessionStorage.setItem(KEY, String(Date.now()));
  } catch (e) { /* storage blocked: reload once anyway */ }
  window.location.reload();
  return true;
};

// A deploy takes a few seconds to reach every server: the file may fail once and exist a moment later. Three tries first, a reload only after that.
const withRetry = async (factory, tries = 3, wait = 900) => {
  let last;
  for (let i = 0; i < tries; i += 1) {
    try {
      // eslint-disable-next-line no-await-in-loop
      return await factory();
    } catch (err) {
      last = err;
      // eslint-disable-next-line no-await-in-loop
      if (i < tries - 1) await new Promise((r) => setTimeout(r, wait * (i + 1)));
    }
  }
  throw last;
};

// every page file, so the ones not opened yet can be fetched in the background (prefetchPages)
const pages = [];

export const lazyPage = (factory) => {
  pages.push(factory);
  return lazy(() =>
    withRetry(factory).catch((err) => {
      if (reloadForNewVersion()) return new Promise(() => undefined); // the page is being reloaded
      throw err;
    })
  );
};

// After the first screen, the other pages are downloaded one at a time while the browser is idle: moving to another screen then opens
// it at once, with no loading in between. A file that fails here is simply loaded again when the page is opened.
export const prefetchPages = () => {
  // a phone on a metered or slow connection (the browser says so) downloads each page only when it is opened
  try {
    const net = navigator.connection;
    if (net && (net.saveData || /(^|-)2g$/.test(String(net.effectiveType || "")))) return;
  } catch (e) { /* not supported */ }
  const queue = [...pages];
  const idle = (fn) => (typeof window.requestIdleCallback === "function" ? window.requestIdleCallback(fn, { timeout: 3000 }) : setTimeout(fn, 300));
  const next = () => {
    const factory = queue.shift();
    if (!factory) return;
    Promise.resolve().then(factory).catch(() => undefined).then(() => idle(next));
  };
  idle(next);
};

// A file that has its own failure screen (the profile form, components/SidebarUserMenu/LazyProfile.js) is loaded through this: while it
// is on its way, a failed preload is NOT a reason to reload the tab; the error goes to the caller, which shows "try again".
let quiet = 0;
export const withoutReload = async (factory) => {
  quiet += 1;
  try {
    return await factory();
  } finally {
    quiet -= 1;
  }
};

// vite also reports failed preloads of lazy files with this event
export const installChunkRecovery = () => {
  window.addEventListener("vite:preloadError", (event) => {
    if (quiet > 0) return; // the caller shows its own failure (withoutReload)
    if (reloadForNewVersion()) event.preventDefault();
  });
};
