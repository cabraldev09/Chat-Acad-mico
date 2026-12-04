import React from "react";

import { useInView } from "../motion";

// "Na prática": examples of how the assistant talks, as cards that pass slowly across the screen (they stop under the mouse and off screen,
// and stand still for reduced motion, when the strip scrolls by hand). The second copy of the strip exists only to close the loop, so the
// screen reader reads the first one.

const EXAMPLES = [
  ["Primeiro contato", [["a", "Oi"], ["z", "Olá! Tudo bem? Sou a assistente virtual. Essa seria a sua primeira graduação ou você já tem alguma faculdade concluída?"]]],
  ["Curso e modalidade", [["a", "Pedagogia é online?"], ["z", "É semipresencial: combina estudos digitais, aulas com professores e uma parte presencial. O calendário de cada turma o consultor confirma com você."]]],
  ["Bolsa e valores", [["a", "Quanto fica com a bolsa?"], ["z", "O valor com a bolsa o consultor confirma na proposta, com a turma certa. Posso passar você para ele agora?"]]],
  ["Passando para a equipe", [["a", "Quero me matricular"], ["z", "Perfeito! Vou passar você para um consultor do polo, já com o resumo da nossa conversa."]]],
  ["Fora do horário", [["a", "Oi, alguém pode me ajudar?"], ["z", "Oi! Estou aqui. Me conta qual curso você procura que eu já adianto as informações."]]],
  ["Já é aluno", [["a", "Já sou aluno, preciso de ajuda com a plataforma"], ["z", "Claro! Vou chamar a tutoria do seu polo para te ajudar."]]],
];

const Card = ({ tag, msgs }) => (
  <figure className="sl-tc">
    <figcaption className="sl-tc-h"><span className="sl-av" aria-hidden="true" /><span><b>{tag}</b><small>exemplo ilustrativo</small></span></figcaption>
    <div className="sl-tc-b">
      {msgs.map(([w, t]) => <p key={t} className={`b ${w}`}><span className="sl-sr">{w === "a" ? "Lead: " : "Assistente: "}</span>{t}</p>)}
    </div>
  </figure>
);

const Practice = () => {
  const [ref, on] = useInView(0);
  return (
    <section id="na-pratica" className={`sl-tst sl-loop ${on ? "on" : ""}`} ref={ref}>
      <div className="st-wrap sl-rv sl-head">
        <span className="sl-eb">Na prática</span>
        <h2 className="sl-h2">Como a assistente conversa</h2>
        <p className="sl-sub">Exemplos ilustrativos. Cada instituição ajusta o tom, as regras e o que a assistente pode dizer.</p>
      </div>
      <div className="sl-tst-marq" tabIndex={0} aria-label="Exemplos de conversas da assistente">
        <div className="sl-tst-track">
          {EXAMPLES.map(([tag, msgs]) => <Card key={tag} tag={tag} msgs={msgs} />)}
          <div className="sl-tst-copy" aria-hidden="true">{EXAMPLES.map(([tag, msgs]) => <Card key={tag} tag={tag} msgs={msgs} />)}</div>
        </div>
      </div>
    </section>
  );
};

export default Practice;
