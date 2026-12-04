import React, { useState } from "react";

import { reduced, useAutoStep, useInView, useTilt } from "../motion";
import inbox from "../../../assets/site/inbox.webp";
import crm from "../../../assets/site/crm.webp";
import agent from "../../../assets/site/agent.webp";
import flows from "../../../assets/site/flows.webp";
import proposal from "../../../assets/site/proposal.webp";

// The system from the inside: tabs that change by themselves (with a bar of the time left) and the screen of each one, in a frame that
// leans toward the mouse. On a phone the tabs scroll sideways.

const SHOTS = [
  ["Caixa de entrada", "Contato, histórico e responsável de cada conversa, por polo, equipe e consultor.", inbox, "Caixa de entrada com as conversas dos leads e a janela de atendimento"],
  ["Proposta", "A proposta com a previsão de cada semestre até o fim do curso, pronta para enviar. Dados de exemplo.", proposal, "Estúdio da proposta com o formulário do curso e da turma ao lado do documento com a projeção por semestre"],
  ["Funil do CRM", "Cada lead na etapa em que está, com o responsável e a próxima ação.", crm, "Funil de captação do CRM com as colunas das etapas"],
  ["Teste da assistente", "O que a assistente decidiu em cada mensagem, antes de ligar para os leads.", agent, "Teste da assistente mostrando o que ela decidiu em cada mensagem"],
  ["Fluxos", "O roteiro do atendimento montado em blocos, sem programar.", flows, "Editor visual de fluxos de atendimento"],
];
const SHOT_MS = 6000;

const Gallery = () => {
  const [ref, inView] = useInView(0.25);
  const [hold, setHold] = useState(false);
  const [on, go] = useAutoStep(SHOTS.length, SHOT_MS, inView && !hold);
  const tilt = useTilt(5);
  const still = reduced();
  return (
    <section id="produto" className="sl-sec sl-gal-sec" ref={ref}>
      <div className="sl-wrap">
        <div className="sl-rv sl-center">
          <span className="sl-eb">Por dentro</span>
          <h2 className="sl-h2">Do primeiro contato à matrícula, na mesma tela</h2>
        </div>
        <div className="sl-tabs" role="tablist" aria-label="Telas do sistema">
          {SHOTS.map(([t], k) => (
            <button key={t} type="button" role="tab" id={`sl-tab-${k}`} aria-selected={on === k} aria-controls="sl-gal-panel" className={`sl-tab ${on === k ? "on" : ""}`} onClick={() => go(k)}>
              {t}
              <span className="sl-tab-bar" aria-hidden="true">{on === k && <i key={on} style={{ animationDuration: `${SHOT_MS}ms`, animationPlayState: hold || !inView ? "paused" : undefined, ...(still ? { width: "100%" } : {}) }} />}</span>
            </button>
          ))}
        </div>
        <div className="sl-gal sl-rv" id="sl-gal-panel" role="tabpanel" aria-labelledby={`sl-tab-${on}`} onMouseEnter={() => setHold(true)} onMouseLeave={() => setHold(false)}>
          <div className="sl-gal-frame" {...tilt}>
            <div className="sl-gal-bar" aria-hidden="true"><i /><i /><i /><span>{SHOTS[on][0]}</span></div>
            <div className="sl-gal-imgs">
              {SHOTS.map(([t, , src, alt], k) => <img key={t} src={src} alt={alt} className={on === k ? "on" : ""} aria-hidden={on !== k} loading={k ? "lazy" : "eager"} />)}
            </div>
          </div>
          <p className="sl-gal-cap">{SHOTS[on][1]}</p>
        </div>
      </div>
    </section>
  );
};

export default Gallery;
