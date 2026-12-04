import React from "react";
import { BarChart3, Bot, GraduationCap, Inbox, KanbanSquare, Workflow } from "lucide-react";

import { spot } from "../motion";

// The parts of the system, one card each: the light follows the mouse and a glow runs around the border.

const MODULES = [
  [Inbox, "Caixa de entrada", "WhatsApp, Instagram, Messenger e Telegram numa fila só, separada por polo, equipe e consultor."],
  [Bot, "Assistente de IA", "Atende a qualquer hora, fala só dos cursos cadastrados e passa para uma pessoa quando precisa."],
  [KanbanSquare, "CRM e funil", "Cada lead com etapa, responsável, próxima ação e histórico, com tarefas e metas por consultor."],
  [Workflow, "Fluxos e campanhas", "Roteiros de atendimento em blocos e envios para quem aceitou receber, no ritmo que protege o número."],
  [GraduationCap, "Tutoria e retenção", "Cada aluno com o tutor certo, avisos de quem está se afastando e o portal do aluno."],
  [BarChart3, "Estatísticas", "Funil, motivos de perda, origem dos leads e qualidade do atendimento no mesmo painel."],
];

const Modules = () => (
  <section id="recursos" className="sl-sec sl-mods-sec">
    <div className="sl-wrap">
      <div className="sl-rv sl-center">
        <span className="sl-eb">Recursos</span>
        <h2 className="sl-h2">Um sistema. Todo o caminho do lead até a matrícula.</h2>
        <p className="sl-sub">As partes conversam entre si: o que a assistente descobre vai para o CRM, e o que a equipe responde ensina a assistente.</p>
      </div>
      <div className="sl-mods">
        {MODULES.map(([Icon, t, d], i) => (
          <article key={t} className="sl-mod sl-glow sl-rv" onMouseMove={spot}>
            <span className="sl-mod-n">0{i + 1}</span>
            <span className="sl-mod-i"><Icon size={26} /></span>
            <h3>{t}</h3>
            <p>{d}</p>
          </article>
        ))}
      </div>
    </div>
  </section>
);

export default Modules;
