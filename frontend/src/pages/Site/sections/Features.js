import React, { useRef, useState } from "react";

import { Arrow } from "../Shell";
import { TOPICS } from "../topics";
import { BrandRow } from "./Integrations";

// "Recursos": one tab per area of the system (topics.js). Each tab shows the main points and a real screen with example data, and leads to
// the page of the area. Arrow keys move between the tabs (WAI-ARIA tabs); on the phone the tabs slide sideways with the finger.
const Features = () => {
  const [on, setOn] = useState(0);
  const tabs = useRef([]);
  const key = (e) => {
    const n = TOPICS.length;
    const go = { ArrowRight: on + 1, ArrowLeft: on - 1, Home: 0, End: n - 1 }[e.key];
    if (go === undefined) return;
    e.preventDefault();
    const k = (go + n) % n;
    setOn(k);
    if (tabs.current[k]) tabs.current[k].focus();
  };
  const t = TOPICS[on];
  return (
    <section id="recursos" className="lx-sec">
      <div className="st-wrap">
        <header className="lx-head sl-rv">
          <p className="lx-eyebrow">Recursos</p>
          <h2 className="lx-h2">Tudo o que o polo usa, num sistema só</h2>
        </header>
        <div className="lx-tabs sl-rv" role="tablist" aria-label="Áreas do sistema" onKeyDown={key}>
          {TOPICS.map((x, i) => (
            <button
              key={x.slug}
              ref={(el) => { tabs.current[i] = el; }}
              type="button"
              role="tab"
              id={`tab-${x.slug}`}
              aria-selected={i === on}
              aria-controls={`painel-${x.slug}`}
              tabIndex={i === on ? 0 : -1}
              className="lx-tab"
              onClick={() => setOn(i)}
            >
              <x.Icon size={18} aria-hidden="true" />{x.title}
            </button>
          ))}
        </div>
        <div className="lx-panel sl-rv" role="tabpanel" id={`painel-${t.slug}`} aria-labelledby={`tab-${t.slug}`} key={t.slug}>
          <div className="lx-panel-copy">
            <h3>{t.h1}</h3>
            <p>{t.sub}</p>
            <ul className="lx-points">
              {t.items.slice(0, 4).map(([Icon, title, text]) => (
                <li key={title}><span className="lx-ic sm" aria-hidden="true"><Icon size={16} /></span><div><b>{title}</b><span>{text}</span></div></li>
              ))}
            </ul>
            {t.brands ? <BrandRow ids={t.brands} label={`Plataformas de ${t.title}`} size={18} /> : null}
            <a href={`/site/${t.slug}`} className="lx-link">Ver detalhes de {t.title}<Arrow /></a>
          </div>
          <div className="lx-shot" aria-hidden={t.shot ? undefined : "true"}>
            {t.shot ? <img src={t.shot} alt={`Tela de ${t.title} com dados de exemplo`} loading="lazy" width="1600" height="1000" /> : <span className="lx-shot-ic"><t.Icon size={64} /></span>}
          </div>
        </div>
      </div>
    </section>
  );
};

export default Features;
