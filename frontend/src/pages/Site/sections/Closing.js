import React from "react";

import { AppLink } from "../Shell";
import { contactHref } from "../config";
import { Marquee, Sky, spot } from "../motion";

// The close: a dark band with the last call, under a strip of what the system does that crosses the page at an angle.

const WORDS = ["Caixa de entrada", "Assistente de IA", "CRM de matrículas", "Proposta de bolsa", "Taxa com Pix", "Fluxos e campanhas", "Tutoria e retenção", "Estatísticas"];

const Closing = () => (
  <section id="comecar" className="sl-band" onMouseMove={spot}>
    <Sky />
    <div className="sl-ribbon" aria-hidden="true"><Marquee items={WORDS} render={(w) => <>{w}<em /></>} /></div>
    <div className="st-wrap sl-band-in sl-rv">
      <span className="sl-band-art a" aria-hidden="true">
        <svg viewBox="0 0 64 64" width="64" height="64"><path d="M54 30a22 22 0 0 1-31.9 19.6L10 52l2.6-11.4A22 22 0 1 1 54 30z" fill="none" stroke="#fff" strokeWidth="3.4" strokeLinejoin="round" /><circle cx="23" cy="30" r="3" fill="#fff" /><circle cx="32" cy="30" r="3" fill="#fff" /><circle cx="41" cy="30" r="3" fill="#fff" /></svg>
      </span>
      <div className="sl-band-copy">
        <h2>Veja o seu atendimento de matrículas funcionando</h2>
        <p>Peça uma demonstração com os cursos e os polos da sua instituição.</p>
        <div className="sl-band-cta">
          <a href={contactHref()} className="st-btn w lg">Solicitar demonstração</a>
          <AppLink to="/login" className="st-btn lg sl-btn-line">Já tenho acesso</AppLink>
        </div>
      </div>
      <span className="sl-band-art b" aria-hidden="true" />
    </div>
  </section>
);

export default Closing;
