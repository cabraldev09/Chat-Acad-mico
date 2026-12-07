import React, { useCallback, useEffect, useRef, useState } from "react";
import { Paper, Checkbox, makeStyles, FormControlLabel, Switch, Menu, MenuItem } from "@material-ui/core";
import { useHistory, useLocation } from "react-router-dom";
import { ArrowLeft, List as ListIcon, KanbanSquare, CalendarDays, CheckSquare, Check, X as XIcon, MessageCircle, Clock, UserCheck, ExternalLink, AlertTriangle, Phone, Mail, MapPin, FileText, Folder, ClipboardList, GraduationCap, Undo2, Filter, ListTodo } from "lucide-react";
import { toast } from "react-toastify";
import { format, parseISO, formatDistanceToNowStrict, isToday, isTomorrow, startOfDay } from "date-fns";
import ptBR from "date-fns/locale/pt-BR";

import MainContainer from "../../components/MainContainer";
import MainHeader from "../../components/MainHeader";
import MainHeaderButtonsWrapper from "../../components/MainHeaderButtonsWrapper";
import Title from "../../components/Title";
import { EmptyState, ErrorState, Skeleton } from "../../components/ui";
import api from "../../services/api";
import openSocket from "../../services/socket-io";
import toastError from "../../errors/toastError";
import { AuthContext } from "../../context/Auth/AuthContext";
import { isOverdue, StagePill } from "./shared";
import { fetchAllUsers } from "../../utils/fetchAllUsers";
import { isManager } from "../../utils/access";
import EnrollDialog from "./EnrollDialog";
import { confirmDialog } from "../../components/ConfirmDialog";
import { TaskBoard, TaskCalendar } from "./TaskViews";
import { groupOpenTasks, isTodayRoutine } from "./taskGroups";

// Tarefas de acompanhamento: the next contacts combined with each lead. Urgent ones first, each row with what to do right away (open the
// conversation, reschedule, hand to someone, conclude). The automatic tasks close by themselves when what they ask for happens.
const useStyles = makeStyles((theme) => ({
  tabs: { display: "flex", gap: 4, overflowX: "auto", padding: 4, scrollbarWidth: "none", "&::-webkit-scrollbar": { display: "none" } },
  tab: {
    flex: "none", border: 0, borderRadius: 8, padding: "8px 14px", font: "inherit", fontSize: 13.5, cursor: "pointer", background: "transparent", color: "inherit",
    display: "inline-flex", alignItems: "center", gap: 6, whiteSpace: "nowrap",
  },
  tabOn: { background: "var(--surface-2, rgba(11,66,121,.08))", fontWeight: 700 },
  count: { minWidth: 20, height: 20, borderRadius: 99, padding: "0 6px", fontSize: 11.5, fontWeight: 700, display: "inline-flex", alignItems: "center", justifyContent: "center", background: "var(--line)" },
  countLate: { background: "var(--c-lost)", color: "white" },
  list: { flex: 1, overflowY: "auto", overflowX: "hidden", marginTop: theme.spacing(1), ...theme.scrollbarStyles },
  // each task is a card with a stripe of the colour of its urgency (late, today, next days, done)
  row: {
    display: "grid", gridTemplateColumns: "auto auto minmax(0,1fr) auto auto", alignItems: "center", gap: theme.spacing(1.5), padding: theme.spacing(1.25, 1.5),
    margin: theme.spacing(0.75, 1), borderRadius: 12, border: "1px solid var(--line, rgba(148,163,184,.35))", borderLeftWidth: 4, background: "var(--surface, transparent)",
    "&:hover": { background: theme.palette.action.hover },
    [theme.breakpoints.down("md")]: { gridTemplateColumns: "auto auto minmax(0,1fr) auto", gap: theme.spacing(1) },
    [theme.breakpoints.down("sm")]: { gridTemplateColumns: "auto auto minmax(0,1fr)", gap: theme.spacing(1), margin: theme.spacing(0.75, 0.5) },
  },
  typeIcon: { width: 34, height: 34, borderRadius: "50%", display: "grid", placeItems: "center", flex: "none" },
  dayHead: { display: "flex", alignItems: "center", gap: 8, padding: theme.spacing(1.5, 1.5, 0.25), fontSize: 12, fontWeight: 700, letterSpacing: ".04em", textTransform: "uppercase", color: "var(--text-2)" },
  summaryChip: { display: "inline-flex", alignItems: "center", gap: 6, height: 28, padding: "0 10px", borderRadius: 99, fontSize: 12.5, background: "var(--surface-2, rgba(11,66,121,.06))", color: "var(--text-1, inherit)", border: "1px solid transparent", font: "inherit", cursor: "pointer", "& b": { fontVariantNumeric: "tabular-nums" } },
  summaryOn: { borderColor: "currentColor", fontWeight: 700 },
  lateTag: { display: "inline-flex", alignItems: "center", gap: 4, fontSize: 12, fontWeight: 700, padding: "1px 8px", borderRadius: 99, background: "rgba(220,38,38,.12)", color: "var(--c-lost)" },
  due: { fontSize: 13, textAlign: "right", whiteSpace: "nowrap", [theme.breakpoints.down("sm")]: { gridColumn: "3", textAlign: "left" } },
  // the buttons go to a line of their own below the large screens: the list never gets wider than the screen
  actions: { display: "flex", gap: 4, justifyContent: "flex-end", flexWrap: "wrap", [theme.breakpoints.down("md")]: { gridColumn: "1 / -1", justifyContent: "flex-start", paddingLeft: 52 }, [theme.breakpoints.down("sm")]: { paddingLeft: 0 } },
  actionMain: { background: "var(--accent)", borderColor: "var(--accent)", color: "white" },
  action: {
    display: "inline-flex", alignItems: "center", gap: 5, height: 30, boxSizing: "border-box", border: "1px solid var(--line-strong, rgba(148,163,184,.5))", borderRadius: 8,
    background: "var(--surface, transparent)", color: "inherit", padding: "0 10px", font: "inherit", fontSize: 12.5, fontWeight: 600, cursor: "pointer", whiteSpace: "nowrap",
  },
  chip: { display: "inline-flex", alignItems: "center", gap: 4, fontSize: 11.5, fontWeight: 700, padding: "1px 8px", borderRadius: 99 },
  views: { display: "inline-flex", borderRadius: 8, border: "1px solid var(--line-strong, rgba(148,163,184,.5))", overflow: "hidden", flex: "none" },
  viewBtn: { display: "inline-flex", alignItems: "center", gap: 6, border: 0, background: "transparent", color: "inherit", font: "inherit", fontSize: 13, height: 32, padding: "0 12px", cursor: "pointer" },
  viewOn: { background: "var(--accent)", color: "white", fontWeight: 700 },
  // the bar of the selected tasks: stays at the bottom of the list while the person scrolls
  bulk: {
    position: "sticky", bottom: 0, zIndex: 2, display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap", padding: theme.spacing(1, 1.5),
    background: "var(--surface)", borderTop: "1px solid var(--line, rgba(148,163,184,.35))", boxShadow: "0 -6px 16px rgba(15,23,42,.08)",
  },
  skeletons: { display: "grid", gap: theme.spacing(1), padding: theme.spacing(1.5, 1) },
  note: { fontSize: 12.5, color: "var(--text-2)", marginTop: 2, overflowWrap: "anywhere", whiteSpace: "pre-wrap" },
  groupCount: { minWidth: 20, height: 18, borderRadius: 99, padding: "0 6px", fontSize: 11, fontWeight: 700, display: "inline-flex", alignItems: "center", justifyContent: "center", background: "var(--line)", color: "var(--text-1, inherit)", letterSpacing: 0 },
  // "Rotina de hoje": the tasks of the day the management gave to everyone (Configurações > Rotina e tarefas padrão)
  routine: { margin: theme.spacing(0, 0, 1), padding: theme.spacing(1, 1.5), display: "grid", gap: 2 },
  routineRow: { display: "flex", alignItems: "center", gap: 6, minWidth: 0, fontSize: 13.5 },
  filters: { display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center", padding: theme.spacing(0.5, 1.5, 1) },
}));

const TYPES = { ligar: "Ligar", whatsapp: "WhatsApp", email: "E-mail", visita: "Visita", proposta: "Proposta", documentos: "Documentos", matricula: "Matrícula", outro: "Outro" };
// the kind of contact, with its icon and colour (the same in the summary on top and in each card)
const TYPE_LOOK = {
  ligar: [Phone, "var(--c-blue)"], whatsapp: [MessageCircle, "var(--c-won)"], email: [Mail, "var(--c-violet)"], visita: [MapPin, "var(--c-orange)"],
  proposta: [FileText, "var(--c-teal)"], documentos: [Folder, "var(--c-gold)"], matricula: [GraduationCap, "var(--c-teal)"], outro: [ClipboardList, "var(--c-muted)"],
};
const lookOf = (type) => TYPE_LOOK[type] || TYPE_LOOK.outro;
// "Confirmar a matrícula": the enrollment the reading of a conversation found; a person confirms it (with the RGM and the proof) or says it is not
const isConfirm = (t) => /^confirm-enroll-/.test(String(t.automationKey || ""));
const kindOf = (t) => (isConfirm(t) ? "matricula" : t.type in TYPE_LOOK ? t.type : "outro");
const URGENCY = { late: "var(--c-lost)", today: "var(--c-warn)", soon: "var(--c-blue)", done: "var(--text-3)" };
const urgencyOf = (t, done) => (done ? "done" : isOverdue(t.dueAt) ? "late" : isToday(parseISO(t.dueAt)) ? "today" : "soon");
// the heading of a day in the list: late ones together, then today, tomorrow and each day by its name
const dayOf = (t, done) => {
  if (done) return t.doneAt ? `Concluídas ${format(parseISO(t.doneAt), "dd/MM")}` : "Concluídas";
  if (isOverdue(t.dueAt)) return "Atrasadas";
  const d = parseISO(t.dueAt);
  if (isToday(d)) return "Hoje";
  if (isTomorrow(d)) return "Amanhã";
  return format(startOfDay(d), "EEEE, dd/MM", { locale: ptBR });
};
const TABS = [["overdue", "Atrasadas"], ["today", "Hoje"], ["upcoming", "Próximos"], ["open", "Todas abertas"], ["done", "Concluídas"]];
const EMPTY = {
  overdue: "Nenhuma tarefa atrasada. Bom trabalho.",
  today: "Nada mais vence hoje.",
  upcoming: "Nenhuma tarefa marcada para os próximos dias.",
  open: "Tudo em dia por aqui. Agende o próximo contato direto na ficha do lead.",
  done: "Nenhuma tarefa concluída ainda.",
};
// why the system closed a task by itself
const CLOSED = {
  replied: "fechada sozinha: o lead foi respondido",
  transcript_received: "fechada sozinha: o histórico chegou",
  paid: "fechada sozinha: a taxa foi paga",
  onboarding_done: "fechada sozinha: ambientação concluída",
  lead_won: "fechada sozinha: lead matriculado",
  lead_lost: "fechada sozinha: lead perdido",
};
const phoneOf = (p) => {
  const d = String(p || "").replace(/\D/g, "").replace(/^55(?=\d{10,11}$)/, "");
  return d.length === 11 ? `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}` : d.length === 10 ? `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}` : p || "";
};
const tomorrowAt9 = () => { const d = new Date(); d.setDate(d.getDate() + 1); d.setHours(9, 0, 0, 0); return d; };
const localInput = (d) => { const x = new Date(d); x.setMinutes(x.getMinutes() - x.getTimezoneOffset()); return x.toISOString().slice(0, 16); };

const Tasks = () => {
  const classes = useStyles();
  const history = useHistory();
  const { user } = React.useContext(AuthContext);
  const manager = isManager(user);
  const location = useLocation();
  // the management center links here ("tarefas atrasadas do Helton"): scope, status and person come from the address
  const query = new URLSearchParams(location.search);
  // userId=0 is "nobody in charge": the tasks of someone who cannot work them, waiting for the management to hand them out
  const rawPerson = query.get("userId");
  const personId = rawPerson === "0" ? 0 : Number(rawPerson) || null;
  const initial = TABS.findIndex(([k]) => k === query.get("status"));
  const [tab, setTab] = useState(initial >= 0 ? initial : 3);
  // a task ticked here stays in its place, struck through, until the list is opened again (it is registered in "Concluídas" at once)
  const [ticked, setTicked] = useState({});
  const [all, setAll] = useState(manager && (query.get("scope") === "all" || personId !== null));
  const [rows, setRows] = useState(null);
  const [failed, setFailed] = useState(false);
  const [counts, setCounts] = useState(null);
  const [onlyPerson, setOnlyPerson] = useState(personId);
  const [team, setTeam] = useState([]);
  const [menu, setMenu] = useState(null); // { anchor, task, kind: "when" | "who" }
  // the kind of task the list shows (a chip on top), and the enrollment being confirmed
  const [kind, setKind] = useState(null);
  const [enrolling, setEnrolling] = useState(null);
  const pick = useRef(null);
  // how the tasks are seen (list, board, calendar), remembered on this device
  const [view, setViewState] = useState(() => { try { return localStorage.getItem("tasks:view") || "list"; } catch (e) { return "list"; } });
  const setView = (v) => { setViewState(v); setSelecting(false); setPicked({}); try { localStorage.setItem("tasks:view", v); } catch (e) { /* private window */ } };
  // several tasks at once: the checkbox of each row selects instead of concluding while "Selecionar" is on
  const [selecting, setSelecting] = useState(false);
  const [picked, setPicked] = useState({});
  const [reloadKey, setReloadKey] = useState(0);
  const [routine, setRoutine] = useState([]);
  const [showFilters, setShowFilters] = useState(false);
  useEffect(() => { if (manager) fetchAllUsers().then((list) => setTeam(list || [])).catch(() => undefined); }, [manager]);

  const params = useCallback(() => ({ scope: all ? "all" : "mine", userId: onlyPerson === null ? undefined : onlyPerson }), [all, onlyPerson]);
  const loadCounts = useCallback(() => {
    api.get("/lead-tasks/counts", { params: params() }).then(({ data }) => setCounts(data)).catch(() => undefined);
  }, [params]);
  const loadRoutine = useCallback(() => {
    api.get("/lead-tasks", { params: { status: "routine" } }).then(({ data }) => setRoutine(data || [])).catch(() => setRoutine([]));
  }, []);
  const load = useCallback(() => {
    setFailed(false);
    loadRoutine();
    if (view === "calendar") { setReloadKey((k) => k + 1); loadCounts(); return; }
    api.get("/lead-tasks", { params: { status: view === "board" ? "open" : TABS[tab][0], ...params() } })
      .then(({ data }) => { setRows(data); setTicked({}); })
      .catch(() => setFailed(true));
    loadCounts();
  }, [tab, params, loadCounts, view, loadRoutine]);
  useEffect(() => { setRows(null); load(); }, [load]);
  // a task of mine changed elsewhere (given to me, closed by the system, moved by the sweep): the list follows
  useEffect(() => {
    const socket = openSocket();
    let timer;
    const again = () => { clearTimeout(timer); timer = setTimeout(load, 600); };
    socket.on("taskChanged", again);
    socket.on("taskAssigned", again);
    const onChange = (e) => { if (e && e.detail && e.detail.remote) again(); };
    window.addEventListener("tasks:changed", onChange);
    return () => { clearTimeout(timer); socket.disconnect(); window.removeEventListener("tasks:changed", onChange); };
  }, [load]);

  // the routine of today is in its own block on top, not in the list
  const list = (rows || []).filter((t) => !isTodayRoutine(t));
  const byPerson = onlyPerson === null ? list : onlyPerson === 0 ? list.filter((t) => !t.user) : list.filter((t) => t.user && t.user.id === onlyPerson);
  const kinds = byPerson.reduce((acc, t) => ({ ...acc, [kindOf(t)]: (acc[kindOf(t)] || 0) + 1 }), {});
  const shown = kind && kinds[kind] ? byPerson.filter((t) => kindOf(t) === kind) : byPerson;
  const personName = onlyPerson ? ((list.find((t) => t.user && t.user.id === onlyPerson) || {}).user || {}).name : "";
  const changed = () => { load(); try { window.dispatchEvent(new Event("tasks:changed")); } catch (e) { /* old browser */ } };

  const assign = async (t, userId) => {
    setMenu(null);
    try { await api.put(`/leads/${t.leadId}/tasks/${t.id}`, { userId: userId ? Number(userId) : null }); toast.success("Tarefa passada.", { autoClose: 2500 }); changed(); } catch (err) { toastError(err); }
  };
  const reschedule = async (t, when) => {
    setMenu(null);
    if (!when || Number.isNaN(new Date(when).getTime())) return;
    try { await api.put(`/leads/${t.leadId}/tasks/${t.id}`, { dueAt: new Date(when).toISOString() }); toast.success(`Remarcada para ${format(new Date(when), "dd/MM HH:mm")}.`, { autoClose: 2500 }); changed(); } catch (err) { toastError(err); }
  };

  const isDone = (t) => (ticked[t.id] !== undefined ? ticked[t.id] : !!t.doneAt);
  const toggle = async (t) => {
    const now = !isDone(t);
    setTicked((cur) => ({ ...cur, [t.id]: now }));
    try {
      // says which one it is: a task the system closed a moment ago is not reopened by this click
      await api.put(t.leadId ? `/leads/${t.leadId}/tasks/${t.id}/done` : `/lead-tasks/${t.id}/routine-done`, { done: now });
      toast.success(now ? "Tarefa concluída. Ela fica registrada em Concluídas." : "Tarefa reaberta.", { autoClose: 3500, toastId: `task-${t.id}-${now}` });
      loadCounts();
      try { window.dispatchEvent(new Event("tasks:changed")); } catch (e) { /* old browser */ }
    } catch (err) {
      setTicked((cur) => ({ ...cur, [t.id]: !now }));
      toastError(err);
    }
  };
  const openChat = (t) => history.push(t.ticketId ? `/tickets/${t.ticketId}` : `/crm?lead=${t.leadId}`);
  // the conversation did not show an enrollment: the lead goes back to the funnel and the task closes
  const notEnrollment = async (t) => {
    const ok = await confirmDialog({ title: "Não é matrícula?", message: `${t.lead ? t.lead.name : "O lead"} volta para o funil e a tarefa fecha.`, confirmText: "Não é matrícula" });
    if (!ok) return;
    try { await api.post(`/leads/${t.leadId}/not-enrollment`); toast.success("Lead de volta ao funil.", { autoClose: 2500 }); changed(); } catch (err) { toastError(err); }
  };

  const chosen = Object.keys(picked).filter((id) => picked[id]).map(Number);
  const bulk = async (action, extra = {}) => {
    setMenu(null);
    try {
      const { data } = await api.post("/lead-tasks/bulk", { ids: chosen, action, ...extra });
      const what = action === "done" ? "concluídas" : action === "postpone" ? "adiadas" : "passadas";
      toast.success(`${data.changed} ${data.changed === 1 ? "tarefa" : "tarefas"} ${what}${data.skipped ? `; ${data.skipped} sem mudança (já concluídas ou de outra pessoa)` : ""}.`, { autoClose: 3500 });
      setPicked({});
      setSelecting(false);
      changed();
    } catch (err) { toastError(err); }
  };
  const routineDone = async (t) => {
    const now = !t.doneAt;
    setRoutine((cur) => cur.map((x) => (x.id === t.id ? { ...x, doneAt: now ? new Date().toISOString() : null } : x)));
    try {
      await api.put(`/lead-tasks/${t.id}/routine-done`, { done: now });
      loadCounts();
    } catch (err) {
      setRoutine((cur) => cur.map((x) => (x.id === t.id ? { ...x, doneAt: t.doneAt } : x)));
      toastError(err);
    }
  };
  const activeFilters = (kind ? 1 : 0) + (all ? 1 : 0);
  // one task of the list (with what was written in it, so nothing is forgotten)
  const renderRow = (t) => {
    const done = isDone(t);
    const late = !done && isOverdue(t.dueAt);
    const [TypeIcon, typeColor] = lookOf(kindOf(t));
    return (
      <div key={t.id} className={classes.row} style={{ borderLeftColor: URGENCY[urgencyOf(t, done)] }}>
        {selecting && !done
          ? <Checkbox color="secondary" checked={!!picked[t.id]} onChange={() => setPicked((cur) => ({ ...cur, [t.id]: !cur[t.id] }))} inputProps={{ "aria-label": "Selecionar a tarefa" }} />
          : <Checkbox color="primary" checked={done} onChange={() => toggle(t)} inputProps={{ "aria-label": done ? "Reabrir a tarefa" : "Concluir a tarefa" }} />}
        <span className={classes.typeIcon} style={{ background: `color-mix(in srgb, ${typeColor} 12%, transparent)`, color: typeColor }} title={TYPES[kindOf(t)] || t.type} aria-hidden="true"><TypeIcon size={16} /></span>
        <div style={{ minWidth: 0 }}>
          <div style={{ fontWeight: 600, textDecoration: done ? "line-through" : "none", opacity: done ? 0.6 : 1, display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
            {t.priority === "high" && !done && <span className={classes.chip} style={{ background: "rgba(220,38,38,.12)", color: "var(--c-lost)" }}><AlertTriangle size={12} /> Urgente</span>}
            <span style={{ overflowWrap: "anywhere" }}>{t.title}</span>
            {late && <span className={classes.lateTag}><Clock size={12} /> atrasada há {formatDistanceToNowStrict(parseISO(t.dueAt), { locale: ptBR })}</span>}
          </div>
          {t.note ? <div className={classes.note} style={{ opacity: done ? 0.6 : 1 }}>{t.note}</div> : null}
          <div style={{ fontSize: 12.5, color: "var(--text-2)", display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap", marginTop: 2 }}>
            <span style={{ fontWeight: 600, color: "var(--text-1, inherit)" }}>{t.lead ? t.lead.name : t.kind === "routine" ? "Rotina" : ""}</span>
            {t.lead && t.lead.stage ? <StagePill stage={t.lead.stage} size="sm" /> : null}
            {t.lead && t.lead.phone ? <span>{phoneOf(t.lead.phone)}</span> : null}
            <span>{TYPES[kindOf(t)] || t.type}</span>
            {all && <span>{t.user ? t.user.name : "Sem responsável"}</span>}
            {done && t.closedReason && CLOSED[t.closedReason] ? <span>{CLOSED[t.closedReason]}</span> : null}
          </div>
        </div>
        <span className={classes.due} style={{ color: late ? "var(--c-lost)" : undefined, fontWeight: late ? 700 : 400 }}>
          {done && t.doneAt ? `Concluída ${format(parseISO(t.doneAt), "dd/MM HH:mm")}${t.doneBy ? ` por ${t.doneBy.name.split(" ")[0]}` : ""}` : `${late ? "Venceu " : ""}${format(parseISO(t.dueAt), "dd/MM HH:mm")}`}
        </span>
        <div className={classes.actions}>
          {!done && isConfirm(t) && <button type="button" className={`${classes.action} ${classes.actionMain}`} onClick={() => setEnrolling(t)}><GraduationCap size={14} /> Confirmar matrícula</button>}
          {!done && isConfirm(t) && <button type="button" className={classes.action} onClick={() => notEnrollment(t)}><Undo2 size={14} /> Não é matrícula</button>}
          {t.leadId && <button type="button" className={classes.action} onClick={() => openChat(t)}><MessageCircle size={14} /> {t.ticketId ? "Abrir conversa" : "Abrir lead"}</button>}
          {!done && t.leadId && <button type="button" className={classes.action} onClick={(e) => setMenu({ anchor: e.currentTarget, task: t, kind: "when" })}><Clock size={14} /> Remarcar</button>}
          {!done && manager && t.leadId && <button type="button" className={classes.action} onClick={(e) => setMenu({ anchor: e.currentTarget, task: t, kind: "who" })}><UserCheck size={14} /> Passar para</button>}
          {t.ticketId && <button type="button" className={classes.action} aria-label="Abrir a ficha do lead" onClick={() => history.push(`/crm?lead=${t.leadId}`)}><ExternalLink size={14} /></button>}
        </div>
      </div>
    );
  };
  // the open tasks in fixed groups (late, today, the next days, no date), priority then hour inside; the done ones by the day they closed
  const sections = TABS[tab][0] === "done"
    ? shown.reduce((acc, t) => {
      const day = dayOf(t, true);
      const last = acc[acc.length - 1];
      if (last && last.label === day) last.items.push(t); else acc.push({ key: day, label: day, items: [t] });
      return acc;
    }, [])
    : groupOpenTasks(shown).map((g) => ({ ...g, count: g.items.length }));
  const countOf = (key) => (counts && key !== "done" ? counts[key] : null);
  return (
    <MainContainer>
      <MainHeader>
        <button type="button" onClick={() => (history.length > 1 ? history.goBack() : history.push(manager ? "/estatisticas" : "/tickets"))} aria-label="Voltar" style={{ display: "inline-flex", alignItems: "center", gap: 6, border: 0, background: "transparent", color: "inherit", cursor: "pointer", fontFamily: "inherit", fontSize: 14, padding: "6px 8px 6px 0" }}><ArrowLeft size={18} />Voltar</button>
        <Title>Tarefas de acompanhamento</Title>
        <MainHeaderButtonsWrapper>
          <span className={classes.views} role="group" aria-label="Como ver as tarefas">
            {[["list", "Lista", ListIcon], ["board", "Quadro", KanbanSquare], ["calendar", "Calendário", CalendarDays]].map(([k, l, Icon]) => (
              <button key={k} type="button" aria-pressed={view === k} className={`${classes.viewBtn} ${view === k ? classes.viewOn : ""}`} onClick={() => setView(k)}><Icon size={15} aria-hidden="true" />{l}</button>
            ))}
          </span>
        </MainHeaderButtonsWrapper>
      </MainHeader>
      {view === "list" && <Paper variant="outlined" style={{ marginBottom: 8 }}>
        <div className={classes.tabs} role="tablist" aria-label="Situação das tarefas">
          {TABS.map(([k, l], i) => {
            const n = countOf(k);
            return (
              <button key={k} type="button" role="tab" aria-selected={tab === i} className={`${classes.tab} ${tab === i ? classes.tabOn : ""}`} onClick={() => setTab(i)}>
                {l}{n !== null && n !== undefined && <span className={`${classes.count} ${k === "overdue" && n > 0 ? classes.countLate : ""}`}>{n}</span>}
              </button>
            );
          })}
          <button type="button" className={`${classes.tab} ${showFilters ? classes.tabOn : ""}`} style={{ marginLeft: "auto" }} aria-expanded={showFilters} onClick={() => setShowFilters((v) => !v)}>
            <Filter size={15} aria-hidden="true" /> Filtros{activeFilters > 0 && <span className={classes.count}>{activeFilters}</span>}
          </button>
          {TABS[tab][0] !== "done" && (
            <button type="button" className={`${classes.tab} ${selecting ? classes.tabOn : ""}`} aria-pressed={selecting} onClick={() => { setSelecting((v) => !v); setPicked({}); }}>
              <CheckSquare size={15} aria-hidden="true" /> {selecting ? "Cancelar seleção" : "Selecionar"}
            </button>
          )}
        </div>
        {showFilters && (
          <div className={classes.filters} role="group" aria-label="Filtros das tarefas">
            {manager && <FormControlLabel control={<Switch color="primary" checked={all} onChange={(e) => setAll(e.target.checked)} />} label="Mostrar de todos" />}
            {Object.entries(kinds).map(([type, n]) => {
              const [Icon, color] = lookOf(type);
              const on = kind === type;
              return (
                <button key={type} type="button" className={`${classes.summaryChip} ${on ? classes.summaryOn : ""}`} aria-pressed={on} onClick={() => setKind(on ? null : type)} title={on ? "Mostrar todos os tipos" : `Mostrar só ${TYPES[type] || type}`}>
                  <Icon size={14} style={{ color }} aria-hidden="true" /><b>{n}</b> {TYPES[type] || type}
                </button>
              );
            })}
            {kind && kinds[kind] ? <button type="button" className={classes.summaryChip} onClick={() => setKind(null)}>Mostrar todos os tipos</button> : null}
            {!Object.keys(kinds).length && !manager && <span className={classes.note}>Nenhum filtro para esta lista.</span>}
          </div>
        )}
      </Paper>}
      {view === "list" && routine.length > 0 && (
        <Paper variant="outlined" className={classes.routine} role="region" aria-label="Rotina de hoje">
          <div className={classes.dayHead} style={{ padding: "0 0 4px" }} role="heading" aria-level={3}>
            <ListTodo size={14} aria-hidden="true" />Rotina de hoje<span className={classes.groupCount}>{routine.filter((t) => t.doneAt).length}/{routine.length}</span>
          </div>
          {routine.map((t) => (
            <div key={t.id} className={classes.routineRow}>
              <Checkbox color="primary" size="small" checked={!!t.doneAt} onChange={() => routineDone(t)} inputProps={{ "aria-label": t.doneAt ? `Reabrir: ${t.title}` : `Concluir: ${t.title}` }} />
              <span style={{ flex: 1, minWidth: 0, textDecoration: t.doneAt ? "line-through" : "none", opacity: t.doneAt ? 0.6 : 1, overflowWrap: "anywhere" }}>
                {t.priority === "high" && !t.doneAt && <b style={{ color: "var(--c-lost)" }}>Urgente: </b>}{t.title}
                {t.note ? <span className={classes.note} style={{ display: "block", marginTop: 0 }}>{t.note}</span> : null}
              </span>
              <span style={{ fontSize: 12.5, whiteSpace: "nowrap", color: !t.doneAt && isOverdue(t.dueAt) ? "var(--c-lost)" : "var(--text-2)" }}>{format(parseISO(t.dueAt), "HH:mm")}</span>
            </div>
          ))}
        </Paper>
      )}
      {onlyPerson !== null && (
        <Paper variant="outlined" style={{ marginBottom: 8, padding: "8px 14px", display: "flex", gap: 12, alignItems: "center", flexWrap: "wrap" }}>
          <span style={{ fontSize: 14 }}>{onlyPerson === 0 ? <>Mostrando as tarefas <b>sem responsável</b>. Escolha quem assume cada uma em "Passar para".</> : <>Mostrando só as tarefas de <b>{personName || "esta pessoa"}</b>.</>}</span>
          <span style={{ flex: 1 }} />
          <button type="button" className={classes.action} onClick={() => setOnlyPerson(null)}>Mostrar de todos</button>
        </Paper>
      )}
      {view === "board" && (
        <TaskBoard rows={rows === null ? null : byPerson} failed={failed} onRetry={load} onToggle={toggle} onOpen={openChat} onMove={(t, when) => reschedule(t, when)} showOwner={all} />
      )}
      {view === "calendar" && (
        <Paper variant="outlined" className={classes.list} style={{ padding: 8, display: "flex", flexDirection: "column" }}>
          <TaskCalendar params={params()} reloadKey={reloadKey} onToggle={toggle} onOpen={openChat} showOwner={all} />
        </Paper>
      )}
      {view === "list" && <Paper variant="outlined" className={classes.list}>
        {failed ? <ErrorState title="Não foi possível carregar as tarefas" text="Confira a conexão e tente de novo." onRetry={load} compact /> : rows === null ? (
          <div className={classes.skeletons} aria-busy="true" aria-label="Carregando as tarefas">
            {[0, 1, 2, 3].map((i) => <Skeleton key={i} height={64} style={{ borderRadius: 12 }} />)}
          </div>
        ) : shown.length === 0 ? (
          <EmptyState icon={<ListTodo size={20} />} title={EMPTY[TABS[tab][0]]}
            action={TABS[tab][0] !== "open" && TABS[tab][0] !== "done"
              ? <button type="button" className={classes.action} onClick={() => setTab(3)}>Ver todas as abertas</button>
              : <button type="button" className={classes.action} onClick={() => history.push("/crm")}>Abrir o CRM</button>} />
        ) : <>
          {sections.map((sec) => (
            <React.Fragment key={sec.key}>
              <div className={classes.dayHead} role="heading" aria-level={3}>{sec.label}{sec.count !== undefined && <span className={classes.groupCount}>{sec.count}</span>}</div>
              {sec.items.map(renderRow)}
            </React.Fragment>
          ))}
        {selecting && (
          <div className={classes.bulk} role="region" aria-label="Tarefas selecionadas">
            <b style={{ marginRight: 6 }}>{chosen.length} {chosen.length === 1 ? "selecionada" : "selecionadas"}</b>
            <button type="button" className={classes.action} onClick={() => setPicked(Object.fromEntries(shown.filter((t) => !isDone(t)).slice(0, 100).map((t) => [t.id, true])))}>Selecionar todas</button>
            <span style={{ flex: 1 }} />
            <button type="button" className={`${classes.action} ${classes.actionMain}`} disabled={!chosen.length} onClick={() => bulk("done")}><Check size={14} /> Concluir</button>
            <button type="button" className={classes.action} disabled={!chosen.length} onClick={() => bulk("postpone", { days: 1 })}><Clock size={14} /> Adiar 1 dia</button>
            <button type="button" className={classes.action} disabled={!chosen.length} onClick={() => bulk("postpone", { days: 7 })}>Adiar 1 semana</button>
            {manager && <button type="button" className={classes.action} disabled={!chosen.length} onClick={(e) => setMenu({ anchor: e.currentTarget, kind: "bulkWho" })}><UserCheck size={14} /> Passar para</button>}
            <button type="button" className={classes.action} aria-label="Cancelar a seleção" onClick={() => { setSelecting(false); setPicked({}); }}><XIcon size={14} /></button>
          </div>
        )}
        </>}
      </Paper>}
      {enrolling && (
        <EnrollDialog open={!!enrolling} lead={{ ...(enrolling.lead || {}), id: enrolling.leadId }} onClose={() => setEnrolling(null)} onDone={() => { setEnrolling(null); changed(); }} />
      )}
      <Menu anchorEl={menu ? menu.anchor : null} open={!!menu} onClose={() => setMenu(null)}>
        {menu && menu.kind === "when" && [
          <MenuItem key="1h" onClick={() => reschedule(menu.task, new Date(Date.now() + 3600000))}>Daqui a 1 hora</MenuItem>,
          <MenuItem key="tm" onClick={() => reschedule(menu.task, tomorrowAt9())}>Amanhã às 9h</MenuItem>,
          <MenuItem key="pick" disableRipple onKeyDown={(e) => e.stopPropagation()} style={{ display: "grid", gap: 6 }}>
            <span style={{ fontSize: 12.5 }}>Escolher dia e hora</span>
            <span style={{ display: "flex", gap: 6 }}>
              <input ref={pick} type="datetime-local" defaultValue={localInput(Date.now() + 86400000)} aria-label="Dia e hora"
                style={{ font: "inherit", height: 30, boxSizing: "border-box", padding: "0 6px", borderRadius: 6, border: "1px solid rgba(148,163,184,.5)" }} />
              <button type="button" className={classes.action} onClick={() => pick.current && reschedule(menu.task, pick.current.value)}>Salvar</button>
            </span>
          </MenuItem>,
        ]}
        {menu && menu.kind === "bulkWho" && [
          ...team.map((u) => <MenuItem key={u.id} onClick={() => bulk("assign", { userId: u.id })}>{u.name}</MenuItem>),
          <MenuItem key="none" onClick={() => bulk("assign", { userId: null })}>Deixar sem responsável</MenuItem>,
        ]}
        {menu && menu.kind === "who" && [
          ...team.filter((u) => !menu.task.user || u.id !== menu.task.user.id).map((u) => <MenuItem key={u.id} onClick={() => assign(menu.task, u.id)}>{u.name}</MenuItem>),
          menu.task.user ? <MenuItem key="none" onClick={() => assign(menu.task, null)}>Deixar sem responsável</MenuItem> : null,
        ]}
      </Menu>
    </MainContainer>
  );
};

export default Tasks;
