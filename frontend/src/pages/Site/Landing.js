import React, { useEffect } from "react";

import SiteShell, { useMeta } from "./Shell";
import { SITE, contactHref } from "./config";
import { WhatsAppBrand } from "../../icons/brands";
import css from "./site.css.js";
import { SITE_META } from "./meta";
import { reduced, useReveal } from "./motion";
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
import Demo from "./sections/Demo";
import Security from "./sections/Security";
import Closing from "./sections/Closing";
import Faq from "./sections/Faq";

// The public sales page, in the NicoChat structure: the opening, the channels around the mark, a short summary with the five areas as an
// index, then one band per area, each told once (01 atendimento com IA, 02 canais e campanhas, 03 proposta e matrícula, 04 alunos e
// tutoria, 05 gestão do polo), the system from the inside (the only part with real screens: assets/site/screens.js), how to start,
// security, the plans (pricing.js), the demonstration form, the questions and a dark closing band. The motion runs only on screen and stops for reduced motion.
// Nothing here is a claim the product cannot keep: no invented clients, numbers, prices, deadlines or testimonials.

const Landing = () => {
  useMeta(SITE_META.title, SITE_META.description);
  useReveal();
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
      <main className={`sl ${reduced() ? "sl-still" : ""}`}>
        <Hero />
        <Integrations />
        <About />
        <Assistant />
        <Practice />
        <Resources />
        <Differentials />
        <Analyses />
        <Funnel />
        <Gallery />
        <Proof />
        <How />
        <Security />
        <Pricing />
        <Demo />
        <Faq />
        <Closing />
      </main>
      {SITE.whatsapp ? <a className="sl-wa" href={contactHref("Quero conhecer a Plataforma Ingressa")} aria-label="Falar no WhatsApp"><WhatsAppBrand size={28} /></a> : null}
    </SiteShell>
  );
};

export default Landing;
