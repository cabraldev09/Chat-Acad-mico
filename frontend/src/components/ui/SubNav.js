import React, { useEffect, useRef } from "react";

// ---- SubNav: the segments of one screen (Visão geral, Atendimento, Funil...). A row of tabs with a line under the open one, in the colour
// of the company. When the segments do not fit (a phone), the row scrolls sideways inside its own bar, never the page, and the open one is
// brought into view by moving only the bar.
// items: [{ key, label, count? }] (or [key, label, count?]); value: the open key; onChange(key).
const norm = (it) => (Array.isArray(it) ? { key: it[0], label: it[1], count: it[2] } : it);

const SubNav = ({ items, value, onChange, label = "Seções", className }) => {
  const bar = useRef(null);
  useEffect(() => {
    const el = bar.current;
    const on = el && el.querySelector('[aria-current="page"]');
    if (!on || el.scrollWidth <= el.clientWidth) return;
    const a = el.getBoundingClientRect();
    const b = on.getBoundingClientRect();
    if (b.left < a.left || b.right > a.right) el.scrollLeft += b.left - a.left - (a.width - b.width) / 2;
  }, [value]);
  return (
    <nav aria-label={label} style={{ minWidth: 0, maxWidth: "100%" }}>
      <div ref={bar} className={`ui-subnav${className ? ` ${className}` : ""}`} data-testid="subnav">
        {(items || []).map(norm).map(({ key, label: text, count }) => (
          <button key={key} type="button" className="ui-subnav__item" aria-current={value === key ? "page" : undefined} onClick={() => onChange && onChange(key)}>
            {text}
            {count !== undefined && count !== null && count !== "" ? <span className="ui-subnav__count">{count}</span> : null}
          </button>
        ))}
      </div>
    </nav>
  );
};

export default SubNav;
