import React from "react";
import { Filter, Gauge, Target, XCircle } from "lucide-react";

import { contactHref } from "../config";
import { useTilt } from "../motion";
import symbol from "../../../assets/ingressa-symbol-white.svg";
import crm from "../../../assets/site/crm.webp";

// "Todo o funil, em um único lugar": a deep blue band over the faint symbol of the platform. On the left, the four things the manager reads in
// the statistics; on the right, the real CRM screen leaning in perspective with two floating cards. The cards are illustrative: no number,
// client or result is invented.
const ITEMS = [
  [Filter, "Funil de desempenho", "Veja em que etapa cada lead está e onde a matrícula para."],
  [Target, "Filtros por polo e consultor", "Corte os dados por período, polo, consultor e canal."],
  [XCircle, "Motivos de perda", "Saiba por que o lead não matriculou, com o motivo registrado."],
  [Gauge, "Qualidade do atendimento", "A IA observa as conversas e aponta onde o time pode melhorar."],
];

const Funnel = () => {
  const tilt = useTilt(6);
  return (
    <section id="funil" className="sl-fun">
      <img className="sl-fun-bg" src={symbol} alt="" aria-hidden="true" />
      <div className="st-wrap sl-fun-in">
        <div className="sl-fun-txt">
          <span className="sl-pill sl-rv">Estatísticas e CRM</span>
          <h2 className="sl-h2 sl-rv">Todo o funil, <em className="sl-serif">em um único lugar</em></h2>
          <p className="sl-sub sl-rv">Do primeiro contato à matrícula, o gestor acompanha o desempenho do polo e do time sem montar planilha.</p>
          <ul className="sl-fun-list">
            {ITEMS.map(([Icon, t, d]) => (
              <li key={t} className="sl-rv"><span className="ic"><Icon size={20} /></span><b>{t}</b><span>{d}</span></li>
            ))}
          </ul>
          <a href={contactHref("Quero ver o funil e as estatísticas na demonstração")} className="st-btn p">Ver na demonstração</a>
        </div>
        <div className="sl-fun-vis sl-rv" {...tilt}>
          <div className="sl-fun-shot">
            <img src={crm} alt="Tela do CRM da Plataforma Ingressa com o funil de matrículas em colunas" loading="lazy" />
          </div>
          <div className="sl-fun-fl a" aria-hidden="true"><b>Funil por etapa</b><i /><i /><i /><small>Exemplo ilustrativo</small></div>
          <div className="sl-fun-fl b" aria-hidden="true"><b>Motivos de perda</b><span>Preço</span><span>Sem retorno</span><small>Exemplo ilustrativo</small></div>
        </div>
      </div>
    </section>
  );
};

export default Funnel;
