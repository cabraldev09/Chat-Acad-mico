import React from "react";
import { RefreshCw } from "lucide-react";

import { i18n } from "../../translate/i18n";

// The pieces of the painel (T03): a block with its own loading, empty and error, the indicators, the bars of the days, the share of each
// name, the hour x weekday grid and the tables (one card per line on the phone). Colors only from the theme (styles/painel-v2.css).

export const t = (key, values) => i18n.t(`painel.${key}`, { ...(values || {}), interpolation: { escapeValue: false } });

export const nf = (n) => Number(n || 0).toLocaleString("pt-BR");

// seconds as people read them: 45 s, 3 min, 1 h 20 min, 2 d 3 h
export const duration = (secs) => {
  if (secs === null || secs === undefined || Number.isNaN(Number(secs))) return null;
  const s = Math.max(0, Math.round(Number(secs)));
  if (s < 60) return `${s} s`;
  const m = Math.round(s / 60);
  if (m < 60) return `${m} min`;
  const h = Math.floor(m / 60);
  if (h < 24) return m % 60 ? `${h} h ${m % 60} min` : `${h} h`;
  const d = Math.floor(h / 24);
  return h % 24 ? `${d} d ${h % 24} h` : `${d} d`;
};
export const durationOr = (secs) => duration(secs) || t("noValue");

export const dayLabel = (iso) => `${String(iso).slice(8, 10)}/${String(iso).slice(5, 7)}`;

export const Skeleton = ({ height = 16, width = "100%", style }) => <span className="pn-skel" aria-hidden="true" style={{ height, width, ...style }} />;

// a block of the painel: the title, one line saying what it shows and its own states
export const Block = ({ title, hint, action, span = 6, state, empty, children, id }) => {
  const { loading, error, retry } = state || {};
  const titleId = id ? `pn-${id}` : undefined;
  return (
    <section className={`pn-card pn-span-${span}`} aria-labelledby={titleId} aria-busy={loading ? "true" : undefined} data-block={id}>
      <div className="pn-card-head">
        <div style={{ minWidth: 0 }}>
          <h2 className="pn-card-title" id={titleId}>{title}</h2>
          {hint ? <p className="pn-card-hint">{hint}</p> : null}
        </div>
        {action}
      </div>
      {loading ? (
        <div style={{ display: "grid", gap: 8 }} aria-label={t("loading")}>
          <Skeleton height={14} width="60%" />
          <Skeleton height={96} />
        </div>
      ) : error ? (
        <div className="pn-error" role="alert">
          <span>{t("error")}</span>
          <button type="button" className="pn-btn pn-btn-quiet" onClick={retry}><RefreshCw size={14} aria-hidden="true" />{t("retry")}</button>
        </div>
      ) : empty ? (
        <p className="pn-note">{typeof empty === "string" ? empty : t("empty")}</p>
      ) : children}
    </section>
  );
};

export const Stat = ({ icon: Icon, label, value, hint, small, loading, span = 3, id }) => (
  <div className={`pn-card pn-span-${span} pn-stat`} data-stat={id} aria-busy={loading ? "true" : undefined}>
    <div className="pn-stat-top">
      <span>{label}</span>
      {Icon ? <span className="pn-stat-icon" aria-hidden="true"><Icon size={18} /></span> : null}
    </div>
    {loading ? <Skeleton height={small ? 24 : 32} width="40%" /> : <div className={`pn-stat-value${small ? " pn-stat-value-sm" : ""}`}>{value}</div>}
    {hint ? <div className="pn-stat-hint">{hint}</div> : null}
  </div>
);

// one bar per day; the label of every bar is in its <title> and the whole chart is described for the screen reader
export const DayBars = ({ rows, pick, format = nf, label }) => {
  const W = 640;
  const H = 180;
  const PAD_B = 22;
  const PAD_T = 8;
  const values = rows.map(pick).map((v) => (v === null || v === undefined ? null : Number(v)));
  const max = Math.max(1, ...values.filter((v) => v !== null));
  const n = Math.max(1, rows.length);
  const slot = W / n;
  const bw = Math.max(2, Math.min(36, slot * 0.62));
  const every = Math.ceil(n / 10);
  const plotH = H - PAD_B - PAD_T;
  return (
    <svg className="pn-bars" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={label}>
      {[0.5, 1].map((f) => <line key={f} className="pn-gridline" x1="0" x2={W} y1={PAD_T + plotH * (1 - f)} y2={PAD_T + plotH * (1 - f)} />)}
      {rows.map((r, i) => {
        const v = values[i];
        const h = v ? Math.max(2, (v / max) * plotH) : 0;
        const x = i * slot + (slot - bw) / 2;
        return (
          <g key={r.day}>
            {v ? <rect className="pn-bar" x={x} y={PAD_T + plotH - h} width={bw} height={h} rx="3"><title>{`${dayLabel(r.day)}: ${format(v)}`}</title></rect> : null}
            {i % every === 0 ? <text className="pn-axis" x={i * slot + slot / 2} y={H - 6} textAnchor="middle">{dayLabel(r.day)}</text> : null}
          </g>
        );
      })}
      <desc>{`${label}. ${rows.map((r, i) => `${dayLabel(r.day)}: ${values[i] === null ? t("noValue") : format(values[i])}`).join("; ")}`}</desc>
    </svg>
  );
};

// the share of each name, as a list with a bar (the number is always written: never only the color)
export const ShareList = ({ rows, pick = (r) => r.started, format = nf, limit = 8 }) => {
  const list = rows.slice(0, limit);
  const max = Math.max(1, ...list.map((r) => Number(pick(r)) || 0));
  return (
    <ul className="pn-share">
      {list.map((r) => {
        const v = Number(pick(r)) || 0;
        return (
          <li key={`${r.id ?? r.type ?? r.channel ?? r.name}`}>
            <span className="pn-share-name" title={r.name}>{r.name}</span>
            <span className="pn-share-value">{pick(r) === null || pick(r) === undefined ? t("noValue") : format(pick(r))}</span>
            <span className="pn-share-track" aria-hidden="true"><span className="pn-share-fill" style={{ width: `${Math.round((v / max) * 100)}%` }} /></span>
          </li>
        );
      })}
    </ul>
  );
};

export const WEEKDAYS = ["Domingo", "Segunda", "Terça", "Quarta", "Quinta", "Sexta", "Sábado"];
const SHORT = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];

// 0 = empty, 1..4 = a quarter of the busiest hour each
export const levelOf = (n, max) => (n > 0 && max > 0 ? Math.min(4, Math.max(1, Math.ceil((n / max) * 4))) : 0);

export const peakOf = (grid) => {
  let best = null;
  grid.forEach((row, d) => row.forEach((n, h) => { if (n > 0 && (!best || n > best.count)) best = { day: d, hour: h, count: n }; }));
  return best;
};

export const Heatmap = ({ grid, label = "att.heat", peakKey = "att.heatPeak" }) => {
  const max = Math.max(0, ...grid.flat());
  const peak = peakOf(grid);
  return (
    <>
      <div className="pn-heat-scroll">
        <div className="pn-heat" role="grid" aria-label={t(label)}>
          {grid.map((row, d) => (
            <div key={d} role="row" style={{ display: "contents" }}>
              <span className="pn-heat-day" role="rowheader">{SHORT[d]}</span>
              {row.map((n, h) => {
                const text = t("att.heatCell", { day: WEEKDAYS[d], hour: String(h).padStart(2, "0"), count: nf(n) });
                return <span key={h} role="gridcell" className="pn-heat-cell" data-level={levelOf(n, max)} data-day={d} data-hour={h} title={text} aria-label={text} />;
              })}
            </div>
          ))}
          <span aria-hidden="true" />
          {Array.from({ length: 24 }, (_, h) => <span key={h} className="pn-heat-hour" aria-hidden="true">{h % 3 === 0 ? String(h).padStart(2, "0") : ""}</span>)}
        </div>
      </div>
      <div className="pn-heat-legend" aria-hidden="true">
        <span>{t("att.heatLess")}</span>
        {[0, 1, 2, 3, 4].map((l) => <span key={l} className="pn-heat-cell" data-level={l} />)}
        <span>{t("att.heatMore")}</span>
      </div>
      {peak ? <p className="pn-heat-peak">{t(peakKey, { day: WEEKDAYS[peak.day], hour: String(peak.hour).padStart(2, "0"), next: String((peak.hour + 1) % 24).padStart(2, "0"), count: nf(peak.count) })}</p> : null}
    </>
  );
};

// columns: [{ key, label, num, render }]
export const DataTable = ({ columns, rows, rowKey, caption }) => (
  <div className="pn-table-wrap">
    <table className="pn-table">
      {caption ? <caption className="pn-sr">{caption}</caption> : null}
      <thead>
        <tr>{columns.map((c) => <th key={c.key} scope="col" className={c.num ? "pn-num" : undefined}>{c.label}</th>)}</tr>
      </thead>
      <tbody>
        {rows.map((r) => (
          <tr key={rowKey(r)}>
            {columns.map((c) => <td key={c.key} data-label={c.label} className={c.num ? "pn-num" : undefined}>{c.render ? c.render(r) : r[c.key]}</td>)}
          </tr>
        ))}
      </tbody>
    </table>
  </div>
);

export const Segment = ({ label, options, value, onChange }) => (
  <div className="pn-segment" role="group" aria-label={label}>
    {options.map((o) => <button key={o.value} type="button" aria-pressed={value === o.value} onClick={() => onChange(o.value)}>{o.label}</button>)}
  </div>
);

// the period of the painel: today, the last 7, 15 or 30 days (today included) or two dates chosen; dates as YYYY-MM-DD of this device
export const PERIODS = ["today", "7", "15", "30", "custom"];
const isoDay = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
export const periodDates = (p, now = new Date()) => {
  const today = isoDay(now);
  if (p.kind === "custom") {
    const from = p.from || today;
    const to = p.to || from;
    return from <= to ? { from, to } : { from: to, to: from };
  }
  const days = p.kind === "today" ? 1 : Number(p.kind) || 7;
  const start = new Date(now.getFullYear(), now.getMonth(), now.getDate() - (days - 1));
  return { from: isoDay(start), to: today };
};

export const PeriodControl = ({ value, onChange }) => {
  const today = isoDay(new Date());
  const current = periodDates(value);
  return (
    <div className="pn-period">
      <div className="pn-segment" role="group" aria-label={t("period.label")}>
        {PERIODS.map((k) => (
          <button key={k} type="button" aria-pressed={value.kind === k}
            onClick={() => onChange(k === "custom" ? { kind: k, from: current.from, to: current.to } : { kind: k })}>
            {t(`period.${k}`)}
          </button>
        ))}
      </div>
      {value.kind === "custom" && (
        <span className="pn-dates">
          <label className="pn-date"><span>{t("period.from")}</span>
            <input type="date" className="pn-select" value={current.from} max={today} onChange={(e) => { const v = e.target.value; onChange({ ...value, from: v }); }} />
          </label>
          <label className="pn-date"><span>{t("period.to")}</span>
            <input type="date" className="pn-select" value={current.to} max={today} onChange={(e) => { const v = e.target.value; onChange({ ...value, to: v }); }} />
          </label>
        </span>
      )}
    </div>
  );
};
