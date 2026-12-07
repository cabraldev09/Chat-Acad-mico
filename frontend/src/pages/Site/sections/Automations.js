import React, { useState } from "react";
import { Banknote, BarChart3, BellRing, Building2, Globe, LayoutTemplate, RotateCcw, Target, Wallet } from "lucide-react";

import { contactHref } from "../config";
import { spot, useInView } from "../motion";
import { InstagramBrand, WhatsAppBrand } from "../../../icons/brands";

// "O polo no automático": the routines the system runs by itself, from the first contact to the money in the account, in one grid of cards
// with a light each. The chips above filter by area. The small scenes are drawings (aria-hidden, "Exemplo ilustrativo"): no real name, value
// or result. Every card is something the system does today (docs: AGENTE-COMERCIAL, BOLETOS, ANALYTICS, PROPOSTA, páginas do polo).

const AREAS = [["todos", "Tudo"], ["captacao", "Captação"], ["alunos", "Alunos"], ["dinheiro", "Cobrança e renda"], ["gestao", "Gestão"]];

const Capture = () => (
  <div className="sl-au-scn cap" aria-hidden="true">
    <div className="pg"><b>Página do polo</b><i /><i /><span>Quero me inscrever</span></div>
    <div className="ar"><i /></div>
    <div className="crm"><b>CRM</b><div className="col"><em>Novo lead</em><div className="lead"><i />Origem: página do polo</div></div></div>
    <small>Exemplo ilustrativo</small>
  </div>
);

const Pay = () => (
  <div className="sl-au-scn pay" aria-hidden="true">
    <div className="bill"><b>Taxa de matrícula</b><span>boleto com Pix</span><em>Paga</em></div>
    <div className="split"><i /><i /></div>
    <div className="acc"><span><Wallet size={16} />Conta do consultor<small>repasse na hora</small></span><span><Building2 size={16} />Conta do polo<small>fica com o restante</small></span></div>
    <small>Exemplo ilustrativo</small>
  </div>
);

const Ring = () => (
  <div className="sl-au-scn ring" aria-hidden="true">
    <svg viewBox="0 0 120 120"><circle cx="60" cy="60" r="48" className="bg" /><circle cx="60" cy="60" r="48" className="fg" /></svg>
    <b>Meta do semestre</b>
  </div>
);

const Bars = () => (
  <div className="sl-au-scn bars" aria-hidden="true">
    {["Pedagogia", "Administração", "Enfermagem", "Psicologia"].map((c, i) => <div key={c} style={{ "--w": `${92 - i * 17}%`, "--d": `${i * 0.12}s` }}><span>{c}</span><i /></div>)}
  </div>
);

const Origin = () => (
  <div className="sl-au-scn orig" aria-hidden="true">
    <span className="o1"><InstagramBrand size={18} />Instagram</span>
    <span className="o2"><WhatsAppBrand size={18} />WhatsApp</span>
    <span className="o3"><Globe size={16} />Página do polo</span>
  </div>
);

const Chat = () => (
  <div className="sl-au-scn chat" aria-hidden="true">
    <p className="r">Vou pensar e te aviso</p>
    <p className="l">Oi, passando para saber se ficou alguma dúvida sobre o curso</p>
    <p className="r">Ficou sim, quero continuar</p>
  </div>
);

const Plan = () => (
  <div className="sl-au-scn plan" aria-hidden="true">
    <b>Proposta de bolsa<em>até a formatura</em></b>
    {["1º semestre", "2º semestre", "3º semestre", "4º semestre"].map((x, i) => <div key={x} style={{ "--d": `${i * 0.15}s`, "--w": `${54 + i * 9}%` }}><span>{x}</span><i /></div>)}
  </div>
);

const Notices = () => (
  <div className="sl-au-scn note" aria-hidden="true">
    {[["Lembrete de prova", "Tutoria"], ["Atividade da semana", "Tutoria"], ["Aviso para a turma", "Lista"]].map(([t, w], i) => (
      <div key={t} style={{ "--d": `${i * 0.35}s` }}><i /><span><b>{t}</b><small>{w}</small></span><em>Enviado</em></div>
    ))}
  </div>
);

const Polos = () => (
  <div className="sl-au-scn polo" aria-hidden="true">
    {["Polo Centro", "Polo Norte", "Polo Sul"].map((x, i) => <div key={x} style={{ "--w": `${78 - i * 18}%`, "--d": `${i * 0.15}s` }}><span>{x}</span><i /></div>)}
  </div>
);

// every card: a small screen on top (drawn, aria-hidden), the title with a small icon and one line. One accent color for the whole grid.
const CARDS = [
  { id: "captura", area: "captacao", wide: true, Icon: LayoutTemplate, title: "Página de captação que cai direto no CRM", text: "Cada polo tem a sua página com formulário. O lead entra no funil na hora, com a origem guardada, e o consultor já pode atender.", Scene: Capture },
  { id: "proposta", area: "captacao", Icon: Banknote, title: "Proposta personalizada até o fim do curso", text: "A mensalidade de cada semestre até a formatura. O aluno entra sabendo quanto vai pagar.", Scene: Plan },
  { id: "followup", area: "captacao", Icon: RotateCcw, title: "Follow-up e recuperação de lead", text: "Quem parou de responder recebe a retomada no tempo certo, e quem volta cai de novo com o consultor.", Scene: Chat },
  { id: "avisos", area: "alunos", Icon: BellRing, title: "Avisos de provas, atividades e em massa", text: "Lembretes pelo número da tutoria e avisos para listas inteiras, só para quem aceitou receber.", Scene: Notices },
  { id: "metas", area: "gestao", Icon: Target, title: "Metas que dão propósito ao time", text: "A meta do semestre vira o ritmo da semana, e cada consultor vê o próprio desempenho.", Scene: Ring },
  { id: "cobranca", area: "dinheiro", wide: true, Icon: Wallet, title: "Cobrança automatizada e mais renda para o polo e o consultor", text: "O boleto com Pix sai da conversa e o pagamento é confirmado sozinho. Se o polo repassar um valor, ele cai na hora na conta do consultor, sem planilha de comissão.", Scene: Pay },
  { id: "polos", area: "gestao", Icon: Building2, title: "Gestão dos polos", text: "Matrículas, taxa paga, consultores e leads sem dono de cada polo, lado a lado.", Scene: Polos },
  { id: "cursos", area: "gestao", Icon: BarChart3, title: "Cursos mais vendidos", text: "Quais cursos matriculam mais em cada polo e período.", Scene: Bars },
  { id: "origem", area: "gestao", wide: true, Icon: Globe, title: "Origem dos leads", text: "De qual canal ou campanha veio cada lead, e qual origem matricula mais.", Scene: Origin },
];

const Automations = () => {
  const [area, setArea] = useState("todos");
  const [ref, on] = useInView(0);
  const shown = CARDS.filter((c) => area === "todos" || c.area === area);
  return (
    <section id="automacoes" className={`sl-au dk sl-loop ${on ? "on" : ""}`} ref={ref}>
      <div className="st-wrap">
        <div className="sl-head sl-rv">
          <h2 className="sl-h2">O polo no automático, do lead ao dinheiro na conta</h2>
          <p className="sl-sub">Captação, avisos, cobrança e metas rodando sozinhos, para o time gastar o tempo com o que matricula.</p>
        </div>
        <div className="sl-au-tabs" role="group" aria-label="Filtrar por área">
          {AREAS.map(([k, label]) => <button type="button" key={k} aria-pressed={area === k} className={area === k ? "on" : ""} onClick={() => setArea(k)}>{label}</button>)}
        </div>
        <div className="sl-au-g">
          {shown.map(({ id, wide, Icon, title, text, Scene }) => (
            <article key={`${area}-${id}`} className={`sl-au-c ${wide ? "wide" : ""}`} onMouseMove={spot}>
              <div className="sl-au-vis"><Scene /></div>
              <div className="sl-au-body">
                <h3><Icon size={18} aria-hidden="true" />{title}</h3>
                <p>{text}</p>
              </div>
            </article>
          ))}
        </div>
        <div className="sl-au-cta"><a href={contactHref("Quero ver as automações na demonstração")} className="st-btn p">Ver as automações funcionando</a></div>
      </div>
    </section>
  );
};

export default Automations;
