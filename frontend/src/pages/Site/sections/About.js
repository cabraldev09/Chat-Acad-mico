import React, { useState } from "react";
import { Building2, Compass, Target } from "lucide-react";

import { spot, useTilt } from "../motion";
import { TOPICS } from "../topics";

// "Feita para quem mantém um polo": the five groups of the system (topics.js) in a switch of pills; under it one wide panel with the parts of
// the chosen group on the left and, on the right, the real screen of that group with the chosen part on a glass card over it. Nothing walks
// by itself: the person chooses. Below, what it is, for whom and what it solves. Only what the system does today: no price, deadline or result.

const BLOCKS = [
  [Compass, "O que é", "Atendimento por WhatsApp, Instagram, Messenger e Telegram, funil de matrículas, assistente virtual e tutoria, juntos no mesmo sistema."],
  [Building2, "Para quem é", "Para o mantenedor de polo de faculdade EAD ou semipresencial, que tem consultores, tutores e coordenação para organizar e metas de matrícula para bater."],
  [Target, "O que resolve", "Lead sem resposta fora do horário, matrícula que se perde no meio da conversa e meta do polo acompanhada em planilha."],
];

const GROUPS = TOPICS;
const COLORS = ["var(--h-2f6bff)", "var(--h-22c55e)", "var(--h-f59e0b)", "var(--h-ec4899)", "var(--h-8b5cf6)"];

const About = () => {
  const [gi, setGi] = useState(0);
  const [ii, setIi] = useState(0);
  const tilt = useTilt(4);
  const g = GROUPS[gi];
  const [Icon, title, text, tags] = g.items[Math.min(ii, g.items.length - 1)];
  const choose = (n) => { setGi(n); setIi(0); };
  return (
    <section id="plataforma" className="sl-about dk" style={{ "--c": COLORS[gi] }}>
      <div className="st-wrap">
        <div className="sl-head sl-rv">
          <h2 className="sl-h2">Feita para quem mantém um polo de EAD e semipresencial</h2>
          <p className="sl-sub">Do primeiro contato do futuro aluno à matrícula e ao acompanhamento do estudante, o seu polo trabalha num painel só, com a sua equipe e as suas universidades.</p>
        </div>

        <div className="sl-ax-tabs sl-rv" role="tablist" aria-label="Tudo o que o mantenedor tem">
          {GROUPS.map((t, n) => (
            <button key={t.slug} type="button" role="tab" id={`ax-t${n}`} aria-selected={n === gi} aria-controls={`ax-p${n}`} className={n === gi ? "on" : ""} style={{ "--c": COLORS[n] }} onClick={() => choose(n)}>
              <span className="i" aria-hidden="true"><t.Icon size={18} /></span>{t.title}
            </button>
          ))}
        </div>

        <div className="sl-ax sl-rv" onMouseMove={spot}>
          <div className="sl-ax-side">
            <p className="sl-ax-line">{g.line}</p>
            {GROUPS.map((t, n) => (
              <div key={t.slug} role="tabpanel" id={`ax-p${n}`} aria-labelledby={`ax-t${n}`} hidden={n !== gi} className="sl-ax-list">
                {t.items.map(([Ic, it, p], k) => (
                  <button key={it} type="button" className={n === gi && k === ii ? "on" : ""} aria-pressed={n === gi && k === ii} onClick={() => setIi(k)}>
                    <span className="i" aria-hidden="true"><Ic size={18} /></span>
                    <b>{it}</b>
                    <small>{p}</small>
                  </button>
                ))}
              </div>
            ))}
            <a href={`/site/${g.slug}`} className="sl-ax-more">Ver tudo de {g.title}<span aria-hidden="true">›</span></a>
          </div>

          <div className="sl-ax-vis">
            <div className="sl-ax-shot" aria-hidden="true" {...tilt}>
              <div className="bar"><i /><i /><i /><span>{g.title}</span></div>
              {g.shot ? <img src={g.shot} alt="" loading="lazy" /> : (
                <div className="draw">{g.items.map(([Ic, it, , tg]) => <div key={it}><span><Ic size={18} /></span><b>{it}</b><em>{tg[0]}</em></div>)}<small>Exemplo ilustrativo</small></div>
              )}
            </div>
            <div className="sl-ax-card" key={`${gi}-${ii}`} aria-live="polite">
              <span className="sl-ax-ic" aria-hidden="true"><Icon size={26} /></span>
              <h3>{title}</h3>
              <p>{text}</p>
              <ul>{tags.map((t) => <li key={t}>{t}</li>)}</ul>
              <a href={`/site/${g.slug}`} className="sl-ax-more sm">Ver tudo de {g.title}<span aria-hidden="true">›</span></a>
            </div>
          </div>
        </div>

        <dl className="sl-about-strip sl-rv">
          {BLOCKS.map(([I, t, p]) => (<div key={t}><span className="i" aria-hidden="true"><I size={20} /></span><dt>{t}</dt><dd>{p}</dd></div>))}
        </dl>
      </div>
    </section>
  );
};

export default About;
