import React, { useEffect, useRef, useState } from "react";

// The motion of the public site. Every loop runs only while its part of the page is on screen, and nothing moves when the person asked the
// system for reduced motion (then the page shows the final frame of each scene).

export const reduced = () => typeof window !== "undefined" && typeof window.matchMedia === "function"
  && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

// fade and rise of the blocks as they enter the screen. The blocks can appear after the page mounts (the site shell waits for the company
// of the installation on a first visit), so new ones are picked up as they are added.
// A block that re-renders with a new className (a card that opens, a tab) loses the classes added by hand, and the page would hide it again.
// So the mark is also an attribute, which React never touches (the CSS accepts both).
const show = (el) => { el.classList.add("in"); el.setAttribute("data-in", ""); };

export const useReveal = () => {
  useEffect(() => {
    const io = reduced() || typeof IntersectionObserver === "undefined" ? null
      : new IntersectionObserver((entries) => entries.forEach((e) => { if (e.isIntersecting) { show(e.target); io.unobserve(e.target); } }), { threshold: 0.12 });
    let n = 0;
    const scan = () => document.querySelectorAll(".sl-rv:not([data-rv])").forEach((e) => {
      e.setAttribute("data-rv", "");
      if (!io) { show(e); return; }
      e.style.transitionDelay = `${(n % 4) * 70}ms`;
      n += 1;
      io.observe(e);
    });
    scan();
    const mo = typeof MutationObserver === "undefined" ? null : new MutationObserver(scan);
    if (mo) mo.observe(document.body, { childList: true, subtree: true });
    return () => { if (io) io.disconnect(); if (mo) mo.disconnect(); };
  }, []);
};

// whether a part of the page is on screen (without IntersectionObserver it counts as always on screen)
export const useInView = (threshold = 0.15) => {
  const ref = useRef(null);
  const [on, setOn] = useState(typeof IntersectionObserver === "undefined");
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof IntersectionObserver === "undefined") return undefined;
    const io = new IntersectionObserver(([e]) => setOn(e.isIntersecting), { threshold });
    io.observe(el);
    return () => io.disconnect();
  }, [threshold]);
  return [ref, on];
};

// a step that moves forward by itself (`ms` per step, a number or one per step) while `running`; choosing a step restarts its time
export const useAutoStep = (count, ms, running = true) => {
  const [i, setI] = useState(0);
  const still = reduced();
  const wait = Array.isArray(ms) ? ms[i] : ms;
  useEffect(() => {
    if (!running || still) return undefined;
    const t = setTimeout(() => setI((k) => (k + 1) % count), wait);
    return () => clearTimeout(t);
  }, [i, running, still, count, wait]);
  return [i, setI];
};

// a panel that leans toward the mouse (the CSS reads --rx and --ry)
export const useTilt = (max = 8) => {
  const ref = useRef(null);
  const set = (rx, ry) => {
    const el = ref.current;
    if (!el) return;
    el.style.setProperty("--rx", `${rx}deg`);
    el.style.setProperty("--ry", `${ry}deg`);
  };
  const onPointerMove = (e) => {
    const el = ref.current;
    if (!el || reduced() || e.pointerType === "touch") return;
    const r = el.getBoundingClientRect();
    const x = (e.clientX - r.left) / r.width - 0.5;
    const y = (e.clientY - r.top) / r.height - 0.5;
    set((-y * max).toFixed(2), (x * max).toFixed(2));
  };
  return { ref, onPointerMove, onPointerLeave: () => set(0, 0) };
};

// the light that follows the mouse inside a card
export const spot = (e) => {
  const r = e.currentTarget.getBoundingClientRect();
  e.currentTarget.style.setProperty("--mx", `${e.clientX - r.left}px`);
  e.currentTarget.style.setProperty("--my", `${e.clientY - r.top}px`);
};

// a number that counts up once, when it enters the screen
export const Count = ({ to, suffix = "", prefix = "" }) => {
  const ref = useRef(null);
  const [v, setV] = useState(0);
  useEffect(() => {
    const el = ref.current;
    if (!el) return undefined;
    if (reduced() || typeof IntersectionObserver === "undefined") { setV(to); return undefined; }
    let raf = 0;
    const io = new IntersectionObserver(([en]) => {
      if (!en.isIntersecting) return;
      io.disconnect();
      const t0 = performance.now();
      const tick = (t) => { const k = Math.min(1, (t - t0) / 1400); setV(Math.round(to * (1 - (1 - k) ** 3))); if (k < 1) raf = requestAnimationFrame(tick); };
      raf = requestAnimationFrame(tick);
    }, { threshold: 0.4 });
    io.observe(el);
    return () => { io.disconnect(); cancelAnimationFrame(raf); };
  }, [to]);
  return <span ref={ref}>{prefix}{v}{suffix}</span>;
};

// a title that enters word by word; `hl` words get the brand colour
export const Rise = ({ text, hl = [], as: Tag = "h1", className = "" }) => (
  <Tag {...(Tag === React.Fragment ? {} : { className })}>
    {text.split(" ").map((w, i) => (
      <React.Fragment key={`${w}-${i}`}>
        <span className={`sl-word${hl.includes(i) ? " hl" : ""}`} style={{ animationDelay: `${120 + i * 55}ms` }}>{w}</span>{" "}
      </React.Fragment>
    ))}
  </Tag>
);

// an endless strip (the items are repeated once so the loop has no seam)
export const Marquee = ({ items, className = "", render }) => (
  <div className={`sl-marq ${className}`} aria-hidden="true">
    <div className="sl-track">{[...items, ...items].map((it, i) => <span className="sl-chip" key={i}>{render ? render(it) : it}</span>)}</div>
  </div>
);

// the change from one page of the site to another (/site, /site/captacao, /site/planos). Where the browser has view transitions, the old page
// fades and lifts while the new one rises, and the picture of the subject grows from the "Recursos" panel into the new page (CSS in
// Shell.js). Without them, or with reduced motion, the page just changes. `go` must change the page synchronously (history.push).
export const pageTransition = (go) => {
  const d = typeof document !== "undefined" ? document : null;
  if (!d || reduced() || typeof d.startViewTransition !== "function") { go(); return; }
  const root = d.documentElement;
  root.classList.add("sl-vt");
  const t = d.startViewTransition(() => { go(); });
  const done = () => root.classList.remove("sl-vt");
  if (t && t.finished && typeof t.finished.then === "function") t.finished.then(done, done); else done();
};

// the night sky behind the dark bands: three colored lights that drift, two beams from the top, a faint grid and a glow that follows the
// mouse (the band sets --mx/--my with `spot`). It is decoration only, and it stops off screen and for reduced motion.
export const Sky = ({ beams = true }) => {
  const [ref, on] = useInView(0);
  return (
    <div className={`sl-sky sl-loop ${on ? "on" : ""}`} ref={ref} aria-hidden="true">
      <i className="b1" /><i className="b2" /><i className="b3" />
      {beams && <><span className="sl-sky-beam l" /><span className="sl-sky-beam r" /></>}
      <span className="sl-sky-grid" />
      <span className="sl-sky-glow" />
    </div>
  );
};

// the thin colored line at the top of the page that fills as the page scrolls
export const Progress = () => {
  const ref = useRef(null);
  useEffect(() => {
    if (reduced()) return undefined;
    let raf = 0;
    const on = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => {
        const h = document.documentElement;
        const k = h.scrollHeight - h.clientHeight;
        if (ref.current) ref.current.style.transform = `scaleX(${k > 0 ? Math.min(1, h.scrollTop / k) : 0})`;
      });
    };
    window.addEventListener("scroll", on, { passive: true });
    on();
    return () => { window.removeEventListener("scroll", on); cancelAnimationFrame(raf); };
  }, []);
  return <div className="sl-prog" aria-hidden="true"><i ref={ref} /></div>;
};
