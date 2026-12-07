import React from "react";
import { Filter, Gauge, Target, XCircle } from "lucide-react";

import { contactHref } from "../config";
import { spot, useInView } from "../motion";
import crm from "../../../assets/site/crm.webp";

// "Todo o funil, em um único lugar": a dark band. On the left, the real CRM screen in a window; on the right, the four things the manager
// reads, each card with a small drawn part of the screen (stages, filters, loss reasons, quality). The drawings carry no number, client or
// result: they are marked as example.

const Stages = () => (
  <div className="sl-fun-mini stages">{["Novo", "Em conversa", "Proposta", "Matrícula"].map((s) => <span key={s}><i />{s}</span>)}</div>
);
const Filters = () => (
  <div className="sl-fun-mini chips">{["Período", "Polo", "Consultor", "Canal"].map((s) => <span key={s}>{s}</span>)}</div>
);
const Reasons = () => (
  <div className="sl-fun-mini reasons"><div className="bar"><i /><i /><i /></div><p><span>Preço</span><span>Sem retorno</span><span>Outro curso</span></p></div>
);
const Quality = () => (
  <div className="sl-fun-mini gauge">
    <svg viewBox="0 0 120 64"><path className="t" d="M10 60a50 50 0 0 1 100 0" /><path className="v" d="M10 60a50 50 0 0 1 100 0" /></svg>
    <span>Leitura das conversas</span>
  </div>
);

const ITEMS = [
  [Filter, "Funil de desempenho", "Veja em que etapa cada lead está e onde a matrícula para.", Stages],
  [Target, "Filtros por polo e consultor", "Corte os dados por período, polo, consultor e canal.", Filters],
  [XCircle, "Motivos de perda", "Saiba por que o lead não matriculou, com o motivo registrado.", Reasons],
  [Gauge, "Qualidade do atendimento", "A IA observa as conversas e aponta onde o time pode melhorar.", Quality],
];

const Funnel = () => {
  const [ref, on] = useInView(0.1);
  return (
    <section id="funil" className={`sl-fun dk sl-loop ${on ? "on" : ""}`} ref={ref}>
      <div className="st-wrap">
        <div className="sl-fun-head sl-rv">
          <div>
            <h2 className="sl-h2">Todo o funil, em um único lugar</h2>
            <p className="sl-sub">Do primeiro contato à matrícula, o gestor acompanha o desempenho do polo e do time sem montar planilha.</p>
          </div>
          <a href={contactHref("Quero ver o funil e as estatísticas na demonstração")} className="st-btn p">Ver na demonstração</a>
        </div>
        <div className="sl-fun-grid">
          <div className="sl-fun-win sl-rv" onMouseMove={spot}>
            <div className="sl-fun-bar" aria-hidden="true"><i /><i /><i /><span>CRM de matrículas</span></div>
            <div className="sl-fun-shot">
              <img src={crm} alt="Tela do CRM da Plataforma Ingressa com o funil de matrículas em colunas" loading="lazy" />
            </div>
          </div>
          <ul className="sl-fun-list">
            {ITEMS.map(([Icon, t, d, Mini]) => (
              <li key={t} className="sl-rv" onMouseMove={spot}>
                <div className="sl-fun-vis" aria-hidden="true"><Mini /></div>
                <b><Icon size={16} aria-hidden="true" />{t}</b>
                <span>{d}</span>
              </li>
            ))}
          </ul>
        </div>
        <p className="sl-fun-note">Os desenhos dos cartões são exemplos ilustrativos.</p>
      </div>
    </section>
  );
};

export default Funnel;
