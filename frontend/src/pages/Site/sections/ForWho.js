import React from "react";

import { useInView } from "../motion";

// "Para quem é": three scenes of the week that the system solves, each a small loop drawn with CSS (paused off screen).

const NightScene = () => (
  <div className="sl-scene sl-night" aria-hidden="true">
    <div className="sl-clock"><i /></div>
    <div className="sl-nb">Oi, ainda dá para começar neste semestre?<small>23:14</small></div>
    <div className="sl-nb sl-nb2">Alguém pode me ajudar?<small>23:40</small></div>
    <span className="sl-wait">sem resposta</span>
  </div>
);

const SheetScene = () => (
  <div className="sl-scene sl-sheet" aria-hidden="true">
    {[78, 56, 64, 48, 70].map((w, i) => (
      <div key={w} className={`sl-row r${i}`}><i /><b style={{ width: `${w}%` }} /></div>
    ))}
    <span className="sl-tag-dup">contato repetido</span>
    <span className="sl-tag-lost">lead esquecido</span>
  </div>
);

const QueueScene = () => (
  <div className="sl-scene sl-queue" aria-hidden="true">
    {["Quero saber da bolsa", "Qual o valor do curso?", "Ainda tem vaga?", "Como faço a matrícula?"].map((t, i) => (
      <div key={t} className={`sl-qi q${i}`}><span className="sl-av" />{t}</div>
    ))}
    <span className="sl-wait">quem atende?</span>
  </div>
);

const CASES = [
  [NightScene, "O lead escreveu à noite e ninguém respondeu.", "Aqui a assistente responde na hora, a qualquer hora, e deixa o atendimento pronto para a equipe."],
  [SheetScene, "Os contatos estão espalhados em celulares e planilhas.", "Aqui cada lead tem uma ficha só, com etapa, responsável, próxima ação e histórico."],
  [QueueScene, "As conversas se acumulam e ninguém sabe quem atende.", "Aqui a conversa vai para o polo, a fila e o consultor certos, com o resumo do que já foi dito."],
];

const ForWho = () => {
  const [ref, on] = useInView(0.1);
  return (
    <section id="para-quem" className={`sl-sec sl-cut sl-loop ${on ? "on" : ""}`} ref={ref}>
      <div className="sl-wrap">
        <div className="sl-rv sl-center">
          <span className="sl-eb">Para quem é</span>
          <h2 className="sl-h2">O interesse já chegou. O que trava é o atendimento.</h2>
          <p className="sl-sub">Se uma destas cenas é a sua semana, o Chat Acadêmico foi feito para a sua equipe.</p>
        </div>
        <div className="sl-for">
          {CASES.map(([Scene, pain, fix]) => (
            <article key={pain} className="sl-for-c sl-rv">
              <Scene />
              <h3>{pain}</h3>
              <p>{fix}</p>
            </article>
          ))}
        </div>
      </div>
    </section>
  );
};

export default ForWho;
