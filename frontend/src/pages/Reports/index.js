import React, { useCallback, useContext, useEffect, useMemo, useState } from "react";
import { Redirect, useHistory } from "react-router-dom";
import { toast } from "react-toastify";
import { MenuItem, TextField } from "@material-ui/core";
import { makeStyles } from "@material-ui/core/styles";
import { Bar, BarChart, CartesianGrid, Cell, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { BarsChart, ChartLegend, ChartTooltip, useChartTheme } from "../../components/charts";
import { BellOff, CalendarDays, CheckCircle2, ChevronRight, Clock3, GraduationCap, Headphones, Hourglass, Inbox, MailOpen, MessageCircle, MessagesSquare, Reply, Timer, Users } from "lucide-react";
import { colorOf, initialsOf } from "../../utils/avatar";

import { CHANNELS } from "../../components/ChannelIcon";
import { AuthContext } from "../../context/Auth/AuthContext";
import openSocket from "../../services/socket-io";
import api from "../../services/api";
import Management from "../../components/analytics/Management";
import MyDay from "./MyDay";
import { isManager } from "../../utils/access";
import { fillDays } from "../../utils/chartDays";
import toastError from "../../errors/toastError";
import { fetchAllUsersPage } from "../../utils/fetchAllUsers";
import { ErrorState } from "../../components/ui";
import StatsHubBar from "../../components/StatsHub";
import { DonutChart, GlowPanel, GlowRank, GlowStat, RangePicker, rangeDates, useCycle } from "../../components/peak";
import { appTz } from "../../utils/appTime";
import BrandLoader from "../../components/BrandLoader";
import useUiV2 from "../../hooks/useUiV2";
import StatTile from "../../components/ui/StatTile";
import FilterBar from "../../components/ui/FilterBar";
import { SectionCard, StatsPage } from "../../components/analytics/StatsPage";

// Atendimento. Every figure appears once:
//   Visão geral  what is happening now and what happened in the period (volume, matrículas, resolução, atendimentos). The management
//                sees it in Estatísticas → Visão geral (ConversationsOverview); the other roles see it here
//   Equipe       response times by hour, department, attendant and polo (managers)
//   Canais       where the conversations come from: channel, queue and tag (managers)
// The period (day, 7 days, 30 days or a chosen date) is set once at the top and applies to every tab.
const useStyles = makeStyles((theme) => {
  // the tokens of styles/ui.css: the same surfaces and borders as every other screen
  const line = "var(--line)";
  const card = "var(--surface)";
  const soft = "var(--surface-2)";
  return {
    page: { padding: theme.spacing(3), maxWidth: 1280, margin: "0 auto", height: "auto", [theme.breakpoints.down("xs")]: { padding: theme.spacing(1.5) } },
    top: { display: "flex", alignItems: "flex-end", flexWrap: "wrap", gap: theme.spacing(2), marginBottom: theme.spacing(2.5) },
    hello: { fontSize: 26, fontWeight: 750, letterSpacing: "-0.03em", lineHeight: 1.15, margin: 0, [theme.breakpoints.down("xs")]: { fontSize: 22 } },
    sub: { color: theme.palette.text.secondary, fontSize: 14, marginTop: 4 },
    controls: { marginLeft: "auto", display: "flex", gap: theme.spacing(1), flexWrap: "wrap", alignItems: "center" },
    seg: { display: "inline-flex", gap: 2, padding: 4, borderRadius: 999, background: card, border: `1px solid ${line}`, boxShadow: "var(--shadow-card)" },
    segBtn: {
      border: 0, background: "transparent", cursor: "pointer", fontFamily: "inherit", fontSize: 13, fontWeight: 550, color: theme.palette.text.secondary,
      padding: "6px 14px", borderRadius: 999, transition: "background-color .15s, color .15s", display: "inline-flex", alignItems: "center", gap: 6,
      "&:hover": { color: theme.palette.text.primary },
    },
    segOn: { background: "var(--accent-soft)", color: "var(--accent-strong) !important", boxShadow: "inset 0 0 0 1px var(--accent-line)" },
    datebox: { display: "inline-flex", alignItems: "center", gap: 2, border: `1px solid ${line}`, borderRadius: 10, padding: "3px 6px", background: card },
    iconBtn: {
      border: 0, background: "transparent", cursor: "pointer", color: theme.palette.text.primary, width: 30, height: 30, borderRadius: 8, display: "grid", placeItems: "center",
      "&:hover": { background: soft }, "&[disabled]": { opacity: 0.3, cursor: "default" },
    },
    dateInput: { border: 0, background: "transparent", color: "inherit", fontFamily: "inherit", fontSize: 13.5, fontWeight: 600, cursor: "pointer", colorScheme: theme.palette.type },
    layout: { display: "grid", gap: theme.spacing(2.5), gridTemplateColumns: "minmax(0, 1fr) 340px", alignItems: "start", [theme.breakpoints.down("md")]: { gridTemplateColumns: "1fr" } },
    stack: { display: "grid", gap: theme.spacing(2.5), minWidth: 0 },
    // the overview: the list and the queue side by side end at the same line (the last card of each column grows)
    fill: { display: "flex", flexDirection: "column", gap: theme.spacing(2.5), minWidth: 0, "& > :last-child": { flex: 1 } },
    layoutFill: { alignItems: "stretch" },
    panel: { background: "var(--card-bg)", border: "1px solid var(--card-line)", borderRadius: 14, padding: theme.spacing(2.25, 2.5), boxShadow: "var(--card-shadow)", minWidth: 0 },
    panelTitle: { fontSize: 14, fontWeight: 650, margin: 0, letterSpacing: "-0.01em", display: "flex", alignItems: "center", gap: 8 },
    panelSub: { fontSize: 12.5, color: theme.palette.text.secondary, marginTop: 2 },
    nowGrid: { display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: theme.spacing(1), [theme.breakpoints.down("xs")]: { gridTemplateColumns: "1fr" } },
    nowBtn: {
      border: `1px solid ${line}`, background: soft, borderRadius: 12, padding: "10px 12px", textAlign: "left", cursor: "pointer", fontFamily: "inherit", color: "inherit",
      "&:hover": { borderColor: theme.palette.primary.main },
      "& b": { display: "block", fontSize: 24, letterSpacing: "-0.03em", fontVariantNumeric: "tabular-nums", color: "var(--c-brand)" },
      "& span": { fontSize: 12, color: theme.palette.text.secondary },
    },
    group: { fontSize: 12, fontWeight: 700, color: theme.palette.text.secondary, margin: theme.spacing(2, 0, 0.5), display: "flex", alignItems: "center", gap: 6, textTransform: "uppercase", letterSpacing: ".04em" },
    row: {
      display: "flex", alignItems: "center", gap: 8, padding: "7px 8px", margin: "0 -8px", borderRadius: 10, width: "calc(100% + 16px)", border: 0, background: "transparent", cursor: "pointer",
      fontFamily: "inherit", color: "inherit", textAlign: "left", "&:hover": { background: soft },
    },
    rowName: { flex: 1, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", fontSize: 14 },
    rowTime: { fontSize: 12.5, fontWeight: 700, fontVariantNumeric: "tabular-nums" },
    mute: { border: 0, background: "transparent", cursor: "pointer", color: theme.palette.text.secondary, padding: 4, borderRadius: 6, display: "inline-flex", "&:hover": { color: theme.palette.text.primary, background: soft } },
    ok: { display: "flex", gap: 10, alignItems: "center", color: theme.palette.text.secondary, fontSize: 14, padding: theme.spacing(1, 0) },
    table: { width: "100%", marginTop: theme.spacing(1.5) },
    thead: { display: "grid", gridTemplateColumns: "minmax(0, 2fr) minmax(0, 1.2fr) 120px 96px 96px 80px", gap: 8, padding: "0 10px 8px", fontSize: 12, color: theme.palette.text.secondary, fontWeight: 600, borderBottom: `1px solid ${line}`, [theme.breakpoints.down("sm")]: { display: "none" } },
    tr: {
      display: "grid", gridTemplateColumns: "minmax(0, 2fr) minmax(0, 1.2fr) 120px 96px 96px 80px", gap: 8, alignItems: "center", padding: "10px", border: 0, borderBottom: `1px solid ${line}`, width: "100%",
      background: "transparent", cursor: "pointer", fontFamily: "inherit", color: "inherit", textAlign: "left", fontSize: 14, "&:hover": { background: soft },
      "& .num": { fontVariantNumeric: "tabular-nums" },
      [theme.breakpoints.down("sm")]: { gridTemplateColumns: "minmax(0, 1fr) auto", "& .hide": { display: "none" } },
    },
    person: { display: "flex", alignItems: "center", gap: 10, minWidth: 0 },
    tools: { display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center", marginTop: theme.spacing(1.5) },
    search: { flex: "1 1 180px", minWidth: 0, maxWidth: 280, height: 34, boxSizing: "border-box", border: `1px solid ${line}`, borderRadius: 10, padding: "0 10px", fontFamily: "inherit", fontSize: 13, background: "transparent", color: "inherit" },
    select: { height: 34, boxSizing: "border-box", border: `1px solid ${line}`, borderRadius: 10, padding: "0 8px", fontFamily: "inherit", fontSize: 13, background: "transparent", color: "inherit", maxWidth: "100%" },
    more: { display: "block", margin: "10px auto 0", border: `1px solid ${line}`, background: "transparent", color: "inherit", borderRadius: 10, padding: "7px 16px", fontFamily: "inherit", fontSize: 13, fontWeight: 600, cursor: "pointer" },
    chip: { display: "inline-block", fontSize: 12, fontWeight: 600, padding: "2px 9px", borderRadius: 999 },
    empty: { textAlign: "center", color: theme.palette.text.secondary, padding: theme.spacing(4, 1), fontSize: 14 },
    charts: { display: "grid", gap: theme.spacing(2.5), gridTemplateColumns: "3fr 2fr", [theme.breakpoints.down("sm")]: { gridTemplateColumns: "1fr" } },
    chartBox: { height: 230, marginTop: theme.spacing(1.5) },
    legend: { display: "flex", gap: 14, fontSize: 12.5, color: theme.palette.text.secondary, marginTop: 6 },
    dot: { display: "inline-block", width: 9, height: 9, borderRadius: 3, marginRight: 5 },
    filters: { display: "flex", gap: theme.spacing(1), flexWrap: "wrap", marginBottom: theme.spacing(2) },
  };
});

const minutes = (s) => {
  const m = Math.max(1, Math.round(s / 60));
  if (m < 60) return `${m} min`;
  const h = Math.floor(m / 60);
  return h >= 24 ? `${Math.floor(h / 24)} d` : `${h} h ${String(m % 60).padStart(2, "0")}`;
};
// seconds -> "45s", "8min", "2h 10min", "1d 3h"
export const duration = (sec) => {
  if (sec === null || sec === undefined || Number.isNaN(Number(sec))) return "—";
  const s = Math.round(Number(sec));
  if (s < 60) return `${s}s`;
  const m = Math.floor(s / 60);
  if (m < 60) return `${m}min`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}h ${m % 60}min`;
  return `${Math.floor(h / 24)}d ${h % 24}h`;
};
const iso = (d) => d.toLocaleDateString("en-CA", { timeZone: appTz() });
const clock = (v) => new Date(v).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
// the situation of a conversation: its name and its tone (the chip .mx-pill)
const STATUS = {
  open: ["Em atendimento", "info"],
  pending: ["Aguardando", "warn"],
  closed: ["Finalizada", ""],
};
// the first answer against the goal of 15 minutes: on time, late, very late
const firstTone = (sec) => (sec === null || sec === undefined ? "" : sec <= 15 * 60 ? "good" : sec <= 60 * 60 ? "warn" : "bad");
const Avatar = ({ name, size = 32 }) => (
  <span className="mx-avatar" style={{ background: colorOf(name), width: size, height: size }} aria-hidden="true">{initialsOf(name)}</span>
);
const TABS = [["geral", "Visão geral", MessagesSquare], ["equipe", "Equipe", Users], ["canais", "Canais e filas", CalendarDays]];

// a list of { name, total, color } as ranked bars (biggest first, the bar relative to the biggest)
const rankOf = (list) => {
  const rows = (list || []).map((x) => ({ name: x.name, value: Number(x.total) || 0, color: x.color })).sort((a, b) => b.value - a.value);
  const max = Math.max(1, ...rows.map((r) => r.value));
  return rows.map((r) => ({ key: r.name, name: r.name, value: r.value, bar: (r.value / max) * 100, color: r.color }));
};

// embedded: the overview alone (Estatísticas → Visão geral shows it with its own period); the screen of its own keeps the rest
const ReportsClassic = ({ embedded = false, days: daysProp, date: dateProp }) => {
  const classes = useStyles();
  const ct = useChartTheme();
  const history = useHistory();
  const { user } = useContext(AuthContext);
  const manager = isManager(user);
  const today = useMemo(() => iso(new Date()), []);
  // the overview of the conversations lives in Estatísticas → Visão geral for the management; this screen keeps the team and the channels
  const [tabState, setTab] = useState(isManager(user) ? "equipe" : "geral");
  const tab = embedded ? "geral" : tabState;
  // ui_v2_stats (on by default): the same numbers in the skeleton of the statistics, everything on one page (no tabs)
  const v2flag = useUiV2("stats");
  const v2 = v2flag && !embedded;
  // the period of the screen: today, the last 7 days, the month, two dates or the cycle of goals. The server reads it as "so many
  // days ending on a day" (up to a semester)
  const [period, setPeriod] = useState({ range: "today" });
  // the list of the attendances: search, situation, who attends and how many lines (it grows with the number of leads)
  const [find, setFind] = useState("");
  const [situation, setSituation] = useState("");
  const [owner, setOwner] = useState("");
  const [lines, setLines] = useState(20);
  const cycle = useCycle();
  const picked = useMemo(() => {
    const r = rangeDates(period, cycle);
    const span = Math.round((new Date(`${r.to}T12:00:00`) - new Date(`${r.from}T12:00:00`)) / 86400000) + 1;
    return { days: Math.min(186, Math.max(1, span || 1)), date: r.to >= today ? "" : r.to };
  }, [period, cycle, today]);
  const date = embedded ? dateProp || "" : picked.date;
  const days = embedded ? daysProp || 1 : picked.days;
  const [queueId, setQueueId] = useState("");
  const [userId, setUserId] = useState("");
  const [queues, setQueues] = useState([]);
  const [users, setUsers] = useState([]);
  const [data, setData] = useState(null);
  const [overview, setOverview] = useState(null);
  const [mgmt, setMgmt] = useState(null);
  // a failed load is shown as an error with "try again", never as an endless "Carregando..."
  const [failed, setFailed] = useState({ data: false, overview: false, mgmt: false });
  const [attempt, setAttempt] = useState(0);
  const [myDay, setMyDay] = useState(null);

  const shown = data ? data.date : today;
  const isToday = shown === today;
  // the same range for every tab: the chosen day and the days before it
  const range = useMemo(() => {
    const end = new Date(`${shown}T12:00:00`);
    const start = new Date(end);
    start.setDate(start.getDate() - (days - 1));
    return { from: iso(start), to: iso(end) };
  }, [shown, days]);

  useEffect(() => {
    if (!manager) return;
    api.get("/queue").then(({ data: d }) => setQueues(d)).catch(() => undefined);
    fetchAllUsersPage().then(({ data: d }) => setUsers(d.users || [])).catch(() => undefined);
  }, [manager]);

  const load = useCallback(async () => {
    try {
      if (!manager) api.get("/dashboard/me").then(({ data: d }) => setMyDay(d)).catch(toastError);
      const { data: d } = await api.get("/dashboard", { params: { date: date || undefined, days } });
      setData(d);
      setFailed((f) => ({ ...f, data: false }));
    } catch (err) { setFailed((f) => ({ ...f, data: true })); toastError(err); }
  }, [date, days, manager]);
  useEffect(() => { load(); }, [load]);

  // the heavier numbers are fetched only for the tab that shows them
  useEffect(() => {
    if (!data) return;
    if ((v2 || tab === "equipe") && manager) api.get("/dashboard/management", { params: { date: date || undefined, days } }).then(({ data: m }) => { setMgmt(m); setFailed((f) => ({ ...f, mgmt: false })); }).catch((e) => { setFailed((f) => ({ ...f, mgmt: true })); toastError(e); });
    if (v2 || tab !== "equipe") {
      api.get("/stats/overview", { params: { from: range.from, to: range.to, queueId: queueId || undefined, userId: userId || undefined } })
        .then(({ data: o }) => { setOverview(o && typeof o === "object" ? { ...o, perQueue: o.perQueue || [], perTag: o.perTag || [], period: o.period || {} } : null); setFailed((f) => ({ ...f, overview: false })); })
        .catch((e) => { setFailed((f) => ({ ...f, overview: true })); toastError(e); });
    }
  }, [tab, v2, data, range.from, range.to, queueId, userId, date, days, manager, attempt]);
  const retry = () => { setFailed({ data: false, overview: false, mgmt: false }); setAttempt((n) => n + 1); load(); };

  useEffect(() => {
    let timer;
    const again = () => { clearTimeout(timer); timer = setTimeout(load, 1500); };
    const socket = openSocket("notification");
    socket.on("connect", () => socket.emit("joinNotification"));
    socket.on("appMessage", again);
    socket.on("ticket", again);
    const poll = setInterval(() => { if (document.visibilityState === "visible") load(); }, 60000);
    return () => { clearTimeout(timer); clearInterval(poll); socket.disconnect(); };
  }, [load]);

  const longDay = new Date(`${shown}T12:00:00`).toLocaleDateString("pt-BR", { weekday: "long", day: "numeric", month: "long" });
  const periodName = days === 1 ? (isToday ? "Hoje" : longDay) : `${days} dias até ${isToday ? "hoje" : new Date(`${shown}T12:00:00`).toLocaleDateString("pt-BR", { day: "numeric", month: "short" })}`;

  const now = data ? data.now : null;
  const p = data ? data.period : null;
  const diff = p ? p.attendances - p.previousAttendances : 0;
  const hourData = p ? p.byHour.map((h) => ({ ...h, name: `${String(h.hour).padStart(2, "0")}h` })) : [];

  // new x finished conversations for every day of the chosen range
  const series = useMemo(() => {
    if (!overview) return [];
    const byDay = {};
    (overview.perDay || []).forEach((d) => { const k = String(d.day).slice(0, 10); byDay[k] = { ...byDay[k], created: Number(d.created) }; });
    (overview.closedPerDay || []).forEach((d) => { const k = String(d.day).slice(0, 10); byDay[k] = { ...byDay[k], closed: Number(d.closed) }; });
    // the day chart always shows at least a week, so one day still has a timeline around it
    const from = days === 1 ? iso(new Date(new Date(`${shown}T12:00:00`).getTime() - 6 * 86400000)) : range.from;
    return fillDays(from, range.to, byDay, { created: 0, closed: 0 });
  }, [overview, days, shown, range]);
  const channelData = (overview?.perChannel || []).map((c) => ({ name: CHANNELS[c.channel]?.label || c.channel, value: Number(c.total), color: CHANNELS[c.channel]?.color || "var(--c-muted)", channel: c.channel }));

  const silence = async (row) => {
    try {
      await api.put(`/contacts/${row.contactId}/no-reply`, { noReply: true });
      toast.success(`${row.name} não aparece mais aqui. Dá para voltar nos dados do contato.`);
      load();
    } catch (err) { toastError(err); }
  };

  // the row opens the conversation; "não precisa de resposta" is a button beside it (never a button inside another button)
  const list = (rows, late, withMute) => rows.map((t) => (
    <div key={t.id} style={{ display: "flex", alignItems: "center", gap: 4 }}>
      <button type="button" className="mx-item" style={{ flex: 1, minWidth: 0, marginTop: 8 }} onClick={() => history.push(`/tickets/${t.id}`)}>
        <Avatar name={t.name} size={30} />
        <span className="mx-text mx-name">{t.name}</span>
        <span className="mx-pill" data-tone={late || t.seconds > 3600 ? "bad" : "warn"}>há {minutes(t.seconds)}</span>
      </button>
      {withMute && (
        <button type="button" className={classes.mute} title="Não precisa de resposta (avisos, listas)" aria-label={`${t.name}: não precisa de resposta`} onClick={() => silence(t)}>
          <BellOff size={15} />
        </button>
      )}
    </div>
  ));

  const tabs = manager ? TABS.slice(1) : TABS.slice(0, 1);

  // the pieces of the screen, the same in the screen of always and in the new one (ui_v2_stats), which only arranges them differently
  const leadsBody = (
    <>
    {p && p.table.length > 0 ? (() => {
                const norm = (t) => String(t || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
                const owners = [...new Set(p.table.map((r) => r.responsible).filter(Boolean))].sort((x, y) => x.localeCompare(y, "pt-BR"));
                const rows = p.table
                  .filter((r) => !find.trim() || norm(r.name).includes(norm(find.trim())))
                  .filter((r) => !situation || r.status === situation)
                  .filter((r) => !owner || (owner === "-" ? !r.responsible : r.responsible === owner));
                return (
                  <>
                    <div className={classes.tools}>
                      <input className={classes.search} value={find} onChange={(e) => { setFind(e.target.value); setLines(20); }} placeholder="Buscar lead" aria-label="Buscar lead" />
                      <select className={classes.select} value={situation} onChange={(e) => { setSituation(e.target.value); setLines(20); }} aria-label="Situação">
                        <option value="">Todas as situações</option>
                        <option value="pending">Aguardando</option>
                        <option value="open">Em atendimento</option>
                        <option value="closed">Finalizada</option>
                      </select>
                      <select className={classes.select} value={owner} onChange={(e) => { setOwner(e.target.value); setLines(20); }} aria-label="Responsável">
                        <option value="">Todos os responsáveis</option>
                        <option value="-">Sem responsável</option>
                        {owners.map((o) => <option key={o} value={o}>{o}</option>)}
                      </select>
                      <span className={classes.panelSub} style={{ marginLeft: "auto", marginTop: 0 }}>{rows.length.toLocaleString("pt-BR")} {rows.length === 1 ? "lead" : "leads"}</span>
                    </div>
                    {rows.length === 0 ? <div className={classes.empty}>Nenhum lead com esses filtros.</div> : (
                      <div className={classes.table}>
                        <div className={classes.thead}><span>Lead</span><span>Responsável</span><span>Situação</span><span>1ª resposta</span><span>Mensagens</span><span>Último</span></div>
                        {rows.slice(0, lines).map((r) => {
                          const st = STATUS[r.status] || STATUS.closed;
                          return (
                            <button key={r.id} type="button" className={classes.tr} onClick={() => history.push(`/tickets/${r.id}`)}>
                              <span className={classes.person}>
                                <Avatar name={r.name} />
                                <span style={{ minWidth: 0, display: "grid" }}>
                                  <span className={classes.rowName}>{r.name}</span>
                                  {r.attendances > 1 && <span style={{ fontSize: 11.5, opacity: 0.65 }}>{r.attendances} atendimentos no período</span>}
                                </span>
                              </span>
                              <span className="hide" style={{ minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", fontSize: 13, color: r.responsible ? "inherit" : "var(--ink-warn)" }}>{r.responsible || "Sem responsável"}</span>
                              <span><span className="mx-pill" data-tone={st[1]}>{st[0]}</span></span>
                              <span className="num hide">{r.firstResponse !== null ? <span className="mx-pill" data-plain="1" data-tone={firstTone(r.firstResponse)}>{minutes(r.firstResponse)}</span> : "—"}</span>
                              <span className="num hide" style={{ fontSize: 13 }} title={`${r.received} recebidas e ${r.sent} enviadas`}>{r.received} <span style={{ opacity: 0.5 }}>/</span> {r.sent}</span>
                              <span className="num hide" style={{ color: "inherit", opacity: 0.7, fontSize: 13 }}>{days === 1 ? clock(r.lastAt) : new Date(r.lastAt).toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" })}</span>
                            </button>
                          );
                        })}
                      </div>
                    )}
                    {rows.length > lines && (
                      <button type="button" className={classes.more} onClick={() => setLines((n) => n + 20)}>Ver mais {Math.min(20, rows.length - lines)} de {rows.length - lines}</button>
                    )}
                  </>
                );
              })() : (
                <div className={classes.empty}>{p ? "Nenhum atendimento neste período." : failed.data ? <ErrorState title="Não foi possível carregar os atendimentos." onRetry={retry} compact /> : <BrandLoader size={28} />}</div>
              )}
    </>
  );
  const queueBody = (
    <>
    <div className="mx-tiles">
                {[["Em atendimento", now && now.open, "open", Headphones, "info"], ["Aguardando", now && now.pending, "pending", Hourglass, "warn"], ["Não lidas", now && now.unread, "unread", Inbox, now && now.unread > 0 ? "bad" : ""]].map(([label, value, key, Icon, tone]) => (
                  <button key={key} type="button" className="mx-tile" data-tone={tone || undefined} onClick={() => history.push(`/tickets?filtro=${key}`)} aria-label={`${label}: ${value === null || value === undefined ? "carregando" : value}`}>
                    <span className="mx-ico" data-tone={tone || undefined} aria-hidden="true"><Icon size={15} /></span>
                    <b>{value === null || value === undefined ? "–" : value}</b><span>{label}</span>
                  </button>
                ))}
              </div>

              {now && now.waiting.length === 0 && now.unanswered.length === 0 ? (
                <div className="mx-empty"><span className="mx-ico" data-tone="good" aria-hidden="true"><CheckCircle2 size={17} /></span><div><b>Tudo em dia</b><span>Ninguém na fila e nenhuma conversa esperando resposta.</span></div></div>
              ) : (
                <>
                  {now && now.waiting.length > 0 && (
                    <>
                      <div className="mx-group"><Clock3 size={13} /> Aguardando atendimento</div>
                      {list(now.waiting, false, false)}
                    </>
                  )}
                  {now && now.unanswered.length > 0 && (
                    <>
                      <div className="mx-group"><Reply size={13} /> Sem resposta há mais de 15 min</div>
                      {list(now.unanswered, true, true)}
                      <div className={classes.panelSub} style={{ marginTop: 6 }}>Só conversas de pessoas, em horário de trabalho. <MailOpen size={11} style={{ verticalAlign: -1 }} /> Avisos e listas: use o sino cortado.</div>
                    </>
                  )}
                </>
              )}
    </>
  );
  const dayChart = (
    <>
    <div style={{ marginTop: 12 }}><ChartLegend items={[["leads", "Novos"], ["muted", "Finalizados"]]} /></div>
              <div className={classes.chartBox} style={{ marginTop: 4 }}>
                <ResponsiveContainer>
                  <BarChart data={series} margin={{ top: 6, right: 4, left: -24, bottom: 0 }} barGap={2} barCategoryGap="22%">
                    <CartesianGrid vertical={false} stroke={ct.grid} strokeDasharray="3 4" />
                    <XAxis dataKey="day" tickLine={false} axisLine={false} tick={{ fontSize: 11.5, fill: ct.axis }} tickMargin={8} interval="preserveStartEnd" minTickGap={16} />
                    <YAxis allowDecimals={false} tickLine={false} axisLine={false} tick={{ fontSize: 11.5, fill: ct.axis }} />
                    <Tooltip cursor={{ fill: ct.cursor }} content={<ChartTooltip />} />
                    <Bar dataKey="created" name="Novos" radius={[3, 3, 0, 0]} maxBarSize={22} style={{ cursor: "pointer" }} onClick={(d) => { if (d && !embedded) setPeriod({ range: "custom", from: d.key, to: d.key }); }} isAnimationActive={false}>
                      {series.map((s) => <Cell key={s.key} fill={s.key === shown ? ct.c.brand : ct.c.leads} />)}
                    </Bar>
                    <Bar dataKey="closed" name="Finalizados" fill={ct.c.muted} fillOpacity={0.45} radius={[3, 3, 0, 0]} maxBarSize={22} isAnimationActive={false} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
    </>
  );
  const hourChart = (
    <div style={{ marginTop: 12 }}>
                <BarsChart data={hourData} keys={[["received", "Recebidas", "leads"], ["sent", "Enviadas", "brand"]]} height={230} />
              </div>
  );
  const channelsBody = (
    <div className={classes.stack}>
          <div className={classes.filters}>
            <TextField select size="small" label="Fila" variant="outlined" value={queueId} onChange={(e) => setQueueId(e.target.value)} style={{ minWidth: 160 }}>
              <MenuItem value="">Todas as filas</MenuItem>
              {queues.map((q) => (<MenuItem key={q.id} value={q.id}>{q.name}</MenuItem>))}
            </TextField>
            <TextField select size="small" label="Atendente" variant="outlined" value={userId} onChange={(e) => setUserId(e.target.value)} style={{ minWidth: 180 }}>
              <MenuItem value="">Todos os atendentes</MenuItem>
              {users.map((u) => (<MenuItem key={u.id} value={u.id}>{u.name}</MenuItem>))}
            </TextField>
          </div>
          {!overview ? (failed.overview || (failed.data && !data)
            ? <GlowPanel error onRetry={retry} />
            : <GlowPanel loading />
          ) : channelData.length === 0 && !overview.perQueue.length && !overview.perTag.length ? (
            // nothing in the period: one sentence, not three empty boxes saying the same
            <GlowPanel empty emptyText="Nenhuma conversa no período escolhido. Mude o dia ou o período acima." />
          ) : (
            <div className="pk-grid-wide">
              <GlowPanel title="Por canal" sub="De onde vieram as conversas do período." empty={!channelData.length} emptyText="Nenhuma conversa com canal no período.">
                <DonutChart parts={channelData.map((c) => ({ label: c.name, value: c.value, color: c.color }))} centerLabel="conversas" />
              </GlowPanel>
              <GlowPanel title="Por fila" sub="Atendimentos de cada fila no período." empty={!overview.perQueue.length} emptyText="Nenhum atendimento em fila no período.">
                <GlowRank rows={rankOf(overview.perQueue).map((r) => ({ ...r, value: Number(r.value).toLocaleString("pt-BR") }))} />
              </GlowPanel>
              {overview.perTag.length > 0 && (
                <GlowPanel title="Por etiqueta" sub="Atendimentos com cada etiqueta no período.">
                  <GlowRank rows={rankOf(overview.perTag).map((r) => ({ ...r, value: Number(r.value).toLocaleString("pt-BR") }))} />
                </GlowPanel>
              )}
            </div>
          )}
        </div>
  );

  if (v2) {
    const scope = data && data.scope === "all" ? "Toda a equipe" : "Seus atendimentos";
    const down = failed.data && !data;
    return (
      <StatsPage title="Atendimento" description={`${scope} · ${periodName}. Conversas, fila, tempos de resposta e canais.`}
        filter={<FilterBar period={period} onPeriod={setPeriod} cycle={cycle} />}
        tiles={down ? null : [
          <StatTile key="a" label="Atendimentos" loading={!p} value={p ? p.attendances : null} delta={p && p.previousAttendances > 0 ? Math.round((diff / p.previousAttendances) * 100) : null}
            hint={days === 1 ? "Comparado com o dia anterior" : `Comparado com os ${days} dias antes`} previousLabel={days === 1 ? "em relação ao dia anterior" : `em relação aos ${days} dias antes`} />,
          <StatTile key="m" label="Mensagens" loading={!p} value={p ? p.received + p.sent : null} hint={p ? `${p.received.toLocaleString("pt-BR")} recebidas, ${p.sent.toLocaleString("pt-BR")} enviadas` : undefined} />,
          <StatTile key="e" label="Matrículas" loading={!p} value={p ? p.enrolled : null} hint={p ? `${p.closed.toLocaleString("pt-BR")} conversas finalizadas` : undefined} />,
          <StatTile key="r" label="Tempo até finalizar" loading={!overview && !failed.overview} value={overview ? duration(overview.period.avgResolution) : "—"} hint="Média por conversa" />,
        ]}
        chart={down ? <SectionCard title="Atendimento" error="Não foi possível carregar os atendimentos." onRetry={retry} /> : (
          <SectionCard title="Atendimentos por dia" description="Novos e finalizados. Toque numa barra para ver o dia."
            loading={!overview && !failed.overview} error={failed.overview && !overview ? "Não foi possível carregar o gráfico." : null} onRetry={retry}>
            {dayChart}
          </SectionCard>
        )}
      >
        {!manager && <MyDay data={myDay} />}
        {!down && (
          <div className="ui-stats-two">
            <SectionCard title="Atendimentos do período" description="Cada linha é um lead, com a conversa mais recente. Toque para abrir.">{leadsBody}</SectionCard>
            <SectionCard title="Agora" description="O que está na mesa neste momento."
              action={<button type="button" className="ui-btn" onClick={() => history.push("/tickets?filtro=pending")}>Abrir a fila</button>}>
              {queueBody}
            </SectionCard>
          </div>
        )}
        {!down && <SectionCard title="Mensagens por hora" description="Recebidas e enviadas em cada hora do período." loading={!p}>{hourChart}</SectionCard>}
        {manager && (
          <SectionCard title="Equipe" description="Tempos de resposta por hora, departamento, atendente e polo.">
            <Management data={mgmt} sla={mgmt ? mgmt.slaMinutes : 15} failed={failed.mgmt || down} onRetry={retry} date={date || undefined} days={days} />
          </SectionCard>
        )}
        {manager && <SectionCard title="Canais e filas" description="De onde vieram as conversas: canal, fila e etiqueta.">{channelsBody}</SectionCard>}
      </StatsPage>
    );
  }

  return (
    <div className={embedded ? undefined : `${classes.page} gv-plain`}>
      {!embedded && <StatsHubBar />}
      {!embedded && <div className="gv-head" style={{ marginBottom: 20 }}>
        <div style={{ minWidth: 0 }}>
          <h1>Atendimento e canais</h1>
          <p>{data && data.scope === "all" ? "Toda a equipe" : "Seus atendimentos"} · {periodName}</p>
        </div>
        <RangePicker value={period} onChange={setPeriod} cycle={cycle} />
      </div>}

      {!embedded && tabs.length > 1 && (
        <div className={classes.seg} role="tablist" aria-label="Visão" style={{ marginBottom: 20, display: "flex", width: "fit-content" }}>
          {tabs.map(([k, l, Icon]) => (
            <button key={k} type="button" role="tab" aria-selected={tab === k} className={`${classes.segBtn} ${tab === k ? classes.segOn : ""}`} onClick={() => setTab(k)}><Icon size={15} /> {l}</button>
          ))}
        </div>
      )}

      {tab === "geral" && !manager && <div style={{ marginBottom: 20 }}><MyDay data={myDay} /></div>}

      {tab === "equipe" && manager && <Management data={mgmt} sla={mgmt ? mgmt.slaMinutes : 15} failed={failed.mgmt || (failed.data && !data)} onRetry={retry} date={date || undefined} days={days} />}

      {tab === "canais" && manager && channelsBody}

      {tab === "geral" && (
        <div className={`${classes.layout} ${classes.layoutFill}`}>
          <div className={classes.fill}>
            {/* "Leitura do período" (the automatic sentences about the numbers) left the screen at the owner's request (01/12) */}
            {/* inside the overview of the statistics these numbers are already on top of the page: here they would only repeat */}
            {!embedded && (
              <div className="pk-grid">
                <GlowStat id="attendances" label="Atendimentos" icon={Users} loading={!p} value={p ? p.attendances.toLocaleString("pt-BR") : "–"}
                  delta={p && p.previousAttendances > 0 ? Math.round((diff / p.previousAttendances) * 100) : null}
                  hint={days === 1 ? "Comparado com o dia anterior" : `Comparado com os ${days} dias antes`} />
                <GlowStat id="messages" label="Mensagens" icon={MessageCircle} loading={!p} value={p ? (p.received + p.sent).toLocaleString("pt-BR") : "–"} hint={p ? `${p.received.toLocaleString("pt-BR")} recebidas, ${p.sent.toLocaleString("pt-BR")} enviadas` : ""} />
                <GlowStat id="enrolled" label="Matrículas" icon={GraduationCap} tone="good" loading={!p} value={p ? p.enrolled.toLocaleString("pt-BR") : "–"} hint={p ? `${p.closed.toLocaleString("pt-BR")} conversas finalizadas` : ""} />
                <GlowStat id="resolution" label="Tempo até finalizar" icon={Timer} loading={!overview} value={overview ? duration(overview.period.avgResolution) : "—"} hint="Média por conversa"
                  onClick={manager ? () => setTab("equipe") : undefined} title={manager ? "Ver os tempos de resposta da equipe" : undefined} />
              </div>
            )}

            <div className={classes.panel}>
              <div className="mx-head">
                <span className="mx-ico" aria-hidden="true"><MessageCircle size={17} /></span>
                <div style={{ minWidth: 0 }}>
                  <h2 className="mx-title">Atendimentos do período</h2>
                  <div className="mx-sub">Cada linha é um lead, com a conversa mais recente. Clique para abrir.</div>
                </div>
              </div>
              {leadsBody}
            </div>

          </div>

          <div className={classes.fill}>
            <div className={classes.panel}>
              {/* the head of the card opens the queue itself (Conversas → Aguardando) */}
              <button type="button" className="mx-head" onClick={() => history.push("/tickets?filtro=pending")} title="Abrir a fila em Conversas"
                style={{ border: 0, background: "transparent", padding: 0, width: "100%", textAlign: "left", cursor: "pointer", font: "inherit", color: "inherit" }}>
                <span className="mx-ico" aria-hidden="true"><Clock3 size={17} /></span>
                <div style={{ minWidth: 0, flex: 1 }}>
                  <h2 className="mx-title">{embedded ? "Fila agora" : "Agora"}</h2>
                  <div className="mx-sub">O que está na mesa neste momento. Clique para abrir a fila.</div>
                </div>
                <ChevronRight size={16} aria-hidden="true" style={{ opacity: 0.6, flex: "none" }} />
              </button>
              {queueBody}
            </div>
          </div>
          {/* the two charts take the whole width under the list and the queue (before, a gap stayed under the queue) */}
          <div className={classes.charts} style={{ gridColumn: "1 / -1" }}>
            <div className={classes.panel}>
              <h2 className={classes.panelTitle}>Atendimentos por dia</h2>
              <div className={classes.panelSub}>Novos e finalizados. Clique numa barra para ver o dia.</div>
              {dayChart}
            </div>
            <div className={classes.panel}>
              <h2 className={classes.panelTitle}>Mensagens por hora</h2>
              {hourChart}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

// Estatísticas: the consultant gets the self-management center (only their own numbers); the management has its own place
// (Centro de Gestão Comercial, same numbers); the other roles keep the classic screen.
const Reports = () => {
  const { user } = useContext(AuthContext);
  const consultant = user && user.profile !== "admin" && (user.role === "consultor" || !user.role);
  return consultant ? <Redirect to="/meu-desempenho" /> : <ReportsClassic />;
};

export const ConversationsOverview = ({ days, date }) => <ReportsClassic embedded days={days} date={date} />;

export default Reports;
