import React, { useCallback, useEffect, useRef, useState } from "react";
import { makeStyles } from "@material-ui/core/styles";
import MuiTooltip from "@material-ui/core/Tooltip";
import { BarsChart, TimeChart } from "../charts";
import { RangePicker, rangeDates, useCycle } from "../peak/board";
import { CalendarClock, CheckCheck, Clock, Eye, FileText, Inbox, MessageSquare, Send, Target, TrendingUp, AlertTriangle, ListTodo, UserCheck, Users, Zap } from "lucide-react";

import api from "../../services/api";
import openSocket from "../../services/socket-io";
import { useUniversities } from "../../hooks/useUniversities";
import toastError from "../../errors/toastError";
import NumberTicker from "../NumberTicker";
import "../../styles/dash.css";

// Shared by the management center and the consultant's own screen: same tokens, same cards, same period filter, same live refresh.
// Nothing here computes a number: every figure comes from /analytics (one service, one set of definitions).

// the colours of the brand, from the tokens of styles/ui.css: blue follows the colour of the company (--brand-solid, a background under white text)
export const BRAND = { blue: "var(--brand-solid)", cerulean: "var(--c-leads)", gorse: "var(--c-gorse)" };

export const useKit = makeStyles((theme) => ({
  page: { padding: theme.spacing(3), maxWidth: 1480, margin: "0 auto", [theme.breakpoints.down("xs")]: { padding: theme.spacing(1.5) } },
  head: { display: "flex", alignItems: "center", justifyContent: "space-between", gap: 16, flexWrap: "wrap", marginBottom: theme.spacing(3) },
  h1: { fontSize: 26, fontWeight: 750, letterSpacing: "-0.03em", lineHeight: 1.15, margin: 0, [theme.breakpoints.down("xs")]: { fontSize: 22 } },
  lead: { fontSize: 13.5, color: "var(--text-2)", marginTop: 4, maxWidth: 720 },
  panel: { background: "var(--card-bg)", border: "1px solid var(--card-line)", borderRadius: 14, padding: theme.spacing(2.25, 2.5), minWidth: 0, position: "relative", boxShadow: "var(--card-shadow)" },
  hero: { background: "var(--surface)", border: "1px solid var(--line)", borderRadius: "var(--radius-card)", padding: theme.spacing(3), minWidth: 0 },
  h2: { fontSize: 14, fontWeight: 650, margin: 0, display: "flex", alignItems: "center", gap: 8, letterSpacing: "-0.01em" },
  sub: { fontSize: 12.5, color: "var(--text-2)", marginTop: 3 },
  grid: { display: "grid", gap: theme.spacing(1.5), gridTemplateColumns: "repeat(auto-fit, minmax(170px, 1fr))" },
  // side by side cards have the same height: no gap under the shorter one
  cols: { display: "grid", gap: theme.spacing(2), gridTemplateColumns: "repeat(auto-fit, minmax(min(320px, 100%), 1fr))", alignItems: "stretch" },
  kpi: { background: "var(--card-bg)", border: "1px solid var(--card-line)", borderRadius: 14, padding: "14px 16px", minWidth: 0, position: "relative", boxShadow: "var(--card-shadow)", transition: "border-color .15s ease", "&:hover": { borderColor: "var(--line-strong)" } },
  kpiIcon: { display: "inline-flex", alignItems: "center", justifyContent: "center", flex: "none", width: 28, height: 28, borderRadius: 8, color: "var(--tone, var(--text-2))", background: "color-mix(in srgb, var(--tone, var(--c-muted)) 12%, transparent)" },
  kpiLabel: { fontSize: 12.5, fontWeight: 550, color: "var(--text-2)", display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, minHeight: 28 },
  grid4: { display: "grid", gap: theme.spacing(1.5), gridTemplateColumns: "repeat(4, minmax(0, 1fr))", [theme.breakpoints.down("sm")]: { gridTemplateColumns: "repeat(2, minmax(0, 1fr))" }, [theme.breakpoints.down("xs")]: { gridTemplateColumns: "1fr" } },
  grid5: { display: "grid", gap: theme.spacing(1.5), gridTemplateColumns: "repeat(5, minmax(0, 1fr))", [theme.breakpoints.down("md")]: { gridTemplateColumns: "repeat(2, minmax(0, 1fr))" }, [theme.breakpoints.down("xs")]: { gridTemplateColumns: "1fr" } },
  kpiValue: { color: "var(--c-brand)", fontSize: 28, fontWeight: 700, letterSpacing: "-0.03em", fontVariantNumeric: "tabular-nums", lineHeight: 1.15, marginTop: 6 },
  kpiHint: { fontSize: 12, color: "var(--text-2)", marginTop: 4 },
  chips: { display: "inline-flex", gap: 2, padding: 4, borderRadius: 999, background: "var(--surface)", border: "1px solid var(--line)", boxShadow: "var(--shadow-card)", flexWrap: "wrap" },
  chip: { border: 0, borderRadius: 999, padding: "6px 14px", fontFamily: "inherit", fontSize: 13, fontWeight: 550, cursor: "pointer", background: "transparent", color: "var(--text-2)", "&:hover": { color: "var(--text-1)" } },
  chipOn: { background: "var(--accent-soft)", color: "var(--accent-strong) !important", boxShadow: "inset 0 0 0 1px var(--accent-line)" },
  table: { width: "100%", borderCollapse: "collapse", fontSize: 13.5, "& th": { textAlign: "left", fontSize: 12, color: "var(--text-2)", fontWeight: 550, padding: "8px 10px", borderBottom: "1px solid var(--line)", whiteSpace: "nowrap" }, "& td": { padding: "10px", borderBottom: "1px solid var(--line)", verticalAlign: "middle" }, "& .r": { textAlign: "right", fontVariantNumeric: "tabular-nums" }, "& tbody tr": { cursor: "pointer" }, "& tbody tr:hover": { background: "var(--surface-2)" } },
  scroll: { overflowX: "auto" },
  bar: { height: 6, borderRadius: 999, background: "var(--track)", overflow: "hidden" },
  fill: { height: "100%", borderRadius: 999, background: "var(--c-leads)", transition: "width .5s cubic-bezier(.2,.8,.2,1)" },
  btn: { border: "1px solid var(--line)", background: "var(--surface)", color: "inherit", borderRadius: "var(--radius-ctl)", padding: "6px 12px", fontFamily: "inherit", fontSize: 13, fontWeight: 550, cursor: "pointer", "&:hover": { background: "var(--surface-2)", borderColor: "var(--line-strong)" } },
  btnPrimary: { border: 0, background: "var(--c-brand)", color: "var(--surface)", borderRadius: "var(--radius-ctl)", padding: "7px 14px", fontFamily: "inherit", fontSize: 13, fontWeight: 600, cursor: "pointer", "&:disabled": { opacity: 0.6, cursor: "default" } },
  row: { display: "flex", alignItems: "center", gap: 10, width: "100%", border: 0, background: "transparent", color: "inherit", fontFamily: "inherit", fontSize: 13.5, padding: "8px 0", borderTop: "1px solid var(--line)", textAlign: "left", cursor: "pointer", "&:first-of-type": { borderTop: 0 } },
  input: { border: "1px solid var(--line)", background: "var(--surface)", color: "inherit", borderRadius: "var(--radius-ctl)", padding: "5px 8px", fontFamily: "inherit", fontSize: 13, minWidth: 0 },
  live: { display: "inline-flex", alignItems: "center", gap: 6, fontSize: 12, color: "var(--text-2)" },
}));

// what each indicator means, in one sentence, shown under the number (the ⓘ has the complete definition from the server)
export const KPI_COLOR = {
  messagesSent: "var(--c-leads)", attendances: "var(--brand)", peopleContacted: "var(--c-leads)", reactivated: "var(--share-3)", leadsWorked: "var(--share-4)", pendingReply: "var(--c-warn)",
  inProgress: "var(--c-leads)", tasksOpen: "var(--c-indigo)", tasksOverdue: "var(--c-lost)", tasksDone: "var(--c-won)", followUpsDue: "var(--c-tangerine)",
  proposalsSent: "var(--share-4)", proposalsViewed: "var(--share-3)", enrollments: "var(--c-won)", conversion: "var(--share-4)",
};

// one icon per indicator: read the card before reading the label
export const KPI_ICON = {
  messagesSent: Send, attendances: MessageSquare, peopleContacted: Users, reactivated: Zap, leadsWorked: Users, pendingReply: Inbox, inProgress: Clock,
  tasksOpen: ListTodo, tasksOverdue: AlertTriangle, tasksDone: CheckCheck, followUpsDue: CalendarClock, proposalsSent: FileText,
  proposalsViewed: Eye, enrollments: UserCheck, conversion: TrendingUp, firstContactMinutes: Clock, replyMinutes: Clock, answeredRate: TrendingUp,
};

export const SHORT = {
  messagesSent: "Mensagens que pessoas digitaram e enviaram pelo sistema. Não conta IA, robôs nem abrir uma conversa.",
  attendances: "Cada conversa (ticket) com mensagem humana no período conta uma vez, quantas mensagens tiver.",
  peopleContacted: "Pessoas diferentes que receberam mensagem humana no período. Quem tem duas conversas conta uma vez.",
  reactivated: "Conversas retomadas por uma pessoa depois de 7 dias ou mais sem nenhuma mensagem.",
  leadsWorked: "Leads em que alguém registrou anotação, mudou a etapa, fez contato ou enviou mensagem.",
  pendingReply: "Conversas em que o cliente escreveu por último nos últimos 7 dias e espera resposta. Não contam lead matriculado, ganho ou perdido, nem ok, obrigado ou figurinha.",
  inProgress: "Conversas com status Atendendo que estão com a pessoa.",
  tasksOpen: "Tarefas combinadas com leads que ainda não foram concluídas.",
  tasksOverdue: "Tarefas abertas cujo prazo já passou. Clique em Alertas para ver quais são.",
  tasksDone: "Tarefas concluídas no período.",
  followUpsDue: "Leads com o próximo contato marcado para hoje ou antes.",
  proposalsSent: "Propostas enviadas ao candidato no período.",
  proposalsViewed: "Propostas que o candidato abriu no período.",
  enrollments: "Matrículas confirmadas no período. É a mesma regra das Metas.",
  conversion: "Matrículas divididas pelos leads trabalhados no período.",
  firstContactMinutes: "Média, só em horário comercial, entre o cadastro do lead e o primeiro contato. Ideal: até 15 minutos.",
  replyMinutes: "Média, só em horário comercial, entre cada vez que o cliente escreveu e a primeira resposta de uma pessoa da equipe (sistema ou celular).",
  answeredRate: "Das vezes em que o cliente escreveu no período, quantas tiveram resposta de alguém da equipe em até 24 horas.",
};

export const num = (v) => Number(v || 0).toLocaleString("pt-BR");
// minutes become "12 min", "3 h 20 min" or "2 d": a number that is read at a glance
export const minutesText = (v) => (v < 60 ? `${Math.round(v)} min` : v < 1440 ? `${Math.floor(v / 60)} h${Math.round(v % 60) ? ` ${Math.round(v % 60)} min` : ""}` : `${Math.round((v / 1440) * 10) / 10} d`.replace(".", ","));
// money in reais, the Brazilian way, to the cent (R$ 1.234,50)
const BRL = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });
export const brl = (v) => BRL.format(Number(v || 0)).replace(/\u00a0/g, " ");
export const fmt = (v, unit) => (v === null || v === undefined ? "—" : unit === "percent" ? `${String(v).replace(".", ",")}%` : unit === "minutes" ? minutesText(v) : unit === "money" ? brl(v) : num(v));

// one signal from the server (no numbers inside) makes the screen read the numbers again, through the same API that applies the permissions.
// Every block of a screen that reads the same address shares one request, and the whole screen shares one socket and one timer.
const stores = new Map();
let liveSocket = null;
let liveTimer = null;
let livePoll = null;
const refreshAll = () => stores.forEach((s) => { if (s.subs.size) s.load(); });
const onVisible = () => { if (document.visibilityState === "visible") refreshAll(); };
const startLive = () => {
  if (liveSocket) return;
  liveSocket = openSocket("analytics-live");
  const again = () => { clearTimeout(liveTimer); liveTimer = setTimeout(refreshAll, 900); };
  liveSocket.on("connect", () => liveSocket.emit("joinNotification"));
  ["analytics", "appMessage", "ticket", "lead"].forEach((e) => liveSocket.on(e, again));
  // only while the page is visible; coming back to the tab refreshes at once
  livePoll = setInterval(onVisible, 60000);
  document.addEventListener("visibilitychange", onVisible);
};
const stopLive = () => {
  if (!liveSocket) return;
  clearTimeout(liveTimer); clearInterval(livePoll);
  document.removeEventListener("visibilitychange", onVisible);
  liveSocket.disconnect();
  liveSocket = null;
};
const storeFor = (path, key) => {
  const id = `${path}?${key}`;
  if (stores.has(id)) return stores.get(id);
  const store = { state: { data: null, loading: true, error: null }, subs: new Set(), busy: null };
  const set = (state) => { store.state = state; store.subs.forEach((fn) => fn(state)); };
  store.load = () => {
    if (store.busy) return store.busy;
    store.busy = api
      .get(path, { params: JSON.parse(key) })
      .then(({ data }) => set({ data, loading: false, error: null }))
      .catch((err) => { set({ ...store.state, loading: false, error: err }); toastError(err); })
      .then(() => { store.busy = null; });
    return store.busy;
  };
  stores.set(id, store);
  return store;
};

export const useAnalytics = (path, params, enabled = true) => {
  const key = JSON.stringify(params || {});
  const [state, setState] = useState({ data: null, loading: true, error: null });
  // while the numbers of another period load, the ones on screen stay (dimmed by who shows them) instead of blinking away
  const kept = useRef(null);

  useEffect(() => {
    if (!enabled) return undefined;
    const store = storeFor(path, key);
    store.subs.add(setState);
    setState(store.state);
    startLive();
    store.load();
    return () => {
      store.subs.delete(setState);
      if (!store.subs.size) stores.delete(`${path}?${key}`);
      if (![...stores.values()].some((s) => s.subs.size)) stopLive();
    };
  }, [path, key, enabled]);

  if (state.data) kept.current = state.data;
  const reload = useCallback(() => (enabled ? storeFor(path, key).load() : Promise.resolve()), [path, key, enabled]);
  return { ...state, data: state.data || kept.current, reload };
};

let defsCache = null;
export const useDefinitions = () => {
  const [defs, setDefs] = useState(defsCache);
  useEffect(() => {
    if (defsCache) return;
    api.get("/analytics/definitions").then(({ data }) => { defsCache = Object.fromEntries(data.kpis.map((k) => [k.key, k])); setDefs(defsCache); }).catch(() => undefined);
  }, []);
  return defs || {};
};

// the same picker as the boards (Hoje, Semana, Mês, Período, Ciclo, and which one), with the university when the group has more than one
export const PeriodPicker = ({ value, onChange }) => {
  const c = useKit();
  const universities = useUniversities();
  const cycle = useCycle();
  return (
    <span className="gv-range">
      {universities.length > 1 && (
        <select aria-label="Universidade" className={`${c.input} gv-which-select`} value={value.institutionId || ""}
          onChange={(e) => onChange({ ...value, institutionId: e.target.value ? Number(e.target.value) : null })}>
          <option value="">Todas as universidades</option>
          {universities.map((u) => <option key={u.id} value={u.id}>{u.shortName || u.name}</option>)}
        </select>
      )}
      <RangePicker value={value} onChange={onChange} cycle={cycle} />
    </span>
  );
};

// what the server reads: "today" by its name, everything else as the two dates chosen (the week, the month, the cycle or the dates typed)
export const periodParams = (p) => {
  const d = rangeDates(p);
  return {
    ...(p.range === "today" ? { range: "today" } : { range: "custom", from: d.from, to: d.to }),
    ...(p.institutionId ? { institutionId: p.institutionId } : {}),
  };
};

export const Kpi = ({ k, value, def, hint, tone }) => {
  const c = useKit();
  const unit = def && def.unit;
  // the explanation appears at once when the pointer touches the card (no waiting for the browser's own tooltip)
  const help = SHORT[k] || (def && def.description) || "";
  return (
    <MuiTooltip title={help} enterDelay={0} leaveDelay={0} placement="top" arrow disableHoverListener={!help}>
      <div className={c.kpi} data-kpi={k} style={{ cursor: help ? "help" : undefined, "--tone": tone || KPI_COLOR[k] || "var(--c-leads)" }}>
        <div className={c.kpiLabel}>
          <span>{(def && def.label) || k}</span>
          <span className={c.kpiIcon} aria-hidden="true">{(() => { const I = KPI_ICON[k] || Target; return <I size={17} />; })()}</span>
        </div>
        <div className={c.kpiValue} style={tone ? { color: tone } : undefined}>
          {typeof value === "number" && unit !== "percent" && unit !== "minutes" ? <NumberTicker value={value} format={(n) => num(n)} /> : fmt(value, unit)}
        </div>
        {hint ? <div className={c.kpiHint}>{hint}</div> : null}
      </div>
    </MuiTooltip>
  );
};

// the title of a block with one line saying what it shows
export const BlockTitle = ({ icon, title, help }) => {
  const c = useKit();
  return (
    <div style={{ marginBottom: 6 }}>
      <h2 className={c.h2}>{icon}{title}</h2>
      {help ? <div className={c.sub}>{help}</div> : null}
    </div>
  );
};

export const PRESENCE = {
  active: { label: "Ativo agora", color: "var(--c-won)" },
  idle: { label: "No horário, sem atividade", color: "var(--c-warn)" },
  off: { label: "Fora do horário", color: "var(--share-7)" },
};

export const PresenceDot = ({ state }) => {
  const p = PRESENCE[state] || PRESENCE.off;
  return <span title={p.label} aria-label={p.label} style={{ display: "inline-block", width: 9, height: 9, borderRadius: "50%", background: p.color, marginRight: 8 }} />;
};

const short = (d) => (d ? `${d.slice(8, 10)}/${d.slice(5, 7)}` : "");
const full = (d) => (d ? `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)}` : "");

// the production of the team over the days: the same flat chart of the whole system (components/charts)
export const HistoryChart = ({ series, height = 200 }) => (
  <TimeChart data={(series || []).map((s) => ({ ...s, label: short(s.day) }))} height={height} title={(p) => full(p.day)}
    series={[{ key: "attendances", name: "Conversas", color: "leads", kind: "area" }, { key: "peopleContacted", name: "Pessoas contatadas", color: "violet", kind: "line" }, { key: "enrollments", name: "Matrículas", color: "won", kind: "line" }]} />
);

export const CompareBars = ({ data, keys, height = 240 }) => <BarsChart data={data} keys={keys} height={height} />;

export const Progress = ({ value, max, color }) => {
  const c = useKit();
  const pct = max > 0 ? Math.min(100, Math.round((value / max) * 100)) : 0;
  return <div className={c.bar} role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}><div className={c.fill} style={{ width: `${pct}%`, ...(color ? { background: color } : {}) }} /></div>;
};
