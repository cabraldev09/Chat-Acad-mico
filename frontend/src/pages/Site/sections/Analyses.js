import React from "react";

import { Row } from "./Differentials";
import { useInView } from "../motion";

// "Análises": the two analyses the system does for the student (docs: análise curricular and análise acadêmica) and the forecast of when the
// student graduates. Every claim is what the system does today. The scenes are drawings: no real names, dates, prices or numbers, and the
// text says the reuse of subjects is decided by the institution, and when the dates are projected and not the official ones.

const SUBJECTS = [["Língua Portuguesa", "ok", "Dispensada"], ["Metodologia Científica", "ok", "Dispensada"], ["Psicologia da Educação", "rv", "Revisar"], ["Didática", "pd", "Pendente"]];

const CurricularScene = () => (
  <div className="sl-dsc sl-an">
    <div className="sl-an-h"><b>Histórico comparado com o curso</b><span className="sl-an-ver">Verificada</span></div>
    {SUBJECTS.map(([n, k, s], i) => (
      <div className={`sl-an-r ${k}`} key={n} style={{ "--d": `${0.3 + i * 0.4}s` }}><span>{n}</span><i>{s}</i></div>
    ))}
    <div className="sl-an-f"><span>Texto pronto para enviar pelo WhatsApp</span></div>
    <small className="sl-dsc-note">Exemplo ilustrativo</small>
  </div>
);

const STEPS = ["Ingresso", "Meio do curso", "Estágios e TCC", "Conclusão"];

const AcademicScene = () => (
  <div className="sl-dsc sl-an">
    <div className="sl-an-h"><b>Jornada por período</b><span className="sl-an-ver est">Datas projetadas</span></div>
    <div className="sl-an-path">
      {STEPS.map((s, i) => (
        <div className={`sl-an-st ${i < 2 ? "done" : ""}`} key={s} style={{ "--d": `${0.3 + i * 0.45}s` }}><i /><span>{s}</span></div>
      ))}
    </div>
    <div className="sl-an-range"><span>Previsão de conclusão</span><b><i /></b><small>do mais cedo ao mais tarde</small></div>
    <small className="sl-dsc-note">Exemplo ilustrativo</small>
  </div>
);

const ITEMS = [
  {
    Scene: CurricularScene,
    title: "Análise curricular do histórico do aluno",
    text: "O consultor envia o histórico e o sistema compara cada disciplina com a grade do curso. O resultado mostra o que pode ser dispensado, o que continua pendente e o que precisa de revisão, com a previsão de entrada semestre a semestre e o texto pronto para o WhatsApp. O aproveitamento só vale depois da decisão da instituição, e a conversa nunca promete antes da análise.",
    points: ["Disciplinas dispensadas, pendentes e para revisar", "Confiança da leitura indicada em cada resultado", "Página pública para o aluno pedir a análise"],
  },
  {
    Scene: AcademicScene,
    title: "Análise acadêmica e previsão de formatura",
    text: "Com a análise feita, o sistema monta a jornada do aluno por período e calcula a previsão de conclusão: de quantos semestres a quantos, e o prazo de término do curso. Quando o calendário oficial ainda não está cadastrado, as datas aparecem como projetadas e avisam que são estimadas. A coordenação pode revisar à mão, e o aluno vê a situação e a previsão no Portal do Aluno.",
    points: ["Previsão de conclusão em faixa, do mínimo ao máximo", "Aviso claro entre datas oficiais e datas projetadas", "Mensagem pronta para o aluno e revisão manual"],
  },
];

const Analyses = () => {
  const [ref, on] = useInView(0);
  return (
    <section id="analises" className={`sl-dif sl-an-sec sl-loop ${on ? "on" : ""}`} ref={ref}>
      <div className="st-wrap">
        <div className="sl-an-head sl-rv">
          <span className="sl-eb">Análises</span>
          <h2 className="sl-h2">Do histórico escolar à previsão de quando o aluno se forma</h2>
          <p className="sl-sub">O sistema lê o histórico, compara com a grade do curso e mostra ao aluno, de forma honesta, o que tende a ser aproveitado e quando ele conclui.</p>
        </div>
        {ITEMS.map((item, i) => <Row key={item.title} item={item} i={i} />)}
      </div>
    </section>
  );
};

export default Analyses;
