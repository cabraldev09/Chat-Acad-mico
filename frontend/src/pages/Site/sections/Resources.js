import React, { useState } from "react";
import { BarChart3, Bot, GraduationCap, Inbox, KanbanSquare, Plus, Workflow } from "lucide-react";

import { contactHref } from "../config";
import { spot, useTilt } from "../motion";
import { InstagramBrand, MessengerBrand, TelegramBrand, WhatsAppBrand } from "../../../icons/brands";
import { WhatsApp3D, Instagram3D, Facebook3D } from "../../../icons/channels3d";
import symbol from "../../../assets/ingressa-symbol-white.svg";
import inbox from "../../../assets/site/inbox.webp";
import crm from "../../../assets/site/crm.webp";
import agent from "../../../assets/site/agent.webp";
import flows from "../../../assets/site/flows.webp";

// "Canais e recursos": large gradient cards, each with its own scene over the faint symbol of the platform. The round "+" opens the detail
// (three points and the call to see it in a demonstration). A light follows the mouse inside the card. The pictures of the parts are real
// screens of the system with example data; the others are drawn. Nothing here promises a result, price or deadline.

const Channels = () => (
  <div className="sl-scn ch" aria-hidden="true">
    <span className="a"><WhatsApp3D size={84} /></span>
    <span className="b"><Instagram3D size={84} /></span>
    <span className="c"><Facebook3D size={72} /></span>
    <span className="d"><MessengerBrand size={36} /></span>
    <span className="e"><TelegramBrand size={36} /></span>
  </div>
);
const Shot = ({ src }) => <div className="sl-scn shot" aria-hidden="true"><img src={src} alt="" loading="lazy" /></div>;
const Glyph = ({ Icon, kind }) => (
  <div className={`sl-scn gl ${kind}`} aria-hidden="true">
    <span><Icon size={72} /></span>
    {kind === "st" ? <b><i /><i /><i /><i /><i /></b> : <b className="dots"><i /><i /><i /></b>}
  </div>
);

const CARDS = [
  { id: "canais", wide: true, Icon: WhatsAppBrand, title: "Todos os canais", text: "WhatsApp, Instagram, Messenger e Telegram na mesma fila de atendimento.", scene: <Channels />,
    more: ["WhatsApp pelo número oficial da Meta ou por QR Code", "Direct do Instagram e conversas da página no Messenger", "Bot do Telegram atendendo junto com os outros canais"] },
  { id: "caixa", Icon: Inbox, title: "Caixa de entrada", text: "Todos os canais numa fila só, separada por polo, equipe e consultor.", scene: <Shot src={inbox} />,
    more: ["Uma fila por polo, equipe e consultor", "Histórico da conversa no mesmo lugar", "Passagem para outra pessoa sem perder o contexto"] },
  { id: "ia", Icon: Bot, title: "Assistente de IA", text: "Atende a qualquer hora e passa para uma pessoa quando precisa.", scene: <Shot src={agent} />,
    more: ["Responde só com o que está cadastrado", "Uma pergunta por vez, no tom da instituição", "Entrega o lead com o resumo para o consultor"] },
  { id: "crm", Icon: KanbanSquare, title: "CRM e funil", text: "Cada lead com etapa, responsável, próxima ação e histórico.", scene: <Shot src={crm} />,
    more: ["Etapas do funil de matrículas", "Responsável e próxima ação em cada lead", "Histórico completo da conversa"] },
  { id: "fluxos", Icon: Workflow, title: "Fluxos e campanhas", text: "Roteiros em blocos e envios só para quem aceitou receber.", scene: <Shot src={flows} />,
    more: ["Roteiros montados em blocos", "Envio em massa só para quem aceitou", "Retomada de quem parou de responder"] },
  { id: "tutoria", Icon: GraduationCap, title: "Tutoria e retenção", text: "Cada aluno com o tutor certo e aviso de quem está se afastando.", scene: <Glyph Icon={GraduationCap} kind="tu" />,
    more: ["Aluno ligado ao tutor certo", "Aviso de quem ficou um tempo sem falar", "Lembrete de atividade e de prova"] },
  { id: "stats", wide: true, Icon: BarChart3, title: "Estatísticas", text: "Funil, motivos de perda, origem dos leads e qualidade do atendimento.", scene: <Glyph Icon={BarChart3} kind="st" />,
    more: ["Onde o lead converte e onde para", "Motivos de perda de matrícula", "Origem dos leads e qualidade do atendimento"] },
];

const Card = ({ c }) => {
  const [open, setOpen] = useState(false);
  const tilt = useTilt(3);
  return (
    <article className={`sl-big sl-rv ${c.wide ? "wide" : ""} ${open ? "open" : ""}`} onMouseMove={spot}>
      <img className="sl-big-bg" src={symbol} alt="" aria-hidden="true" />
      <div className="sl-big-pic" {...tilt}>{c.scene}</div>
      <button type="button" className="sl-plus" aria-expanded={open} aria-controls={`big-${c.id}`} aria-label={open ? `Fechar ${c.title}` : `Ver mais sobre ${c.title}`} onClick={() => setOpen((v) => !v)}><Plus size={20} /></button>
      <div className="sl-big-body">
        <h3>{c.title}</h3>
        <p>{c.text}</p>
      </div>
      <div className="sl-big-more" id={`big-${c.id}`} hidden={!open}>
        <ul>{c.more.map((m) => <li key={m}>{m}</li>)}</ul>
        <a href={contactHref(`Quero ver ${c.title} na demonstração`)} className="st-btn p sm">Ver na demonstração</a>
      </div>
    </article>
  );
};

const Resources = () => (
  <section id="recursos" className="sl-res">
    <div className="st-wrap">
      <div className="sl-rv sl-head">
        <span className="sl-pill dark">Feito para a sua operação</span>
        <h2 className="sl-h2">Todos os canais e todo o caminho até a matrícula</h2>
        <p className="sl-sub">Conecte os canais que os seus futuros alunos já usam e acompanhe cada conversa, do primeiro contato ao aluno matriculado e acompanhado pela tutoria.</p>
      </div>
      <div className="sl-big-g">{CARDS.map((c) => <Card key={c.id} c={c} />)}</div>
    </div>
  </section>
);

export default Resources;
