import React from "react";
import { ArrowRight, Bot, Compass, GraduationCap, Inbox, LineChart, FileText, Users, Wrench } from "lucide-react";

import { spot } from "../motion";
import GlassIcon from "../GlassIcon";

// "O que é a Plataforma Ingressa": right after the opening, for who maintains a polo of an EAD or semi-presencial college. Only a summary
// and an index: each of the five areas is a card that leads to its own band below, where it is told once (the NicoChat structure: a short
// "o que oferecemos" and then one band per area). No price, deadline or result is promised here.

const BLOCKS = [
  [Compass, "O que é", "Atendimento por WhatsApp, Instagram, Messenger e Telegram, funil de matrículas, assistente virtual e tutoria, juntos no mesmo sistema."],
  [Users, "Para quem é", "Para o mantenedor de polo de faculdade EAD ou semipresencial, que tem consultores, tutores e coordenação para organizar e metas de matrícula para bater."],
  [Wrench, "O que resolve", "Lead sem resposta fora do horário, matrícula que se perde no meio da conversa e meta do polo acompanhada em planilha."],
];

// the five areas, in the order of the bands below (the href is the id of the band)
export const AREAS = [
  ["#assistente", Bot, "Atendimento com IA", "Assistente que qualifica o lead a qualquer hora e copiloto que sugere a resposta ao consultor."],
  ["#recursos", Inbox, "Canais e campanhas", "Todos os canais numa caixa de entrada, números oficiais e por QR Code, fluxos e envios em massa."],
  ["#diferenciais", FileText, "Proposta e matrícula", "Proposta de bolsa até o fim do curso, grade na conversa e taxa de matrícula com Pix e repasse."],
  ["#analises", GraduationCap, "Alunos e tutoria", "Análise do histórico, previsão de formatura, ambientação, retenção, rematrícula e boletos."],
  ["#funil", LineChart, "Gestão do polo", "Funil, metas, motivos de perda e a qualidade do atendimento de cada consultor."],
];

const About = () => (
  <section id="plataforma" className="sl-about sl-ab2 sl-dots">
    <div className="st-wrap">
      <div className="sl-head sl-rv">
        <span className="sl-pill dark">Plataforma Ingressa</span>
        <h2 className="sl-h2 big">Feita para quem mantém um polo de EAD e semipresencial. <span className="sl-hl">Tudo num painel só.</span></h2>
        <p className="sl-sub">Do primeiro contato do futuro aluno à matrícula e ao acompanhamento do estudante, com a sua equipe e as suas universidades.</p>
      </div>
      <dl className="sl-ab2-why sl-rv">
        {BLOCKS.map(([Ic, t, p]) => (<div key={t}><GlassIcon icon={Ic} size={52} float={false} /><span><dt>{t}</dt><dd>{p}</dd></span></div>))}
      </dl>
      <nav className="sl-ab2-areas sl-rv" aria-label="Áreas da plataforma">
        {AREAS.map(([href, Ic, t, p], n) => (
          <a key={href} href={href} className="sl-ab2-area" onMouseMove={spot}>
            <span className="top"><em>{String(n + 1).padStart(2, "0")}</em><ArrowRight size={16} aria-hidden="true" /></span>
            <GlassIcon icon={Ic} size={64} float={false} />
            <b>{t}</b>
            <span className="names">{p}</span>
          </a>
        ))}
      </nav>
    </div>
  </section>
);

export default About;
