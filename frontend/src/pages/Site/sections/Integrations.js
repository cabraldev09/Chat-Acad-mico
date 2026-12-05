import React from "react";
import { Banknote, BarChart3, Bot, CalendarDays, FileText, GraduationCap, Inbox, KanbanSquare, Lock, Megaphone, QrCode, Users, Workflow } from "lucide-react";

import { useInView } from "../motion";
import { MessengerBrand, TelegramBrand } from "../../../icons/brands";
import { WhatsApp3D, Instagram3D, Facebook3D } from "../../../icons/channels3d";
import symbol from "../../../assets/ingressa-symbol-white.svg";

// "Conecta tudo": a dark band with a small line (the mark and the five channels), the heading, and one strip with the parts of the system.
// The strip stops off screen, under the mouse and for reduced motion. The icons are decoration (aria-hidden).

const CHANNELS = [[WhatsApp3D, 26], [Instagram3D, 26], [Facebook3D, 24], [MessengerBrand, 22], [TelegramBrand, 22]];

// one strip, no repeated part (each word appears once; the track doubles the list only so the loop is seamless)
const PARTS = [[Bot, "IA"], [Inbox, "Caixa de entrada"], [KanbanSquare, "Funil"], [Workflow, "Fluxos"], [Megaphone, "Campanhas"], [GraduationCap, "Tutoria"], [FileText, "Boletos"], [Banknote, "Pix"], [QrCode, "QR Code"], [CalendarDays, "Agenda"], [Users, "Equipe"], [BarChart3, "Estatísticas"], [Lock, "Segurança"]];

const Strip = ({ items }) => (
  <div className="sl-marq" aria-hidden="true">
    <div className="sl-track sl-glass-track">
      {[...items, ...items].map(([I, label], k) => <span key={k} className="sl-gtile"><I size={20} />{label}</span>)}
    </div>
  </div>
);

const Integrations = () => {
  const [ref, on] = useInView(0);
  return (
    <section id="integracoes" className={`sl-int sl-orbit sl-loop ${on ? "on" : ""}`} ref={ref}>
      <div className="st-wrap">
        <div className="sl-orbit-mini" aria-hidden="true">
          <img src={symbol} alt="" />
          <i />
          {CHANNELS.map(([I, size], k) => <span key={k} className="sl-orbit-chan"><I size={size} /></span>)}
        </div>
        <div className="sl-orbit-head sl-rv">
          <span className="sl-pill">Como você ganha matrículas</span>
          <h2>Mais que atendimento. Você ganha <em>visão, ritmo e controle</em> sobre toda a matrícula.</h2>
          <p>Canais, cobrança com Pix e inteligência artificial no mesmo sistema, funcionando juntos, no ritmo do seu polo.</p>
          <a href="#recursos" className="st-btn p sm">Ver todos os recursos</a>
        </div>
      </div>
      <Strip items={PARTS} />
    </section>
  );
};

export default Integrations;
