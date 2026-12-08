import React from "react";

// "Como funciona": four steps, in the order the polo lives them. Nothing moves by itself: the person reads at their own pace.
export const STEPS = [
  ["Conecte os canais", "O número oficial da Meta entra pelo login da Meta e os outros por QR Code. Instagram, Messenger e Telegram caem na mesma caixa de entrada."],
  ["Ensine e teste a assistente", "Cadastre os cursos e as grades e converse como se fosse um lead antes de ligar. No teste, nada é enviado a ninguém."],
  ["O consultor fecha na conversa", "Ele recebe o lead com o resumo, envia a grade e a proposta de bolsa e gera a taxa de matrícula com Pix."],
  ["A gestão acompanha", "O funil, a meta de cada polo e o desempenho de cada consultor, num painel só."],
];

const How = () => (
  <section id="como-funciona" className="lx-sec lx-soft">
    <div className="st-wrap">
      <header className="lx-head sl-rv">
        <p className="lx-eyebrow">Como funciona</p>
        <h2 className="lx-h2">Do primeiro “oi” à matrícula, em quatro passos</h2>
      </header>
      <ol className="lx-steps">
        {STEPS.map(([t, d], i) => (
          <li key={t} className="sl-rv">
            <span className="lx-step-n" aria-hidden="true">{String(i + 1).padStart(2, "0")}</span>
            <h3>{t}</h3>
            <p>{d}</p>
          </li>
        ))}
      </ol>
    </div>
  </section>
);

export default How;
