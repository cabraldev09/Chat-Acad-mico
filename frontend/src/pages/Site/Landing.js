import React, { useEffect } from "react";
import { useLocation } from "react-router-dom";

import SiteShell, { useMeta } from "./Shell";
import { SITE, contactHref } from "./config";
import { WhatsAppBrand } from "../../icons/brands";
import css from "./site.css.js";
import { SITE_META } from "./meta";
import { Progress, reduced, useReveal } from "./motion";
import { countVisit, hit } from "./track";
import Hero from "./sections/Hero";
import About from "./sections/About";
import Assistant from "./sections/Assistant";
import Integrations from "./sections/Integrations";
import Differentials from "./sections/Differentials";
import Analyses from "./sections/Analyses";
import Resources from "./sections/Resources";
import Funnel from "./sections/Funnel";
import Gallery from "./sections/Gallery";
import Proof from "./sections/Proof";
import Practice from "./sections/Practice";
import How from "./sections/How";
import Pricing from "./sections/Pricing";
import Automations from "./sections/Automations";
import Social from "./sections/Social";
import { PlansPage, TopicRoute } from "./TopicPage";
import Demo from "./sections/Demo";
import Security from "./sections/Security";
import Closing from "./sections/Closing";
import Faq from "./sections/Faq";

// The public sales page. Its structure and motion follow a modern product landing page: an opening with the title that rises and the
// service running, a dark band about the assistant, a strip of what is connected, wide bands for each differential, the cards of the
// channels and parts, the system from the inside, examples that pass by, the steps as cards, the plans, the form, security, a dark
// closing band and the questions. The motion runs only on screen and stops for reduced motion.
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
      <Progress />
      <main className={`sl sl-page ${reduced() ? "sl-still" : ""}`}>
        <Hero />
        <Integrations />
        <Differentials />
        <Analyses />
        <Resources />
        <Automations />
        <Social />
        <About />
        <Assistant />
        <Funnel />
        <Gallery />
        <Proof />
        <Practice />
        <How />
        <Pricing />
        <Demo />
        <Security />
        <Closing />
        <Faq />
      </main>
      {SITE.whatsapp ? <a className="sl-wa" href={contactHref("Quero conhecer a Plataforma Ingressa")} aria-label="Falar no WhatsApp"><WhatsAppBrand size={28} /></a> : null}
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
