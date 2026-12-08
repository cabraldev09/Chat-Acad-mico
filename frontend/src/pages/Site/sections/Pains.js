import React from "react";
import { BellOff, Hourglass, Moon } from "lucide-react";

// What makes a polo lose enrolments, in three scenes, each with what the platform does about it. Only what the system does today.
const PAINS = [
  [Moon, "O futuro aluno escreve às 22h e ninguém responde.", "A assistente responde na hora, só com os cursos cadastrados, e deixa o resumo pronto para o consultor."],
  [Hourglass, "O retorno combinado fica para depois.", "Cada lead tem o próximo passo e a tarefa com prazo. O que esfria aparece no painel antes de ser perdido."],
  [BellOff, "Ninguém sabe onde a matrícula para.", "O funil mostra em que etapa cada lead está, quem atende e por que a matrícula se perdeu."],
];

const Pains = () => (
  <section id="desafios" className="lx-sec">
    <div className="st-wrap">
      <header className="lx-head sl-rv">
        <p className="lx-eyebrow">O que trava a matrícula</p>
        <h2 className="lx-h2">O lead chega. O difícil é não perder ele no caminho.</h2>
      </header>
      <ul className="lx-pains">
        {PAINS.map(([Icon, pain, fix]) => (
          <li key={pain} className="lx-card sl-rv">
            <span className="lx-ic" aria-hidden="true"><Icon size={20} /></span>
            <h3>{pain}</h3>
            <p>{fix}</p>
          </li>
        ))}
      </ul>
    </div>
  </section>
);

export default Pains;
