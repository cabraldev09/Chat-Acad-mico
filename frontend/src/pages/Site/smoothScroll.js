// The links of the site that point to a section (/site#recursos) glide to it instead of jumping: an ease-in-out curve, the section stops just
// under the fixed bar, and the title of the section gets a short light as it arrives. With "reduce motion" the page goes straight there.
export const easeInOutCubic = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

const HEADER = 92; // the height of the floating bar (st-nav, 68px, 12px from the top) and a little air
const reduced = () => typeof window.matchMedia === "function" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

let frame = 0;
export const scrollToY = (to, ms = 780) => {
  cancelAnimationFrame(frame);
  const from = window.pageYOffset;
  const dist = to - from;
  if (reduced() || Math.abs(dist) < 2) { window.scrollTo(0, to); return; }
  const time = Math.min(1100, Math.max(450, ms * Math.min(1, Math.abs(dist) / 1400 + 0.45)));
  const start = performance.now();
  const stop = () => cancelAnimationFrame(frame);
  // the person grabs the page (wheel, touch, keys): the glide gives way at once
  window.addEventListener("wheel", stop, { once: true, passive: true });
  window.addEventListener("touchstart", stop, { once: true, passive: true });
  const step = (now) => {
    const t = Math.min(1, (now - start) / time);
    window.scrollTo(0, from + dist * easeInOutCubic(t));
    if (t < 1) frame = requestAnimationFrame(step);
  };
  frame = requestAnimationFrame(step);
};

// a click on a link "/site#id" (or "#id") while the page of the site is open: true when it handled the click
export const glideTo = (e) => {
  const a = e.target && e.target.closest ? e.target.closest("a[href]") : null;
  if (!a || e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return false;
  const m = /^(?:\/site)?#([\w-]+)$/.exec(a.getAttribute("href") || "");
  if (!m || (a.getAttribute("href")[0] !== "#" && window.location.pathname !== "/site")) return false;
  const el = document.getElementById(m[1]);
  if (!el) return false;
  e.preventDefault();
  const top = el.getBoundingClientRect().top + window.pageYOffset - HEADER + 1;
  scrollToY(Math.max(0, top));
  try { window.history.pushState(null, "", `/site#${m[1]}`); } catch (err) { /* the address stays; the page already moved */ }
  // keyboard and screen reader users arrive in the section too
  if (!el.hasAttribute("tabindex")) el.setAttribute("tabindex", "-1");
  el.focus({ preventScroll: true });
  el.classList.remove("sl-arrive");
  void el.offsetWidth;
  el.classList.add("sl-arrive");
  window.setTimeout(() => el.classList.remove("sl-arrive"), 1400);
  return true;
};
