import React from "react";

import { Arrow } from "../Shell";
import { topicOf } from "../topics";
import { BrandRow } from "./Integrations";

// "Postagens automáticas": the posts of the polo scheduled on Instagram, the Facebook Page and TikTok (docs/PUBLICACOES.md). The points come
// from the "redes" subject (topics.js), so the home page and its page never say different things. No reach or like numbers: the system
// does not show them.
const Posts = () => {
  const t = topicOf("redes");
  return (
    <section id="postagens" className="lx-sec" aria-labelledby="posts-title">
      <div className="st-wrap lx-posts">
        <div className="lx-posts-copy sl-rv">
          <p className="lx-eyebrow">Postagens automáticas</p>
          <h2 className="lx-h2" id="posts-title">As redes do polo em dia, sem depender de alguém lembrar de postar</h2>
          <p className="lx-sub">{t.sub}</p>
          <BrandRow ids={t.brands} label="Redes em que o sistema publica" />
          <ul className="lx-points">
            {t.items.map(([Icon, title, text]) => (
              <li key={title}><span className="lx-ic sm" aria-hidden="true"><Icon size={16} /></span><div><b>{title}</b><span>{text}</span></div></li>
            ))}
          </ul>
          <a href="/site/redes" className="lx-link">Ver detalhes das postagens<Arrow /></a>
        </div>
        <figure className="lx-shot lx-posts-shot sl-rv">
          <img src={t.shot} alt="Tela de Publicações com a semana de postagens agendadas, dados de exemplo" loading="lazy" width="1600" height="1000" />
        </figure>
      </div>
    </section>
  );
};

export default Posts;
