import React from "react";
import { CheckCircle2 } from "lucide-react";

import { useInView } from "../motion";

// "Na prática": examples of how the assistant talks, as small chat windows that pass slowly across the screen (they stop under the mouse
// and off screen, and stand still for reduced motion, when the strip scrolls by hand). Each window says what the assistant did. The second
// copy of the strip exists only to close the loop, so the screen reader reads the first one.

const RULES = ["Fala só do que está cadastrado", "Uma pergunta por vez", "Valor e bolsa ficam com o consultor"];

const EXAMPLES = [
  ["Primeiro contato", [["a", "Oi"], ["z", "Olá! Tudo bem? Sou a assistente virtual. Essa seria a sua primeira graduação ou você já tem alguma faculdade concluída?"]], "Faz a pergunta que qualifica"],
  ["Curso e modalidade", [["a", "Pedagogia é online?"], ["z", "É semipresencial: combina estudos digitais, aulas com professores e uma parte presencial. O calendário de cada turma o consultor confirma com você."]], "Explica só o que está cadastrado"],
  ["Bolsa e valores", [["a", "Quanto fica com a bolsa?"], ["z", "O valor com a bolsa o consultor confirma na proposta, com a turma certa. Posso passar você para ele agora?"]], "Não inventa valor"],
  ["Passando para a equipe", [["a", "Quero me matricular"], ["z", "Perfeito! Vou passar você para um consultor do polo, já com o resumo da nossa conversa."]], "Consultor recebe o resumo"],
  ["Fora do horário", [["a", "Oi, alguém pode me ajudar?"], ["z", "Oi! Estou aqui. Me conta qual curso você procura que eu já adianto as informações."]], "Atende a qualquer hora"],
  ["Já é aluno", [["a", "Já sou aluno, preciso de ajuda com a plataforma"], ["z", "Claro! Vou chamar a tutoria do seu polo para te ajudar."]], "Chama a tutoria"],
];

const Card = ({ tag, msgs, done }) => (
  <figure className="sl-tc">
    <figcaption className="sl-tc-h"><span className="sl-tc-av" aria-hidden="true" /><span><b>{tag}</b><small>Exemplo ilustrativo</small></span></figcaption>
    <div className="sl-tc-b">
      {msgs.map(([w, t]) => <p key={t} className={`b ${w}`}><span className="sl-sr">{w === "a" ? "Lead: " : "Assistente: "}</span>{t}</p>)}
    </div>
    <p className="sl-tc-f"><CheckCircle2 size={15} aria-hidden="true" />{done}</p>
  </figure>
);

const Practice = () => {
  const [ref, on] = useInView(0);
  return (
    <section id="na-pratica" className={`sl-tst sl-loop ${on ? "on" : ""}`} ref={ref}>
      <div className="st-wrap sl-rv sl-tst-head">
        <div>
          <h2 className="sl-h2">Como a assistente conversa</h2>
          <p className="sl-sub">Exemplos ilustrativos. Cada instituição ajusta o tom, as regras e o que a assistente pode dizer.</p>
        </div>
        <ul className="sl-tst-rules">{RULES.map((r) => <li key={r}><CheckCircle2 size={16} aria-hidden="true" />{r}</li>)}</ul>
      </div>
      <div className="sl-tst-marq" tabIndex={0} aria-label="Exemplos de conversas da assistente">
        <div className="sl-tst-track">
          {EXAMPLES.map(([tag, msgs, done]) => <Card key={tag} tag={tag} msgs={msgs} done={done} />)}
          <div className="sl-tst-copy" aria-hidden="true">{EXAMPLES.map(([tag, msgs, done]) => <Card key={tag} tag={tag} msgs={msgs} done={done} />)}</div>
        </div>
      </div>
    </section>
  );
};

export default Practice;
