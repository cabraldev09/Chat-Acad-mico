import React from "react";
import { CalendarDays, Check, FileText, Link2, MessageCircle, Sparkles, Star } from "lucide-react";

import { Arrow } from "../Shell";
import { contactHref } from "../config";
import { spot, useInView } from "../motion";
import GlassIcon from "../GlassIcon";
import { InstagramBrand } from "../../../icons/brands";
import { FULL, NOTES, PLANS, SOON } from "../pricing";

// "Planos": three cards with the middle one highlighted (a light runs around its border while on screen), a dark wide card for the
// managed plan, and the features being built shown as "Em breve". Values and limits come from pricing.js (docs/PLANOS.md).

const SOON_ICON = { ig: InstagramBrand, capt: FileText, links: Link2, mcp: MessageCircle, ia: Sparkles, post: CalendarDays };

const Plan = ({ p }) => (
  <article className={`sl-pr ${p.featured ? "hot" : ""}`} onMouseMove={spot} aria-labelledby={`pr-${p.id}`}>
    <div className="sl-pr-in">
      {p.featured && <span className="sl-pr-badge"><Star size={13} aria-hidden="true" />Mais escolhido</span>}
      <h3 id={`pr-${p.id}`}>{p.name}</h3>
      <p className="sl-pr-for">{p.for}</p>
      <p className="sl-pr-price"><small>R$</small><b>{p.price}</b><span>/mês</span></p>
      <p className="sl-pr-setup">Implantação de R$ {p.setup}, uma vez</p>
      <a href={contactHref(`Quero o plano ${p.name}`)} className={`st-btn ${p.featured ? "p" : "sl-pr-btn"}`}>Quero o {p.name}<Arrow /></a>
      <ul className="sl-pr-lim" aria-label="Limites do plano">{p.limits.map((l) => <li key={l}>{l}</li>)}</ul>
      <b className="sl-pr-intro">{p.intro}</b>
      <ul className="sl-pr-ft">{p.features.map((f) => <li key={f}><Check size={15} aria-hidden="true" />{f}</li>)}</ul>
    </div>
  </article>
);

const Pricing = () => {
  const [ref, on] = useInView(0.15);
  return (
    <section id="precos" className={`sl-prs sl-dots sl-loop ${on ? "on" : ""}`} ref={ref}>
      <div className="st-wrap">
        <div className="sl-head sl-rv">
          <span className="sl-pill dark">Planos</span>
          <h2 className="sl-h2 big">Um plano para cada tamanho de polo. <span className="sl-hl">Todos com IA e CRM.</span></h2>
          <p className="sl-sub">O que muda é o tamanho da equipe, os polos, os números e os módulos. A implantação inclui a configuração com os seus cursos e polos.</p>
        </div>
        <div className="sl-pr-g sl-rv">{PLANS.map((p) => <Plan key={p.id} p={p} />)}</div>
        <article className="sl-pr-full sl-rv" aria-labelledby="pr-full">
          <div>
            <span className="sl-pr-tag">Para quem quer terceirizar</span>
            <h3 id="pr-full">{FULL.name}</h3>
            <p>{FULL.for}</p>
          </div>
          <ul>{FULL.features.map((f) => <li key={f}><Check size={15} aria-hidden="true" />{f}</li>)}</ul>
          <div className="sl-pr-full-cta">
            <b>{FULL.price}</b>
            <small>Implantação de R$ {FULL.setup}</small>
            <a href={contactHref(`Quero saber do plano ${FULL.name}`)} className="st-btn w">Falar com a equipe<Arrow /></a>
          </div>
        </article>
        <div className="sl-soon sl-rv">
          <div className="sl-soon-h"><h3>Em construção para os planos</h3><p>Funcionalidades que estamos construindo. Entram nos planos quando estiverem prontas.</p></div>
          <ul>
            {SOON.map(([k, t, d]) => {
              const Ic = SOON_ICON[k];
              return (
                <li key={k}>
                  <GlassIcon icon={Ic} size={46} float={false} />
                  <span><b>{t}</b><em>Em breve</em><small>{d}</small></span>
                </li>
              );
            })}
          </ul>
        </div>
        <ul className="sl-pr-notes">{NOTES.map((n) => <li key={n}>{n}</li>)}</ul>
      </div>
    </section>
  );
};

export default Pricing;
