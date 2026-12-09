import React from "react";
import { makeStyles } from "@material-ui/core/styles";
import { AlertTriangle, CheckCircle2, Info, Sparkles } from "lucide-react";
import "../../styles/peak.css";

// minutes -> "8 min", "1 h 20", "2 d"
export const hm = (min) => {
  if (min === null || min === undefined) return "—";
  if (min < 1) return "< 1 min";
  if (min < 60) return `${Math.round(min)} min`;
  const h = Math.floor(min / 60);
  if (h >= 24) return `${Math.floor(h / 24)} d`;
  const m = Math.round(min % 60);
  return m ? `${h} h ${String(m).padStart(2, "0")}` : `${h} h`;
};

export const useShared = makeStyles((theme) => {
  const dark = theme.palette.type === "dark";
  const line = "var(--line)";
  const soft = "var(--surface-2)";
  return {
    panel: { background: "var(--card-bg)", border: "1px solid var(--card-line)", borderRadius: 14, padding: theme.spacing(2.25, 2.5), boxShadow: "var(--card-shadow)", minWidth: 0 },
    title: { fontSize: 14.5, fontWeight: 700, margin: 0, letterSpacing: "-0.01em", display: "flex", alignItems: "center", gap: 8 },
    sub: { fontSize: 12.5, color: theme.palette.text.secondary, marginTop: 2 },
    stack: { display: "grid", gap: theme.spacing(2.5), minWidth: 0 },
    insight: { display: "flex", gap: 10, alignItems: "flex-start", padding: "9px 0", borderTop: `1px solid ${line}`, fontSize: 14, lineHeight: 1.45, "&:first-of-type": { borderTop: 0 } },
    dot: { width: 8, height: 8, borderRadius: "50%", marginTop: 7, flex: "none" },
    bar: { height: 7, borderRadius: 999, background: soft, overflow: "hidden", minWidth: 60 },
    fill: { height: "100%", borderRadius: 999, transition: "width .5s cubic-bezier(.2,.8,.2,1)" },
    num: { fontVariantNumeric: "tabular-nums" },
    table: { width: "100%", borderCollapse: "collapse", fontSize: 14, "& th": { textAlign: "left", fontSize: 12, color: theme.palette.text.secondary, fontWeight: 600, padding: "8px 10px", borderBottom: `1px solid ${line}`, whiteSpace: "nowrap" }, "& td": { padding: "10px", borderBottom: `1px solid ${line}`, verticalAlign: "middle" }, "& .r": { textAlign: "right", fontVariantNumeric: "tabular-nums" } },
    scroll: { overflowX: "auto" },
    chip: { display: "inline-block", fontSize: 11.5, fontWeight: 700, padding: "1px 8px", borderRadius: 999 },
  };
});

const TONE = { good: "var(--c-won)", warn: "var(--c-warn)", info: "var(--c-leads)" };

// the sentences the system wrote about the numbers: one line each, with an icon of its tone in a soft circle
const TONE_ICON = { good: CheckCircle2, warn: AlertTriangle, info: Info, bad: AlertTriangle };
export const Insights = ({ items, title = "Leitura do período" }) => {
  const c = useShared();
  if (!items || !items.length) return null;
  return (
    <div className={c.panel}>
      <div className="mx-head">
        <span className="mx-ico" data-tone="info" aria-hidden="true"><Sparkles size={17} /></span>
        <div style={{ minWidth: 0 }}>
          <h2 className="mx-title">{title}</h2>
          <div className="mx-sub">O que os números do período dizem</div>
        </div>
      </div>
      <div className="mx-list">
        {items.map((i, k) => {
          const tone = TONE[i.tone] ? i.tone : "info";
          const Icon = TONE_ICON[tone] || Info;
          return (
            <div className="mx-item" key={k}>
              <span className="mx-ico" data-tone={tone} aria-hidden="true"><Icon size={15} /></span>
              <span className="mx-text">{i.text}</span>
            </div>
          );
        })}
      </div>
    </div>
  );
};

export const SlaBar = ({ pct }) => {
  const c = useShared();
  if (pct === null || pct === undefined) return <span style={{ opacity: 0.5 }}>—</span>;
  const color = pct >= 80 ? "var(--c-won)" : pct >= 50 ? "var(--c-warn)" : "var(--c-lost)";
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 8, minWidth: 110 }}>
      <div className={c.bar} style={{ flex: 1 }}><div className={c.fill} style={{ width: `${pct}%`, background: color }} /></div>
      <span className={c.num} style={{ fontSize: 12.5, fontWeight: 700, width: 36, textAlign: "right" }}>{pct}%</span>
    </div>
  );
};
