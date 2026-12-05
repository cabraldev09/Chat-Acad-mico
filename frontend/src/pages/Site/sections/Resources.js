import React, { useState } from "react";
import { Inbox, Plug, Plus, Workflow } from "lucide-react";

import { contactHref } from "../config";
import { spot, useTilt } from "../motion";
import { InstagramBrand, MessengerBrand, TelegramBrand, WhatsAppBrand } from "../../../icons/brands";
import { WhatsApp3D, Instagram3D, Facebook3D } from "../../../icons/channels3d";
import GlassIcon from "../GlassIcon";

// "Canais e campanhas": large gradient cards, each with its own scene drawn in code (no screenshot: the real screens live only in the
// Gallery, from assets/site/screens.js, so a change in the system does not leave an old picture here). The round "+" opens the detail
// (three points and the call to see it in a demonstration). A light follows the mouse inside the card. Nothing here promises a result.
// Each part is told once: the assistant has its own band (Assistant), the students theirs (Analyses), the funnel and the goals theirs (Funnel).

const Channels = () => (
  <div className="sl-scn ch" aria-hidden="true">
    <span className="a"><WhatsApp3D size={84} /></span>
    <span className="b"><Instagram3D size={84} /></span>
    <span className="c"><Facebook3D size={72} /></span>
    <span className="d"><MessengerBrand size={36} /></span>
    <span className="e"><TelegramBrand size={36} /></span>
  </div>
);
// a drawn inbox: the queue with the channel of each conversation, and one open
const InboxMock = () => (
  <div className="sl-scn mk inbox" aria-hidden="true">
    <div className="sl-mk-list">
      {[[WhatsAppBrand, "Polo Centro", "on"], [InstagramBrand, "Polo Norte", ""], [TelegramBrand, "Polo Sul", ""], [MessengerBrand, "Polo Centro", ""]].map(([I, t, on], k) => (
        <span key={k} className={on}><I size={16} /><i /><small>{t}</small></span>
      ))}
    </div>
    <div className="sl-mk-chat"><p className="a" /><p className="z" /><p className="a s" /><span className="sl-mk-tag">Consultor do polo</span></div>
  </div>
);
// a drawn flow: blocks linked by lines
const FlowMock = () => (
  <div className="sl-scn mk flow" aria-hidden="true">
    <span className="n s">Mensagem recebida</span><i className="ln" />
    <span className="n">Pergunta o curso</span><i className="ln" />
    <span className="row"><span className="n">Já é aluno</span><span className="n b">Novo lead</span></span>
  </div>
);
// a drawn public form whose contact falls into the CRM with the origin marked
const FormMock = () => (
  <div className="sl-scn capt" aria-hidden="true">
    <div className="sl-scn mk form">
      <b>Quero saber mais</b>
      <span>Nome</span><i />
      <span>WhatsApp</span><i />
      <span>Curso de interesse</span><i />
      <em><u />Aceito o contato (LGPD)</em>
    </div>
    <GlassIcon icon={Plug} size={76} float />
    <div className="sl-scn mk lead"><b>Novo lead no CRM</b><small>Origem: formulário do site</small></div>
  </div>
);

const CARDS = [
  { id: "canais", wide: true, Icon: WhatsAppBrand, title: "Todos os canais", text: "WhatsApp, Instagram, Messenger e Telegram na mesma fila de atendimento.", scene: <Channels />,
    more: ["WhatsApp pelo número oficial da Meta ou por QR Code, e a conversa passa de um para o outro com o histórico", "Direct do Instagram e conversas da página no Messenger", "Bot do Telegram atendendo junto com os outros canais"] },
  { id: "caixa", Icon: Inbox, title: "Caixa de entrada", text: "Todos os canais numa fila só, separada por polo, equipe e consultor.", scene: <InboxMock />,
    more: ["Uma fila por polo, equipe e consultor", "Vários números do WhatsApp na mesma caixa, e um número com vários atendentes", "Passagem para outra pessoa sem perder o contexto"] },
  { id: "fluxos", Icon: Workflow, title: "Fluxos e campanhas", text: "Roteiros em blocos e envios só para quem aceitou receber.", scene: <FlowMock />,
    more: ["Roteiros montados em blocos", "Envio em massa só para quem aceitou", "Retomada de quem parou de responder"] },
  { id: "captacao", wide: true, Icon: Plug, title: "Captação e integrações", text: "Formulário público e conexão com as ferramentas que você já usa.", scene: <FormMock />,
    more: ["Formulário público com consentimento LGPD, que guarda a origem do lead", "Importação de leads por planilha CSV", "API com webhooks assinados para RD Station, Zapier e Make"] },
];

const Card = ({ c }) => {
  const [open, setOpen] = useState(false);
  const tilt = useTilt(3);
  return (
    <article className={`sl-big sl-rv ${c.wide ? "wide" : ""} ${open ? "open" : ""}`} onMouseMove={spot}>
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
        <span className="sl-pill dark">02 · Canais e campanhas</span>
        <h2 className="sl-h2">Todos os canais numa fila só, e as campanhas no mesmo lugar</h2>
        <p className="sl-sub">Conecte os canais que os seus futuros alunos já usam, organize as conversas por polo e consultor e fale com muitos de uma vez, só com quem aceitou.</p>
      </div>
      <div className="sl-big-g">{CARDS.map((c) => <Card key={c.id} c={c} />)}</div>
    </div>
  </section>
);

export default Resources;
