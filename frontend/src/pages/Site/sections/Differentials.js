import React from "react";

import { Marquee, useInView } from "../motion";
import { PixBrand } from "../../../icons/brands";

// "Diferenciais": what an education sales team gets here and does not get from a plain chat tool. Each claim is what the system does today:
// the scholarship proposal (ProposalController, ProposalServices/calc.ts), the projection up to the end of the course, the enrolment fee charged
// by Efí with the split to the consultant's own account (PaymentServices/EnrollmentPayments.ts) and the grade PDF sent by the assistant
// (CommercialServices/Academic.ts). The scenes are illustrative: no real names, prices or percentages of anyone.

const RIBBON = ["Proposta personalizada", "Previsão até o fim do curso", "Taxa de matrícula com repasse", "Grade no WhatsApp", "Assistente 24 horas", "CRM de matrículas"];

// two strips crossing, the one behind out of focus (the front one runs left, the back one right)
const Ribbons = () => (
  <div className="sl-ribbons" aria-hidden="true">
    <div className="sl-ribbon back"><Marquee items={RIBBON} render={(w) => <>{w}<em /></>} /></div>
    <div className="sl-ribbon front"><Marquee items={RIBBON} render={(w) => <>{w}<em /></>} /></div>
  </div>
);

// a round seal that turns slowly
const Seal = () => (
  <div className="sl-seal" aria-hidden="true">
    <svg viewBox="0 0 200 200">
      <defs><path id="sl-seal-c" d="M100,100 m-74,0 a74,74 0 1,1 148,0 a74,74 0 1,1 -148,0" /></defs>
      <text><textPath href="#sl-seal-c" textLength="462" lengthAdjust="spacing">FEITO PARA INSTITUIÇÕES DE ENSINO · DA PROPOSTA À MATRÍCULA · </textPath></text>
    </svg>
    <span className="sl-seal-in"><svg width="34" height="34" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M22 10 12 5 2 10l10 5 10-5z" /><path d="M6 12v5c3 2 9 2 12 0v-5" /></svg></span>
  </div>
);

const ProposalScene = () => (
  <div className="sl-dsc sl-prop">
    <div className="sl-doc">
      <div className="sl-doc-h"><span className="sl-doc-logo" /><b>Proposta de bolsa</b><small>exemplo</small></div>
      {[["Curso", "Pedagogia · Licenciatura"], ["Turma", "Fevereiro"], ["Bolsa de ingresso", "aplicada"], ["1ª mensalidade", "vence no prazo da turma"]].map(([k, v], i) => (
        <div className="sl-doc-r" key={k} style={{ "--d": `${0.5 + i * 0.55}s` }}><span>{k}</span><b>{v}</b></div>
      ))}
    </div>
    <div className="sl-wa-msg">
      <span className="sl-pdf">PDF</span>
      <span><b>Proposta · Pedagogia</b><small>enviada pelo WhatsApp</small></span>
      <span className="sl-seen"><i className="a">Enviada</i><i className="b">Vista</i></span>
    </div>
  </div>
);

const SEMESTERS = [["1º", 38, 38], ["2º", 44, 46], ["3º", 47, 50], ["4º", 50, 56], ["5º", 53, 60], ["6º", 56, 66], ["7º", 59, 71], ["8º", 62, 77]];
const ProjectionScene = () => (
  <div className="sl-dsc sl-proj">
    <div className="sl-proj-h"><b>Mensalidade por semestre</b><span><i className="mn" />mínimo<i className="mx" />máximo</span></div>
    <div className="sl-proj-g">
      {SEMESTERS.map(([s, a, b], i) => (
        <div className="sl-col" key={s} style={{ "--a": `${a}%`, "--b": `${b}%`, "--d": `${i * 0.18}s` }}>
          <div className="sl-col-bar"><i className="mx" /><i className="mn" /></div>
          <small>{s}</small>
        </div>
      ))}
    </div>
    <div className="sl-proj-f"><span>até a formatura</span><b>reajustes mínimo e máximo do modelo</b></div>
    <small className="sl-dsc-note">Exemplo ilustrativo</small>
  </div>
);

// A QR Code drawn as an example (not a real code): 21 x 21 cells, the three corner finders and a pattern that never changes, with the Pix mark in the middle.
const QR_N = 21;
const QR_CELLS = (() => {
  const cells = [];
  let seed = 7;
  const rnd = () => { seed = (seed * 48271) % 2147483647; return seed / 2147483647; };
  const finder = (x, y) => (x < 7 && y < 7) || (x > 13 && y < 7) || (x < 7 && y > 13);
  for (let y = 0; y < QR_N; y++) {
    for (let x = 0; x < QR_N; x++) {
      if (finder(x, y)) continue;
      if (x >= 7 && x <= 13 && y >= 7 && y <= 13) continue; // room for the Pix mark
      if (rnd() > 0.52) cells.push([x, y]);
    }
  }
  return cells;
})();
const FINDERS = [[0, 0], [14, 0], [0, 14]];

const PixQr = () => (
  <span className="sl-qrx" aria-hidden="true">
    <svg viewBox={`-1 -1 ${QR_N + 2} ${QR_N + 2}`} shapeRendering="crispEdges">
      {FINDERS.map(([x, y]) => (
        <g key={`${x}-${y}`}>
          <rect x={x} y={y} width="7" height="7" fill="#071f38" />
          <rect x={x + 1} y={y + 1} width="5" height="5" fill="#fff" />
          <rect x={x + 2} y={y + 2} width="3" height="3" fill="#071f38" />
        </g>
      ))}
      {QR_CELLS.map(([x, y]) => <rect key={`${x}-${y}`} x={x} y={y} width="1" height="1" fill="#071f38" />)}
    </svg>
    <span className="sl-qrx-pix"><PixBrand size={22} /></span>
  </span>
);

const FeeScene = () => (
  <div className="sl-dsc sl-fee">
    <div className="sl-bolix">
      <PixQr />
      <span><b>Taxa de matrícula</b><small>boleto com Pix</small><span className="sl-barcode" /></span>
      <span className="sl-paid">Paga</span>
    </div>
    <div className="sl-split">
      <div className="sl-flow"><i /></div>
      <div className="sl-flow b"><i /></div>
    </div>
    <div className="sl-accts">
      <div className="sl-acct"><span>Conta do consultor</span><b><i style={{ "--w": "55%" }} /></b><small>recebe na hora o que o polo repassar</small></div>
      <div className="sl-acct b"><span>Conta do polo</span><b><i style={{ "--w": "80%" }} /></b><small>fica com o restante</small></div>
    </div>
    <p className="sl-fee-tag"><PixBrand size={16} /><span><b>7,82%</b> da Plataforma Ingressa por taxa de matrícula paga</span></p>
  </div>
);

const GradeScene = () => (
  <div className="sl-dsc sl-grade">
    <div className="sl-gm r">Pode me mandar a grade de Pedagogia?</div>
    <div className="sl-gm l typing"><i /><i /><i /></div>
    <div className="sl-gm l file"><span className="sl-pdf">PDF</span><span><b>Pedagogia.pdf</b><small>grade curricular</small></span></div>
    <div className="sl-gm l">Aqui está a grade. O resumo mostra a carga horária, os estágios e o TCC.</div>
    <div className="sl-gchips"><i>Carga horária</i><i>Estágios</i><i>TCC</i><i>Extensão</i></div>
  </div>
);

const ITEMS = [
  {
    Scene: ProposalScene,
    title: "Proposta personalizada em poucos cliques",
    text: "O consultor escolhe o curso e o sistema monta a proposta com a mensalidade do catálogo, a bolsa, a turma e o vencimento da 1ª mensalidade pelo calendário de entradas. Ela vai pelo WhatsApp em PDF, com um resumo, e mostra quando o aluno abriu.",
    points: ["Mensalidade do catálogo travada para o consultor", "Turma e vencimentos pelo calendário de entradas", "Situação de cada proposta: rascunho, enviada ou vista"],
  },
  {
    Scene: ProjectionScene,
    title: "Quanto o aluno vai pagar até o fim do curso",
    text: "A proposta mostra a mensalidade semestre a semestre até a formatura, com o reajuste mínimo e o máximo das regras da instituição. Nos cursos parcelados, mostra o valor total, a taxa de certificação e as formas de pagamento.",
    points: ["Bolsa de ingresso e bolsa dos demais semestres separadas", "Reajustes semestral e anual definidos no modelo", "Parcela única com Pix ou cartão, quando o curso permite"],
  },
  {
    Scene: FeeScene,
    title: "Taxa de matrícula cobrada e dividida sozinha",
    text: "O consultor gera a cobrança pela Plataforma Ingressa: a taxa da proposta vira um boleto com Pix da Efí, pronto para enviar ao aluno. O polo decide se repassa um valor ao consultor; quando o aluno paga, esse valor cai na hora, direto na conta dele, e o polo fica com o restante. A Plataforma Ingressa cobra 7,82% por taxa de matrícula paga.",
    points: ["Boleto e QR Code Pix no mesmo documento", "O polo decide se repassa um valor ao consultor, que recebe na hora, direto na conta Efí", "Pagamento confirmado sozinho, com aviso ao consultor", "Plataforma Ingressa: 7,82% por taxa de matrícula paga"],
  },
  {
    Scene: GradeScene,
    title: "Grade curricular enviada na conversa",
    text: "Quando o aluno pergunta pelo curso, a assistente envia o PDF da grade cadastrada e resume o que importa para decidir: carga horária, estágios, TCC e extensão.",
    points: ["A grade certa de cada curso, lida do próprio PDF", "No resumo, só os estágios de verdade", "Uma pergunta por vez, sem inventar"],
  },
];

export const Row = ({ item, i }) => {
  const [ref, on] = useInView(0.25);
  const { Scene } = item;
  return (
    <article className={`sl-dif-row sl-loop ${i % 2 ? "rev" : ""} ${on ? "on" : ""}`} ref={ref}>
      <div className="sl-dif-txt sl-rv">
        <span className="sl-dif-n">0{i + 1}</span>
        <h3>{item.title}</h3>
        <p>{item.text}</p>
        <ul>{item.points.map((p) => <li key={p}>{p}</li>)}</ul>
      </div>
      <div className="sl-dif-vis sl-rv" aria-hidden="true"><Scene /></div>
    </article>
  );
};

const Differentials = () => {
  const [ref, on] = useInView(0);
  return (
  <section id="diferenciais" className={`sl-dif sl-loop ${on ? "on" : ""}`} ref={ref}>
    <Ribbons />
    <div className="st-wrap">
      <div className="sl-dif-head sl-rv">
        <div>
          <span className="sl-eb">03 · Proposta e matrícula</span>
          <h2 className="sl-h2">Proposta <span className="sl-strike" aria-hidden="true">na planilha<svg viewBox="0 0 200 20" preserveAspectRatio="none"><path d="M2 14 C 50 4, 120 18, 198 6" /></svg></span> pronta no WhatsApp, e a matrícula paga na conta certa</h2>
          <p className="sl-sub">Feito para quem vende cursos: a proposta de bolsa com a previsão até o fim do curso, a taxa de matrícula cobrada e dividida sozinha e a grade enviada ao aluno, tudo dentro do atendimento.</p>
        </div>
        <Seal />
      </div>
      {ITEMS.map((item, i) => <Row key={item.title} item={item} i={i} />)}
    </div>
  </section>
  );
};

export default Differentials;
