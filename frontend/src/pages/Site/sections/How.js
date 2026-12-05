import React, { useState } from "react";

import { ArrowRight } from "lucide-react";

import { useAutoStep, useInView } from "../motion";

// "Como funciona": four cards side by side, joined by arrows that light up as the steps pass (like the connected steps of the Alcy page). The highlighted card moves forward by itself with a bar that
// fills; the mouse (or a tap, or the keyboard) takes the highlight to a card and holds it there.

const STEPS = [
  ["Conecte seus canais", "Ligue o número do WhatsApp Business, o Instagram, o Messenger e o Telegram.", ["WhatsApp Business oficial", "Instagram, Messenger e Telegram", "Polos, equipes e horários"]],
  ["Ensine a assistente", "Cadastre os cursos, envie as grades e os textos da instituição e ajuste o jeito de falar.", ["Cursos e grades cadastrados", "Textos aprovados pela equipe", "O que a equipe ensina vale na hora"]],
  ["Teste antes de ligar", "Converse como se fosse um lead e corrija o que não ficou bom antes de atender de verdade.", ["Converse como se fosse um lead", "Veja cada decisão da assistente", "Nada é enviado a ninguém"]],
  ["Acompanhe e melhore", "Veja o funil, a qualidade do atendimento e as perguntas que a assistente não soube responder.", ["Funil de matrículas", "Qualidade do atendimento", "Dúvidas viram conhecimento"]],
];
const STEP_MS = 5200;

const How = () => {
  const [ref, inView] = useInView(0.2);
  const [hold, setHold] = useState(false);
  const [on, go] = useAutoStep(STEPS.length, STEP_MS, inView && !hold);
  const pick = (k) => { go(k); setHold(true); };
  return (
    <section id="como-funciona" className={`sl-how sl-loop ${inView ? "on" : ""}`} ref={ref}>
      <div className="st-wrap">
        <div className="sl-rv sl-head">
          <span className="sl-eb">Como funciona</span>
          <h2 className="sl-h2">Comece em quatro passos</h2>
          <p className="sl-sub">Os passos avançam sozinhos. Passe o mouse ou toque em um para ver com calma.</p>
        </div>
        <div className="sl-how-g sl-rv">
          {STEPS.map(([t, d, checks], k) => (
            <React.Fragment key={t}>
            {k > 0 && <span className={`sl-how-arrow ${k <= on ? "on" : ""}`} aria-hidden="true"><ArrowRight size={16} /></span>}
            <button
              type="button"
              className={`sl-plan ${on === k ? "on" : ""} ${k < on ? "done" : ""}`}
              aria-current={on === k ? "step" : undefined}
              onMouseEnter={() => pick(k)}
              onMouseLeave={() => setHold(false)}
              onFocus={() => pick(k)}
              onBlur={() => setHold(false)}
              onClick={() => pick(k)}
            >
              <span className="sl-plan-badge">Passo 0{k + 1}</span>
              <span className="sl-plan-n" aria-hidden="true">0{k + 1}</span>
              <span className="sl-plan-t">{t}</span>
              <span className="sl-plan-d">{d}</span>
              <span className="sl-plan-div" aria-hidden="true" />
              {checks.map((c) => <span key={c} className="sl-plan-ck">{c}</span>)}
              <span className="sl-plan-bar" aria-hidden="true"><i key={`${k}-${on}`} style={{ animationDuration: `${STEP_MS}ms`, animationPlayState: hold ? "paused" : undefined }} /></span>
            </button>
            </React.Fragment>
          ))}
        </div>
      </div>
    </section>
  );
};

export default How;
