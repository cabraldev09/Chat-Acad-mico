import React, { useEffect, useMemo, useState } from "react";
import { makeStyles } from "@material-ui/core";
import { ChevronLeft, ChevronRight, Check, MessageCircle } from "lucide-react";
import {
  addDays, addMonths, addWeeks, endOfMonth, endOfWeek, format, isSameDay, isSameMonth, isToday, isTomorrow, parseISO, startOfDay, startOfMonth, startOfWeek,
} from "date-fns";
import ptBR from "date-fns/locale/pt-BR";

import api from "../../services/api";
import { ErrorState, Skeleton } from "../../components/ui";
import { isOverdue } from "./shared";

// The two other ways of seeing the tasks: a board with one column per moment (late, today, tomorrow, this week, later) where a card is dragged
// to another day, and a calendar of the month or of the week. The list stays the main view (Tasks.js); these share its actions.
const useStyles = makeStyles((theme) => ({
  board: {
    flex: 1, minHeight: 0, display: "grid", gridTemplateColumns: "repeat(5, minmax(220px, 1fr))", gap: 10, overflowX: "auto", overflowY: "hidden", paddingBottom: 6,
    [theme.breakpoints.down("sm")]: { gridTemplateColumns: "minmax(0,1fr)", overflowX: "hidden", overflowY: "auto" },
  },
  col: {
    display: "flex", flexDirection: "column", minHeight: 0, borderRadius: 12, background: "var(--surface-2, rgba(11,66,121,.05))", border: "1px solid var(--line, rgba(148,163,184,.3))",
    [theme.breakpoints.down("sm")]: { minHeight: "auto" },
  },
  colOver: { outline: "2px dashed var(--accent)", outlineOffset: -2 },
  colHead: { padding: "10px 12px 8px", borderBottom: "3px solid", display: "flex", alignItems: "baseline", gap: 8, fontWeight: 700, fontSize: 13, textTransform: "uppercase", letterSpacing: ".04em" },
  colCount: { fontWeight: 600, color: "var(--text-2)", textTransform: "none", letterSpacing: 0 },
  colBody: { flex: 1, overflowY: "auto", padding: 8, display: "grid", gap: 8, alignContent: "start", ...theme.scrollbarStyles, [theme.breakpoints.down("sm")]: { overflowY: "visible" } },
  card: {
    borderRadius: 10, padding: "8px 10px", background: "var(--surface)", border: "1px solid var(--line, rgba(148,163,184,.35))", cursor: "grab", display: "grid", gap: 3, minWidth: 0,
    "&:active": { cursor: "grabbing" },
  },
  cardLead: { fontSize: 12.5, color: "var(--text-2)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
  cardTitle: { fontSize: 13.5, fontWeight: 600, overflowWrap: "anywhere" },
  cardFoot: { display: "flex", alignItems: "center", gap: 6, fontSize: 12, color: "var(--text-2)" },
  icon: {
    width: 28, height: 28, borderRadius: 8, border: "1px solid var(--line-strong, rgba(148,163,184,.5))", background: "transparent", color: "inherit",
    display: "inline-grid", placeItems: "center", cursor: "pointer", flex: "none",
  },
  emptyCol: { fontSize: 12.5, color: "var(--text-2)", padding: "10px 4px", textAlign: "center" },
  calBar: { display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", padding: "8px 4px" },
  seg: { display: "inline-flex", borderRadius: 8, border: "1px solid var(--line-strong, rgba(148,163,184,.5))", overflow: "hidden" },
  segBtn: { border: 0, background: "transparent", color: "inherit", font: "inherit", fontSize: 13, height: 32, padding: "0 12px", cursor: "pointer" },
  segOn: { background: "var(--accent)", color: "white", fontWeight: 700 },
  calTitle: { fontWeight: 700, fontSize: 15, textTransform: "capitalize", minWidth: 160 },
  grid: { display: "grid", gridTemplateColumns: "repeat(7, minmax(0,1fr))", gap: 1, background: "var(--line, rgba(148,163,184,.3))", borderRadius: 10, overflow: "hidden", border: "1px solid var(--line, rgba(148,163,184,.3))" },
  dow: { background: "var(--surface-2)", fontSize: 11.5, fontWeight: 700, textTransform: "uppercase", padding: "6px 8px", textAlign: "center" },
  cell: {
    background: "var(--surface)", minHeight: 96, padding: 6, display: "grid", alignContent: "start", gap: 3, minWidth: 0, cursor: "pointer", border: 0, textAlign: "left", font: "inherit", color: "inherit",
    [theme.breakpoints.down("sm")]: { minHeight: 52, padding: 4 },
  },
  cellOut: { opacity: 0.45 },
  cellSel: { boxShadow: "inset 0 0 0 2px var(--accent)" },
  dayNum: { fontSize: 12, fontWeight: 700, display: "inline-grid", placeItems: "center", width: 22, height: 22, borderRadius: 99 },
  dayToday: { background: "var(--accent)", color: "white" },
  chip: {
    fontSize: 11.5, borderRadius: 6, padding: "1px 6px", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", borderLeft: "3px solid",
    background: "var(--surface-2, rgba(11,66,121,.06))", [theme.breakpoints.down("sm")]: { display: "none" },
  },
  dots: { display: "none", gap: 3, flexWrap: "wrap", [theme.breakpoints.down("sm")]: { display: "flex" } },
  dot: { width: 6, height: 6, borderRadius: 99 },
  more: { fontSize: 11, color: "var(--text-2)", [theme.breakpoints.down("sm")]: { display: "none" } },
  dayList: { marginTop: 10, display: "grid", gap: 8 },
  dayHead: { fontWeight: 700, fontSize: 13, textTransform: "capitalize" },
}));

const COLOR = { late: "var(--c-lost)", today: "var(--c-warn)", soon: "var(--c-blue)", done: "var(--text-3)" };
const toneOf = (t) => (t.doneAt ? "done" : isOverdue(t.dueAt) ? "late" : isToday(parseISO(t.dueAt)) ? "today" : "soon");

// the columns of the board, in order; `drop` says where a card dropped there goes (keeping its hour), null = cannot drop there
const COLUMNS = [
  { key: "late", label: "Atrasadas", color: "var(--c-lost)", drop: null },
  { key: "today", label: "Hoje", color: "var(--c-warn)", drop: () => new Date() },
  { key: "tomorrow", label: "Amanhã", color: "var(--c-blue)", drop: () => addDays(new Date(), 1) },
  { key: "week", label: "Esta semana", color: "var(--c-teal)", drop: () => addDays(new Date(), 2) },
  { key: "later", label: "Depois", color: "var(--c-muted)", drop: () => addDays(startOfWeek(addWeeks(new Date(), 1), { weekStartsOn: 1 }), 0) },
];
// which column a task belongs to (the week ends on Sunday: on Saturday and Sunday "Esta semana" is empty, the next days are in "Depois")
export const columnOf = (t, now = new Date()) => {
  const due = parseISO(t.dueAt);
  if (due < now) return "late";
  if (isToday(due)) return "today";
  if (isTomorrow(due)) return "tomorrow";
  if (due <= endOfWeek(now, { weekStartsOn: 1 })) return "week";
  return "later";
};
// the new date of a card dropped in a column: that day, at the hour it had (today: never in the past, at least the next round hour)
export const dropDate = (task, day) => {
  const old = parseISO(task.dueAt);
  const d = startOfDay(day);
  d.setHours(old.getHours(), old.getMinutes(), 0, 0);
  const now = new Date();
  if (d <= now) { const n = new Date(now); n.setMinutes(0, 0, 0); n.setHours(n.getHours() + 1); return n; }
  return d;
};

const Card = ({ t, classes, onToggle, onOpen, showOwner, draggable }) => (
  <div
    className={classes.card}
    style={{ borderLeft: `4px solid ${COLOR[toneOf(t)]}` }}
    draggable={draggable}
    onDragStart={(e) => { e.dataTransfer.setData("text/plain", String(t.id)); e.dataTransfer.effectAllowed = "move"; }}
  >
    <span className={classes.cardLead}>{t.lead ? t.lead.name : ""}</span>
    <span className={classes.cardTitle}>{t.title}</span>
    <span className={classes.cardFoot}>
      <span style={{ flex: 1, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
        {format(parseISO(t.dueAt), isToday(parseISO(t.dueAt)) ? "HH:mm" : "dd/MM HH:mm")}{showOwner ? ` · ${t.user ? t.user.name.split(" ")[0] : "Sem responsável"}` : ""}
      </span>
      {!t.doneAt && <button type="button" className={classes.icon} aria-label="Concluir a tarefa" title="Concluir" onClick={() => onToggle(t)}><Check size={15} /></button>}
      <button type="button" className={classes.icon} aria-label={t.ticketId ? "Abrir a conversa" : "Abrir o lead"} title={t.ticketId ? "Abrir a conversa" : "Abrir o lead"} onClick={() => onOpen(t)}><MessageCircle size={15} /></button>
    </span>
  </div>
);

export const TaskBoard = ({ rows, failed, onRetry, onToggle, onOpen, onMove, showOwner }) => {
  const classes = useStyles();
  const [over, setOver] = useState(null);
  const groups = useMemo(() => {
    const g = Object.fromEntries(COLUMNS.map((c) => [c.key, []]));
    (rows || []).filter((t) => !t.doneAt).forEach((t) => g[columnOf(t)].push(t));
    return g;
  }, [rows]);
  if (failed) return <ErrorState title="Não foi possível carregar as tarefas" text="Confira a conexão e tente de novo." onRetry={onRetry} compact />;
  if (rows === null) {
    return (
      <div className={classes.board} aria-busy="true" aria-label="Carregando as tarefas">
        {COLUMNS.map((c) => <Skeleton key={c.key} height={180} style={{ borderRadius: 12 }} />)}
      </div>
    );
  }
  const byId = Object.fromEntries((rows || []).map((t) => [String(t.id), t]));
  return (
    <div className={classes.board}>
      {COLUMNS.map((c) => (
        <section
          key={c.key}
          className={`${classes.col} ${over === c.key ? classes.colOver : ""}`}
          aria-label={c.label}
          onDragOver={(e) => { if (c.drop) { e.preventDefault(); setOver(c.key); } }}
          onDragLeave={() => setOver((cur) => (cur === c.key ? null : cur))}
          onDrop={(e) => {
            e.preventDefault();
            setOver(null);
            const t = byId[e.dataTransfer.getData("text/plain")];
            if (t && c.drop && columnOf(t) !== c.key) onMove(t, dropDate(t, c.drop()));
          }}
        >
          <div className={classes.colHead} style={{ borderBottomColor: c.color }}>
            {c.label}<span className={classes.colCount}>{groups[c.key].length}</span>
          </div>
          <div className={classes.colBody}>
            {groups[c.key].length === 0 ? <div className={classes.emptyCol}>Nada aqui.</div> : groups[c.key].map((t) => (
              <Card key={t.id} t={t} classes={classes} onToggle={onToggle} onOpen={onOpen} showOwner={showOwner} draggable />
            ))}
          </div>
        </section>
      ))}
    </div>
  );
};

const DOW = ["Seg", "Ter", "Qua", "Qui", "Sex", "Sáb", "Dom"];

export const TaskCalendar = ({ params, reloadKey, onToggle, onOpen, showOwner }) => {
  const classes = useStyles();
  const [mode, setMode] = useState("month");
  const [anchor, setAnchor] = useState(() => new Date());
  const [selected, setSelected] = useState(() => startOfDay(new Date()));
  const [rows, setRows] = useState(null);
  const [failed, setFailed] = useState(false);
  const [first, last] = useMemo(() => (mode === "month"
    ? [startOfWeek(startOfMonth(anchor), { weekStartsOn: 1 }), endOfWeek(endOfMonth(anchor), { weekStartsOn: 1 })]
    : [startOfWeek(anchor, { weekStartsOn: 1 }), endOfWeek(anchor, { weekStartsOn: 1 })]), [mode, anchor]);
  const fromIso = first.toISOString();
  const toIso = addDays(startOfDay(last), 1).toISOString();
  const { scope, userId } = params;
  const load = React.useCallback(() => {
    setFailed(false);
    api.get("/lead-tasks", { params: { status: "range", from: fromIso, to: toIso, scope, userId } })
      .then(({ data }) => setRows(data)).catch(() => setFailed(true));
  }, [fromIso, toIso, scope, userId]);
  useEffect(() => { setRows(null); load(); }, [load, reloadKey]);

  const days = [];
  for (let d = first; d <= last; d = addDays(d, 1)) days.push(d);
  const on = (d) => (rows || []).filter((t) => isSameDay(parseISO(t.dueAt), d));
  const step = (n) => setAnchor((a) => (mode === "month" ? addMonths(a, n) : addWeeks(a, n)));
  const title = mode === "month" ? format(anchor, "MMMM 'de' yyyy", { locale: ptBR }) : `${format(first, "dd/MM")} a ${format(last, "dd/MM")}`;
  const picked = on(selected);
  return (
    <div style={{ flex: 1, minHeight: 0, overflowY: "auto" }}>
      <div className={classes.calBar}>
        <span className={classes.seg} role="group" aria-label="Período do calendário">
          {[["month", "Mês"], ["week", "Semana"]].map(([k, l]) => (
            <button key={k} type="button" aria-pressed={mode === k} className={`${classes.segBtn} ${mode === k ? classes.segOn : ""}`} onClick={() => setMode(k)}>{l}</button>
          ))}
        </span>
        <button type="button" className={classes.icon} style={{ width: 32, height: 32 }} aria-label="Anterior" onClick={() => step(-1)}><ChevronLeft size={16} /></button>
        <button type="button" className={classes.icon} style={{ width: 32, height: 32 }} aria-label="Próximo" onClick={() => step(1)}><ChevronRight size={16} /></button>
        <span className={classes.calTitle}>{title}</span>
        <button type="button" className={classes.segBtn} style={{ border: "1px solid var(--line-strong, rgba(148,163,184,.5))", borderRadius: 8 }} onClick={() => { setAnchor(new Date()); setSelected(startOfDay(new Date())); }}>Hoje</button>
      </div>
      {failed ? <ErrorState title="Não foi possível carregar o calendário" text="Confira a conexão e tente de novo." onRetry={load} compact /> : (
        <>
          <div className={classes.grid} aria-busy={rows === null}>
            {DOW.map((d) => <div key={d} className={classes.dow}>{d}</div>)}
            {days.map((d) => {
              const list = on(d);
              const limit = mode === "month" ? 3 : 12;
              return (
                <button
                  key={d.toISOString()} type="button"
                  className={`${classes.cell} ${mode === "month" && !isSameMonth(d, anchor) ? classes.cellOut : ""} ${isSameDay(d, selected) ? classes.cellSel : ""}`}
                  style={mode === "week" ? { minHeight: 220 } : undefined}
                  aria-label={`${format(d, "EEEE, dd/MM", { locale: ptBR })}: ${list.length} ${list.length === 1 ? "tarefa" : "tarefas"}`}
                  onClick={() => setSelected(startOfDay(d))}
                >
                  <span className={`${classes.dayNum} ${isToday(d) ? classes.dayToday : ""}`}>{format(d, "d")}</span>
                  {list.slice(0, limit).map((t) => (
                    <span key={t.id} className={classes.chip} style={{ borderLeftColor: COLOR[toneOf(t)], textDecoration: t.doneAt ? "line-through" : "none" }}>
                      {format(parseISO(t.dueAt), "HH:mm")} {t.lead ? t.lead.name.split(" ")[0] : ""}: {t.title}
                    </span>
                  ))}
                  {list.length > limit && <span className={classes.more}>+{list.length - limit}</span>}
                  {list.length > 0 && <span className={classes.dots} aria-hidden="true">{list.slice(0, 6).map((t) => <i key={t.id} className={classes.dot} style={{ background: COLOR[toneOf(t)] }} />)}</span>}
                </button>
              );
            })}
          </div>
          <div className={classes.dayList}>
            <div className={classes.dayHead}>{format(selected, "EEEE, dd/MM", { locale: ptBR })}</div>
            {rows === null ? <Skeleton height={56} style={{ borderRadius: 10 }} /> : picked.length === 0 ? <div className={classes.emptyCol}>Nenhuma tarefa neste dia.</div> : picked.map((t) => (
              <Card key={t.id} t={t} classes={classes} onToggle={(x) => { onToggle(x); setTimeout(load, 500); }} onOpen={onOpen} showOwner={showOwner} draggable={false} />
            ))}
          </div>
        </>
      )}
    </div>
  );
};
