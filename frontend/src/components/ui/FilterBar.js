import React from "react";

import { RangePicker } from "../peak";

// ---- FilterBar: the one row of filters of a dashboard. One period picker (the same of the boards: Hoje, Semana, Mês, Período, Semestre,
// and which one; value { range, ... } as in components/peak RangePicker and analytics/kit PeriodPicker) and, when the screen has more than
// one polo to choose from, the polo ("Todos os polos" first). Anything else the screen needs goes in `children`, after them.
// Every control has the height of a field (--ctl-h), so they line up side by side, and the row wraps instead of passing the screen.
// period / onPeriod: the period; polos [{ id, name }] / polo / onPolo: the polo (null = all); cycle: the semester in force, when known.
const FilterBar = ({ period, onPeriod, cycle, polos, polo, onPolo, allPolosLabel = "Todos os polos", label = "Filtros", children }) => (
  <div className="ui-filterbar" role="group" aria-label={label}>
    {period && onPeriod ? <RangePicker value={period} onChange={onPeriod} cycle={cycle} /> : null}
    {onPolo && (polos || []).length > 1 ? (
      <select className="ui-filterbar__select" aria-label="Polo" value={polo === null || polo === undefined ? "" : String(polo)}
        onChange={(e) => { const v = e.target.value; onPolo(v ? Number(v) || v : null); }}>
        <option value="">{allPolosLabel}</option>
        {polos.map((p) => <option key={p.id} value={String(p.id)}>{p.name}</option>)}
      </select>
    ) : null}
    {children}
  </div>
);

export default FilterBar;
