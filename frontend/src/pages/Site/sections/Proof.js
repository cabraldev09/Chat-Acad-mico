import React from "react";

import { LOGOS, TESTIMONIALS, usable } from "../proof";

// Who uses the system, in their own words (pages/Site/proof.js). Hidden while there is no real, authorized content: the page never shows a
// testimonial or a logo that was invented.
const Proof = ({ testimonials = TESTIMONIALS, logos = LOGOS }) => {
  const quotes = usable(testimonials);
  const marks = usable(logos);
  if (!quotes.length && !marks.length) return null;
  return (
    <section id="prova" className="sl-sec sl-proof">
      <div className="sl-wrap">
        <div className="sl-rv sl-center">
          <span className="sl-eb">Quem usa</span>
          <h2 className="sl-h2">Instituições que já atendem com o Chat Acadêmico</h2>
        </div>
        {marks.length > 0 && (
          <ul className="sl-proof-logos sl-rv" aria-label="Instituições">
            {marks.map((m) => <li key={m.name}><img src={m.src} alt={m.name} loading="lazy" /></li>)}
          </ul>
        )}
        {quotes.length > 0 && (
          <div className="sl-proof-g">
            {quotes.map((q) => (
              <figure key={`${q.name}-${q.institution}`} className="sl-proof-card sl-rv">
                <blockquote>{q.quote}</blockquote>
                <figcaption><b>{q.name}</b><span>{[q.role, q.institution].filter((v) => String(v || "").trim()).join(" · ")}</span></figcaption>
              </figure>
            ))}
          </div>
        )}
      </div>
    </section>
  );
};

export default Proof;
