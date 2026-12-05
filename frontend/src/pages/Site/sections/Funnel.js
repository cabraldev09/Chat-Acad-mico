import React from "react";
import { BadgeCheck, Filter, Gauge, Target, XCircle } from "lucide-react";

import { Arrow } from "../Shell";
import { contactHref } from "../config";
import { useTilt } from "../motion";
import GlassIcon from "../GlassIcon";
import Seal from "../Seal";
import GLASS from "../../../assets/glass";

// "Todo o funil, em um único lugar", in the glass identity: a light dotted field with a blue glow; on the left the title and the four things
// the manager reads in the statistics, each with its glass icon; on the right the CRM board drawn in code leaning in perspective, the glass funnel
// sculpture at its corner, the round seal and two floating cards. The cards are illustrative: no number, client or result is invented.
const ITEMS = [
  [Filter, "Funil de desempenho", "Veja em que etapa cada lead está e onde a matrícula para."],
  [Target, "Metas e ritmo do polo", "A meta do semestre de cada polo, o ritmo esperado e a previsão, por consultor e canal."],
  [XCircle, "Motivos de perda", "Saiba por que o lead não matriculou, com o motivo registrado."],
  [Gauge, "Qualidade do atendimento", "A IA observa as conversas e aponta onde o time pode melhorar."],
];

// the CRM drawn in code (the real screen is only in the Gallery): the stages in columns, cards of example leads with no name
const COLS = [["Primeiro contato", 3], ["Proposta enviada", 2], ["Taxa paga", 2], ["Matriculado", 1]];
const Board = () => (
  <div className="sl-fun-shot sl-board" aria-hidden="true">
    <div className="sl-board-bar"><i /><i /><i /><span>Funil de matrículas</span></div>
    <div className="sl-board-cols">
      {COLS.map(([t, n], c) => (
        <div key={t} className="sl-board-col">
          <b>{t}</b>
          {Array.from({ length: n }, (_, k) => <span key={k} className={`sl-board-card ${c === 3 ? "won" : ""}`} style={{ "--d": `${0.2 + (c * 3 + k) * 0.12}s` }}><i /><i className="s" /><em /></span>)}
        </div>
      ))}
    </div>
  </div>
);

const Funnel = () => {
  const tilt = useTilt(6);
  return (
    <section id="funil" className="sl-fun glass sl-dots">
      <div className="st-wrap sl-fun-in">
        <div className="sl-fun-txt">
          <span className="sl-pill sl-rv">05 · Gestão do polo</span>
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
          <Board />
          <div className="sl-fun-fl b" aria-hidden="true"><b>Motivos de perda</b><span>Preço</span><span>Sem retorno</span><small>Exemplo ilustrativo</small></div>
          <span className="sl-fun-hero"><GlassIcon src={GLASS.funil} icon={Filter} size={150} /></span>
          <span className="sl-fun-seal"><Seal text="Funil · Metas · Resultados · Matrículas" icon={BadgeCheck} size={118} /></span>
        </div>
      </div>
    </section>
  );
};

export default Funnel;
