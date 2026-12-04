import React from "react";

import { AppLink } from "../Shell";
import { contactHref } from "../config";
import { Marquee } from "../motion";

// The close: a big line, a strip of what the system does, and the last call.

const WORDS = ["Caixa de entrada", "Assistente de IA", "CRM de matrículas", "Fluxos e campanhas", "Tutoria e retenção", "Estatísticas", "Portal do aluno"];

const Closing = () => (
  <section id="comecar" className="sl-sec sl-close">
    <div className="sl-wrap">
      <p className="sl-close-big sl-rv">Nenhuma conversa sem resposta. <span>Nenhum lead esquecido.</span></p>
    </div>
    <Marquee items={WORDS} className="sl-marq-words" render={(w) => <>{w}<em aria-hidden="true" /></>} />
    <div className="sl-wrap">
      <div className="sl-end sl-rv">
        <h2>Veja o seu atendimento de matrículas funcionando</h2>
        <p>Peça uma demonstração com os cursos e os polos da sua instituição.</p>
        <div className="sl-end-cta">
          <a href={contactHref()} className="st-btn sl-shine">Solicitar demonstração</a>
          <AppLink to="/login" className="st-btn sl-ghost">Já tenho acesso</AppLink>
        </div>
      </div>
    </div>
  </section>
);

export default Closing;
