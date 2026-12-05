import React from "react";
import { Banknote, BarChart3, Bot, CalendarDays, FileText, GraduationCap, Inbox, KanbanSquare, Lock, Megaphone, QrCode, Users, Workflow } from "lucide-react";

import { useInView } from "../motion";
import { MessengerBrand, TelegramBrand } from "../../../icons/brands";
import { WhatsApp3D, Instagram3D, Facebook3D } from "../../../icons/channels3d";
import symbol from "../../../assets/ingressa-symbol-white.svg";

// "Conecta tudo": on a dark field with the symbol of the platform faint behind it, the channels turn slowly around the logo in two rings
// (every icon stays upright), then two strips run in opposite directions with the parts of the system as glass tiles. Everything stops off
// screen, under the mouse and for reduced motion. The icons are decoration (aria-hidden); the heading says in words what they show.

const OUTER = [[WhatsApp3D, 46], [Instagram3D, 46], [Facebook3D, 42], [MessengerBrand, 30], [TelegramBrand, 30]];
const INNER = [[Bot, 24], [KanbanSquare, 24], [Banknote, 24], [Inbox, 24]];

const ROW_A = [[Bot, "IA"], [QrCode, "QR Code"], [FileText, "Boletos"], [KanbanSquare, "Funil"], [Workflow, "Fluxos"], [Megaphone, "Campanhas"], [GraduationCap, "Tutoria"], [BarChart3, "Estatísticas"]];
const ROW_B = [[Inbox, "Caixa de entrada"], [Banknote, "Pix"], [CalendarDays, "Agenda"], [Users, "Equipe"], [Lock, "Segurança"], [Bot, "Assistente"], [KanbanSquare, "CRM"], [Workflow, "Roteiros"]];

const Ring = ({ items, cls }) => (
  <div className={`sl-ring ${cls}`}>
    {items.map(([I, size], k) => (
      <span key={k} className="sl-orb" style={{ "--a": `${(360 / items.length) * k}deg` }}><span className="sl-orb-in"><span className="sl-orb-up"><I size={size} /></span></span></span>
    ))}
  </div>
);

const Strip = ({ items, rev }) => (
  <div className="sl-marq" aria-hidden="true">
    <div className={`sl-track sl-glass-track ${rev ? "rev" : ""}`}>
      {[...items, ...items].map(([I, label], k) => <span key={k} className="sl-gtile"><I size={20} />{label}</span>)}
    </div>
  </div>
);

const Integrations = () => {
  const [ref, on] = useInView(0);
  return (
    <section id="integracoes" className={`sl-int sl-orbit sl-loop ${on ? "on" : ""}`} ref={ref}>
      <img className="sl-orbit-bg" src={symbol} alt="" aria-hidden="true" />
      <div className="st-wrap">
        <div className="sl-orbit-stage" aria-hidden="true">
          <Ring items={OUTER} cls="outer" />
          <Ring items={INNER} cls="inner" />
          <span className="sl-orbit-core"><img src={symbol} alt="" /></span>
        </div>
        <div className="sl-orbit-head sl-rv">
          <span className="sl-pill">Como você ganha matrículas</span>
          <h2>Mais que atendimento. Você ganha <em>visão, ritmo e controle</em> sobre toda a matrícula.</h2>
          <p>Canais, cobrança com Pix e inteligência artificial no mesmo sistema, funcionando juntos, no ritmo do seu polo.</p>
          <a href="#recursos" className="st-btn p sm">Ver todos os recursos</a>
        </div>
      </div>
      <Strip items={ROW_A} />
      <Strip items={ROW_B} rev />
    </section>
  );
};

export default Integrations;
