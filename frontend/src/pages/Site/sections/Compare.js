import React from "react";
import { Check, Minus } from "lucide-react";

// "Comparar": the usual way of a polo (a spreadsheet with a common WhatsApp) and a generic CRM next to the platform, by capability. No
// competitor is named. yes: does it; part: only by hand or with extra setup; no: does not.
export const COLUMNS = ["Planilha e WhatsApp comum", "CRM genérico", "Plataforma Ingressa"];
export const ROWS = [
  ["Atendimento por IA a qualquer hora", ["no", "part", "yes"]],
  ["Funil de matrícula por etapa e por polo", ["part", "part", "yes"]],
  ["Proposta de bolsa com a grade do curso", ["no", "no", "yes"]],
  ["Taxa de matrícula com Pix e boletos por WhatsApp", ["part", "no", "yes"]],
  ["Tutoria, ambientação e rematrícula", ["part", "no", "yes"]],
  ["Custo por matrícula com o gasto da Meta e da IA", ["no", "part", "yes"]],
  ["Postagens agendadas nas redes do polo", ["no", "no", "yes"]],
];
const LABEL = { yes: "Faz", part: "À mão ou com ajustes", no: "Não faz" };

const Mark = ({ v }) => (
  <span className={`lx-cmp-m ${v}`}>
    {v === "yes" ? <Check size={16} aria-hidden="true" /> : v === "no" ? <Minus size={16} aria-hidden="true" /> : <i aria-hidden="true" />}
    <span>{LABEL[v]}</span>
  </span>
);

const Compare = () => (
  <section id="comparar" className="lx-sec lx-soft" aria-labelledby="cmp-title">
    <div className="st-wrap">
      <header className="lx-head sl-rv">
        <p className="lx-eyebrow">Comparar</p>
        <h2 className="lx-h2" id="cmp-title">O que muda em relação ao jeito de hoje</h2>
      </header>
      <div className="lx-cmp-wrap sl-rv" role="region" aria-label="Comparação por recurso" tabIndex={0}>
        <table className="lx-cmp">
          <thead><tr><th scope="col">Recurso</th>{COLUMNS.map((c, i) => <th key={c} scope="col" className={i === 2 ? "us" : ""}>{c}</th>)}</tr></thead>
          <tbody>
            {ROWS.map(([cap, vals]) => (
              <tr key={cap}><th scope="row">{cap}</th>{vals.map((v, i) => <td key={COLUMNS[i]} className={i === 2 ? "us" : ""} data-col={COLUMNS[i]}><Mark v={v} /></td>)}</tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  </section>
);

export default Compare;
