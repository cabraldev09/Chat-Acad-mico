import React from "react";
import { BarChart3, Bot, GraduationCap, Inbox, KanbanSquare, Workflow } from "lucide-react";

import { spot } from "../motion";
import { InstagramBrand, MessengerBrand, TelegramBrand, WhatsAppBrand } from "../../../icons/brands";
import { WhatsApp3D, Instagram3D } from "../../../icons/channels3d";

// the big icon of the WhatsApp and Instagram cards is the soft 3D one (the supplied images; Messenger and Telegram have none); the small badge keeps the flat brand glyph
const BIG = { wa: WhatsApp3D, ig: Instagram3D };
import inbox from "../../../assets/site/inbox.webp";
import crm from "../../../assets/site/crm.webp";
import agent from "../../../assets/site/agent.webp";
import flows from "../../../assets/site/flows.webp";

// "Canais e recursos": the four channels and the six parts of the system, one card each. The picture of a part is a real screen of the system
// with example data; the channels and the parts without a screen get a drawing. A light follows the mouse inside the card.

const CARDS = [
  [WhatsAppBrand, "WhatsApp", "Número oficial pela API da Meta ou por QR Code, com os modelos de mensagem aprovados.", null, "wa"],
  [InstagramBrand, "Instagram", "As mensagens do direct na mesma fila do atendimento.", null, "ig"],
  [MessengerBrand, "Messenger", "As conversas da página da instituição no mesmo lugar.", null, "ms"],
  [TelegramBrand, "Telegram", "O bot da instituição atendendo junto com os outros canais.", null, "tg"],
  [Inbox, "Caixa de entrada", "Todos os canais numa fila só, separada por polo, equipe e consultor.", inbox, ""],
  [Bot, "Assistente de IA", "Atende a qualquer hora e passa para uma pessoa quando precisa.", agent, ""],
  [KanbanSquare, "CRM e funil", "Cada lead com etapa, responsável, próxima ação e histórico.", crm, ""],
  [Workflow, "Fluxos e campanhas", "Roteiros em blocos e envios só para quem aceitou receber.", flows, ""],
  [GraduationCap, "Tutoria e retenção", "Cada aluno com o tutor certo e aviso de quem está se afastando.", null, "tu"],
  [BarChart3, "Estatísticas", "Funil, motivos de perda, origem dos leads e qualidade do atendimento.", null, "st"],
];

const Art = ({ Icon, kind }) => {
  const Big = BIG[kind] || Icon;
  return (
  <div className={`sl-art ${kind}`}>
    <span className="sl-art-big"><Big size={BIG[kind] ? 96 : 88} /></span>
    {kind === "st" && <span className="sl-art-bars"><i /><i /><i /><i /><i /></span>}
    {kind === "tu" && <span className="sl-art-dots"><i /><i /><i /></span>}
    {kind !== "st" && kind !== "tu" && <span className="sl-art-msgs"><i /><i /></span>}
  </div>
  );
};

const Resources = () => (
  <section id="recursos" className="sl-res">
    <div className="st-wrap">
      <div className="sl-rv sl-head">
        <span className="sl-eb">Canais e recursos</span>
        <h2 className="sl-h2">Todos os canais e todo o caminho até a matrícula</h2>
        <p className="sl-sub">Conecte os canais que os seus futuros alunos já usam e acompanhe cada conversa, do primeiro contato ao aluno matriculado e acompanhado pela tutoria.</p>
      </div>
      <div className="sl-res-g">
        {CARDS.map(([Icon, title, text, shot, kind]) => (
          <article key={title} className="sl-card sl-glow sl-rv" onMouseMove={spot}>
            <div className="sl-card-pic" aria-hidden="true">
              {shot ? <img src={shot} alt="" loading="lazy" /> : <Art Icon={Icon} kind={kind} />}
            </div>
            <div className="sl-card-body">
              <span className="sl-card-ic" aria-hidden="true"><Icon size={24} /></span>
              <h3>{title}</h3>
              <p>{text}</p>
            </div>
          </article>
        ))}
      </div>
    </div>
  </section>
);

export default Resources;
