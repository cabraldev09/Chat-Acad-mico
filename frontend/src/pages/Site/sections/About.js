import React, { useState } from "react";

import { spot, useAutoStep, useInView } from "../motion";
import { TOPICS } from "../topics";

// "O que é a Plataforma Ingressa": right after the opening, for who maintains a polo of an EAD or semi-presencial college. Only what the
// system does today (docs: ANALYTICS, UNIVERSIDADES, COBRANCA-REVENDA, AGENTE-COMERCIAL, WHATSAPP-NUMEROS, BOLETOS): no price, deadline or result is promised here.

const BLOCKS = [
  ["O que é", "Atendimento por WhatsApp, Instagram, Messenger e Telegram, funil de matrículas, assistente virtual e tutoria, juntos no mesmo sistema."],
  ["Para quem é", "Para o mantenedor de polo de faculdade EAD ou semipresencial, que tem consultores, tutores e coordenação para organizar e metas de matrícula para bater."],
  ["O que resolve", "Lead sem resposta fora do horário, matrícula que se perde no meio da conversa e meta do polo acompanhada em planilha."],
];

// everything the owner gets, in five short groups (topics.js: the same groups have a page each)
const GROUPS = TOPICS;

const FLAT = GROUPS.flatMap((g, gi) => g.items.map((it) => ({ gi, it })));
const FIRST = GROUPS.map((g, gi) => FLAT.findIndex((x) => x.gi === gi));

// the owner explores by group (tabs) and by feature; it also walks by itself while on screen, until a person chooses
const About = () => {
  const [ref, on] = useInView(0.25);
  const [paused, setPaused] = useState(false);
  const [i, setI] = useAutoStep(FLAT.length, 5500, on && !paused);
  const pick = (n) => { setPaused(true); setI(n); };
  const { gi, it } = FLAT[i];
  const [Icon, title, text, tags] = it;
  return (
    <section id="plataforma" className="sl-about">
      <div className="st-wrap">
        <div className="sl-head sl-rv">
          <h2 className="sl-h2">Feita para quem mantém um polo de EAD e semipresencial</h2>
          <p className="sl-sub">Do primeiro contato do futuro aluno à matrícula e ao acompanhamento do estudante, o seu polo trabalha num painel só, com a sua equipe e as suas universidades.</p>
        </div>
        <dl className="sl-about-strip sl-rv">
          {BLOCKS.map(([t, p]) => (<div key={t}><dt>{t}</dt><dd>{p}</dd></div>))}
        </dl>
        <div className="sl-ax sl-rv" ref={ref} onMouseEnter={() => setPaused(true)} aria-label="Tudo o que o mantenedor tem">
          <div className="sl-ax-tabs" role="tablist" aria-orientation="vertical">
            {GROUPS.map((g, n) => (
              <button key={g.title} type="button" role="tab" id={`ax-t${n}`} aria-selected={n === gi} aria-controls={`ax-p${n}`} className={n === gi ? "on" : ""} onClick={() => pick(FIRST[n])}>
                <span>{g.title}</span><em>{g.items.length}</em>
              </button>
            ))}
          </div>
          <div className="sl-ax-stage">
            {GROUPS.map((g, n) => (
              <div key={g.title} role="tabpanel" id={`ax-p${n}`} aria-labelledby={`ax-t${n}`} hidden={n !== gi} className="sl-ax-list">
                {g.items.map(([Ic, t, p]) => {
                  const idx = FLAT.findIndex((x) => x.it[1] === t);
                  return (
                    <button key={t} type="button" className={idx === i ? "on" : ""} aria-pressed={idx === i} onClick={() => pick(idx)} onMouseMove={spot}>
                      <span aria-hidden="true"><Ic size={18} /></span><b>{t}</b><small className="sr-only">{p}</small>
                    </button>
                  );
                })}
              </div>
            ))}
            <div className="sl-ax-card" key={i} aria-live="polite">
              <span className="sl-ax-ic" aria-hidden="true"><Icon size={30} /></span>
              <h3>{title}</h3>
              <p>{text}</p>
              <ul>{tags.map((t) => <li key={t}>{t}</li>)}</ul>
              <a href={`/site/${GROUPS[gi].slug}`} className="sl-ax-more">Ver tudo de {GROUPS[gi].title}<span aria-hidden="true">›</span></a>
              {!paused && <i className="sl-ax-bar" style={{ animationDuration: "5500ms" }} />}
            </div>
            <div className="sl-ax-nav">
              <button type="button" onClick={() => pick((i + FLAT.length - 1) % FLAT.length)} aria-label="Anterior">‹</button>
              <span>{i + 1} / {FLAT.length}</span>
              <button type="button" onClick={() => pick((i + 1) % FLAT.length)} aria-label="Próximo">›</button>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};

export default About;
