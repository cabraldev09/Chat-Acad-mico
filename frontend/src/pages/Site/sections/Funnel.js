import React from "react";
import { BadgeCheck, Filter, Gauge, Target, XCircle } from "lucide-react";

import { Arrow } from "../Shell";
import { contactHref } from "../config";
import { useTilt } from "../motion";
import GlassIcon from "../GlassIcon";
import Seal from "../Seal";
import GLASS from "../../../assets/glass";
import symbol from "../../../assets/ingressa-symbol.svg";
import crm from "../../../assets/site/crm.webp";

// "Todo o funil, em um único lugar", in the glass identity: a light dotted field with a blue glow; on the left the title and the four things
// the manager reads in the statistics, each with its glass icon; on the right the real CRM screen leaning in perspective, the glass funnel
// sculpture at its corner, the round seal and two floating cards. The cards are illustrative: no number, client or result is invented.
const ITEMS = [
  [Filter, "Funil de desempenho", "Veja em que etapa cada lead está e onde a matrícula para."],
  [Target, "Filtros por polo e consultor", "Corte os dados por período, polo, consultor e canal."],
  [XCircle, "Motivos de perda", "Saiba por que o lead não matriculou, com o motivo registrado."],
  [Gauge, "Qualidade do atendimento", "A IA observa as conversas e aponta onde o time pode melhorar."],
];

const Funnel = () => {
  const tilt = useTilt(6);
  return (
    <section id="funil" className="sl-fun glass sl-dots">
      <img className="sl-fun-bg" src={symbol} alt="" aria-hidden="true" />
      <div className="st-wrap sl-fun-in">
        <div className="sl-fun-txt">
          <span className="sl-pill sl-rv">Estatísticas e CRM</span>
          <h2 className="sl-h2 big sl-rv">Todo o funil, <span className="sl-hl">em um único lugar.</span></h2>
          <p className="sl-sub sl-rv">Do primeiro contato à matrícula, o gestor vê onde cada lead está, onde a matrícula para e por quê, sem montar planilha.</p>
          <ul className="sl-fun-list">
            {ITEMS.map(([Icon, t, d]) => (
              <li key={t} className="sl-rv"><GlassIcon icon={Icon} size={58} float={false} /><div><b>{t}</b><span>{d}</span></div></li>
            ))}
          </ul>
          <div className="sl-fun-cta sl-rv">
            <a href={contactHref("Quero ver o funil e as estatísticas na demonstração")} className="st-btn p">Ver o funil na demonstração <Arrow /></a>
            <small>Demonstração com a equipe, sem compromisso</small>
          </div>
        </div>
        <div className="sl-fun-vis sl-rv" {...tilt}>
          <div className="sl-fun-shot">
            <img src={crm} alt="Tela do CRM da Plataforma Ingressa com o funil de matrículas em colunas" loading="lazy" />
          </div>
          <div className="sl-fun-fl b" aria-hidden="true"><b>Motivos de perda</b><span>Preço</span><span>Sem retorno</span><small>Exemplo ilustrativo</small></div>
          <span className="sl-fun-hero"><GlassIcon src={GLASS.funil} icon={Filter} size={150} /></span>
          <span className="sl-fun-seal"><Seal text="Funil · Metas · Resultados · Matrículas" icon={BadgeCheck} size={118} /></span>
        </div>
      </div>
    </section>
  );
};

export default Funnel;
