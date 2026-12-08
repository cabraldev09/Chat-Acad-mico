import React, { useLayoutEffect, useRef, useState } from "react";
import { Line, LineChart, YAxis } from "recharts";
import { ArrowDownRight, ArrowUpRight } from "lucide-react";

// ---- StatTile: one key number. The label, the value in big tabular numerals, the change against the previous period (green when the
// change is good news (`deltaSuffix` " p.p." for a rate), red when it is bad; `upIsGood={false}` for waiting time, overdue tasks or losses) and, optionally, a tiny line of
// the last days. Colours only from the tokens of styles/ui.css (the line takes the colour of the company).

// the change against the period before, in percent: null when there is nothing to compare with
export const deltaOf = (now, before) => {
  if (now === null || now === undefined || now === "" || before === null || before === undefined || before === "") return null;
  const a = Number(now);
  const b = Number(before);
  if (!Number.isFinite(a) || !Number.isFinite(b) || b === 0) return null;
  return Math.round(((a - b) / Math.abs(b)) * 100);
};

// ---- the row of key numbers never leaves one number alone on its last line. The most columns that fit (each at least 150 px) among the
// splits whose last line is full or one short of full: 6 numbers → 6, 3 + 3 or 2 + 2 + 2; 7 → 7 or 4 + 3 (else one per line); 4 → 4 or 2 + 2.
const TILE_MIN = 150;
const TILE_GAP = 12;
export const statColumns = (count, width) => {
  const n = Math.max(1, Number(count) || 1);
  const w = Number(width) || 0;
  for (let c = n; c > 1; c -= 1) {
    const last = n % c;
    const fits = c * TILE_MIN + (c - 1) * TILE_GAP <= w;
    if (fits && (last === 0 || (last >= 2 && last >= c - 1))) return c;
  }
  return 1;
};

export const StatGrid = ({ children, label }) => {
  const items = React.Children.toArray(children).filter(Boolean);
  const ref = useRef(null);
  const [width, setWidth] = useState(0);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return undefined;
    const read = () => setWidth(el.getBoundingClientRect().width);
    read();
    if (typeof ResizeObserver === "undefined") return undefined;
    const ro = new ResizeObserver(read);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  // before the first measure (and in tests, with no layout) two columns when the count splits evenly, else one
  const cols = width ? statColumns(items.length, width) : (items.length % 2 === 0 ? 2 : 1);
  return (
    <div ref={ref} className="ui-stat-grid" role={label ? "group" : undefined} aria-label={label} data-count={items.length} data-cols={cols}
      style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` }}>
      {items}
    </div>
  );
};

// a long value (money, "6,4 dias") gets a smaller type that follows the width of the card, so it never breaks into two lines
export const valueSize = (text) => (String(text === null || text === undefined ? "" : text).length >= 9 ? "long" : "normal");

const Delta = ({ value, upIsGood, previousLabel, suffix = "%" }) => {
  const v = Number(value);
  const tone = v === 0 ? "neutral" : (v > 0) === upIsGood ? "good" : "bad";
  const Icon = v > 0 ? ArrowUpRight : v < 0 ? ArrowDownRight : null;
  return (
    <span className="ui-delta" data-tone={tone} title={previousLabel}>
      {Icon ? <Icon size={12} aria-hidden="true" /> : null}
      {v > 0 ? "+" : ""}{String(v).replace(".", ",")}{suffix}
      <span className="sr-only" style={{ position: "absolute", width: 1, height: 1, overflow: "hidden", clip: "rect(0 0 0 0)" }}> {previousLabel}</span>
    </span>
  );
};

const Spark = ({ data }) => {
  const points = (data || []).map((v, i) => ({ i, v: Number(v) || 0 }));
  if (points.length < 2) return null;
  return (
    <span className="ui-stat-tile__spark" aria-hidden="true" data-testid="stat-spark">
      <LineChart width={88} height={32} data={points} margin={{ top: 3, right: 3, bottom: 3, left: 3 }}>
        <YAxis hide domain={["dataMin", "dataMax"]} />
        <Line type="monotone" dataKey="v" stroke="var(--brand)" strokeWidth={1.75} dot={false} isAnimationActive={false} />
      </LineChart>
    </span>
  );
};

const StatTile = ({ label, value, unit, delta, deltaSuffix = "%", upIsGood = true, previousLabel = "em relação ao período anterior", spark, hint, loading, onClick, format, id }) => {
  const Tag = onClick ? "button" : "div";
  const shown = format ? format(value) : typeof value === "number" ? value.toLocaleString("pt-BR") : value;
  const hasDelta = delta !== null && delta !== undefined && Number.isFinite(Number(delta));
  return (
    <Tag type={onClick ? "button" : undefined} className="ui-stat-tile" onClick={onClick} data-stat={id} aria-busy={loading ? "true" : undefined}>
      <span className="ui-stat-tile__label">{label}</span>
      {loading ? <span className="ui-skeleton" style={{ height: 32, width: "55%" }} aria-label="Carregando" /> : (
        <span className="ui-stat-tile__row">
          <span className="ui-stat-tile__value" data-size={valueSize(`${shown === null || shown === undefined ? "" : shown}${unit || ""}`)}>{shown === null || shown === undefined || shown === "" ? "—" : shown}{unit ? <span className="ui-stat-tile__unit">{unit}</span> : null}</span>
          {spark ? <Spark data={spark} /> : null}
        </span>
      )}
      {!loading && (hasDelta || hint) ? (
        <span className="ui-stat-tile__foot">
          {hasDelta ? <Delta value={delta} upIsGood={upIsGood} previousLabel={previousLabel} suffix={deltaSuffix} /> : null}
          {hint ? <span>{hint}</span> : null}
        </span>
      ) : null}
    </Tag>
  );
};

export default StatTile;
