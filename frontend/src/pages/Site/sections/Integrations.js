import React from "react";
import { BarChart3, Bot, CalendarDays, FileText, GraduationCap, Inbox, KanbanSquare, Lock, Megaphone, QrCode, Users, Workflow } from "lucide-react";

import { useInView } from "../motion";
import { MessengerBrand, TelegramBrand } from "../../../icons/brands";
import { WhatsApp3D, Instagram3D, Facebook3D } from "../../../icons/channels3d";

// The strip of what is connected: the channels in their colors and the parts of the system as app icons. It runs slowly while on screen and
// stops under the mouse; the heading below says in words what the icons show.

const TILES = [
  [WhatsApp3D, "d3"], [Bot, "c1"], [QrCode, "c2"], [Instagram3D, "d3"], [FileText, "c3"], [KanbanSquare, "c4"],
  [Facebook3D, "d3"], [Workflow, "c5"], [Megaphone, "c6"], [MessengerBrand, "brand"], [GraduationCap, "c7"], [BarChart3, "c8"],
  [TelegramBrand, "brand"], [Inbox, "c1"], [CalendarDays, "c3"], [Users, "c5"], [Lock, "c2"],
];

const Integrations = () => {
  const [ref, on] = useInView(0);
  return (
    <section id="integracoes" className={`sl-int sl-loop ${on ? "on" : ""}`} ref={ref}>
      <div className="sl-marq" aria-hidden="true">
        <div className="sl-track">
          {[...TILES, ...TILES].map(([I, kind], k) => <span key={k} className={`sl-tile ${kind}`}><I size={kind === "d3" ? 54 : kind === "brand" ? 34 : 28} /></span>)}
        </div>
      </div>
      <div className="st-wrap sl-int-call sl-rv">
        <h2>Canais, cobrança com Pix e inteligência artificial no mesmo sistema</h2>
        <a href="#recursos" className="st-btn p sm">Ver todos os recursos</a>
      </div>
    </section>
  );
};

export default Integrations;
