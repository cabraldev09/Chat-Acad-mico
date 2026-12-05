import React from "react";
import { BarChart3, Banknote, Building2, Users } from "lucide-react";

// "O que é a Plataforma Ingressa": right after the opening, for who maintains a polo of an EAD or semi-presencial college. Only what the
// system does today (docs: ANALYTICS, UNIVERSIDADES, COBRANCA-REVENDA): no number, price, deadline or result is promised here.

const BLOCKS = [
  ["O que é", "Atendimento por WhatsApp, Instagram, Messenger e Telegram, funil de matrículas, assistente virtual e tutoria, juntos no mesmo sistema."],
  ["Para quem é", "Para o mantenedor de polo de faculdade EAD ou semipresencial, que tem consultores, tutores e coordenação para organizar e metas de matrícula para bater."],
  ["O que resolve", "Lead sem resposta fora do horário, matrícula que se perde no meio da conversa e meta do polo acompanhada em planilha."],
];

const CONTROLS = [
  [BarChart3, "Metas e ritmo", "A meta do semestre de cada polo, o ritmo esperado e a previsão."],
  [Users, "Equipe do polo", "Consultores e tutores, cada um com a sua fila e o seu desempenho."],
  [Banknote, "Repasse na cobrança", "A parte do polo na taxa de matrícula vai direto no boleto, quando o polo tem a conta Efí cadastrada."],
  [Building2, "Mais de uma universidade", "O mesmo sistema atende as universidades do grupo, cada uma com a sua marca."],
];

const About = () => (
  <section id="plataforma" className="sl-about">
    <div className="st-wrap">
      <div className="sl-head sl-rv">
        <span className="sl-eb">Plataforma Ingressa</span>
        <h2 className="sl-h2">Feita para quem mantém um polo de EAD e semipresencial</h2>
        <p className="sl-sub">Do primeiro contato do futuro aluno à matrícula e ao acompanhamento do estudante, o seu polo trabalha num painel só, com a sua equipe e as suas universidades.</p>
      </div>
      <div className="sl-about-g">
        {BLOCKS.map(([t, p]) => (
          <div key={t} className="sl-about-b sl-rv"><h3>{t}</h3><p>{p}</p></div>
        ))}
      </div>
      <ul className="sl-about-c" aria-label="O que o mantenedor controla">
        {CONTROLS.map(([Icon, t, p]) => (
          <li key={t} className="sl-rv"><span aria-hidden="true"><Icon size={20} /></span><div><b>{t}</b><p>{p}</p></div></li>
        ))}
      </ul>
    </div>
  </section>
);

export default About;
