import React from "react";
import { BarChart3, FileText, QrCode } from "lucide-react";

import { Arrow } from "../Shell";
import { contactHref } from "../config";
import { useInView } from "../motion";
import { WhatsAppBrand } from "../../../icons/brands";

// "Diferenciais": what an education sales team gets here and does not get from a plain chat tool, one wide band each (a colored panel with
// a phone on one side, the text on the other, alternating). Each claim is what the system does today: the scholarship proposal
// (ProposalController, ProposalServices/calc.ts), the projection up to the end of the course, the enrolment fee charged by Efí with the split
// to the consultant's and to the polo's own accounts (PaymentServices/EnrollmentPayments.ts, helpers/FeeSplit.ts) and the grade PDF sent by the
// assistant (CommercialServices/Academic.ts). The scenes in the phones are illustrative: no real names, prices or percentages of anyone.

const Phone = ({ title, sub, children }) => (
  <div className="sl-phone">
    <div className="sl-phone-scr">
      <div className="sl-phone-bar"><span>14:22</span><i /><span className="sl-phone-sig" /></div>
      <div className="sl-phone-head"><span className="sl-av" /><span><b>{title}</b><small>{sub}</small></span></div>
      <div className="sl-phone-body">{children}</div>
    </div>
  </div>
);

const ProposalScene = () => (
  <Phone title="Consultor do polo" sub="online">
    <div className="sl-pm r">Oi! Pode me mandar a proposta de Pedagogia?</div>
    <div className="sl-doc">
      <div className="sl-doc-h"><span className="sl-doc-logo" /><b>Proposta de bolsa</b><small>exemplo</small></div>
      {[["Curso", "Pedagogia"], ["Turma", "Fevereiro"], ["Bolsa de ingresso", "aplicada"], ["1ª mensalidade", "no prazo da turma"]].map(([k, v], i) => (
        <div className="sl-doc-r" key={k} style={{ "--d": `${0.5 + i * 0.5}s` }}><span>{k}</span><b>{v}</b></div>
      ))}
    </div>
    <div className="sl-pm l file"><span className="sl-pdf">PDF</span><span><b>Proposta · Pedagogia</b><small>enviada pelo WhatsApp</small></span></div>
    <span className="sl-seen"><i className="a">Enviada</i><i className="b">Vista</i></span>
  </Phone>
);

const SEMESTERS = [["1º", 38, 38], ["2º", 44, 46], ["3º", 47, 50], ["4º", 50, 56], ["5º", 53, 60], ["6º", 56, 66], ["7º", 59, 71], ["8º", 62, 77]];
const ProjectionScene = () => (
  <Phone title="Proposta · Pedagogia" sub="previsão por semestre">
    <div className="sl-proj">
      <div className="sl-proj-h"><b>Mensalidade por semestre</b><span><i className="mn" />mínimo<i className="mx" />máximo</span></div>
      <div className="sl-proj-g">
        {SEMESTERS.map(([s, a, b], i) => (
          <div className="sl-col" key={s} style={{ "--a": `${a}%`, "--b": `${b}%`, "--d": `${i * 0.16}s` }}>
            <div className="sl-col-bar"><i className="mx" /><i className="mn" /></div>
            <small>{s}</small>
          </div>
        ))}
      </div>
      <div className="sl-proj-f"><span>até a formatura</span><b>reajustes mínimo e máximo do modelo</b></div>
    </div>
    <div className="sl-pm r">Então já sei quanto vou pagar até o fim?</div>
    <div className="sl-pm l">Isso. A previsão segue as regras de reajuste da instituição.</div>
  </Phone>
);

const FeeScene = () => (
  <Phone title="Taxa de matrícula" sub="boleto com Pix">
    <div className="sl-bolix">
      <span className="sl-qr">{Array.from({ length: 25 }, (_, i) => <i key={i} className={[0, 1, 3, 5, 6, 7, 9, 12, 13, 15, 17, 18, 19, 21, 23, 24].includes(i) ? "on" : ""} />)}</span>
      <span><b>Taxa de matrícula</b><small>boleto com Pix</small><span className="sl-barcode" /></span>
      <span className="sl-paid">Paga</span>
    </div>
    <div className="sl-split"><i /><i /><i /></div>
    <div className="sl-accts">
      <div className="sl-acct"><span>Conta do consultor</span><b><i style={{ "--w": "60%" }} /></b></div>
      <div className="sl-acct b"><span>Conta do polo</span><b><i style={{ "--w": "45%" }} /></b></div>
      <div className="sl-acct c"><span>Conta da instituição</span><b><i style={{ "--w": "75%" }} /></b></div>
      <small>partes definidas pela gestão</small>
    </div>
  </Phone>
);

const GradeScene = () => (
  <Phone title="Assistente virtual" sub="online">
    <div className="sl-pm r">Pode me mandar a grade de Pedagogia?</div>
    <div className="sl-pm l typing"><i /><i /><i /></div>
    <div className="sl-pm l file"><span className="sl-pdf">PDF</span><span><b>Pedagogia.pdf</b><small>grade curricular</small></span></div>
    <div className="sl-pm l">Aqui está a grade. O resumo mostra a carga horária, os estágios e o TCC.</div>
    <div className="sl-gchips"><i>Carga horária</i><i>Estágios</i><i>TCC</i><i>Extensão</i></div>
  </Phone>
);

const ITEMS = [
  {
    Scene: ProposalScene,
    Icon: WhatsAppBrand,
    title: "Proposta personalizada em poucos cliques",
    text: "O consultor escolhe o curso e o sistema monta a proposta com a mensalidade do catálogo, a bolsa, a turma e o vencimento da 1ª mensalidade pelo calendário de entradas. Ela vai pelo WhatsApp em PDF, com um resumo, e mostra quando o aluno abriu.",
  },
  {
    Scene: ProjectionScene,
    Icon: BarChart3,
    title: "Quanto o aluno vai pagar até o fim do curso",
    text: "A proposta mostra a mensalidade semestre a semestre até a formatura, com o reajuste mínimo e o máximo das regras da instituição. Nos cursos parcelados, mostra o valor total, a taxa de certificação e as formas de pagamento.",
  },
  {
    Scene: FeeScene,
    Icon: QrCode,
    title: "Taxa de matrícula cobrada e dividida sozinha",
    text: "A taxa da proposta vira um boleto com Pix da Efí, pronto para enviar ao aluno. Quando o consultor e o polo têm a conta Efí cadastrada, a parte que a gestão definir para cada um cai direto na conta do consultor e na conta do polo, e o restante fica com a instituição.",
  },
  {
    Scene: GradeScene,
    Icon: FileText,
    title: "Grade curricular enviada na conversa",
    text: "Quando o aluno pergunta pelo curso, a assistente envia o PDF da grade cadastrada e resume o que importa para decidir: carga horária, estágios, TCC e extensão. Uma pergunta por vez, sem inventar.",
  },
];

const Row = ({ item, i }) => {
  const [ref, on] = useInView(0.2);
  const { Scene, Icon } = item;
  return (
    <article className={`sl-dif-row sl-loop ${i % 2 ? "rev" : ""} ${on ? "on" : ""}`} ref={ref}>
      <div className="sl-dif-vis" aria-hidden="true">
        <div className="sl-dif-panel" />
        <span className={`sl-cube c${i}`}><Icon size={44} /></span>
        <Scene />
      </div>
      <div className="sl-dif-txt sl-rv">
        <h3>{item.title}</h3>
        <p>{item.text}</p>
        <a href={contactHref()} className="st-btn p">Solicitar demonstração<Arrow /></a>
      </div>
    </article>
  );
};

const Differentials = () => (
  <section id="diferenciais" className="sl-dif">
    <div className="st-wrap sl-rv sl-head">
      <span className="sl-eb">Diferenciais</span>
      <h2 className="sl-h2">Feito para quem vende cursos</h2>
      <p className="sl-sub">A proposta de bolsa com a previsão até o fim do curso, a taxa de matrícula cobrada e dividida sozinha e a grade enviada ao aluno, tudo dentro do atendimento.</p>
    </div>
    {ITEMS.map((item, i) => <Row key={item.title} item={item} i={i} />)}
  </section>
);

export default Differentials;
