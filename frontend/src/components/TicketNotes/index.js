import React, { useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { makeStyles } from "@material-ui/core";
import { Pin, PinOff, Trash2, StickyNote, AtSign, X, CalendarCheck2, Check, Clock } from "lucide-react";
import { toast } from "react-toastify";
import { format, isToday, parseISO } from "date-fns";

import api from "../../services/api";
import openSocket from "../../services/socket-io";
import toastError from "../../errors/toastError";
import { AuthContext } from "../../context/Auth/AuthContext";
import { isManager } from "../../utils/access";
import { confirmDialog } from "../ConfirmDialog";

// Internal notes of the team inside a conversation (never sent to the client): a note in the timeline, the pinned ones on top,
// and the box to write one, where @ calls a teammate who can read this conversation.
const NOTE_BG = "rgba(250, 204, 21, .16)";
const NOTE_LINE = "rgba(202, 138, 4, .45)";
const useStyles = makeStyles(() => ({
  card: {
    alignSelf: "center", width: "min(560px, 92%)", boxSizing: "border-box", margin: "6px auto", padding: "8px 12px", borderRadius: 10,
    background: NOTE_BG, border: `1px dashed ${NOTE_LINE}`, color: "inherit", fontSize: 13.5, display: "grid", gap: 4,
  },
  head: { display: "flex", alignItems: "center", gap: 6, fontSize: 12, color: "var(--text-2, #64748b)", flexWrap: "wrap" },
  badge: { fontWeight: 700, color: "#a16207", display: "inline-flex", alignItems: "center", gap: 4 },
  body: { whiteSpace: "pre-wrap", overflowWrap: "anywhere" },
  mention: { fontWeight: 700, color: "var(--accent, #0b4279)" },
  icon: { border: 0, background: "transparent", color: "inherit", cursor: "pointer", width: 28, height: 28, borderRadius: 6, display: "inline-grid", placeItems: "center", "&:hover": { background: "rgba(0,0,0,.06)" } },
  pinned: { display: "grid", gap: 4, padding: "6px 10px", background: NOTE_BG, borderBottom: `1px solid ${NOTE_LINE}`, maxHeight: 112, overflowY: "auto" },
  pinnedRow: { display: "flex", alignItems: "center", gap: 6, fontSize: 13, minWidth: 0 },
  pinnedText: { flex: 1, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
  composer: { margin: "0 8px 6px", padding: 8, borderRadius: 10, background: NOTE_BG, border: `1px solid ${NOTE_LINE}`, display: "grid", gap: 6, position: "relative" },
  area: { width: "100%", boxSizing: "border-box", minHeight: 60, resize: "vertical", font: "inherit", fontSize: 14, padding: 8, borderRadius: 8, border: `1px solid ${NOTE_LINE}`, background: "var(--surface, #fff)", color: "inherit" },
  row: { display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" },
  btn: { height: 36, padding: "0 14px", borderRadius: 8, border: `1px solid ${NOTE_LINE}`, background: "transparent", color: "inherit", font: "inherit", fontSize: 13.5, fontWeight: 600, cursor: "pointer", display: "inline-flex", alignItems: "center", gap: 6 },
  btnMain: { background: "#ca8a04", borderColor: "#ca8a04", color: "#fff" },
  opener: { margin: "0 8px 4px", alignSelf: "flex-start", height: 30, padding: "0 10px", borderRadius: 99, border: `1px solid ${NOTE_LINE}`, background: NOTE_BG, color: "inherit", font: "inherit", fontSize: 12.5, fontWeight: 600, cursor: "pointer", display: "inline-flex", alignItems: "center", gap: 6 },
  list: { position: "absolute", left: 8, bottom: "100%", marginBottom: 4, zIndex: 5, background: "var(--surface, #fff)", border: "1px solid var(--line, rgba(148,163,184,.4))", borderRadius: 8, boxShadow: "0 8px 24px rgba(15,23,42,.15)", maxHeight: 220, overflowY: "auto", minWidth: 220, padding: 4, listStyle: "none", margin: 0 },
  item: { padding: "8px 10px", borderRadius: 6, cursor: "pointer", fontSize: 13.5 },
  itemOn: { background: "rgba(11,66,121,.08)" },
  // "Próxima tarefa" over the conversation: one line, also on the phone
  taskBar: { display: "flex", alignItems: "center", gap: 8, padding: "4px 8px 4px 10px", minWidth: 0, fontSize: 13, background: "var(--surface-2, rgba(11,66,121,.05))", borderBottom: "1px solid var(--line, rgba(148,163,184,.35))", borderLeft: "3px solid" },
  taskText: { flex: 1, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
  taskWhen: { flex: "none", fontSize: 12.5, whiteSpace: "nowrap" },
  taskBtn: { flex: "none", height: 30, padding: "0 10px", borderRadius: 8, border: "1px solid var(--line, rgba(148,163,184,.45))", background: "transparent", color: "inherit", font: "inherit", fontSize: 12.5, fontWeight: 600, cursor: "pointer", display: "inline-flex", alignItems: "center", gap: 4 },
  taskBtnLabel: { "@media (max-width: 420px)": { display: "none" } },
  field: { height: 36, boxSizing: "border-box", font: "inherit", fontSize: 13.5, padding: "0 8px", borderRadius: 8, border: "1px solid var(--line, rgba(148,163,184,.45))", background: "var(--surface, #fff)", color: "inherit" },
}));

export const useTicketNotes = (ticketId) => {
  const [notes, setNotes] = useState([]);
  const reload = useCallback(() => {
    if (!ticketId) return;
    api.get(`/tickets/${ticketId}/notes`).then(({ data }) => setNotes(data || [])).catch(() => undefined);
  }, [ticketId]);
  useEffect(() => { setNotes([]); reload(); }, [reload]);
  useEffect(() => {
    if (!ticketId) return undefined;
    // the same connection as the messages of this conversation (MessagesList joins its room), so notes arrive with them
    const socket = openSocket(`chat:${ticketId}`);
    socket.on("ticketNote", (data) => {
      if (!data || String(data.ticketId) !== String(ticketId)) return;
      if (data.action === "delete") setNotes((cur) => cur.filter((n) => n.id !== data.note.id));
      else setNotes((cur) => [...cur.filter((n) => n.id !== data.note.id), data.note].sort((a, b) => new Date(a.createdAt) - new Date(b.createdAt)));
    });
    return () => socket.disconnect();
  }, [ticketId]);
  return { notes, setNotes, reload };
};

// the text with the names called (@Ana Souza) in bold
const withMentions = (body, classes) => body.split(/(@[A-ZÀ-Ý][\wÀ-ÿ]+(?: [A-ZÀ-Ý][\wÀ-ÿ]+)?)/).map((part, i) => (part.startsWith("@") ? <span key={i} className={classes.mention}>{part}</span> : part));

const useNoteActions = (ticketId, setNotes) => {
  const pin = async (note, pinned) => {
    try {
      const { data } = await api.put(`/tickets/${ticketId}/notes/${note.id}`, { pinned });
      setNotes((cur) => cur.map((n) => (n.id === data.id ? data : n)));
    } catch (err) { toastError(err); }
  };
  const remove = async (note) => {
    if (!(await confirmDialog({ title: "Apagar a nota?", message: "A nota sai desta conversa para todos.", confirmText: "Apagar", tone: "danger" }))) return;
    try { await api.delete(`/tickets/${ticketId}/notes/${note.id}`); setNotes((cur) => cur.filter((n) => n.id !== note.id)); } catch (err) { toastError(err); }
  };
  return { pin, remove };
};

// who wrote the note: a person of the team, or an agent of AI in "só acompanha" (it writes with no user)
const authorOf = (note) => (note.user ? note.user.name : /^Agente de IA /.test(String(note.body || "")) ? "Agente de IA" : "Alguém da equipe");

export const NoteCard = ({ note, ticketId, setNotes }) => {
  const classes = useStyles();
  const { user } = useContext(AuthContext);
  const { pin, remove } = useNoteActions(ticketId, setNotes);
  const mine = user && Number(note.userId) === Number(user.id);
  return (
    <div className={classes.card} role="note" aria-label="Nota interna">
      <div className={classes.head}>
        <span className={classes.badge}><StickyNote size={13} aria-hidden="true" />Nota interna · só a equipe vê</span>
        <span>{authorOf(note)} · {format(parseISO(note.createdAt), "dd/MM HH:mm")}</span>
        <span style={{ flex: 1 }} />
        <button type="button" className={classes.icon} aria-label={note.pinnedAt ? "Desafixar a nota" : "Fixar a nota no topo"} title={note.pinnedAt ? "Desafixar" : "Fixar no topo"} onClick={() => pin(note, !note.pinnedAt)}>
          {note.pinnedAt ? <PinOff size={15} /> : <Pin size={15} />}
        </button>
        {(mine || isManager(user)) && <button type="button" className={classes.icon} aria-label="Apagar a nota" title="Apagar" onClick={() => remove(note)}><Trash2 size={15} /></button>}
      </div>
      <div className={classes.body}>{withMentions(note.body, classes)}</div>
    </div>
  );
};

export const PinnedNotes = ({ notes, ticketId, setNotes }) => {
  const classes = useStyles();
  const { pin } = useNoteActions(ticketId, setNotes);
  const pinned = notes.filter((n) => n.pinnedAt).sort((a, b) => new Date(b.pinnedAt) - new Date(a.pinnedAt));
  if (!pinned.length) return null;
  return (
    <div className={classes.pinned} role="region" aria-label="Notas fixadas">
      {pinned.map((n) => (
        <div key={n.id} className={classes.pinnedRow}>
          <Pin size={14} aria-hidden="true" style={{ color: "#a16207", flex: "none" }} />
          <span className={classes.pinnedText} title={n.body}><b>{authorOf(n).split(" ")[0]}:</b> {n.body}</span>
          <button type="button" className={classes.icon} aria-label="Desafixar a nota" onClick={() => pin(n, false)}><X size={14} /></button>
        </div>
      ))}
    </div>
  );
};

export const NoteComposer = ({ ticketId, setNotes, startOpen = false, onClose }) => {
  const classes = useStyles();
  const [open, setOpenState] = useState(startOpen);
  const setOpen = (v) => { setOpenState(v); if (!v && onClose) onClose(); };
  const [text, setText] = useState("");
  const [people, setPeople] = useState(null);
  const [called, setCalled] = useState([]);
  const [query, setQuery] = useState(null);
  const [index, setIndex] = useState(0);
  const [saving, setSaving] = useState(false);
  const area = useRef(null);
  useEffect(() => { setText(""); setCalled([]); setPeople(null); }, [ticketId]);
  useEffect(() => { if (startOpen && area.current) area.current.focus(); }, [startOpen]);
  const loadPeople = () => {
    if (people !== null) return;
    api.get(`/tickets/${ticketId}/notes/mentionable`).then(({ data }) => setPeople(data || [])).catch(() => setPeople([]));
  };
  const matches = useMemo(() => {
    if (query === null || !people) return [];
    const q = query.toLowerCase();
    return people.filter((p) => p.name.toLowerCase().includes(q)).slice(0, 8);
  }, [query, people]);
  const onChange = (e) => {
    const value = e.target.value;
    const caret = e.target.selectionStart;
    setText(value);
    const before = value.slice(0, caret);
    const m = before.match(/(^|\s)@([\wÀ-ÿ]*)$/);
    if (m) { loadPeople(); setQuery(m[2]); setIndex(0); } else setQuery(null);
  };
  const pick = (person) => {
    const el = area.current;
    const caret = el ? el.selectionStart : text.length;
    const before = text.slice(0, caret).replace(/@([\wÀ-ÿ]*)$/, `@${person.name.split(" ").slice(0, 2).join(" ")} `);
    setText(before + text.slice(caret));
    setCalled((cur) => (cur.some((p) => p.id === person.id) ? cur : [...cur, person]));
    setQuery(null);
    setTimeout(() => { if (area.current) { area.current.focus(); area.current.selectionStart = area.current.selectionEnd = before.length; } }, 0);
  };
  const save = async () => {
    const body = text.trim();
    if (!body) return;
    // only the people whose name is still in the text are called
    const mentions = called.filter((p) => body.includes(`@${p.name.split(" ").slice(0, 2).join(" ")}`)).map((p) => p.id);
    setSaving(true);
    try {
      const { data } = await api.post(`/tickets/${ticketId}/notes`, { body, mentions });
      setNotes((cur) => [...cur.filter((n) => n.id !== data.id), data]);
      setText(""); setCalled([]); setOpen(false);
    } catch (err) { toastError(err); } finally { setSaving(false); }
  };
  if (!open) {
    return (
      <button type="button" className={classes.opener} onClick={() => { setOpen(true); setTimeout(() => area.current && area.current.focus(), 0); }}>
        <StickyNote size={14} aria-hidden="true" />Nota interna
      </button>
    );
  }
  return (
    <div className={classes.composer}>
      {query !== null && matches.length > 0 && (
        <ul className={classes.list} role="listbox" aria-label="Chamar alguém da equipe">
          {matches.map((p, i) => (
            <li key={p.id} role="option" aria-selected={i === index} className={`${classes.item} ${i === index ? classes.itemOn : ""}`} onMouseDown={(e) => { e.preventDefault(); pick(p); }} onMouseEnter={() => setIndex(i)}>{p.name}</li>
          ))}
        </ul>
      )}
      <textarea
        ref={area}
        className={classes.area}
        value={text}
        maxLength={2000}
        aria-label="Nota interna"
        placeholder="Nota para a equipe. O cliente não vê. Use @ para chamar alguém."
        onChange={onChange}
        onKeyDown={(e) => {
          if (query !== null && matches.length) {
            if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); const down = e.key === "ArrowDown"; setIndex((i) => (down ? (i + 1) % matches.length : (i - 1 + matches.length) % matches.length)); return; }
            if (e.key === "Enter" || e.key === "Tab") { e.preventDefault(); pick(matches[index] || matches[0]); return; }
            if (e.key === "Escape") { e.preventDefault(); setQuery(null); return; }
          }
          if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) { e.preventDefault(); save(); }
        }}
      />
      <div className={classes.row}>
        <AtSign size={14} aria-hidden="true" style={{ color: "#a16207" }} />
        <span style={{ fontSize: 12.5, flex: 1, minWidth: 0 }}>{called.length ? `Chamando: ${called.map((p) => p.name.split(" ")[0]).join(", ")}` : "Ninguém chamado"}</span>
        <button type="button" className={classes.btn} onClick={() => { setOpen(false); setText(""); setCalled([]); }} disabled={saving}>Cancelar</button>
        <button type="button" className={`${classes.btn} ${classes.btnMain}`} onClick={save} disabled={saving || !text.trim()}>{saving ? "Salvando..." : "Salvar nota"}</button>
      </div>
    </div>
  );
};

// quick task from the conversation: the title and a ready-made deadline (this afternoon, tomorrow morning, in 3 days)
const at = (days, hour) => { const d = new Date(); d.setDate(d.getDate() + days); d.setHours(hour, 0, 0, 0); return d; };
const DUES = [
  { key: "hoje", label: "Hoje à tarde", date: () => { const d = at(0, 17); return d > new Date() ? d : new Date(Date.now() + 60 * 60 * 1000); } },
  { key: "amanha", label: "Amanhã cedo", date: () => at(1, 9) },
  { key: "3dias", label: "Em 3 dias", date: () => at(3, 9) },
];

const PRIORITIES = [["high", "Alta"], ["normal", "Normal"], ["low", "Baixa"]];

export const QuickTask = ({ ticketId, leadId, onClose }) => {
  const classes = useStyles();
  const [title, setTitle] = useState("");
  const [note, setNote] = useState("");
  const [priority, setPriority] = useState("normal");
  const [due, setDue] = useState("amanha");
  const [saving, setSaving] = useState(false);
  const save = async () => {
    const t = title.trim();
    if (!t) return;
    setSaving(true);
    try {
      const pick = DUES.find((d) => d.key === due) || DUES[1];
      await api.post(`/leads/${leadId}/tasks`, { title: t, note: note.trim(), priority, type: "whatsapp", dueAt: pick.date().toISOString(), ticketId });
      try { window.dispatchEvent(new Event("tasks:changed")); } catch (e) { /* old browser */ }
      toast.success("Tarefa criada.", { autoClose: 2500 });
      onClose();
    } catch (err) { toastError(err); } finally { setSaving(false); }
  };
  return (
    <div className={classes.composer} style={{ background: "var(--surface-2, rgba(11,66,121,.05))", borderColor: "var(--line, rgba(148,163,184,.45))" }}>
      <input
        className={classes.area}
        style={{ minHeight: 36, height: 36, resize: "none", borderColor: "var(--line, rgba(148,163,184,.45))" }}
        value={title}
        maxLength={160}
        autoFocus
        aria-label="Tarefa"
        placeholder="O que precisa ser feito? Ex.: mandar a proposta"
        onChange={(e) => setTitle(e.target.value)}
        onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); save(); } if (e.key === "Escape") onClose(); }}
      />
      <textarea
        className={classes.area}
        style={{ minHeight: 44, borderColor: "var(--line, rgba(148,163,184,.45))" }}
        rows={2}
        value={note}
        maxLength={1000}
        aria-label="Anotação"
        placeholder="Anotação (opcional): o que não pode esquecer"
        onChange={(e) => setNote(e.target.value)}
      />
      <div className={classes.row} role="radiogroup" aria-label="Prazo">
        {DUES.map((d) => (
          <button key={d.key} type="button" role="radio" aria-checked={due === d.key} className={classes.btn}
            style={due === d.key ? { background: "var(--accent, #0b4279)", borderColor: "var(--accent, #0b4279)", color: "#fff" } : { borderColor: "var(--line, rgba(148,163,184,.45))" }}
            onClick={() => setDue(d.key)}>{d.label}</button>
        ))}
        <select className={classes.field} aria-label="Prioridade" value={priority} onChange={(e) => setPriority(e.target.value)}>
          {PRIORITIES.map(([k, l]) => <option key={k} value={k}>Prioridade {l.toLowerCase()}</option>)}
        </select>
        <span style={{ flex: 1 }} />
        <button type="button" className={classes.btn} style={{ borderColor: "var(--line, rgba(148,163,184,.45))" }} onClick={onClose} disabled={saving}>Cancelar</button>
        <button type="button" className={classes.btn} style={{ background: "var(--accent, #0b4279)", borderColor: "var(--accent, #0b4279)", color: "#fff" }} onClick={save} disabled={saving || !title.trim()}>{saving ? "Salvando..." : "Criar tarefa"}</button>
      </div>
    </div>
  );
};

// the lead of the conversation and its open tasks that this person may touch (the quick task and "Próxima tarefa"); follows every change of a
// task made on this screen or on another one of this browser (the window event "tasks:changed")
export const useTicketLead = (ticketId) => {
  const [ctx, setCtx] = useState({ leadId: null, tasks: [] });
  const [attempt, setAttempt] = useState(0);
  useEffect(() => { setCtx({ leadId: null, tasks: [] }); }, [ticketId]);
  useEffect(() => {
    if (!ticketId) return undefined;
    let alive = true;
    api.get(`/tickets/${ticketId}/notes/context`)
      .then(({ data }) => { if (alive) setCtx({ leadId: (data && data.leadId) || null, tasks: (data && data.tasks) || [] }); })
      .catch(() => undefined);
    return () => { alive = false; };
  }, [ticketId, attempt]);
  useEffect(() => {
    const again = () => setAttempt((n) => n + 1);
    window.addEventListener("tasks:changed", again);
    return () => window.removeEventListener("tasks:changed", again);
  }, []);
  return ctx;
};

const tasksChanged = () => { try { window.dispatchEvent(new Event("tasks:changed")); } catch (e) { /* old browser */ } };
const whenText = (due) => {
  const d = parseISO(due);
  return isToday(d) ? `Hoje ${format(d, "HH:mm")}` : format(d, "dd/MM HH:mm");
};

// "Próxima tarefa": the earliest open task of this lead over the conversation, so the person does not forget it while talking
export const NextTaskBar = ({ leadId, tasks }) => {
  const classes = useStyles();
  const [busy, setBusy] = useState(false);
  const task = tasks && tasks[0];
  if (!leadId || !task) return null;
  const late = task.dueAt && new Date(task.dueAt) < new Date();
  const text = [task.title, task.note].filter(Boolean).join(" · ");
  const color = task.priority === "high" || late ? "#dc2626" : "var(--accent, #0b4279)";
  const act = async (fn, ok) => {
    setBusy(true);
    try { await fn(); toast.success(ok, { autoClose: 2500 }); tasksChanged(); } catch (err) { toastError(err); } finally { setBusy(false); }
  };
  const done = () => act(() => api.put(`/leads/${leadId}/tasks/${task.id}/done`, { done: true }), "Tarefa concluída.");
  // one day from the later of its date and now (a late task does not stay late)
  const postpone = () => act(() => {
    const base = Math.max(new Date(task.dueAt).getTime() || 0, Date.now());
    return api.put(`/leads/${leadId}/tasks/${task.id}`, { dueAt: new Date(base + 86400000).toISOString() });
  }, "Tarefa adiada para amanhã.");
  return (
    <div className={classes.taskBar} style={{ borderLeftColor: color }} role="region" aria-label="Próxima tarefa">
      <CalendarCheck2 size={15} aria-hidden="true" style={{ color, flex: "none" }} />
      <span className={classes.taskText} title={text}><b>{task.title}</b>{task.note ? ` · ${task.note}` : ""}</span>
      <span className={classes.taskWhen} style={{ color: late ? "#dc2626" : undefined, fontWeight: late ? 700 : 400 }}>{task.dueAt ? `${late ? "Atrasada " : ""}${whenText(task.dueAt)}` : "Sem data"}</span>
      <button type="button" className={classes.taskBtn} disabled={busy} onClick={done} aria-label="Concluir a tarefa"><Check size={14} aria-hidden="true" /><span className={classes.taskBtnLabel}>Concluir</span></button>
      <button type="button" className={classes.taskBtn} disabled={busy} onClick={postpone} aria-label="Adiar a tarefa para amanhã"><Clock size={14} aria-hidden="true" /><span className={classes.taskBtnLabel}>Adiar</span></button>
    </div>
  );
};

// the strip above the message box: an internal note, or a task for this lead
export const TicketTools = ({ ticketId, setNotes, leadId }) => {
  const classes = useStyles();
  const [mode, setMode] = useState(null);
  useEffect(() => { setMode(null); }, [ticketId]);
  if (mode === "note") return <NoteComposer ticketId={ticketId} setNotes={setNotes} startOpen onClose={() => setMode(null)} />;
  if (mode === "task" && leadId) return <QuickTask ticketId={ticketId} leadId={leadId} onClose={() => setMode(null)} />;
  return (
    <div style={{ display: "flex", gap: 6, flexWrap: "wrap", margin: "0 8px 4px" }}>
      <button type="button" className={classes.opener} style={{ margin: 0 }} onClick={() => setMode("note")}><StickyNote size={14} aria-hidden="true" />Nota interna</button>
      {leadId && <button type="button" className={classes.opener} style={{ margin: 0, background: "transparent", borderColor: "var(--line, rgba(148,163,184,.45))" }} onClick={() => setMode("task")}><CalendarCheck2 size={14} aria-hidden="true" />Tarefa</button>}
    </div>
  );
};
