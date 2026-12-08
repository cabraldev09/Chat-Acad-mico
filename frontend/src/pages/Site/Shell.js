import React, { useEffect, useRef, useState } from "react";
import { Link, useHistory, useLocation } from "react-router-dom";
import { ChevronDown, Moon, Sun } from "lucide-react";
import IngressaLogo from "../../components/IngressaLogo";
import MetaLogo from "../../components/MetaLogo";
import { SocialLinks } from "./social";
import { glideTo } from "./smoothScroll";
import { pageTransition } from "./motion";
import { TOPICS } from "./topics";

import { SITE, appHref, contactHref, hasContact, isPublicHost, setCompany } from "./config";
import { useCompany } from "../../context/Company/CompanyContext";
import { siteColors } from "../../theme/siteColors";

// The frame of the public pages (/site and the legal pages): a white bar that stays on top, with a menu that opens on the phone, and a light
// footer. Its colors are variables (--brand, --ink...) so the whole site changes from here. The fonts come from Google Fonts, which the CSP of
// the deploy already allows (vercel.json): Schibsted Grotesk for the titles and Instrument Sans for the text.
export const css = `
@import url("https://fonts.googleapis.com/css2?family=Instrument+Sans:wght@400;500;600;700&family=Instrument+Serif:ital@1&family=Sora:wght@700&family=Schibsted+Grotesk:wght@500;600;700;800&display=swap");
${siteColors}
.st-root{--t:var(--h-0693e3);--t2:var(--h-0b4279);--t3:var(--h-7cc4ff);--deep:var(--h-061a30);--gorse:var(--h-fef84c);--brand:var(--h-0b4279);--brand-2:var(--h-08335f);--brand-hi:var(--h-0693e3);--brand-soft:rgba(11,66,121,.1);--brand-light:var(--h-7cc4ff);
--ink:var(--h-061a30);--navy:var(--h-14283a);--navy-3:var(--h-071f38);--text:var(--h-475467);--muted:var(--h-667085);--gray:var(--h-98a2b3);--border:var(--h-cbd1da);--border-2:var(--h-b4bdcb);
--bg-soft:var(--h-f1f3f7);--bg-softer:var(--h-f8f9fb);--yellow:var(--h-ffb800);--radius:12px;--radius-lg:20px;
--shadow-card:0 1px 2px rgba(16,24,40,.06),0 4px 10px -2px rgba(16,24,40,.09);--shadow-lg:0 2px 6px rgba(6,11,22,.06),0 20px 40px rgba(6,11,22,.14);
--ease:cubic-bezier(.22,.61,.36,1);--display:"Schibsted Grotesk","Instrument Sans",system-ui,sans-serif;--body:"Instrument Sans",system-ui,-apple-system,"Segoe UI",sans-serif;
min-height:100vh;background:var(--h-fff);color:var(--text);font-family:var(--body);-webkit-font-smoothing:antialiased;line-height:1.6;overflow-x:clip}
.st-root *{box-sizing:border-box}
/* app.css cuts the sideways overflow of html, body and #root with "hidden", which turns body into a scroll box and stops the header from
   staying on top. On the site the cut is "clip": nothing passes the width and the header stays. */
html:has(.st-root),html:has(.st-root) body,html:has(.st-root) #root{overflow-x:clip}
.st-root a{color:inherit;text-decoration:none}
.st-root :focus-visible{outline:2px solid var(--brand);outline-offset:3px;border-radius:4px}
.st-wrap{width:min(1200px,100%);margin:0 auto;padding:0 24px}
@media(max-width:560px){.st-wrap{padding:0 16px}}
.st-skip{position:absolute;left:12px;top:-60px;z-index:200;background:var(--h-fff);color:var(--ink);padding:10px 14px;border-radius:8px;box-shadow:var(--shadow-lg);font-weight:600}
.st-skip:focus{top:12px}

.st-head{position:sticky;top:0;z-index:100;padding:12px 0 0;view-transition-name:site-head}
.st-nav{--ingressa-ink:var(--h-fff);position:relative;display:flex;align-items:center;gap:28px;height:68px;padding:0 10px 0 22px;border-radius:22px;background:var(--h-090f1d);border:1px solid rgba(255,255,255,.08);box-shadow:0 18px 40px -18px rgba(6,11,22,.55);transition:height .3s var(--ease),background .3s,box-shadow .3s,border-color .3s}
.st-head.scrolled .st-nav,.st-head.open .st-nav,.st-head.mega .st-nav{height:60px;background:var(--h-090f1d);box-shadow:0 22px 44px -18px rgba(6,11,22,.6)}
.st-brand{display:flex;align-items:center;gap:10px;flex:none;font-family:var(--display);font-weight:700;font-size:20px;letter-spacing:-.02em;color:var(--ink)}
.st-mark{width:36px;height:36px;border-radius:11px;background:var(--brand);display:grid;place-items:center;box-shadow:0 4px 14px rgba(11,66,121,.35);overflow:hidden;flex:none}.st-mark svg{display:block;width:100%;height:100%}.st-foot .st-mark{box-shadow:0 0 0 1px rgba(255,255,255,.25)}
.st-links{display:flex;align-items:center;gap:22px;flex:1;justify-content:center}
.st-links>a,.st-mega-btn{font:500 15px var(--body);color:var(--h-d7deea);transition:color .15s}
.st-links>a:hover,.st-mega-btn:hover,.st-mega-btn[aria-expanded="true"]{color:var(--h-fff)}
.st-mega-wrap{position:static}
.st-mega-btn{display:inline-flex;align-items:center;gap:4px;background:none;border:0;padding:8px 0;cursor:pointer}
.st-mega-btn svg{transition:transform .25s var(--ease)}
.st-mega-btn[aria-expanded="true"] svg{transform:rotate(180deg)}
.st-mega{position:absolute;top:calc(100% + 10px);left:50%;width:min(900px,calc(100vw - 32px));transform:translateX(-50%);display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1.05fr);gap:10px;padding:10px;border-radius:24px;background:rgba(255,255,255,.96);-webkit-backdrop-filter:blur(18px);backdrop-filter:blur(18px);border:1px solid rgba(180,189,203,.6);box-shadow:0 30px 70px -24px rgba(6,26,48,.35);view-transition-name:site-mega}
.st-mega[hidden]{display:none}
.st-mega:not([hidden]){animation:st-mega-in .26s cubic-bezier(.22,1,.36,1)}
@keyframes st-mega-in{from{opacity:0;transform:translateX(-50%) translateY(-8px) scale(.98)}}
.st-mega-list{list-style:none;margin:0;padding:4px;display:grid;gap:2px}
.st-mega-item{display:grid;grid-template-columns:44px minmax(0,1fr);gap:2px 14px;align-items:center;padding:12px;border-radius:16px;transition:background .2s}
.st-mega-item>span{grid-row:span 2;display:grid;place-items:center;width:44px;height:44px;border-radius:13px;background:var(--bg-soft);color:var(--brand);transition:background .2s,color .2s,transform .25s var(--ease)}
.st-mega-item b{font:600 15.5px var(--display);color:var(--ink);letter-spacing:-.01em}
.st-mega-item small{font-size:13.5px;line-height:1.35;color:var(--muted)}
.st-mega-item.on{background:var(--bg-soft)}
.st-mega-item.on>span{background:var(--brand);color:var(--h-fff);transform:scale(1.04)}
.st-mega-prev{position:relative;display:flex;flex-direction:column;gap:10px;min-height:100%;padding:22px;border-radius:18px;overflow:hidden;color:var(--h-fff);background:radial-gradient(120% 80% at 100% 0%,var(--h-1b6fc2) 0%,transparent 55%),linear-gradient(160deg,var(--h-0b3a73),var(--h-061a30))}
.st-mega-prev>*{animation:st-mega-swap .35s cubic-bezier(.22,1,.36,1) both}
@keyframes st-mega-swap{from{opacity:0;transform:translateY(6px)}}
.st-mega-art{height:150px;border-radius:14px;overflow:hidden;background:rgba(255,255,255,.08);border:1px solid rgba(255,255,255,.14);display:grid;place-items:center;color:var(--h-7cc4ff)}
.st-mega-art img{width:100%;height:100%;object-fit:cover;object-position:left top}
.st-mega-prev h3{margin:6px 0 0;font:700 19px var(--display);letter-spacing:-.01em;color:var(--h-fff)}
.st-mega-prev p{margin:0;font-size:14px;line-height:1.5;color:var(--h-c4d6ea)}
.st-mega-go{margin-top:auto;display:inline-flex;align-items:center;gap:8px;font-weight:600;font-size:14.5px;color:var(--h-fff)!important}
.st-mega-go:hover svg.arr{transform:translateX(3px)}
.st-mega-go svg.arr{transition:transform .2s}
.st-acts{display:flex;align-items:center;gap:10px;flex:none}
.st-btn{display:inline-flex;align-items:center;justify-content:center;gap:8px;font-family:var(--body);font-weight:600;font-size:16px;line-height:1.25;padding:12px 24px;border-radius:999px;border:0;cursor:pointer;white-space:nowrap;transition:background .2s var(--ease),transform .2s var(--ease),box-shadow .2s var(--ease),border-color .2s,color .2s}
.st-btn:active{transform:none}
.st-btn.p{background:linear-gradient(100deg,var(--h-1d5fd6) 0%,var(--h-4f97ff) 100%);color:var(--h-fff)!important;box-shadow:0 10px 24px -10px rgba(47,123,255,.75),inset 0 1px 0 rgba(255,255,255,.25)}
.st-btn.p:hover{filter:brightness(1.07);transform:translateY(-1px);box-shadow:0 14px 28px -10px rgba(47,123,255,.8),inset 0 1px 0 rgba(255,255,255,.25)}
.st-btn.p:focus-visible{outline-color:var(--ink)}
.st-btn.g{color:var(--navy);background:none;padding-left:16px;padding-right:16px}
.st-btn.g:hover{color:var(--brand)}
.st-nav .st-btn.g{color:var(--h-fff);border:1.5px solid rgba(255,255,255,.22);padding:10px 20px}
.st-nav .st-btn.g:hover{border-color:var(--h-fff);color:var(--h-fff)}
.st-nav .st-btn{font-size:15px;padding-top:10px;padding-bottom:10px}
.st-btn.o{background:var(--h-fff);color:var(--navy);border:1.5px solid var(--border-2)}
.st-btn.o:hover{border-color:var(--brand);color:var(--brand)}
.st-theme{display:grid;place-items:center;width:42px;height:42px;flex:none;border-radius:50%;border:1px solid rgba(255,255,255,.18);background:rgba(255,255,255,.04);color:var(--h-fff);cursor:pointer;transition:background .2s,border-color .2s,transform .3s var(--ease)}
.st-theme:hover{background:rgba(255,255,255,.1);border-color:rgba(255,255,255,.35);transform:rotate(-15deg)}
.st-btn.w{background:var(--h-fff);color:var(--navy)}
.st-btn.w:hover{transform:translateY(-1px);box-shadow:0 8px 20px rgba(6,11,22,.25)}
.st-btn.w:focus-visible{outline-color:var(--h-fff)}
.st-btn.lg{padding:16px 36px;font-size:17px}
.st-btn svg{flex:none;transition:transform .2s}
.st-btn:hover svg.arr{transform:translateX(2px)}
.st-burger{display:none;flex-direction:column;justify-content:center;gap:5px;width:44px;height:44px;padding:10px;margin-left:auto;background:none;border:0;cursor:pointer;border-radius:10px}
.st-burger span{display:block;width:24px;height:2.5px;border-radius:2px;background:var(--h-fff);transition:transform .2s,opacity .2s}
.st-head.open .st-burger span:nth-child(1){transform:translateY(7.5px) rotate(45deg)}
.st-head.open .st-burger span:nth-child(2){opacity:0}
.st-head.open .st-burger span:nth-child(3){transform:translateY(-7.5px) rotate(-45deg)}
.st-panel{display:contents}
@media(max-width:1040px){
  .st-burger{display:flex}
  .st-panel{display:none;position:absolute;top:calc(100% + 8px);left:0;right:0;padding:20px;background:var(--h-fff);border:1px solid var(--border);border-radius:20px;box-shadow:0 24px 48px -16px rgba(6,26,48,.3);max-height:calc(100dvh - 100px);overflow-y:auto}
  .st-head.open .st-panel{display:block}
  .st-links{flex-direction:column;align-items:stretch;gap:16px}
  .st-links>a,.st-mega-btn{font-size:17px;color:var(--navy)}
  .st-links>a:hover,.st-mega-btn:hover,.st-mega-btn[aria-expanded="true"]{color:var(--brand)}
  .st-nav .st-btn.g{color:var(--navy);border-color:var(--border-2)}
  .st-mega-btn{justify-content:space-between;width:100%;padding:0}
  .st-mega{position:static;transform:none;width:auto;grid-template-columns:1fr;padding:4px;margin-top:-6px;box-shadow:none;border:0;background:var(--bg-softer);animation:none!important;view-transition-name:none}
  .st-mega-prev{display:none}
  .st-mega-item{padding:10px}
  .st-acts{flex-direction:column;align-items:stretch;gap:10px;margin-top:24px}
  .st-acts .st-btn.g{border:1.5px solid var(--border-2)}
  .st-nav .st-btn{font-size:16px;padding-top:12px;padding-bottom:12px}
}

.st-foot{background:var(--bg-soft);border-top:1px solid var(--border);color:var(--text);padding:72px 0 32px;font-size:14.5px}
.st-foot-top{display:grid;grid-template-columns:1.2fr 2fr;gap:64px;padding-bottom:48px;border-bottom:1px solid var(--border)}
.st-foot-brand .st-brand{margin-bottom:22px;width:max-content}
.st-foot-brand p{margin:0 0 14px;line-height:1.55;max-width:420px}
.st-foot-brand strong{color:var(--navy);font-weight:700}
.st-foot-brand p a{text-decoration:underline;text-underline-offset:2px}
.st-foot-cols{display:grid;grid-template-columns:repeat(3,1fr);gap:32px}
.st-foot-cols h4{margin:0 0 18px;font-family:var(--display);font-weight:600;font-size:16px;color:var(--muted)}
.st-foot-cols ul{list-style:none;margin:0;padding:0}
.st-foot-cols li{margin-bottom:12px}
.st-foot-cols a{transition:color .18s var(--ease);text-underline-offset:3px}
.st-foot-cols a:hover{color:var(--brand);text-decoration:underline}
.st-foot-bot{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:16px;padding-top:32px;color:var(--muted);font-size:14px}
.st-social{list-style:none;margin:0 0 16px;padding:0;display:flex;gap:10px}.st-social a{display:grid;place-items:center;width:40px;height:40px;border-radius:12px;background:var(--h-fff);border:1px solid var(--border);transition:transform .18s var(--ease),box-shadow .18s var(--ease)}.st-social a:hover{transform:translateY(-2px);box-shadow:var(--shadow-card)}.st-foot-note{flex:1;min-width:260px;max-width:560px;text-align:right;font-size:12px;font-style:italic;color:var(--text)}
@media(max-width:860px){.st-foot-top{grid-template-columns:1fr;gap:40px}.st-foot-cols{grid-template-columns:repeat(2,1fr)}.st-foot-bot{flex-direction:column;text-align:center}.st-foot-note{text-align:center}.st-foot-note .st-meta{margin:0 auto 6px!important}}
@media(max-width:420px){.st-foot-cols{grid-template-columns:1fr}}
[id][tabindex="-1"]:focus{outline:none}
/* the change between pages of the site (motion.js pageTransition): the old page lifts and fades, the new one rises, the header stays
   still and the picture of the subject grows from the panel into the page. Without the browser feature the new page only rises. */
::view-transition-old(root){animation:.24s cubic-bezier(.4,0,1,1) both st-vt-out}
::view-transition-new(root){animation:.55s cubic-bezier(.22,1,.36,1) .05s both st-vt-in}
::view-transition-old(site-head),::view-transition-new(site-head){animation:none}
::view-transition-old(site-mega){animation:.18s ease-out both st-vt-fade}
::view-transition-group(topic-art){animation-duration:.6s;animation-timing-function:cubic-bezier(.22,1,.36,1)}
@keyframes st-vt-out{to{opacity:0;transform:translateY(-12px) scale(.985)}}
@keyframes st-vt-in{from{opacity:0;transform:translateY(28px)}}
@keyframes st-vt-fade{to{opacity:0}}
.sl-page{animation:st-vt-in .5s cubic-bezier(.22,1,.36,1) both}
.sl-vt .sl-page,.sl-page.sl-still{animation:none}
.sl-arrive h1,.sl-arrive h2{animation:slArrive 1.1s cubic-bezier(.22,1,.36,1)}
@keyframes slArrive{0%{opacity:.35;transform:translateY(14px)}100%{opacity:1;transform:none}}
/* the call that follows the phone: after the opening, a bar at the bottom with the demonstration and, when there is a number, WhatsApp */
.st-sticky{display:none}
@media(max-width:720px){
  .st-sticky{position:fixed;left:0;right:0;bottom:0;z-index:90;display:flex;gap:8px;padding:10px 16px calc(10px + env(safe-area-inset-bottom));background:var(--h-090f1d);border-top:1px solid rgba(255,255,255,.1);transform:translateY(110%);transition:transform .25s var(--ease)}
  .st-sticky.on{transform:none}
  .st-sticky a{flex:1;min-height:46px;display:inline-flex;align-items:center;justify-content:center;gap:8px;border-radius:999px;font:600 14px/1 var(--body);white-space:nowrap;min-width:0}
  .st-sticky .go{background:var(--h-2f5bff);color:var(--h-fff)}
  .st-sticky .wa{flex:0 0 auto;padding:0 14px;border:1px solid rgba(255,255,255,.25);color:var(--h-fff)}
  .st-root:has(.st-sticky) .st-foot{padding-bottom:96px}
  .st-root:has(.st-sticky) .sl-wa{display:none}
}
@media(prefers-reduced-motion:reduce){.st-sticky{transition:none}}
@media(prefers-reduced-motion:reduce){.sl-arrive h1,.sl-arrive h2,.sl-page,.st-mega:not([hidden]),.st-mega-prev>*{animation:none}.st-nav{transition:none}.st-btn,.st-burger span{transition:none}.st-btn:hover{transform:none}}
`;

// on the public address the link to the system leaves for the address of the system; elsewhere it stays in the same app
export const AppLink = ({ to, children, ...rest }) => (isPublicHost() ? <a href={appHref(to)} {...rest}>{children}</a> : <Link to={to} {...rest}>{children}</Link>);

export const Arrow = () => (
  <svg className="arr" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6" /></svg>
);

// the page title and description of each public page (the crawlers of the ads and of the review read them)
export const useMeta = (title, description) => {
  useEffect(() => {
    const prev = document.title;
    document.title = title;
    let tag = document.querySelector('meta[name="description"]');
    const created = !tag;
    if (!tag) { tag = document.createElement("meta"); tag.setAttribute("name", "description"); document.head.appendChild(tag); }
    const before = tag.getAttribute("content");
    tag.setAttribute("content", description);
    return () => { document.title = prev; if (created) tag.remove(); else tag.setAttribute("content", before || ""); };
  }, [title, description]);
};

const useScrolled = () => {
  const [on, setOn] = useState(false);
  useEffect(() => {
    const f = () => setOn(window.scrollY > 8);
    f();
    window.addEventListener("scroll", f, { passive: true });
    return () => window.removeEventListener("scroll", f);
  }, []);
  return on;
};

// the bar of the phone: it appears once the opening is behind and leaves while the demonstration form is on screen
export const StickyCta = () => {
  const [on, setOn] = useState(false);
  useEffect(() => {
    const f = () => {
      const demo = document.getElementById("demonstracao");
      const atDemo = demo ? demo.getBoundingClientRect().top < window.innerHeight : false;
      setOn(window.scrollY > 560 && !atDemo);
    };
    f();
    window.addEventListener("scroll", f, { passive: true });
    return () => window.removeEventListener("scroll", f);
  }, []);
  return (
    <div className={`st-sticky ${on ? "on" : ""}`} aria-hidden={on ? undefined : "true"}>
      <a href={contactHref()} className="go" tabIndex={on ? 0 : -1}>Solicitar demonstração</a>
      <a href="/site#demonstracao" className="wa" tabIndex={on ? 0 : -1}>Deixar meus dados</a>
    </div>
  );
};

const LINKS = [["/site#como-funciona", "Como funciona"], ["/site#planos", "Planos"], ["/site#perguntas", "Perguntas"]];

// a link that changes the page inside the site: /site, /site/<page>, with or without #section
const SITE_LINK = /^\/site(\/[\w-]+)?(#[\w-]+)?$/;

// "Recursos": the five subjects (topics.js) on the left and the one in focus on the right, with its picture and the way to its page.
// It opens with the mouse, the click or the keyboard and closes with Esc (the focus goes back to the button), a click outside or the
// focus leaving it. On the phone it is a list inside the menu.
const Mega = ({ open, setOpen, onPick }) => {
  const [active, setActive] = useState(0);
  const btn = useRef(null);
  const wrap = useRef(null);
  const timer = useRef(0);
  const hoverAt = useRef(0);
  useEffect(() => () => clearTimeout(timer.current), []);
  useEffect(() => {
    if (!open) return undefined;
    const key = (e) => { if (e.key === "Escape") { setOpen(false); if (btn.current) btn.current.focus(); } };
    const out = (e) => { if (wrap.current && !wrap.current.contains(e.target)) setOpen(false); };
    document.addEventListener("keydown", key);
    document.addEventListener("mousedown", out);
    return () => { document.removeEventListener("keydown", key); document.removeEventListener("mousedown", out); };
  }, [open, setOpen]);
  const later = (v, ms) => { clearTimeout(timer.current); timer.current = setTimeout(() => { if (v) hoverAt.current = Date.now(); setOpen(v); }, ms); };
  const t = TOPICS[active];
  return (
    <div className="st-mega-wrap" ref={wrap} onMouseEnter={() => later(true, 120)} onMouseLeave={() => later(false, 180)}
      onBlur={(e) => { if (wrap.current && e.relatedTarget && !wrap.current.contains(e.relatedTarget)) setOpen(false); }}>
      <button type="button" ref={btn} className="st-mega-btn" aria-expanded={open} aria-controls="st-mega"
        onClick={() => { clearTimeout(timer.current); setOpen(Date.now() - hoverAt.current < 400 ? true : !open); }}>
        Recursos<ChevronDown size={16} aria-hidden="true" />
      </button>
      <div className="st-mega" id="st-mega" hidden={!open}>
        <ul className="st-mega-list">
          {TOPICS.map((x, i) => (
            <li key={x.slug}>
              <a href={`/site/${x.slug}`} className={`st-mega-item ${i === active ? "on" : ""}`} onMouseEnter={() => setActive(i)} onFocus={() => setActive(i)} onClick={onPick}>
                <span aria-hidden="true"><x.Icon size={20} /></span><b>{x.title}</b><small>{x.line}</small>
              </a>
            </li>
          ))}
        </ul>
        <div className="st-mega-prev" key={t.slug} aria-hidden="true">
          <div className="st-mega-art" data-vt="art">{t.shot ? <img src={t.shot} alt="" /> : <t.Icon size={56} />}</div>
          <h3>{t.title}</h3>
          <p>{t.sub}</p>
          <a href={`/site/${t.slug}`} className="st-mega-go" tabIndex={-1} onClick={onPick}>Ver a página<Arrow /></a>
        </div>
      </div>
    </div>
  );
};

// night mode of the site: the whole page dark. It follows the system (prefers-color-scheme) until the person chooses with the button of the
// header; the choice stays in this browser only (a convenience: without storage it just follows the system again)
const NIGHT_KEY = "site-tema";
const systemNight = () => typeof window !== "undefined" && typeof window.matchMedia === "function" && window.matchMedia("(prefers-color-scheme: dark)").matches;
const savedTheme = () => { try { return window.localStorage.getItem(NIGHT_KEY); } catch (e) { return null; } };
export const useNight = () => {
  const [night, setNight] = useState(() => { const v = savedTheme(); return v ? v === "noite" : systemNight(); });
  useEffect(() => {
    if (savedTheme() || typeof window.matchMedia !== "function") return undefined;
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    const on = (e) => setNight(e.matches);
    if (mq.addEventListener) mq.addEventListener("change", on); else if (mq.addListener) mq.addListener(on);
    return () => { if (mq.removeEventListener) mq.removeEventListener("change", on); else if (mq.removeListener) mq.removeListener(on); };
  }, []);
  const toggle = () => setNight((v) => { const n = !v; try { window.localStorage.setItem(NIGHT_KEY, n ? "noite" : "dia"); } catch (e) { /* only this visit */ } return n; });
  return [night, toggle];
};

const SiteShell = ({ children }) => {
  // who is behind the site: the company of the installation (pages/Site/config.js); nothing is shown before it is known, so a new
  // installation never shows, even for a moment, the data of another one
  const { company, loaded } = useCompany();
  setCompany(company);
  const scrolled = useScrolled();
  const history = useHistory();
  const location = useLocation();
  const [open, setOpen] = useState(false);
  const [mega, setMega] = useState(false);
  const [night, toggleNight] = useNight();
  // the phone menu closes with Esc and when the screen grows past the phone size
  useEffect(() => {
    if (!open) return undefined;
    const key = (e) => { if (e.key === "Escape") setOpen(false); };
    const size = () => { if (window.innerWidth > 1040) setOpen(false); };
    document.addEventListener("keydown", key);
    window.addEventListener("resize", size);
    return () => { document.removeEventListener("keydown", key); window.removeEventListener("resize", size); };
  }, [open]);
  if (!loaded && !company.name) return null;
  const close = () => setOpen(false);
  // a section of this page glides (smoothScroll.js); another page of the site opens with the transition (motion.js), without reloading
  const onClick = (e) => {
    if (glideTo(e)) { close(); setMega(false); return; }
    const a = e.target && e.target.closest ? e.target.closest("a[href]") : null;
    if (!a || e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || a.target) return;
    const href = a.getAttribute("href") || "";
    if (!SITE_LINK.test(href)) return;
    e.preventDefault();
    const [path] = href.split("#");
    if (path === location.pathname && !href.includes("#")) { close(); setMega(false); window.scrollTo(0, 0); return; }
    // the picture of the chosen subject (in the panel) is the one that grows into the new page; the old page's picture lets go of the name
    document.querySelectorAll(".sl-tp-art").forEach((el) => { el.style.viewTransitionName = "none"; });
    const art = a.closest(".st-mega") ? a.closest(".st-mega").querySelector("[data-vt=art]") : null;
    if (art) art.style.viewTransitionName = "topic-art";
    pageTransition(() => { history.push(href); if (!href.includes("#")) window.scrollTo(0, 0); });
  };
  return (
    <div className={`st-root ${night ? "sl-night" : ""}`} onClick={onClick}>
      <style>{css}</style>
      <a className="st-skip" href="#conteudo">Pular para o conteúdo</a>
      <header className={`st-head ${scrolled ? "scrolled" : ""} ${open ? "open" : ""} ${mega ? "mega" : ""}`}>
        <div className="st-wrap"><div className="st-nav">
          <Link to="/site" className="st-brand" onClick={close}><IngressaLogo height={34} /></Link>
          <button type="button" className="st-burger" aria-label={open ? "Fechar o menu" : "Abrir o menu"} aria-expanded={open} aria-controls="st-panel" onClick={() => setOpen(!open)}><span /><span /><span /></button>
          <div className="st-panel" id="st-panel">
            <nav className="st-links" aria-label="Principal">
              <Mega open={mega} setOpen={setMega} onPick={close} />
              {LINKS.map(([href, label]) => <a key={href} href={href} onClick={close}>{label}</a>)}
            </nav>
            <div className="st-acts">
              <button type="button" className="st-theme" aria-pressed={night} aria-label={night ? "Ativar o modo dia" : "Ativar o modo noite"} title={night ? "Modo dia" : "Modo noite"} onClick={toggleNight}>{night ? <Sun size={18} aria-hidden="true" /> : <Moon size={18} aria-hidden="true" />}</button>
              <AppLink to="/login" className="st-btn g" onClick={close}>Entrar</AppLink>
              <a href={contactHref()} className="st-btn p" onClick={close}>Solicitar demonstração</a>
            </div>
          </div>
        </div></div>
      </header>
      <div id="conteudo">{children}</div>
      <footer className="st-foot">
        <div className="st-wrap">
          <div className="st-foot-top">
            <div className="st-foot-brand">
              <Link to="/site" className="st-brand"><IngressaLogo height={34} /></Link>
              {SITE.company ? <p><strong>{SITE.company}</strong>{SITE.cnpj ? <><br />CNPJ {SITE.cnpj}</> : null}</p> : null}
              <p>Plataforma de atendimento e matrículas para mantenedores de polo de faculdade EAD e semipresencial: WhatsApp, Instagram, Messenger e Telegram, funil de matrículas, cobrança, tutoria, postagens nas redes, metas do polo e assistente virtual.</p>
              <SocialLinks />
              {hasContact ? <p><strong>Contato:</strong> <a href={contactHref("Contato")}>{SITE.email || "Falar no WhatsApp"}</a></p> : null}
            </div>
            <div className="st-foot-cols">
              <div>
                <h4>Produto</h4>
                <ul>
                  {TOPICS.map((x) => <li key={x.slug}><a href={`/site/${x.slug}`}>{x.title}</a></li>)}
                  <li><a href="/site/planos">Planos</a></li>
                  <li><a href="/site#faturamento">Onde o polo perde dinheiro</a></li>
                  <li><a href="/site#simulador">Simulador</a></li>
                  <li><a href="/site#seguranca">Segurança</a></li>
                  <li><a href="/site#perguntas">Perguntas frequentes</a></li>
                </ul>
              </div>
              <div>
                <h4>Acesso</h4>
                <ul>
                  <li><AppLink to="/login">Entrar no sistema</AppLink></li>
                  <li><a href="/site#demonstracao">Pedir demonstração</a></li>
                </ul>
              </div>
              <div>
                <h4>Legal</h4>
                <ul>
                  <li><Link to="/privacidade">Política de Privacidade</Link></li>
                  <li><Link to="/termos">Termos de Uso</Link></li>
                  <li><Link to="/exclusao-de-dados">Exclusão de dados</Link></li>
                </ul>
              </div>
            </div>
          </div>
          <div className="st-foot-bot">
            <span>© {new Date().getFullYear()} {SITE.company || SITE.name}. Todos os direitos reservados.</span>
            <span className="st-foot-note"><MetaLogo height={11} style={{ display: "block", margin: "0 0 6px auto" }} className="st-meta" />WhatsApp, Instagram e Messenger são marcas da Meta Platforms, Inc.; a {SITE.name} é um produto independente, sem vínculo com a Meta. Marcas citadas pertencem aos seus donos.</span>
          </div>
        </div>
      </footer>
    </div>
  );
};

export default SiteShell;
