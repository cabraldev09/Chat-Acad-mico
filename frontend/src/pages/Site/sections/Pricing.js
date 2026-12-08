import React from "react";
import { Check, Minus } from "lucide-react";

import { Arrow } from "../Shell";
import { contactHref } from "../config";
import { spot, useInView } from "../motion";
import { COMPARE, FULL, NOTES, PLANS } from "../pricing";

// "Planos": four cards side by side, the recommended one (Polo) marked and the managed plan dark. Values, limits and features come from pricing.js (docs/PLANOS.md). The home page links to /site/planos, which adds the
// table that compares every plan line by line.

const Plan = ({ p }) => (
  <article className={`sl-pr ${p.featured ? "hot" : ""}`} onMouseMove={spot} aria-labelledby={`pr-${p.id}`}>
    <div className="sl-pr-in">
      <h3 id={`pr-${p.id}`}>{p.name}{p.featured ? <span className="lx-badge">Recomendado</span> : null}</h3>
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

// four cards side by side, the managed plan as the dark last one
export const PlanCards = () => (
  <>
    <div className="sl-pr-g sl-rv">
      {PLANS.map((p) => <Plan key={p.id} p={p} />)}
      <article className="sl-pr-full" aria-labelledby="pr-full">
        <div className="sl-pr-in">
          <h3 id="pr-full">{FULL.name}</h3>
          <p className="sl-pr-for">{FULL.for}</p>
          <p className="sl-pr-price"><span className="from">A partir de</span><small>R$</small><b>{FULL.from}</b><span>/mês</span></p>
          <p className="sl-pr-setup">Mais {FULL.perEnrollment}. Implantação de R$ {FULL.setup}.</p>
          <a href={contactHref(`Quero saber do plano ${FULL.name}`)} className="st-btn p">Falar com a equipe<Arrow /></a>
          <b className="sl-pr-intro">Para quem quer terceirizar:</b>
          <ul className="sl-pr-ft">{FULL.features.map((f) => <li key={f}><Check size={15} aria-hidden="true" />{f}</li>)}</ul>
        </div>
      </article>
    </div>
    <ul className="sl-pr-notes">{NOTES.map((n) => <li key={n}>{n}</li>)}</ul>
  </>
);

const Cell = ({ v }) => {
  if (v === true) return <span className="yes" aria-label="Incluído"><Check size={15} aria-hidden="true" /></span>;
  if (v === false) return <span className="no" aria-label="Não incluído"><Minus size={15} aria-hidden="true" /></span>;
  return <>{v}</>;
};

// every plan side by side; on the phone the table scrolls sideways with the first column fixed
export const CompareTable = () => (
  <div className="sl-cmp-wrap sl-rv" role="region" aria-label="Comparação dos planos" tabIndex={0}>
    <table className="sl-cmp">
      <thead>
        <tr><th scope="col"><span className="sl-sr">Recurso</span></th>{PLANS.map((p) => <th key={p.id} scope="col" className={p.featured ? "hot" : ""}>{p.name}</th>)}<th scope="col">{FULL.name}</th></tr>
      </thead>
      <tbody>
        {COMPARE.map((g) => (
          <React.Fragment key={g.group}>
            <tr className="grp"><th colSpan={PLANS.length + 2} scope="colgroup">{g.group}</th></tr>
            {g.rows.map(([label, vals]) => (
              <tr key={label}><th scope="row">{label}</th>{vals.map((v, i) => <td key={i} className={PLANS[i] && PLANS[i].featured ? "hot" : ""}><Cell v={v} /></td>)}</tr>
            ))}
          </React.Fragment>
        ))}
      </tbody>
    </table>
  </div>
);

const Pricing = () => {
  const [ref, on] = useInView(0.15);
  return (
    <section id="planos" className={`sl-prs lx-sec sl-loop ${on ? "on" : ""}`} ref={ref}>
      <div className="st-wrap">
        <header className="lx-head sl-rv">
          <p className="lx-eyebrow">Planos e valores</p>
          <h2 className="lx-h2">Um plano para cada tamanho de polo</h2>
          <p className="lx-sub">O que muda é o tamanho da equipe, os polos, os números e os módulos. A implantação é paga uma vez e inclui a configuração com os seus cursos e polos.</p>
        </header>
        <PlanCards />
        <p className="sl-pr-all sl-rv"><a href="/site/planos" className="st-btn o">Comparar todos os recursos</a></p>
      </div>
    </section>
  );
};

export default Pricing;
