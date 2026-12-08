import React, { useEffect, useRef, useState } from "react";
import { ChevronDown } from "lucide-react";

import { PageHeader, SectionCard } from "../ui";
import { StatsNav } from "../StatsHub";
import { StatGrid } from "../ui/StatTile";

// ---- The one skeleton of every statistics screen (ui_v2_stats, T06): the items of Estatísticas on top (SubNav), the title with one line
// (PageHeader), the filters in one row (FilterBar), the key numbers (StatTile), one main chart and then the sections (SectionCard).
// Nothing here asks the server: each screen passes what it already reads, so the numbers are the same of the screens of always.
// `top`: something that must come before the numbers (the goal of the month in Meu desempenho)
export const StatsPage = ({ title, description, actions, filter, top, tiles, chart, children, nav = true, busy }) => (
  <div className="ui-stats v2-screen" aria-busy={busy ? "true" : undefined}>
    {nav ? <StatsNav /> : null}
    <PageHeader title={title} description={description} actions={actions} spacing={0} />
    {filter || null}
    {top || null}
    {tiles ? <StatGrid label="Números do período">{tiles}</StatGrid> : null}
    {chart || null}
    {children}
  </div>
);

// ---- A section that opens and closes (the "Mais relatórios" and the parts of Comercial). Closed, its content is not even drawn: nothing
// is asked to the server until the person opens it. `open` from outside (an old address with ?aba=) opens it and brings it into view.
export const FoldCard = ({ id, title, description, open: wanted = false, children, onOpen }) => {
  const [open, setOpen] = useState(wanted);
  const ref = useRef(null);
  useEffect(() => {
    if (!wanted) return;
    setOpen(true);
    const el = ref.current;
    if (el && el.scrollIntoView) setTimeout(() => el.scrollIntoView({ block: "start" }), 0);
  }, [wanted]);
  const toggle = () => { const next = !open; setOpen(next); if (next && onOpen) onOpen(id); };
  return (
    <section ref={ref} id={id ? `secao-${id}` : undefined} className="ui-section-card ui-fold" data-open={open ? "1" : "0"} aria-label={title}>
      <button type="button" className="ui-fold__head" aria-expanded={open} onClick={toggle}>
        <span className="ui-section-card__text">
          <h3 className="ui-section-card__title">{title}</h3>
          {description ? <span className="ui-section-card__desc" style={{ display: "block" }}>{description}</span> : null}
        </span>
        <ChevronDown size={18} aria-hidden="true" className="ui-fold__chev" />
      </button>
      {open ? <div className="ui-section-card__body">{children}</div> : null}
    </section>
  );
};

// ---- A plain table that becomes one card per row on a phone (pk-stack, styles/ui.css): `cols` [{ key, label, right }], each row
// gives the cells by key; the first column is the top of the card. `onRow` makes each row open something (click or Enter).
export const StatTable = ({ label, cols, rows, onRow, rowLabel }) => (
  <div style={{ overflowX: "auto", minWidth: 0 }}>
    <table className="ui-table pk-stack" aria-label={label}>
      <thead><tr>{cols.map((c) => <th key={c.key} className={c.right ? "r" : undefined}>{c.label}</th>)}</tr></thead>
      <tbody>
        {rows.map((r) => (
          <tr key={r.key} tabIndex={onRow ? 0 : undefined} data-click={onRow ? "1" : undefined} aria-label={onRow && rowLabel ? rowLabel(r) : undefined}
            onClick={onRow ? () => onRow(r) : undefined}
            onKeyDown={onRow ? (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onRow(r); } } : undefined}>
            {cols.map((c, i) => (
              <td key={c.key} className={c.right ? "r" : undefined} {...(i === 0 ? { "data-main": "1" } : { "data-label": c.label })}>{r[c.key]}</td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  </div>
);

export { SectionCard };
