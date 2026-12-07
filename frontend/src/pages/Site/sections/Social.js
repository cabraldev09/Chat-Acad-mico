import React from "react";
import { CalendarDays, CheckCircle2, Heart, Image, MessageCircle, Send } from "lucide-react";

import { contactHref } from "../config";
import { spot, useAutoStep, useInView } from "../motion";
import { Instagram3D, Facebook3D } from "../../../icons/channels3d";

// "Postagens automáticas": the posts of the polo scheduled on a calendar and published by themselves on Instagram and on the Facebook page.
// On the right a drawn scene: the days of the week pass, the post of the day goes from "Agendado" to "Publicado", with the two networks
// floating around. Decoration only (aria-hidden, "Exemplo ilustrativo").

const POINTS = [
  [CalendarDays, "Calendário da semana", "Rascunhos e posts agendados de cada polo num lugar só."],
  [Image, "Do jeito de cada rede", "Imagem, carrossel, reels e story no Instagram; foto, álbum ou vídeo na Página do Facebook."],
  [Send, "Publica sozinho na hora marcada", "E já escreve o primeiro comentário, sem ninguém precisar estar on-line."],
  [MessageCircle, "Comentário vira conversa", "Quem comenta o post pode cair no atendimento, com a resposta pronta."],
];

const DAYS = ["Seg", "Ter", "Qua", "Qui", "Sex", "Sáb", "Dom"];

const Scene = () => {
  const [ref, on] = useInView(0.2);
  const [d] = useAutoStep(DAYS.length, 1800, on);
  return (
    <div className="sl-so-vis" ref={ref} aria-hidden="true">
      <span className="sl-so-ring r1" /><span className="sl-so-ring r2" />
      <span className="sl-so-ic ig"><Instagram3D size={92} /></span>
      <span className="sl-so-ic fb"><Facebook3D size={78} /></span>
      <div className="sl-so-cal">{DAYS.map((x, i) => <span key={x} className={i === d ? "on" : i < d ? "done" : ""}>{x}<i /></span>)}</div>
      <div className="sl-so-post" key={d}>
        <div className="top"><span className="av" /><b>seu polo</b><em className="st">Publicado<CheckCircle2 size={14} /></em></div>
        <div className="art"><b>Inscrições abertas</b><span>Graduação EAD e semipresencial</span></div>
        <div className="act"><Heart size={18} /><MessageCircle size={18} /><Send size={18} /></div>
        <i /><i />
      </div>
      <small className="sl-so-note">Exemplo ilustrativo</small>
    </div>
  );
};

const Social = () => (
  <section id="postagens" className="sl-so dk" onMouseMove={spot}>
    <div className="st-wrap sl-so-in">
      <div className="sl-so-txt sl-rv">
        <span className="sl-so-nets"><Instagram3D size={30} /><Facebook3D size={28} />Instagram e Facebook</span>
        <h2 className="sl-h2">Postagens automáticas nas redes do polo</h2>
        <p className="sl-sub">Monte a semana de posts uma vez. O sistema publica no Instagram e na Página do Facebook na hora marcada, e quem comenta vira conversa no atendimento.</p>
        <ul className="sl-so-list">
          {POINTS.map(([Icon, t, x]) => <li key={t}><span className="ic"><Icon size={20} aria-hidden="true" /></span><strong>{t}</strong><span>{x}</span></li>)}
        </ul>
        <a href={contactHref("Quero ver as postagens automáticas na demonstração")} className="st-btn p">Ver as postagens na demonstração</a>
      </div>
      <Scene />
    </div>
  </section>
);

export default Social;
