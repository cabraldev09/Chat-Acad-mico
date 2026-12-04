import React, { useState } from "react";

import { InstagramBrand, MessengerBrand, TelegramBrand, WhatsAppBrand } from "../../../icons/brands";
import { useAutoStep, useInView } from "../motion";

// "Como funciona": the steps move forward by themselves with a bar that fills; the mouse (or a tap) takes the bar to a step and holds it there.
// The panel on the side shows the scene of the step.

const STEPS = [
  ["Conecte seus canais", "Ligue o número do WhatsApp Business, o Instagram, o Messenger e o Telegram. Cadastre polos, equipe e horários de atendimento."],
  ["Ensine a assistente", "Cadastre os cursos, envie as grades e os textos da instituição e ajuste o jeito de falar. O que a equipe ensina por conversa vale na próxima resposta."],
  ["Teste antes de ligar", "Converse como se fosse um lead, veja o que a assistente decidiu em cada mensagem e corrija o que não ficou bom. Nada é enviado a ninguém."],
  ["Acompanhe e melhore", "Veja o funil, a qualidade do atendimento e as perguntas que ela não soube responder. O que a equipe responde vira conhecimento."],
];
const STEP_MS = 5200;

const Bars = ({ rows, unit = "" }) => (
  <div className="sl-bars">
    {rows.map(([n, w]) => <div className="sl-bar" key={n}><span>{n}</span><i><b style={{ "--w": `${w}%` }} /></i><span>{w}{unit}</span></div>)}
  </div>
);

const Visual = ({ i }) => (
  <div className="sl-vis">
    <div className={`sl-v ${i === 0 ? "on" : ""}`}><span className="sl-big">01</span><b>Canais conectados</b>
      <div className="sl-conn">
        {[[WhatsAppBrand, "WhatsApp Business"], [InstagramBrand, "Instagram"], [MessengerBrand, "Messenger"], [TelegramBrand, "Telegram"]].map(([B, n], k) => (
          <div className="sl-cn" key={n}><B size={22} />{n}<small style={{ animationDelay: `${k * 0.4}s` }}>Conectado</small></div>
        ))}
      </div>
    </div>
    <div className={`sl-v ${i === 1 ? "on" : ""}`}><span className="sl-big">02</span><b>O que a assistente sabe</b>
      <Bars rows={[["Cursos cadastrados", 92], ["Grades enviadas", 78], ["Textos da instituição", 64], ["Regras de atendimento", 86]]} unit="%" />
      <small style={{ color: "#6b7d90" }}>Exemplo ilustrativo</small>
    </div>
    <div className={`sl-v ${i === 2 ? "on" : ""}`}><span className="sl-big">03</span><b>Modo de teste</b>
      <div className="sl-msgs" style={{ background: "#e9f4f2", borderRadius: 16, padding: 14 }}>
        <div className="sl-m r" style={{ animationDelay: "0s" }}>Oi</div>
        <div className="sl-m l" style={{ animationDelay: "1.2s" }}>Olá! Sou a assistente virtual. Essa seria a sua primeira graduação?</div>
        <div className="sl-m r" style={{ animationDelay: "2.6s" }}>Quero Pedagogia</div>
      </div>
      <span className="sl-live"><i />sem enviar nada a ninguém</span>
    </div>
    <div className={`sl-v ${i === 3 ? "on" : ""}`}><span className="sl-big">04</span><b>Funil de matrículas</b>
      <Bars rows={[["Novo lead", 88], ["Primeiro contato", 64], ["Qualificado", 41], ["Matrícula", 22]]} />
      <small style={{ color: "#6b7d90" }}>Exemplo ilustrativo</small>
    </div>
  </div>
);

const How = () => {
  const [ref, inView] = useInView(0.2);
  const [hold, setHold] = useState(false);
  const [on, go] = useAutoStep(STEPS.length, STEP_MS, inView && !hold);
  const pick = (k) => { go(k); setHold(true); };
  return (
    <section id="como-funciona" className={`sl-sec sl-loop ${inView ? "on" : ""}`} ref={ref}>
      <div className="sl-wrap">
        <div className="sl-rv"><span className="sl-eb">Como funciona</span><h2 className="sl-h2">Comece em quatro passos</h2><p className="sl-sub">Os passos avançam sozinhos. Passe o mouse ou toque em um para ver com calma.</p></div>
        <div className="sl-how">
          <div className="sl-steps">
            {STEPS.map(([t, d], k) => (
              <button
                key={t}
                type="button"
                className={`sl-step ${on === k ? "on" : ""} ${k < on ? "done" : ""}`}
                aria-current={on === k ? "step" : undefined}
                onMouseEnter={() => pick(k)}
                onMouseLeave={() => setHold(false)}
                onFocus={() => pick(k)}
                onBlur={() => setHold(false)}
                onClick={() => pick(k)}
              >
                <span className="sl-step-k">Passo 0{k + 1}</span>
                <span className="sl-step-t">{t}</span>
                <span className="sl-step-d">{d}</span>
                <span className="sl-step-bar" aria-hidden="true"><i key={`${k}-${on}`} style={{ animationDuration: `${STEP_MS}ms`, animationPlayState: hold ? "paused" : undefined }} /></span>
              </button>
            ))}
          </div>
          <div className="sl-how-l"><Visual i={on} /></div>
        </div>
      </div>
    </section>
  );
};

export default How;
