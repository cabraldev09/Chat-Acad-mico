import React, { useEffect } from "react";

import SiteShell, { useMeta } from "./Shell";
import { SITE, contactHref } from "./config";
import { WhatsAppBrand } from "../../icons/brands";
import css from "./site.css.js";
import { SITE_META } from "./meta";
import { Count, reduced, useReveal } from "./motion";
import Hero from "./sections/Hero";
import Differentials from "./sections/Differentials";
import Proof from "./sections/Proof";
import ForWho from "./sections/ForWho";
import Modules from "./sections/Modules";
import How from "./sections/How";
import Gallery from "./sections/Gallery";
import Practice from "./sections/Practice";
import Security from "./sections/Security";
import Offer from "./sections/Offer";
import Demo from "./sections/Demo";
import Faq from "./sections/Faq";
import { countVisit, hit } from "./track";
import Closing from "./sections/Closing";

// The public sales page. Its structure follows long sales pages: an opening with the service running, the differentials, the scenes it solves, the parts of
// the system, how to start, the system from the inside, examples, security, how to hire, questions and a closing call. The motion (words
// that rise, strips, glowing borders, steps that advance, scenes in a loop) runs only on screen and stops for reduced motion.
// Nothing here is a claim the product cannot keep: no invented clients, numbers, prices, deadlines or testimonials.

const Stats = () => (
  <section className="sl-stats">
    <div className="sl-stats-g">
      <div className="sl-rv"><div className="sl-num"><Count to={4} /></div><div className="sl-nl">canais em uma caixa de entrada</div></div>
      <div className="sl-rv"><div className="sl-num"><Count to={24} suffix=" h" /></div><div className="sl-nl">de atendimento da assistente</div></div>
      <div className="sl-rv"><div className="sl-num"><Count to={4} /></div><div className="sl-nl">perfis de acesso por função</div></div>
      <div className="sl-rv"><div className="sl-num"><Count to={100} suffix="%" /></div><div className="sl-nl">dos cursos vêm do seu cadastro</div></div>
    </div>
  </section>
);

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
    <SiteShell overHero>
      <style>{css}</style>
      <main className={`sl ${reduced() ? "sl-still" : ""}`}>
        <Hero />
        <Differentials />
        <Proof />
        <ForWho />
        <Modules />
        <How />
        <Gallery />
        <Stats />
        <Practice />
        <Security />
        <Offer />
        <Demo />
        <Faq />
        <Closing />
        <div className="sl-foot-gap" />
      </main>
      {SITE.whatsapp ? <a className="sl-wa" href={contactHref("Quero conhecer o Chat Acadêmico")} aria-label="Falar no WhatsApp"><WhatsAppBrand size={28} /></a> : null}
    </SiteShell>
  );
};

export default Landing;
