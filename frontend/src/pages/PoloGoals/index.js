import React, { useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { toast } from "react-toastify";
import { Button, Dialog, DialogActions, DialogContent, DialogTitle, IconButton, MenuItem, TextField, Tooltip, makeStyles } from "@material-ui/core";
import { CalendarClock, CalendarDays, ClipboardPaste, Copy, ImageDown, LayoutGrid, Pencil, Plus, Settings2, Table2, Target, Trash2 } from "lucide-react";

import MainContainer from "../../components/MainContainer";
import MainHeader from "../../components/MainHeader";
import MainHeaderButtonsWrapper from "../../components/MainHeaderButtonsWrapper";
import Title from "../../components/Title";
import ShareFrame from "../../components/ShareFrame";
import BrandLogo from "../../components/BrandLogo";
import GoalsTabs from "../../components/GoalsTabs";
import NumberField from "../../components/NumberField";
import { AuthContext } from "../../context/Auth/AuthContext";
import { isManager } from "../../utils/access";
import { brDecimal, copyPng, downloadPng, renderPng } from "../../utils/shareImage";
import api from "../../services/api";
import { EmptyState, ErrorState, SkeletonCards } from "../../components/ui";
import toastError from "../../errors/toastError";
import { appTz } from "../../utils/appTime";
import { useCompany } from "../../context/Company/CompanyContext";

const SHARE_WIDTH = 640;
const WORK_DAYS = [[5, "Segunda a sexta"], [6, "Segunda a sábado"], [7, "Todos os dias"]];
const MONTH_NAMES = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];
const monthName = (key) => MONTH_NAMES[Number(key.slice(5, 7)) - 1];
const monthShort = (key) => monthName(key).slice(0, 3);
const cap = (t) => t.charAt(0).toUpperCase() + t.slice(1);

// What each month of a polo's strip shows: how many were done in that month and how many that month needed, "done/target", in every
// month (past, current and next ones). The target of every month comes from the server (GoalController.rollMonthly), the same number
// the month view and the table show: a month that passed keeps the target it had, the next ones share what is missing of the semester.
const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
const monthTip = (m, now) => {
  const name = cap(monthName(m.month));
  if (m.target === null || m.target === undefined) return `${name}: ${plural(m.done || 0, "matrícula feita", "matrículas feitas")}`;
  const done = plural(m.done || 0, "feita", "feitas");
  return m.month < now ? `${name}: ${done} de ${m.target} da meta do mês` : `${name}: ${done} de ${m.target} previstas`;
};
const thisMonth = () => new Intl.DateTimeFormat("en-CA", { timeZone: appTz() }).format(new Date()).slice(0, 7);
// the colour of a polo says how far it is from the target
const TONE = {
  great: { bg: "#15803d", soft: "rgba(21,128,61,.14)", label: "Meta batida", dot: "🟢" },
  good: { bg: "#22a55a", soft: "rgba(34,165,90,.14)", label: "No caminho", dot: "🟢" },
  warn: { bg: "#d99a00", soft: "rgba(217,154,0,.16)", label: "Atenção", dot: "🟡" },
  low: { bg: "#dc2626", soft: "rgba(220,38,38,.14)", label: "Precisa de reforço", dot: "🔴" },
  none: { bg: "#7b8a9d", soft: "rgba(123,138,157,.16)", label: "Sem meta", dot: "⚪" },
};
const dm = (iso) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;
const shortName = (n) => String(n || "").replace(/\s*-\s*RO$/i, "");
const pctLabel = (p) => (p === null || p === undefined ? "—" : `${brDecimal(p)}%`);
const perDayLabel = (v) => (v === null || v === undefined ? "—" : brDecimal(v));
// the table (like the company spreadsheet) shows the real sign: a polo above its target has a negative "Faltam" and a negative pace
const signedPerDay = (missing, days, fallback) => (missing === null || missing === undefined || !days ? perDayLabel(fallback) : brDecimal(missing / days));
const missingLabel = (r) => (r.missing === null || r.missing === undefined ? "—" : r.missing < 0 ? `+${Math.abs(r.missing)}` : r.missing);
const evenSplit = (total, n) => { const base = Math.floor(total / n); const extra = total - base * n; return Array.from({ length: n }, (_, i) => base + (i < extra ? 1 : 0)); };
const sameArray = (a, b) => a.length === b.length && a.every((v, i) => v === b[i]);

// how much of a stretch of days has passed (calendar days)
const elapsedPct = (startIso, endIso) => {
  const t = new Date(`${startIso}T00:00:00`).getTime();
  const e = new Date(`${endIso}T23:59:59`).getTime();
  return Math.min(100, Math.max(0, ((Date.now() - t) / (e - t)) * 100));
};
const monthRange = (key, goal) => {
  const last = new Date(Number(key.slice(0, 4)), Number(key.slice(5, 7)), 0).getDate();
  const a = `${key}-01`;
  const b = `${key}-${String(last).padStart(2, "0")}`;
  return [a < goal.startsOn ? goal.startsOn : a, b > goal.endsOn ? goal.endsOn : b];
};

// the table the administration already keeps in the spreadsheet (Código, Polo, Meta, Realizado, Cancelados/transferidos)
const LEGACY_SHEET = [
  ["1893", "Buritis - Setor 02 - RO", 70, 11, 0],
  ["1959", "Cerejeiras - Jardim Liberdade - RO", 60, 41, 4],
  ["2027", "Alto Alegre dos Parecis - Centro - RO", 50, 31, 4],
  ["2042", "Mirante da Serra - Centro - RO", 60, 18, 5],
  ["2085", "Porto Velho - Centro - RO", 80, 77, 15],
  ["8251", "Chupinguaia - Centro - RO", 60, 36, 3],
  ["8311", "Vilhena - Centro (S-01) - RO", 80, 117, 23],
  ["8809", "Porto Velho (Juscelino Kubitschek) - RO", 90, 69, 7],
].map((r) => r.join("\t")).join("\n");

const useStyles = makeStyles((theme) => ({
  body: { flex: 1, overflowY: "auto", overflowX: "hidden", ...theme.scrollbarStyles, paddingBottom: theme.spacing(3) },
  periods: { display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center", marginBottom: theme.spacing(1.5) },
  chipBtn: { border: theme.border.divider, background: "transparent", color: "inherit", borderRadius: 999, padding: "6px 14px", cursor: "pointer", fontFamily: "inherit", fontSize: 13.5, fontWeight: 600, "&:hover": { background: theme.palette.action.hover } },
  chipOn: { background: theme.palette.primary.main, color: "white", borderColor: theme.palette.primary.main, "&:hover": { background: theme.palette.primary.main } },
  // always on screen while the list scrolls: what is being looked at (the semester or a month) is never out of sight
  months: { display: "flex", gap: 6, flexWrap: "wrap", marginBottom: theme.spacing(2), position: "sticky", top: 0, zIndex: 3, padding: "8px 0", background: theme.palette.background.default },
  viewing: { display: "inline-flex", alignItems: "center", gap: 8, fontSize: 13, fontWeight: 600, padding: "4px 6px 4px 12px", borderRadius: 999, background: "color-mix(in srgb, var(--c-brand) 10%, transparent)", color: "var(--c-brand)" },
  stripOn: { "& $stripBar": { boxShadow: "0 0 0 2px var(--c-brand)" }, color: "var(--c-brand)", fontWeight: 700 },
  monthBtn: { border: theme.border.divider, background: theme.palette.cards.background, color: "inherit", borderRadius: 12, padding: "6px 12px 7px", cursor: "pointer", fontFamily: "inherit", fontSize: 13, fontWeight: 600, textAlign: "left", minWidth: 76, "&:hover": { background: theme.palette.action.hover } },
  monthOn: { background: theme.palette.primary.main, color: "white", borderColor: theme.palette.primary.main, "&:hover": { background: theme.palette.primary.main } },
  monthCount: { display: "block", fontSize: 11.5, fontWeight: 600, opacity: 0.75, marginTop: 1, fontVariantNumeric: "tabular-nums", whiteSpace: "nowrap" },
  monthBar: { height: 4, borderRadius: 4, marginTop: 6, background: "rgba(127,140,160,.3)", overflow: "hidden" },
  hero: {
    // the summary of the semester in the look of the cards of numbers (blue melting into navy, white text); the ring reads these colours
    display: "grid", gridTemplateColumns: "auto minmax(0,1fr)", gap: theme.spacing(3), alignItems: "center", color: "#fff", borderRadius: 16, padding: theme.spacing(2.5, 3),
    "--text-1": "#fff", "--text-2": "rgba(255,255,255,.8)", "--track": "rgba(255,255,255,.2)", "--c-leads": "#fff",
    background: "radial-gradient(90% 150% at -6% 55%, #6cc0ff 0%, #3b8cff 22%, #2457e6 42%, rgba(25,58,160,.55) 60%, rgba(11,30,66,0) 80%), linear-gradient(100deg, #1b3fae 0%, #0c2147 62%, #0a1a38 100%)", backgroundOrigin: "border-box", backgroundRepeat: "no-repeat", border: "1px solid rgba(255,255,255,.14)", boxShadow: "0 14px 26px -16px rgba(20,60,160,.65)", marginBottom: theme.spacing(2),
    [theme.breakpoints.down("xs")]: { gridTemplateColumns: "1fr", justifyItems: "center", textAlign: "center" },
  },
  heroNum: { fontSize: 44, fontWeight: 700, letterSpacing: "-0.04em", lineHeight: 1, fontVariantNumeric: "tabular-nums" },
  heroSub: { color: "rgba(255,255,255,.82)", fontSize: 13.5, marginTop: 4 },
  facts: { display: "flex", gap: 8, flexWrap: "wrap", marginTop: 14, [theme.breakpoints.down("xs")]: { justifyContent: "center" } },
  fact: { background: "rgba(255,255,255,.12)", border: "1px solid rgba(255,255,255,.18)", borderRadius: "var(--radius-ctl)", padding: "7px 12px", fontSize: 12.5, lineHeight: 1.25, color: "rgba(255,255,255,.82)" },
  factN: { fontWeight: 700, fontSize: 16, fontVariantNumeric: "tabular-nums", display: "block", color: "#fff" },
  toolbar: { display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center", marginBottom: theme.spacing(1.5) },
  seg: { display: "inline-flex", border: theme.border.divider, borderRadius: 10, overflow: "hidden" },
  segBtn: { border: 0, background: "transparent", color: "inherit", padding: "6px 12px", fontFamily: "inherit", fontSize: 13, fontWeight: 600, cursor: "pointer", display: "inline-flex", gap: 6, alignItems: "center" },
  segOn: { background: theme.palette.primary.main, color: "white" },
  grid: { display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(min(100%, 300px), 1fr))", gap: theme.spacing(1.5) },
  card: { background: "var(--card-bg, var(--surface))", border: "1px solid var(--card-line, var(--line))", borderRadius: 14, position: "relative", overflow: "hidden", boxShadow: "var(--card-shadow)", transition: "border-color .15s ease", "&:hover": { borderColor: "var(--c-brand)" } },
  // the name of the polo on a navy band: the head of the card, read first
  cardHead: { display: "flex", alignItems: "center", gap: 10, padding: theme.spacing(1.5, 2), color: "#fff", background: "linear-gradient(100deg, #1b4f9a 0%, #0b4279 45%, #0a2f5c 100%)", "& $rank": { background: "rgba(255,255,255,.18)", color: "#fff" }, "& $hint": { color: "rgba(255,255,255,.8)" }, "& .MuiIconButton-root": { color: "#fff" } },
  cardBody: { padding: theme.spacing(0.5, 2, 2) },
  rank: { width: 26, height: 26, borderRadius: 8, display: "inline-grid", placeItems: "center", fontSize: 12.5, fontWeight: 700, background: theme.palette.action.selected, flexShrink: 0 },
  badge: { borderRadius: 999, padding: "3px 10px", fontSize: 13, fontWeight: 700, fontVariantNumeric: "tabular-nums", color: "#fff", whiteSpace: "nowrap", boxShadow: "0 0 0 2px rgba(255,255,255,.28)" },
  track: { height: 6, borderRadius: 999, background: "var(--track)", position: "relative", marginTop: 14, marginBottom: 12 },
  fill: { height: "100%", borderRadius: 999, transition: "width .7s cubic-bezier(.2,.8,.2,1)" },
  tick: { position: "absolute", top: -4, bottom: -4, width: 2, background: theme.palette.text.primary, opacity: 0.55, borderRadius: 2 },
  nums: { display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(90px, 1fr))", gap: 8 },
  numLabel: { fontSize: 11.5, color: theme.palette.text.secondary },
  numVal: { color: "var(--c-brand)", fontSize: 21, fontWeight: 700, letterSpacing: "-0.02em", fontVariantNumeric: "tabular-nums", lineHeight: 1.15 },
  foot: { display: "flex", justifyContent: "space-between", gap: 8, flexWrap: "wrap", fontSize: 12, color: theme.palette.text.secondary, marginTop: 12, paddingTop: 10, borderTop: theme.border.divider },
  strip: { display: "flex", gap: 5, marginTop: 12, alignItems: "flex-end" },
  stripCol: { flex: 1, textAlign: "center", fontSize: 10.5, color: theme.palette.text.secondary, cursor: "pointer", border: 0, background: "transparent", padding: 0, fontFamily: "inherit" },
  stripOf: { fontWeight: 600, color: theme.palette.text.secondary },
  stripNum: { fontSize: 12.5, fontWeight: 700, lineHeight: "16px", marginBottom: 2, color: theme.palette.text.primary, fontVariantNumeric: "tabular-nums", whiteSpace: "nowrap" },
  stripBar: { height: 26, borderRadius: 5, background: "color-mix(in srgb, var(--c-brand) 9%, transparent)", position: "relative", overflow: "hidden", marginBottom: 3 },
  tableWrap: { overflowX: "auto", background: "var(--surface)", border: "1px solid var(--line)", borderRadius: "var(--radius-card)" },
  table: { borderCollapse: "collapse", width: "100%", minWidth: 860, fontSize: 13.5, fontVariantNumeric: "tabular-nums", "& th": { background: "var(--surface-2)", color: "var(--text-2)", fontSize: 12.5, fontWeight: 600, padding: "10px 12px", textAlign: "center", whiteSpace: "nowrap", borderBottom: "1px solid var(--line)" }, "& td": { padding: "9px 12px", textAlign: "center", borderBottom: theme.border.divider }, "& td:nth-child(2), & th:nth-child(2)": { textAlign: "left" }, "& tfoot td": { fontWeight: 700, background: theme.palette.action.hover } },
  hint: { fontSize: 12.5, color: theme.palette.text.secondary },
  editRow: { display: "grid", gridTemplateColumns: "minmax(160px,1.6fr) 92px 92px 92px 36px", gap: 8, alignItems: "center", padding: "6px 0", borderBottom: theme.border.divider, [theme.breakpoints.down("xs")]: { gridTemplateColumns: "1fr 1fr 1fr 36px" } },
  monthRow: { display: "grid", gridTemplateColumns: "minmax(70px, 110px) minmax(0, 1fr) minmax(0, 1fr)", gap: 8, alignItems: "center", padding: "4px 0" },
  sheet: { width: "100%", fontFamily: "ui-monospace, Menlo, monospace", fontSize: 12.5, whiteSpace: "pre", overflowX: "auto" },
}));

// the ring on the hero: how much of the target is done
const Ring = ({ pct, size = 150, caption = "da meta" }) => {
  const r = (size - 16) / 2;
  const c = 2 * Math.PI * r;
  const v = Math.min(100, pct || 0);
  return (
    <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} role="img" aria-label={`${pctLabel(pct)} ${caption}`}>
      <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--track)" strokeWidth="10" />
      <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--c-leads)" strokeWidth="10" strokeLinecap="round" strokeDasharray={`${(v / 100) * c} ${c}`} transform={`rotate(-90 ${size / 2} ${size / 2})`} style={{ transition: "stroke-dasharray .8s cubic-bezier(.2,.8,.2,1)" }} />
      <text x="50%" y="48%" textAnchor="middle" fill="var(--text-1)" style={{ fontSize: 26, fontWeight: 700, letterSpacing: "-0.03em" }}>{pct === null || pct === undefined ? "—" : `${brDecimal(pct)}%`}</text>
      <text x="50%" y="63%" textAnchor="middle" fill="var(--text-2)" style={{ fontSize: 12 }}>{caption}</text>
    </svg>
  );
};

// the picture that goes to the group: its own colours, whatever the theme
const ShareCard = ({ rows, totals, heading, sub }) => (
  <div style={{ background: "#fff", color: "#0b1a2e", fontFamily: "Geist, system-ui, sans-serif" }}>
    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "22px 30px 18px" }}>
      <BrandLogo height={46} tone="color" />
      <div style={{ textAlign: "right", fontSize: 14, color: "#4b5d73" }}>{sub}</div>
    </div>
    <div style={{ background: "linear-gradient(135deg, #0B4279, #0693E3)", color: "#fff", padding: "20px 30px 22px" }}>
      <div style={{ fontSize: 28, fontWeight: 700, letterSpacing: "-0.03em" }}>{heading}</div>
      <div style={{ display: "flex", gap: 28, marginTop: 14, alignItems: "flex-end" }}>
        {[["Feitas", totals.done], ["Meta", totals.target], ["Faltam", Math.max(0, totals.missing)]].map(([l, v]) => (
          <div key={l}>
            <div style={{ fontSize: 13, opacity: 0.85 }}>{l}</div>
            <div style={{ fontSize: 38, fontWeight: 700, letterSpacing: "-0.04em", lineHeight: 1.05 }}>{v}</div>
          </div>
        ))}
        <div style={{ marginLeft: "auto", textAlign: "right" }}>
          <div style={{ fontSize: 13, opacity: 0.85 }}>Progresso</div>
          <div style={{ fontSize: 38, fontWeight: 700, letterSpacing: "-0.04em", lineHeight: 1.05, color: "#FEF84C" }}>{pctLabel(totals.pct)}</div>
        </div>
      </div>
      <div style={{ height: 10, borderRadius: 999, background: "rgba(255,255,255,.25)", marginTop: 16, overflow: "hidden" }}>
        <div style={{ width: `${Math.min(100, totals.pct || 0)}%`, height: "100%", background: "#FEF84C", borderRadius: 999 }} />
      </div>
    </div>
    <div style={{ padding: "6px 30px 4px" }}>
      <div style={{ display: "grid", gridTemplateColumns: "minmax(0,1fr) 54px 54px 62px 88px", gap: 8, padding: "12px 0 8px", fontSize: 12.5, color: "#6b7b90", fontWeight: 600 }}>
        <span>Polo</span><span style={{ textAlign: "right" }}>Meta</span><span style={{ textAlign: "right" }}>Feitas</span><span style={{ textAlign: "right" }}>Faltam</span><span style={{ textAlign: "right" }}>Progresso</span>
      </div>
      {rows.map((r) => (
        <div key={r.poloId} style={{ display: "grid", gridTemplateColumns: "minmax(0,1fr) 54px 54px 62px 88px", gap: 8, alignItems: "center", padding: "10px 0", borderTop: "1px solid #e6ecf4", fontSize: 16 }}>
          <span style={{ fontWeight: 600, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{shortName(r.name)}</span>
          <span style={{ textAlign: "right", fontVariantNumeric: "tabular-nums" }}>{r.p.target === null ? "—" : r.p.target}</span>
          <span style={{ textAlign: "right", fontWeight: 700, fontVariantNumeric: "tabular-nums" }}>{r.p.done}</span>
          <span style={{ textAlign: "right", fontVariantNumeric: "tabular-nums", color: r.p.missing !== null && r.p.missing <= 0 ? "#15803d" : "#0b1a2e" }}>{missingLabel(r.p)}</span>
          <span style={{ textAlign: "right" }}>
            <span style={{ display: "inline-block", minWidth: 76, textAlign: "center", borderRadius: 999, padding: "3px 8px", fontSize: 14, fontWeight: 700, color: "#fff", background: TONE[r.p.status].bg, fontVariantNumeric: "tabular-nums" }}>{pctLabel(r.p.pct)}</span>
          </span>
        </div>
      ))}
    </div>
    <div style={{ background: "#f4f8fc", padding: "14px 30px", display: "flex", justifyContent: "space-between", fontSize: 14, fontWeight: 600, marginTop: 8, whiteSpace: "nowrap", gap: 12 }}>
      <span>{totals.daysLeft} dia{totals.daysLeft === 1 ? "" : "s"} útei{totals.daysLeft === 1 ? "l" : "s"}</span>
      <span>{totals.perDay === null ? "—" : brDecimal(totals.perDay, 1)} matrículas/dia</span>
    </div>
  </div>
);

const textFor = (goal, rows, totals, heading, rangeLabel) => {
  const head =
    `📊 ${heading} — ${rangeLabel}\n\n` +
    `Meta total: ${totals.target}\nRealizado: ${totals.done}\nFaltam: ${Math.max(0, totals.missing)}\nProgresso geral: ${pctLabel(totals.pct)}\n` +
    `Dias úteis restantes: ${totals.daysLeft}\nPrecisamos de: ${totals.perDay === null ? "—" : brDecimal(totals.perDay, 1)} matrículas por dia`;
  const rank = rows.map((r) => `${TONE[r.p.status].dot} ${shortName(r.name)}: ${r.p.done}/${r.p.target === null ? "—" : r.p.target} — ${pctLabel(r.p.pct)}`).join("\n");
  return `${head}\n\n🏆 Ranking dos polos\n\n${rank}`;
};

// the dates, the title and the working-day rule of a period (a semester)
const PeriodDialog = ({ open, onClose, goal, onSaved }) => {
  const [f, setF] = useState({ title: "", startsOn: "", endsOn: "", workDays: 5, extra: "", entryTerm: "" });
  const [saving, setSaving] = useState(false);
  // what the calendar of the period looks like: the working days and the days taken out (holidays, and the days the company adds)
  const [cal, setCal] = useState(null);
  useEffect(() => {
    if (!open) return;
    if (goal) setF({ title: goal.title || "", startsOn: goal.startsOn, endsOn: goal.endsOn, workDays: goal.workDays, extra: (goal.extraHolidays || []).map((d) => d.split("-").reverse().join("/")).join("\n"), entryTerm: goal.entryTerm || "" });
    else {
      const y = new Date().getFullYear();
      const second = new Date().getMonth() >= 6;
      setF({ title: `Graduação ${second ? 2 : 1}º semestre de ${y}`, startsOn: `${y}-${second ? "07" : "01"}-01`, endsOn: `${y}-${second ? "12-31" : "06-30"}`, workDays: 5, extra: "", entryTerm: `${y}/${second ? 2 : 1}` });
    }
  }, [open, goal]);
  useEffect(() => {
    if (!open || !f.startsOn || !f.endsOn || f.startsOn > f.endsOn) { setCal(null); return undefined; }
    const timer = setTimeout(() => {
      api.get("/goals/calendar", { params: { from: f.startsOn, to: f.endsOn, workDays: f.workDays, extra: f.extra } }).then(({ data }) => setCal(data)).catch(() => setCal(null));
    }, 300);
    return () => clearTimeout(timer);
  }, [open, f.startsOn, f.endsOn, f.workDays, f.extra]);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const save = async () => {
    setSaving(true);
    try {
      let id;
      if (goal) {
        await api.put(`/goals/${goal.id}`, { title: f.title, startsOn: f.startsOn, endsOn: f.endsOn, entryTerm: f.entryTerm });
        await api.put(`/goals/${goal.id}/polos`, { workDays: f.workDays, extraHolidays: f.extra });
        id = goal.id;
      } else {
        const { data } = await api.post("/goals", { kind: "polo", title: f.title, startsOn: f.startsOn, endsOn: f.endsOn, entryTerm: f.entryTerm, members: [] });
        await api.put(`/goals/${data.id}/polos`, { workDays: f.workDays, extraHolidays: f.extra });
        id = data.id;
      }
      toast.success(goal ? "Período atualizado." : "Semestre criado.");
      onSaved(id);
    } catch (e) { toastError(e); }
    setSaving(false);
  };
  return (
    <Dialog open={open} onClose={onClose} maxWidth="xs" fullWidth>
      <DialogTitle>{goal ? "Período das metas" : "Novo semestre de metas"}</DialogTitle>
      <DialogContent>
        <TextField fullWidth variant="outlined" margin="dense" label="Nome" value={f.title} onChange={set("title")} />
        <TextField fullWidth variant="outlined" margin="dense" label="Período de entrada" value={f.entryTerm} onChange={set("entryTerm")} placeholder="2027/1" InputLabelProps={{ shrink: true }}
          error={!!f.entryTerm && !/^20\d{2}\/[12]$/.test(f.entryTerm)}
          helperText="As matrículas de alunos com este período de entrada contam neste semestre, mesmo feitas depois do fim. Sem período no aluno, vale a data." />
        <TextField fullWidth variant="outlined" margin="dense" type="date" label="Início" value={f.startsOn} onChange={set("startsOn")} InputLabelProps={{ shrink: true }} />
        <TextField fullWidth variant="outlined" margin="dense" type="date" label="Fim" value={f.endsOn} onChange={set("endsOn")} InputLabelProps={{ shrink: true }} />
        <TextField select fullWidth variant="outlined" margin="dense" label="Dias úteis" value={f.workDays} onChange={(e) => setF({ ...f, workDays: Number(e.target.value) })}>
          {WORK_DAYS.map(([v, l]) => <MenuItem key={v} value={v}>{l}</MenuItem>)}
        </TextField>
        <TextField fullWidth multiline minRows={2} variant="outlined" margin="dense" label="Outros dias sem expediente" value={f.extra} onChange={set("extra")} InputLabelProps={{ shrink: true }}
          placeholder={"29/05/2026\n05/06/2026"} helperText="Um dia por linha (feriado da cidade, recesso). Os feriados nacionais e de Rondônia já entram na conta." />
        {cal && (
          <div style={{ marginTop: 8, padding: "10px 12px", borderRadius: 10, background: "rgba(11,66,121,.07)", fontSize: 13.5 }}>
            <b>{cal.total} dias úteis</b> neste período{cal.holidays && cal.holidays.length ? `, fora ${cal.holidays.length} dia${cal.holidays.length === 1 ? "" : "s"} sem expediente:` : "."}
            {cal.holidays && cal.holidays.length > 0 && (
              <div style={{ marginTop: 4, fontSize: 12.5, opacity: 0.85, lineHeight: 1.5 }}>
                {cal.holidays.map((h) => `${h.date.slice(8, 10)}/${h.date.slice(5, 7)} ${h.name}`).join(" · ")}
              </div>
            )}
          </div>
        )}
        <div style={{ fontSize: 12.5, opacity: 0.75, marginTop: 8 }}>A meta de cada polo vale para o período todo e é distribuída pelos meses dele. Se você trocar os meses do período, a distribuição mensal volta a ser igual para todos.</div>
      </DialogContent>
      <DialogActions>
        <Button variant="outlined" color="secondary" onClick={onClose}>Cancelar</Button>
        <Button variant="contained" color="primary" onClick={save} disabled={saving || !f.startsOn || !f.endsOn || f.startsOn > f.endsOn || (!!f.entryTerm && !/^20\d{2}\/[12]$/.test(f.entryTerm))}>Salvar</Button>
      </DialogActions>
    </Dialog>
  );
};

// quick edit of ONE polo: target of the semester, what it already has, cancellations and the target of each month
const PoloDialog = ({ open, onClose, row, data, onSaved }) => {
  const classes = useStyles();
  const [f, setF] = useState(null);
  const [saving, setSaving] = useState(false);
  const months = (data && data.months) || [];
  useEffect(() => {
    if (!open || !row) return;
    setF({ target: row.target, manual: row.manual, canceled: row.canceled, monthly: [...row.monthly], adjust: months.map((m) => row.manualMonthly[m] || 0), inCourse: row.inCourse });
  }, [open, row]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!f || !row) return null;
  const sum = f.monthly.reduce((t, v) => t + v, 0);
  // changing the semester target spreads it again, unless the months were set by hand
  const changeTarget = (v) => {
    const wasEven = f.target !== null && sameArray(f.monthly, evenSplit(f.target || 0, months.length));
    setF({ ...f, target: v, monthly: wasEven || f.target === null ? evenSplit(v || 0, months.length) : f.monthly });
  };
  const save = async () => {
    setSaving(true);
    try {
      const manualMonthly = {};
      months.forEach((m, i) => { if (f.adjust[i]) manualMonthly[m] = f.adjust[i]; });
      // what is typed stays: the cancelled are the total minus the students in course typed
      const total = (row.auto || 0) + (f.manual || 0) + f.adjust.reduce((t, n) => t + (Number(n) || 0), 0);
      await api.put(`/goals/${data.goal.id}/polos/${row.poloId}`, { target: f.target, manual: f.manual, canceled: Math.max(0, total - (f.inCourse || 0)), monthly: f.target === null ? null : f.monthly, manualMonthly });
      toast.success("Meta do polo atualizada.");
      onSaved();
    } catch (e) { toastError(e); }
    setSaving(false);
  };
  return (
    <Dialog open={open} onClose={onClose} maxWidth="sm" fullWidth scroll="paper">
      <DialogTitle>{shortName(row.name)}</DialogTitle>
      <DialogContent dividers>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))", gap: 10 }}>
          <NumberField fullWidth variant="outlined" size="small" nullable label="Meta do semestre" InputLabelProps={{ shrink: true }} value={f.target} onChange={changeTarget} />
          <NumberField fullWidth variant="outlined" size="small" label="Já realizado" helperText={`${row.auto || 0} no CRM`} InputLabelProps={{ shrink: true }} value={(row.auto || 0) + (f.manual || 0)} onChange={(v) => setF({ ...f, manual: (v || 0) - (row.auto || 0) })} />
          <NumberField fullWidth variant="outlined" size="small" label="Alunos em curso" InputLabelProps={{ shrink: true }} value={f.inCourse || 0}
            onChange={(v) => setF({ ...f, inCourse: v || 0 })} />
        </div>
        <div className={classes.hint} style={{ marginTop: 6 }}>Cancelados: {Math.max(0, (row.auto || 0) + (f.manual || 0) + (f.adjust || []).reduce((t, n) => t + (Number(n) || 0), 0) - (f.inCourse || 0))} (automático: matrículas menos alunos em curso).{row.updatedAt ? ` Atualizado em ${new Date(row.updatedAt).toLocaleDateString("pt-BR")}${row.updatedBy ? ` por ${String(row.updatedBy).split(" ")[0]}` : ""}.` : ""}</div>
        <div className={classes.hint} style={{ marginTop: 6 }}>No CRM este polo tem {row.auto} matrícula{row.auto === 1 ? "" : "s"} no período; o total fica exatamente o que você digitar em Já realizado{(f.manual || 0) < 0 ? ` (${-(f.manual || 0)} a menos que o CRM, correção registrada)` : ""}.</div>

        <div style={{ display: "flex", alignItems: "center", marginTop: 16 }}>
          <div style={{ fontWeight: 700, flex: 1 }}>Meta de cada mês</div>
          <Button size="small" disabled={f.target === null} onClick={() => setF({ ...f, monthly: evenSplit(f.target || 0, months.length) })}>Distribuir igualmente</Button>
        </div>
        <div className={`${classes.monthRow} ${classes.hint}`} style={{ fontWeight: 600 }}><span>Mês</span><span>Meta do mês</span><span title="Matrículas do mês que não estão no CRM">Ajuste (+)</span></div>
        {months.map((m, i) => (
          <div className={classes.monthRow} key={m}>
            <span style={{ textTransform: "capitalize" }}>{monthName(m)}</span>
            <NumberField variant="outlined" size="small" value={f.monthly[i]} onChange={(v) => setF({ ...f, monthly: f.monthly.map((x, k) => (k === i ? v : x)) })} />
            <NumberField variant="outlined" size="small" value={f.adjust[i]} onChange={(v) => setF({ ...f, adjust: f.adjust.map((x, k) => (k === i ? v : x)) })} />
          </div>
        ))}
        <div className={classes.hint} style={{ marginTop: 8, color: f.target !== null && sum !== f.target ? "var(--c-warn)" : undefined }}>
          Soma dos meses: {sum}{f.target !== null ? ` de ${f.target} do semestre${sum === f.target ? "" : sum > f.target ? ` (${sum - f.target} a mais)` : ` (faltam ${f.target - sum})`}` : ""}.
        </div>
      </DialogContent>
      <DialogActions>
        <Button variant="outlined" color="secondary" onClick={onClose}>Cancelar</Button>
        <Button variant="contained" color="primary" onClick={save} disabled={saving}>Salvar</Button>
      </DialogActions>
    </Dialog>
  );
};

// every polo at once: targets, the enrollments outside the CRM and the students in course today. The cancellations are not typed: they are what is left
// when the students in course are taken from the enrollments, and stay saved so that every new enrollment of the CRM raises the students in course
const EditDialog = ({ open, onClose, data, onSaved }) => {
  const classes = useStyles();
  const [rows, setRows] = useState([]);
  const [saving, setSaving] = useState(false);
  const [add, setAdd] = useState("");
  useEffect(() => {
    if (!open || !data) return;
    // "Já realizado" and "Alunos em curso" are what the person types and stay exactly so (one never moves the other); what is stored is derived when saving
    setRows((data.rows || []).map((r) => ({ poloId: r.poloId, name: r.name, code: r.code, target: r.target, manual: r.manual, canceled: r.canceled, auto: r.auto, monthly: r.monthly, manualMonthly: r.manualMonthly, oldTarget: r.target, done: r.done, inCourse: r.inCourse, monthAdjust: (r.adjust || 0) - (r.manual || 0), updatedAt: r.updatedAt, updatedBy: r.updatedBy })));
    setAdd("");
  }, [open, data]);
  const set = (i, patch) => setRows((rs) => rs.map((r, k) => (k === i ? { ...r, ...patch } : r)));
  const free = ((data && data.available) || []).filter((p) => !rows.some((r) => r.poloId === p.id));
  const save = async () => {
    setSaving(true);
    try {
      await api.put(`/goals/${data.goal.id}/polos`, {
        rows: rows.map((r) => ({
          poloId: r.poloId, target: r.target, manual: (r.done || 0) - (r.auto || 0) - (r.monthAdjust || 0), canceled: Math.max(0, (r.done || 0) - (r.inCourse || 0)), manualMonthly: r.manualMonthly,
          // a changed target is spread again over the months; an untouched one keeps its monthly targets
          monthly: r.target === r.oldTarget ? r.monthly : undefined,
        })),
      });
      toast.success("Metas dos polos salvas.");
      onSaved();
    } catch (e) { toastError(e); }
    setSaving(false);
  };
  return (
    <Dialog open={open} onClose={onClose} maxWidth="md" fullWidth scroll="paper">
      <DialogTitle>Metas de todos os polos</DialogTitle>
      <DialogContent dividers>
        <div className={`${classes.editRow} ${classes.hint}`} style={{ fontWeight: 600 }}><span>Polo</span><span>Meta</span><span title="Total de matrículas do polo no semestre: as do CRM já estão incluídas">Já realizado</span><span title="Quem está estudando hoje. Os cancelados saem sozinhos: matrículas menos alunos em curso.">Alunos em curso</span><span /></div>
        {rows.map((r, i) => (
          <div className={classes.editRow} key={r.poloId}>
            <div><div style={{ fontWeight: 600, fontSize: 14 }}>{r.name}</div><div className={classes.hint}>{r.code ? `Código ${r.code} · ` : ""}{r.auto} no CRM · {Math.max(0, (r.done || 0) - (r.inCourse || 0))} cancelados (automático){r.updatedAt ? ` · atualizado em ${new Date(r.updatedAt).toLocaleDateString("pt-BR")}${r.updatedBy ? ` por ${String(r.updatedBy).split(" ")[0]}` : ""}` : ""}</div></div>
            <NumberField size="small" variant="outlined" nullable value={r.target} onChange={(v) => set(i, { target: v })} />
            <NumberField size="small" variant="outlined" value={r.done || 0} onChange={(v) => set(i, { done: v || 0 })} />
            <NumberField size="small" variant="outlined" value={r.inCourse || 0} onChange={(v) => set(i, { inCourse: v || 0 })} />
            <Button size="small" aria-label="Tirar polo" style={{ minWidth: 0 }} onClick={() => setRows((rs) => rs.filter((_, k) => k !== i))}><Trash2 size={16} /></Button>
          </div>
        ))}
        {free.length > 0 && (
          <TextField select size="small" variant="outlined" label="Adicionar polo" value={add} style={{ minWidth: 260, marginTop: 14 }}
            onChange={(e) => { const p = free.find((x) => x.id === Number(e.target.value)); if (p) setRows((rs) => [...rs, { poloId: p.id, name: p.name, code: p.code, target: null, manual: 0, canceled: 0, auto: 0, monthly: [], manualMonthly: {}, oldTarget: null, done: 0, inCourse: 0, monthAdjust: 0 }]); setAdd(""); }}>
            {free.map((p) => <MenuItem key={p.id} value={p.id}>{p.name}</MenuItem>)}
          </TextField>
        )}
        <div className={classes.hint} style={{ marginTop: 12 }}>
          Para ajustar a meta de um mês, use o lápis no cartão do polo. As matrículas do CRM entram sozinhas; “Já realizado” é o total de matrículas do polo (as que o CRM já conta entram nele). Informe quantos alunos estão em curso: o número de cancelados é calculado (matrículas menos alunos em curso) e cada nova matrícula do CRM aumenta os alunos em curso.
        </div>
      </DialogContent>
      <DialogActions>
        <Button variant="outlined" color="secondary" onClick={onClose}>Cancelar</Button>
        <Button variant="contained" color="primary" onClick={save} disabled={saving}>Salvar</Button>
      </DialogActions>
    </Dialog>
  );
};

// paste the spreadsheet: found polos are updated, missing ones are created
const parseSheet = (text) =>
  text.split("\n").map((l) => l.trim()).filter(Boolean).map((l) => {
    const c = l.split(/\t|;/).map((x) => x.trim());
    const num = (v) => Number(String(v || 0).replace(/\D/g, "")) || 0;
    if (c.length >= 5) return { code: c[0], name: c[1], target: num(c[2]), done: num(c[3]), canceled: num(c[4]) };
    return { code: "", name: c[0], target: num(c[1]), done: num(c[2]), canceled: num(c[3]) };
  });

const ImportDialog = ({ open, onClose, goal, onSaved }) => {
  const classes = useStyles();
  // the table of the current operation comes filled in (it is the one its administration keeps); another company starts empty
  const { company } = useCompany();
  const SHEET = company.legacy ? LEGACY_SHEET : "";
  const [text, setText] = useState(SHEET);
  const [preview, setPreview] = useState(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (open) { setText(SHEET); setPreview(null); } }, [open]);
  const run = async (dryRun) => {
    setBusy(true);
    try {
      const { data } = await api.post(`/goals/${goal.id}/polos/import`, { items: parseSheet(text), dryRun });
      if (dryRun) setPreview(data);
      else { toast.success(`Metas carregadas: ${data.updated} polos atualizados e ${data.created} criados.`); onSaved(); }
    } catch (e) { toastError(e); }
    setBusy(false);
  };
  return (
    <Dialog open={open} onClose={onClose} maxWidth="md" fullWidth scroll="paper">
      <DialogTitle>Carregar a planilha de metas</DialogTitle>
      <DialogContent dividers>
        <div className={classes.hint} style={{ marginBottom: 8 }}>
          Uma linha por polo, com as colunas separadas por tabulação (é só copiar da planilha): <b>Código, Polo, Meta, Realizado, Cancelados</b>. O realizado é o total do polo no período; o que o CRM já contou é descontado para não somar duas vezes. A tabela abaixo já vem com os polos da sua planilha.
        </div>
        <textarea className={classes.sheet} rows={10} value={text} onChange={(e) => { setText(e.target.value); setPreview(null); }} spellCheck={false} />
        {preview && (
          <div style={{ marginTop: 12 }}>
            <div style={{ fontWeight: 700, marginBottom: 4 }}>O que vai acontecer: {preview.updated} polos atualizados, {preview.created} novos{preview.errors ? `, ${preview.errors} linhas com problema` : ""}.</div>
            {preview.rows.map((r) => (
              <div key={r.line} className={classes.hint} style={{ color: r.status === "error" ? "var(--c-lost)" : undefined }}>
                {r.status === "new" ? "Novo" : r.status === "update" ? "Atualiza" : "Erro"} · {r.name || "linha sem nome"}{r.status !== "error" ? ` · meta ${r.target} · realizado ${r.done} · cancelados ${r.canceled}` : " · confira o nome e a meta"}
              </div>
            ))}
          </div>
        )}
      </DialogContent>
      <DialogActions>
        <Button variant="outlined" color="secondary" onClick={onClose}>Cancelar</Button>
        <Button variant="outlined" onClick={() => run(true)} disabled={busy || !text.trim()}>Conferir</Button>
        <Button variant="contained" color="primary" onClick={() => run(false)} disabled={busy || !preview || preview.errors === preview.rows.length}>Carregar</Button>
      </DialogActions>
    </Dialog>
  );
};


// postpones the end of the goal (the institution extended the intake, for example): the new date and the reason are kept in the history
const PostponeDialog = ({ goal, onClose, onDone }) => {
  const [endsOn, setEndsOn] = useState(String(goal.endsOn).slice(0, 10));
  const [reason, setReason] = useState("");
  const [saving, setSaving] = useState(false);
  const save = async () => {
    setSaving(true);
    try {
      await api.post(`/goals/${goal.id}/postpone`, { endsOn, reason });
      toast.success("Prazo da meta alterado. O ritmo diário foi recalculado.");
      onDone();
    } catch (e) { toastError(e); }
    setSaving(false);
  };
  return (
    <Dialog open onClose={onClose} maxWidth="xs" fullWidth>
      <DialogTitle>Adiar o prazo da meta</DialogTitle>
      <DialogContent>
        <div style={{ fontSize: 13.5, color: "var(--text-2)", marginBottom: 8 }}>Hoje termina em {dm(goal.endsOn)}. A nova data vale para todos os polos desta meta e o ritmo diário é recalculado.</div>
        <TextField fullWidth type="date" variant="outlined" margin="dense" label="Novo fim" InputLabelProps={{ shrink: true }} value={endsOn} onChange={(e) => setEndsOn(e.target.value)} />
        <TextField fullWidth multiline rows={2} variant="outlined" margin="dense" label="Motivo" placeholder="Ex.: a instituição prorrogou as matrículas" value={reason} onChange={(e) => setReason(e.target.value)} />
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose} disabled={saving}>Cancelar</Button>
        <Button variant="contained" color="primary" onClick={save} disabled={saving || !endsOn || !reason.trim() || endsOn === String(goal.endsOn).slice(0, 10)}>Salvar novo prazo</Button>
      </DialogActions>
    </Dialog>
  );
};

const PoloGoals = () => {
  const classes = useStyles();
  const { user } = useContext(AuthContext);
  const manager = isManager(user);
  const [data, setData] = useState(null);
  const [view, setView] = useState("cards");
  const [month, setMonth] = useState(null);
  const [dialog, setDialog] = useState(null); // period-new | period-edit | all | import | { polo }
  const [busy, setBusy] = useState(false);
  const shareRef = useRef(null);
  const [changes, setChanges] = useState([]);
  const [failed, setFailed] = useState(false);

  const load = useCallback(async (goalId) => {
    setFailed(false);
    try {
      const { data: d } = await api.get("/goals/polos", { params: goalId ? { goalId } : {} });
      setData(d);
      setMonth((m) => (m && (d.months || []).includes(m) ? m : null));
    } catch (e) { setFailed(true); toastError(e); }
  }, []);
  useEffect(() => { load(); }, [load]);

  const goal = data && data.goal;
  const goalId = goal ? goal.id : null;
  useEffect(() => {
    if (!manager || !goalId) { setChanges([]); return; }
    api.get(`/goals/${goalId}/changes`).then(({ data: c }) => setChanges(c)).catch(() => setChanges([]));
  }, [manager, goalId, data]);
  const mi = goal && month ? data.months.indexOf(month) : -1;
  const daysLeft = goal ? (month ? data.monthTotals[mi].daysLeft : goal.daysLeft) : 0;
  // each row with the numbers of what is on screen: the semester or the chosen month
  const shown = useMemo(() => {
    if (!data || !data.goal) return { rows: [], totals: null };
    const rows = data.rows.map((r) => ({ ...r, p: month ? r.months[mi] : r }));
    // the polos keep the order of the semester in every month: choosing a month changes the numbers, never the place of a card
    const t = month ? data.monthTotals[mi] : data.totals;
    return { rows: rows.filter((r) => r.p.target !== null || r.p.done > 0), totals: { ...t, daysLeft } };
  }, [data, month, mi, daysLeft]);
  const pace = useMemo(() => {
    if (!goal) return 0;
    const [a, b] = month ? monthRange(month, goal) : [goal.startsOn, goal.endsOn];
    return elapsedPct(a, b);
  }, [goal, month]);

  const heading = goal ? `${goal.title || "Matrículas por polo"}${month ? ` · ${cap(monthName(month))}` : ""}` : "";
  const rangeLabel = goal ? (month ? `${dm(monthRange(month, goal)[0])} até ${dm(monthRange(month, goal)[1])}` : `${dm(goal.startsOn)} até ${dm(goal.endsOn)}`) : "";
  const fileName = goal ? `matriculas-por-polo-${month || `${goal.startsOn}-${goal.endsOn}`}.png` : "matriculas.png";
  const withPng = (fn) => async () => {
    setBusy(true);
    try { await fn(await renderPng(shareRef.current, SHARE_WIDTH)); } catch (e) { toast.error("Não foi possível gerar a imagem. Tire um print da tela."); }
    setBusy(false);
  };
  const download = withPng(async (url) => { downloadPng(url, fileName); });
  const copyImage = withPng(async (url) => {
    try { await copyPng(url); toast.success("Imagem copiada. Cole na conversa do WhatsApp."); } catch (e) { downloadPng(url, fileName); toast.info("Este navegador não copia imagem; a imagem foi baixada."); }
  });
  const copyText = async () => {
    try { await navigator.clipboard.writeText(textFor(goal, shown.rows, shown.totals, heading, rangeLabel)); toast.success("Texto copiado. É só colar no grupo."); } catch (e) { toast.error("Não foi possível copiar."); }
  };
  const reload = () => { setDialog(null); load(goal && goal.id); };

  // before the first answer the page says what is happening: loading, or that it failed and how to try again (never a blank page)
  if (!data) {
    return (
      <MainContainer>
        <MainHeader><Title>Metas</Title></MainHeader>
        {failed
          ? <ErrorState title="Não foi possível carregar as metas dos polos." onRetry={() => load()} />
          : <div style={{ padding: 16 }} aria-busy="true"><SkeletonCards n={4} height={120} /></div>}
      </MainContainer>
    );
  }
  const { totals } = shown;

  return (
    <MainContainer>
      <MainHeader>
        <Title>Metas</Title>
        <MainHeaderButtonsWrapper>
          {manager && goal && <Button variant="outlined" startIcon={<ClipboardPaste size={16} />} onClick={() => setDialog("import")}>Carregar planilha</Button>}
          {manager && goal && <Button variant="contained" color="primary" startIcon={<Settings2 size={16} />} onClick={() => setDialog("all")}>Editar metas</Button>}
          {manager && <Button variant="outlined" startIcon={<Plus size={16} />} onClick={() => setDialog("period-new")}>Novo semestre</Button>}
        </MainHeaderButtonsWrapper>
      </MainHeader>

      <div className={classes.body}>
        <GoalsTabs current="polo" />
        {!goal && (
          <EmptyState icon={<Target size={20} />} title="Ainda não há um período de metas por polo."
            text={manager ? "Crie o semestre, defina o início e o fim, e carregue a planilha dos polos." : "As metas aparecem aqui quando a administração cadastrar."}
            action={manager ? <Button variant="contained" color="primary" startIcon={<Plus size={16} />} onClick={() => setDialog("period-new")}>Novo semestre</Button> : null} />
        )}

        {goal && (
          <>
            <div className={classes.periods}>
              {data.periods.map((p) => (
                <button key={p.id} type="button" className={`${classes.chipBtn} ${p.id === goal.id ? classes.chipOn : ""}`} onClick={() => load(p.id)}>{p.title ? `${p.title} · ` : ""}{dm(p.startsOn)} – {dm(p.endsOn)}</button>
              ))}
              {manager && (
                <Tooltip title="Definir início, fim e dias úteis do período"><IconButton size="small" onClick={() => setDialog("period-edit")} aria-label="Editar período"><CalendarDays size={18} /></IconButton></Tooltip>
              )}
              {manager && <Button size="small" variant="outlined" startIcon={<CalendarClock size={15} />} onClick={() => setDialog("postpone")}>Adiar prazo</Button>}
            </div>
            {changes.length > 0 && (
              <div style={{ fontSize: 12.5, color: "var(--text-2)", margin: "-4px 0 12px" }}>
                {changes.slice(0, 3).map((c) => <div key={c.id}>Prazo {c.to > c.from ? "adiado" : "antecipado"} de {dm(c.from)} para {dm(c.to)}{c.by ? ` por ${c.by}` : ""} em {new Date(c.at).toLocaleDateString("pt-BR")}{c.reason ? `: ${c.reason}` : ""}</div>)}
              </div>
            )}

            <div className={classes.months}>
              <button type="button" className={`${classes.monthBtn} ${!month ? classes.monthOn : ""}`} onClick={() => setMonth(null)} title={`Semestre: ${plural(data.totals.done || 0, "feita", "feitas")} de ${data.totals.target ?? 0}`}>
                Semestre
                <span className={classes.monthCount}>{data.totals.done || 0}/{data.totals.target ?? 0}</span>
                <div className={classes.monthBar}><div style={{ width: `${Math.min(100, data.totals.pct || 0)}%`, height: "100%", background: !month ? "#FEF84C" : TONE.good.bg }} /></div>
              </button>
              {data.monthTotals.map((m) => (
                <button key={m.month} type="button" className={`${classes.monthBtn} ${month === m.month ? classes.monthOn : ""}`} onClick={() => setMonth(m.month)} title={monthTip(m, thisMonth())}>
                  {cap(monthShort(m.month))}
                  <span className={classes.monthCount}>{m.done || 0}/{m.target ?? 0}</span>
                  <div className={classes.monthBar}><div style={{ width: `${Math.min(100, m.pct || 0)}%`, height: "100%", background: month === m.month ? "#FEF84C" : TONE[m.status].bg }} /></div>
                </button>
              ))}
            </div>

            <div className={classes.hero}>
              <Ring pct={totals.pct} caption={month ? "do mês" : "da meta"} />
              <div>
                <div style={{ opacity: 0.8, fontSize: 14 }}>{heading} · {rangeLabel}</div>
                <div className={classes.heroNum}>{totals.done}<span style={{ fontSize: 22, opacity: 0.7, fontWeight: 600 }}> / {totals.target}</span></div>
                <div className={classes.heroSub}>
                  {totals.missing > 0 ? `Faltam ${totals.missing} matrículas${month ? " neste mês" : ""}` : month ? "Meta do mês batida" : "Meta geral batida"}
                  {totals.pct !== null && ` · ${totals.pct >= pace ? `${brDecimal(totals.pct - pace, 0)} pontos à frente do ritmo` : `${brDecimal(pace - totals.pct, 0)} pontos atrás do ritmo`}`}
                </div>
                <div className={classes.facts}>
                  <span className={classes.fact} title={appTz() === "America/Porto_Velho" ? "Sem fins de semana, feriados nacionais e de Rondônia e os dias sem expediente do período" : "Sem fins de semana, feriados nacionais e os dias sem expediente do período"}><span className={classes.factN}>{daysLeft}</span>dias úteis restantes</span>
                  <span className={classes.fact}><span className={classes.factN}>{perDayLabel(totals.perDay)}</span>matrículas por dia</span>
                  {month ? (
                    <span className={classes.fact}><span className={classes.factN}>{data.totals.done}<span style={{ fontSize: 12, fontWeight: 500 }}> / {data.totals.target}</span></span>no semestre</span>
                  ) : (
                    <>
                      <span className={classes.fact}><span className={classes.factN}>{totals.inCourse}</span>em curso</span>
                      <span className={classes.fact}><span className={classes.factN}>{totals.canceled}<span style={{ fontSize: 12, fontWeight: 500 }}> · {brDecimal(totals.canceledPct)}%</span></span>cancelados ou transferidos</span>
                    </>
                  )}
                </div>
              </div>
            </div>

            <div className={classes.toolbar}>
              <div className={classes.seg}>
                <button type="button" className={`${classes.segBtn} ${view === "cards" ? classes.segOn : ""}`} onClick={() => setView("cards")}><LayoutGrid size={15} /> Cartões</button>
                <button type="button" className={`${classes.segBtn} ${view === "table" ? classes.segOn : ""}`} onClick={() => setView("table")}><Table2 size={15} /> Tabela</button>
              </div>
              <span className={classes.viewing} aria-live="polite">
                {month ? `Vendo: ${cap(monthName(month))}` : "Vendo: semestre inteiro"}
                {month && <Button size="small" color="primary" onClick={() => setMonth(null)}>Voltar ao semestre</Button>}
              </span>
              <span style={{ flex: 1 }} />
              <Button size="small" variant="outlined" startIcon={<Copy size={15} />} onClick={copyText}>Copiar texto</Button>
              <Button size="small" variant="outlined" startIcon={<ImageDown size={15} />} onClick={download} disabled={busy}>Baixar imagem</Button>
              <Button size="small" variant="outlined" startIcon={<Copy size={15} />} onClick={copyImage} disabled={busy}>Copiar imagem</Button>
            </div>

            {shown.rows.length === 0 && (
              <EmptyState title="Nenhum polo com meta neste período."
                text={manager ? "Carregue a planilha dos polos ou defina as metas à mão." : undefined}
                action={manager ? <Button variant="contained" color="primary" startIcon={<ClipboardPaste size={16} />} onClick={() => setDialog("import")}>Carregar planilha</Button> : null} />
            )}

            {view === "cards" && shown.rows.length > 0 && (
              <div className={classes.grid}>
                {shown.rows.map((r, i) => {
                  const tone = TONE[r.p.status];
                  return (
                    <div key={r.poloId} className={classes.card}>
                      <div className={classes.cardHead}>
                        <span className={classes.rank}>{i + 1}</span>
                        <div style={{ minWidth: 0, flex: 1 }}>
                          <div style={{ fontWeight: 700, fontSize: 15, lineHeight: 1.25, overflowWrap: "anywhere" }}>{shortName(r.name)}</div>
                          <div className={classes.hint}>{r.code ? `Código ${r.code} · ` : ""}{tone.label}</div>
                        </div>
                        <span className={classes.badge} style={{ background: tone.bg }}>{pctLabel(r.p.pct)}</span>
                        {manager && <Tooltip title="Atualizar a meta deste polo"><IconButton size="small" aria-label={`Editar ${r.name}`} onClick={() => setDialog({ polo: r })}><Pencil size={16} /></IconButton></Tooltip>}
                      </div>
                      <div className={classes.cardBody}>
                      <div className={classes.track} title={`Ritmo esperado hoje: ${Math.round(pace)}%`}>
                        <div className={classes.fill} style={{ width: `${Math.min(100, r.p.pct || 0)}%`, background: tone.bg }} />
                        <span className={classes.tick} style={{ left: `${pace}%` }} />
                      </div>
                      <div className={classes.nums}>
                        <div><div className={classes.numLabel}>Feitas</div><div className={classes.numVal}>{r.p.done}</div></div>
                        <div><div className={classes.numLabel}>{month ? `Meta de ${monthShort(month)}` : "Meta"}</div><div className={classes.numVal}>{r.p.target === null ? "—" : r.p.target}</div></div>
                        <div><div className={classes.numLabel}>{r.p.missing !== null && r.p.missing < 0 ? "Acima" : "Faltam"}</div><div className={classes.numVal} style={{ color: r.p.missing !== null && r.p.missing <= 0 ? "var(--c-won)" : undefined }}>{r.p.missing === null ? "—" : Math.abs(r.p.missing)}</div></div>
                      </div>
                      {r.target !== null && (
                        <div className={classes.strip} aria-label="Meta e feitas por mês">
                          {r.months.map((m) => {
                            const hasTarget = m.target !== null && m.target !== undefined;
                            const long = `${m.done || 0}/${hasTarget ? m.target : ""}`.length > 4;
                            const title = monthTip(m, thisMonth());
                            return (
                              <button key={m.month} type="button" aria-pressed={month === m.month} aria-label={title} className={`${classes.stripCol} ${month === m.month ? classes.stripOn : ""}`}
                                onClick={() => setMonth(month === m.month ? null : m.month)} title={`${title}. ${month === m.month ? "Clique para voltar ao semestre" : "Clique para ver só este mês"}`}>
                                <div className={classes.stripNum} style={long ? { fontSize: 11 } : undefined}>
                                  {hasTarget ? <>{m.done || 0}<span className={classes.stripOf}>/{m.target}</span></> : "\u00a0"}
                                </div>
                                <div className={classes.stripBar}><div style={{ position: "absolute", left: 0, right: 0, bottom: 0, height: `${Math.min(100, m.pct || 0)}%`, background: TONE[m.status].bg }} /></div>
                                {monthShort(m.month)}
                              </button>
                            );
                          })}
                        </div>
                      )}
                      <div className={classes.foot}>
                        <span>{perDayLabel(r.p.perDay)} por dia</span>
                        {!month && <span>{r.inCourse} em curso · {r.canceled} cancel.</span>}
                      </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {view === "table" && shown.rows.length > 0 && (
              <div className={classes.tableWrap}>
                <table className={classes.table}>
                  <thead>
                    <tr>
                      <th>Código</th><th>Polo</th><th>Meta</th><th>Realizado</th><th>Faltam</th><th>% Progresso</th><th>Matrículas/dia</th>
                      {!month && <><th>Em curso</th><th>Cancelados</th><th>%</th></>}
                    </tr>
                  </thead>
                  <tbody>
                    {shown.rows.map((r) => (
                      <tr key={r.poloId}>
                        <td>{r.code || "—"}</td><td style={{ fontWeight: 600 }}>{r.name}</td><td>{r.p.target === null ? "—" : r.p.target}</td><td>{r.p.done}</td><td style={{ color: r.p.missing !== null && r.p.missing <= 0 ? "var(--c-won)" : undefined, fontWeight: r.p.missing !== null && r.p.missing < 0 ? 600 : undefined }} title={r.p.missing !== null && r.p.missing < 0 ? "Acima da meta" : undefined}>{r.p.missing === null ? "—" : r.p.missing}</td>
                        <td style={{ background: TONE[r.p.status].soft, fontWeight: 700, color: TONE[r.p.status].bg }}>{pctLabel(r.p.pct)}</td>
                        <td>{signedPerDay(r.p.missing, totals.daysLeft, r.p.perDay)}</td>
                        {!month && <><td>{r.inCourse}</td><td>{r.canceled}</td><td>{brDecimal(r.canceledPct)}%</td></>}
                      </tr>
                    ))}
                  </tbody>
                  <tfoot>
                    <tr>
                      <td /><td style={{ textAlign: "left" }}>TOTAL</td><td>{totals.target}</td><td>{totals.done}</td><td style={{ color: totals.missing <= 0 ? "var(--c-won)" : undefined }}>{totals.missing}</td><td>{pctLabel(totals.pct)}</td><td>{signedPerDay(totals.missing, totals.daysLeft, totals.perDay)}</td>
                      {!month && <><td>{totals.inCourse}</td><td>{totals.canceled}</td><td>{brDecimal(totals.canceledPct)}%</td></>}
                    </tr>
                  </tfoot>
                </table>
              </div>
            )}

            <div className={classes.hint} style={{ marginTop: 12 }}>
              Em cada mês aparece quantas foram feitas e a meta daquele mês (feitas/meta). O traço em cada barra marca onde o polo deveria estar hoje, pelo tempo {month ? "do mês" : "do período"}. A meta do semestre é dividida pelos meses, e o que fica sem fazer num mês passa para os seguintes. Clicar em um mês mostra só os números dele, os mesmos do cartão; clicar de novo volta ao semestre. As matrículas do CRM entram no mês em que foram feitas; o realizado da planilha sem mês entra no primeiro mês do semestre, e o que muda numa planilha depois entra no mês em que ela foi carregada.
            </div>

            {shown.rows.length > 0 && (
              <div style={{ marginTop: 20 }}>
                <div className={classes.hint} style={{ marginBottom: 6, fontWeight: 600 }}>Imagem para o grupo</div>
                <div style={{ maxWidth: SHARE_WIDTH, borderRadius: 18, overflow: "hidden", boxShadow: "0 10px 30px rgba(11,66,121,.18)" }}>
                  <ShareFrame width={SHARE_WIDTH} innerRef={shareRef}><ShareCard rows={shown.rows} totals={totals} heading={heading} sub={rangeLabel} /></ShareFrame>
                </div>
              </div>
            )}
          </>
        )}
      </div>

      {manager && (
        <>
          {dialog === "postpone" && goal && <PostponeDialog goal={goal} onClose={() => setDialog(null)} onDone={() => { setDialog(null); load(goal.id); }} />}
          <PeriodDialog open={dialog === "period-new" || dialog === "period-edit"} onClose={() => setDialog(null)} goal={dialog === "period-edit" ? goal : null} onSaved={(id) => { setDialog(null); load(id); }} />
          <EditDialog open={dialog === "all"} onClose={() => setDialog(null)} data={data} onSaved={reload} />
          {goal && <ImportDialog open={dialog === "import"} onClose={() => setDialog(null)} goal={goal} onSaved={reload} />}
          <PoloDialog open={!!dialog && !!dialog.polo} onClose={() => setDialog(null)} row={dialog && dialog.polo} data={data} onSaved={reload} />
        </>
      )}
    </MainContainer>
  );
};

export default PoloGoals;
