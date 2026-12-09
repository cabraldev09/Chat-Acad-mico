import React, { useState } from "react";

import { Arrow } from "../Shell";
import { contactHref } from "../config";
import { brl, simulate } from "../calc";

// "Simulador": the visitor types the numbers of their own polo and chooses how many more enrolments per month to simulate. It runs only in
// the browser (nothing is sent) and shows plain arithmetic on those numbers, never a result promised by the product.
const FIELDS = [
  ["leads", "Leads por mês", "200"],
  ["conversion", "Quantos viram matrícula hoje (%)", "5"],
  ["fee", "Taxa de matrícula (R$)", "100"],
  ["monthly", "Mensalidade média (R$)", "300"],
  ["extra", "Matrículas a mais por mês que você quer simular", "2"],
];
const START = FIELDS.reduce((o, [k, , v]) => ({ ...o, [k]: v }), {});

const Calculator = () => {
  const [v, setV] = useState(START);
  const set = (k) => (e) => { const value = e.target.value; setV((cur) => ({ ...cur, [k]: value })); };
  const r = simulate(v);
  const fmt = (n) => n.toLocaleString("pt-BR", { maximumFractionDigits: 1 });
  return (
    <section id="simulador" className="lx-sec" aria-labelledby="sim-title">
      <div className="st-wrap lx-sim">
        <div className="lx-sim-copy sl-rv">
          <p className="lx-eyebrow">Simulador</p>
          <h2 className="lx-h2" id="sim-title">Quanto vale cada matrícula a mais no seu polo</h2>
          <p className="lx-sub">Use os números do seu polo. A conta é feita aqui no navegador, nada é enviado, e o resultado é só a sua simulação, não uma promessa.</p>
        </div>
        <form className="lx-sim-box sl-rv" onSubmit={(e) => e.preventDefault()} aria-describedby="sim-note">
          <div className="lx-sim-in">
            {FIELDS.map(([k, label]) => (
              <label key={k}>{label}<input name={k} inputMode="decimal" value={v[k]} onChange={set(k)} autoComplete="off" /></label>
            ))}
          </div>
          <div className="lx-sim-out" aria-live="polite">
            <p><span>Matrículas por mês</span><b>{fmt(r.now)} hoje, {fmt(r.after)} na simulação</b></p>
            <p><span>Conversão dos leads</span><b>{fmt(r.conversion)}% hoje, {fmt(r.conversionAfter)}% na simulação</b></p>
            <p><span>Taxas de matrícula a mais por mês</span><b>{brl(r.feesPerMonth)}</b></p>
            <p><span>Mensalidades a mais, a cada mês de entradas</span><b>{brl(r.tuitionPerMonth)}</b></p>
            <p className="big"><span>Em 12 meses, com as taxas e as mensalidades</span><b>{brl(r.year)}</b></p>
          </div>
          <p className="lx-sim-note" id="sim-note">Os números iniciais são só um exemplo: troque pelos do seu polo. A soma de 12 meses supõe que os alunos a mais de cada mês sigam pagando até o fim do período.</p>
          <a href={contactHref("Fiz a simulação no site e quero ver a demonstração")} className="lx-btn primary">Ver como chegar lá na demonstração<Arrow /></a>
        </form>
      </div>
    </section>
  );
};

export default Calculator;
