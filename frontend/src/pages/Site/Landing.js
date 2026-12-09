import React, { useEffect } from "react";
import { useLocation } from "react-router-dom";

import SiteShell, { StickyCta, useMeta } from "./Shell";
import { SITE, contactHref } from "./config";
import { WhatsAppBrand } from "../../icons/brands";
import css from "./site.css.js";
import { SITE_META } from "./meta";
import { Progress, reduced, useReveal } from "./motion";
import { countVisit, hit } from "./track";
import Hero from "./sections/Hero";
import Pains from "./sections/Pains";
import How from "./sections/How";
import Features from "./sections/Features";
import Proof from "./sections/Proof";
import Pricing from "./sections/Pricing";
import Security from "./sections/Security";
import Faq from "./sections/Faq";
import Demo from "./sections/Demo";
import Integrations from "./sections/Integrations";
import Revenue from "./sections/Revenue";
import Calculator from "./sections/Calculator";
import Audience from "./sections/Audience";
import Posts from "./sections/Posts";
import Compare from "./sections/Compare";
import Mcp from "./sections/Mcp";
import { PlansPage, TopicRoute } from "./TopicPage";
import landingCss from "./landing.css.js";

// The public sales page, in the order a polo owner decides: the promise with the service running, the platforms it connects to, what makes
// a polo lose enrolments, how it works, what the system has (one tab per area, each leading to its page), where the polo loses money and
// how the system fixes it (with the visitor's own simulation), who it is for, the scheduled posts, the comparison with the usual way, the
// AI assistant over MCP, the plans with the values, security, the questions before buying and the demonstration. One main call everywhere: the demonstration. The motion runs only on screen and stops
// for reduced motion.
// Nothing here is a claim the product cannot keep: no invented clients, numbers, prices, deadlines or testimonials.

const Landing = () => {
  useMeta(SITE_META.title, SITE_META.description);
  useReveal();
  // arriving from another page of the site at a section (/site#planos): go straight to it once the page is drawn
  const { hash } = useLocation();
  useEffect(() => {
    if (!hash) return undefined;
    const t = setTimeout(() => {
      const el = document.getElementById(hash.slice(1));
      if (el) window.scrollTo(0, Math.max(0, el.getBoundingClientRect().top + window.pageYOffset - 92));
    }, 60);
    return () => clearTimeout(t);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  // the visit (once per tab) and every click on "Solicitar demonstração", in the header too (numbers only: track.js)
  useEffect(() => {
    countVisit();
    const onClick = (e) => {
      const a = e.target && e.target.closest ? e.target.closest("a") : null;
      if (a && /Solicitar demonstração/.test(a.textContent || "")) hit("demo_click");
    };
    document.addEventListener("click", onClick);
    return () => document.removeEventListener("click", onClick);
  }, []);
  return (
    <SiteShell>
      <style>{css}</style>
      <style>{landingCss}</style>
      <Progress />
      <main className={`sl lx sl-page ${reduced() ? "sl-still" : ""}`}>
        <Hero />
        <Integrations />
        <Pains />
        <How />
        <Features />
        <Revenue />
        <Calculator />
        <Audience />
        <Posts />
        <Compare />
        <Mcp />
        <Proof />
        <Pricing />
        <Security />
        <Faq />
        <Demo />
      </main>
      {SITE.whatsapp ? <a className="sl-wa" href={contactHref("Quero conhecer a Plataforma Ingressa")} aria-label="Falar no WhatsApp"><WhatsAppBrand size={28} aria-hidden="true" /></a> : null}
      <StickyCta />
    </SiteShell>
  );
};

export { TopicRoute, PlansPage };

// every page of the site in one component (routes/index.js): /site and / show the landing, /site/planos the plans, /site/<subject> its page
export const SitePages = () => {
  const { pathname } = useLocation();
  const m = /^\/site\/([\w-]+)\/?$/.exec(pathname);
  if (!m) return <Landing />;
  return m[1] === "planos" ? <PlansPage /> : <TopicRoute tema={m[1]} />;
};

export default Landing;
