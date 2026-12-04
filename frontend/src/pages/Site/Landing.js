import React from "react";

import SiteShell, { useMeta } from "./Shell";
import { SITE, contactHref } from "./config";
import { WhatsAppBrand } from "../../icons/brands";
import css from "./site.css.js";
import { Count, reduced, useReveal } from "./motion";
import Hero from "./sections/Hero";
import Differentials from "./sections/Differentials";
import ForWho from "./sections/ForWho";
import Modules from "./sections/Modules";
import How from "./sections/How";
import Gallery from "./sections/Gallery";
import Practice from "./sections/Practice";
import Security from "./sections/Security";
import Offer from "./sections/Offer";
import Faq from "./sections/Faq";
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
  useMeta("Chat Acadêmico — atendimento e CRM para instituições de ensino", "Reúna WhatsApp, Instagram, Messenger e Telegram em uma caixa de entrada, organize o funil de matrículas e atenda 24 horas com uma assistente virtual que passa para a equipe certa.");
  useReveal();
  return (
    <SiteShell overHero>
      <style>{css}</style>
      <main className={`sl ${reduced() ? "sl-still" : ""}`}>
        <Hero />
        <Differentials />
        <ForWho />
        <Modules />
        <How />
        <Gallery />
        <Stats />
        <Practice />
        <Security />
        <Offer />
        <Faq />
        <Closing />
        <div className="sl-foot-gap" />
      </main>
      {SITE.whatsapp ? <a className="sl-wa" href={contactHref("Quero conhecer o Chat Acadêmico")} aria-label="Falar no WhatsApp"><WhatsAppBrand size={28} /></a> : null}
    </SiteShell>
  );
};

export default Landing;
