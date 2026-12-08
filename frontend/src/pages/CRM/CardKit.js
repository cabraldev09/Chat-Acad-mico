import React, { useEffect, useState } from "react";
import { useHistory } from "react-router-dom";
import { toast } from "react-toastify";
import {
  Button, Checkbox, Dialog, DialogActions, DialogContent, DialogTitle, FormControlLabel, MenuItem, Switch, TextField, Typography, makeStyles,
} from "@material-ui/core";
import { AlarmClock, CalendarClock, CalendarX, Play, X } from "lucide-react";
import { format } from "date-fns";

import api from "../../services/api";
import toastError from "../../errors/toastError";
import { confirmDialog } from "../../components/ConfirmDialog";
import { colorOf, initialsOf } from "../../utils/avatar";
import CHANNEL_ICONS from "../../icons/brands";

// The card of the funnel (K8): what each funnel shows on its cards, the next step of a lead, the lead that is cooling down by the days of
// its column, the saved queues ("Filas") and the "Próximo da fila" (the WhatsApp take on calling a list one after the other).

// ------------------------------------------------------------------ the card of a funnel
// the name, the score, the next step, the last contact, the owner and the warnings are always on the card; a funnel picks up to 4 of these
export const CARD_FIELDS = [
  { key: "course", label: "Curso" },
  { key: "tags", label: "Etiquetas" },
  { key: "source", label: "Origem" },
  { key: "temperature", label: "Temperatura do agente de IA" },
  { key: "proposal", label: "Proposta (enviada, vista)" },
  { key: "form", label: "Ficha de matrícula" },
  { key: "city", label: "Cidade" },
  { key: "chance", label: "Chance de matrícula" },
];

// Onda 4: the chance of enrollment of a lead (0 to 100, from the daily model) and the sentences that weighed most, in favour and against
export const winWhy = (lead) => {
  try {
    const r = JSON.parse((lead && lead.winReasons) || "null");
    return { up: Array.isArray(r && r.up) ? r.up : [], down: Array.isArray(r && r.down) ? r.down : [] };
  } catch (e) {
    return { up: [], down: [] };
  }
};
export const winText = (lead) => {
  const w = winWhy(lead);
  return [w.up.length ? `A favor: ${w.up.join(", ")}` : null, w.down.length ? `Contra: ${w.down.join(", ")}` : null].filter(Boolean).join(". ");
};
export const winColor = (chance) => (chance >= 60 ? "var(--c-won)" : chance >= 30 ? "var(--c-warn)" : "var(--c-muted)");
export const MAX_CARD_FIELDS = 4;
export const DEFAULT_CARD = { fields: ["course", "tags", "source", "temperature"], photo: false, channel: false, lastMessage: false };
export const cardOf = (raw) => (raw && Array.isArray(raw.fields) ? { ...DEFAULT_CARD, ...raw } : DEFAULT_CARD);

// ------------------------------------------------------------------ the next step and the lead that is cooling down
const sameDay = (a, b) => a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();

// the next open task (or the follow-up of the lead when there is no task): late, today, later, or nothing planned
export const nextStepOf = (lead, now = new Date()) => {
  const at = lead.nextTaskAt || lead.nextFollowUpAt;
  if (!at) return { state: "none" };
  const when = new Date(at);
  if (when < now) return { state: "late", at: when };
  if (sameDay(when, now)) return { state: "today", at: when };
  return { state: "later", at: when };
};

export const NEXT_STEP_TONE = {
  late: { fg: "#dc2626", bg: "rgba(220,38,38,.12)" },
  today: { fg: "#15803d", bg: "rgba(22,163,74,.14)" },
  later: { fg: "#64748b", bg: "rgba(100,116,139,.14)" },
  none: { fg: "#b45309", bg: "rgba(217,119,6,.14)" },
};

export const nextStepText = (step) => {
  if (step.state === "none") return "Sem próximo passo";
  const hour = format(step.at, "HH:mm");
  if (step.state === "late") return `Atrasada: ${format(step.at, "dd/MM")} ${hour}`;
  if (step.state === "today") return `Hoje às ${hour}`;
  return format(step.at, "dd/MM HH:mm");
};

// the days without contact of a lead of an open column, when they reach the days of the column (null = not cooling down). A next step
// planned for the future means nobody forgot the lead: it does not cool down (the same rule as the server, CrmServices/Stale)
export const staleDaysOf = (lead, stage, now = Date.now()) => {
  if (!stage || stage.type !== "open" || lead.wonAt) return null;
  const limit = stage.staleDays === null || stage.staleDays === undefined || stage.staleDays === "" ? 3 : Number(stage.staleDays);
  if (!limit) return null;
  if (lead.nextTaskAt && new Date(lead.nextTaskAt).getTime() >= now) return null;
  const days = Math.floor((now - new Date(lead.lastContactAt || lead.createdAt).getTime()) / 86400000);
  return days >= limit ? { days, limit, late: days >= limit * 2 } : null;
};

// ------------------------------------------------------------------ small pieces of the card
const useStyles = makeStyles((theme) => ({
  photo: { width: 28, height: 28, borderRadius: "50%", flex: "none", objectFit: "cover", display: "inline-flex", alignItems: "center", justifyContent: "center", fontSize: 11, fontWeight: 700, color: "#fff" },
  channel: { position: "absolute", right: -3, bottom: -3, width: 14, height: 14, borderRadius: "50%", background: theme.palette.cards.background, display: "inline-flex", alignItems: "center", justifyContent: "center" },
  message: { fontSize: 12, color: theme.palette.text.secondary, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", minWidth: 0 },
  step: {
    display: "inline-flex", alignItems: "center", gap: 4, borderRadius: 999, padding: "1px 8px", fontSize: 11.5, fontWeight: 600, border: 0, font: "inherit", cursor: "pointer", whiteSpace: "nowrap", minHeight: 22,
    "&:focus-visible": { outline: `2px solid ${theme.palette.accent.main}`, outlineOffset: 1 },
  },
  quick: { display: "flex", gap: 8, flexWrap: "wrap", "& > *": { flex: "1 1 120px" } },
  grid: { display: "grid", gap: theme.spacing(1) },
  taskLine: {
    fontSize: 12, color: theme.palette.text.secondary, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", minWidth: 0,
    borderLeft: "3px solid", paddingLeft: 6, lineHeight: 1.4,
  },
  preview: { border: theme.border.divider, borderRadius: 12, padding: theme.spacing(1.25), display: "grid", gap: 6, background: theme.palette.cards.background },
}));

export const LeadPhoto = ({ lead, card }) => {
  const classes = useStyles();
  if (!card.photo && !card.channel) return null;
  const contact = lead.contact || {};
  const Channel = card.channel ? CHANNEL_ICONS[contact.channel || "whatsapp"] : null;
  return (
    <span style={{ position: "relative", flex: "none", display: "inline-flex" }}>
      {card.photo && contact.profilePicUrl ? (
        <img src={contact.profilePicUrl} alt="" className={classes.photo} loading="lazy" />
      ) : (
        <span className={classes.photo} style={{ background: colorOf(lead.name) }} aria-hidden="true">{initialsOf(lead.name)}</span>
      )}
      {Channel && <span className={classes.channel} title={`Canal: ${contact.channel || "whatsapp"}`}><Channel size={10} /></span>}
    </span>
  );
};

export const LastMessage = ({ lead }) => {
  const classes = useStyles();
  if (!lead.lastMessage) return null;
  return <div className={classes.message} title={lead.lastMessage}>{lead.lastMessage}</div>;
};

// the next step on the card: a tap on "Sem próximo passo" schedules one
export const NextStepChip = ({ lead, onSchedule }) => {
  const classes = useStyles();
  const step = nextStepOf(lead);
  const tone = NEXT_STEP_TONE[step.state];
  const Icon = step.state === "none" ? CalendarX : step.state === "late" ? AlarmClock : CalendarClock;
  const text = nextStepText(step);
  return (
    <button type="button" className={classes.step} style={{ color: tone.fg, background: tone.bg }} title={step.state === "none" ? "Nenhuma tarefa marcada: toque para agendar o próximo contato" : `Próximo passo: ${text}`}
      aria-label={step.state === "none" ? `Agendar o próximo passo de ${lead.name}` : `Próximo passo de ${lead.name}: ${text}`}
      onClick={(e) => { e.stopPropagation(); if (step.state === "none") onSchedule(lead); }} onDragStart={(e) => e.preventDefault()} draggable={false}>
      <Icon size={12} />{step.state === "none" ? "Agendar" : text}
    </button>
  );
};

// the next open task itself, under the next step: its title and what the person wrote so as not to forget (the server sends it only to who
// may see the lead in full: the card of the queue has no nextTask). An urgent task gets a red stripe.
export const PRIORITY_TONE = { high: "#dc2626", normal: "#64748b", low: "#94a3b8" };
export const nextTaskText = (task) => (task ? [task.title, task.note].filter(Boolean).join(" · ") : "");
export const NextTaskLine = ({ lead }) => {
  const classes = useStyles();
  const task = lead.nextTask;
  if (!task || !task.title) return null;
  const text = nextTaskText(task);
  const color = PRIORITY_TONE[task.priority] || PRIORITY_TONE.normal;
  return (
    <div className={classes.taskLine} style={{ borderLeftColor: color, color: task.priority === "high" ? color : undefined }} title={text} aria-label={`Próxima tarefa: ${text}`}>
      {task.priority === "high" && <b>Urgente: </b>}{text}
    </div>
  );
};

// ------------------------------------------------------------------ "Agendar": a task in two taps
const TASK_TYPES = { whatsapp: "WhatsApp", ligar: "Ligar", email: "E-mail", visita: "Visita", proposta: "Proposta", documentos: "Documentos", matricula: "Matrícula", outro: "Outro" };
const at = (days, hour) => { const d = new Date(); d.setDate(d.getDate() + days); d.setHours(hour, 0, 0, 0); return d; };
const QUICK = [
  { label: "Hoje às 16h", when: () => at(0, 16) },
  { label: "Amanhã às 9h", when: () => at(1, 9) },
  { label: "Em 3 dias", when: () => at(3, 9) },
];
const localInput = (d) => format(d, "yyyy-MM-dd'T'HH:mm");

export const PRIORITIES = { high: "Alta", normal: "Normal", low: "Baixa" };

export const QuickTaskDialog = ({ lead, onClose, onDone }) => {
  const classes = useStyles();
  const [task, setTask] = useState({ title: "Retomar o contato", type: "whatsapp", dueAt: "", note: "", priority: "normal" });
  const [saving, setSaving] = useState(false);
  useEffect(() => { if (lead) setTask({ title: "Retomar o contato", type: "whatsapp", dueAt: localInput(at(1, 9)), note: "", priority: "normal" }); }, [lead]);
  const save = async () => {
    if (!task.title.trim() || !task.dueAt) return;
    setSaving(true);
    try {
      await api.post(`/leads/${lead.id}/tasks`, { ...task, title: task.title.trim(), note: task.note.trim(), dueAt: new Date(task.dueAt).toISOString() });
      toast.success("Próximo passo agendado.", { autoClose: 2500 });
      onDone();
      onClose();
    } catch (err) { toastError(err); } finally { setSaving(false); }
  };
  return (
    <Dialog open={!!lead} onClose={onClose} maxWidth="xs" fullWidth>
      <DialogTitle>Próximo passo{lead ? `: ${lead.name}` : ""}</DialogTitle>
      <DialogContent className={classes.grid}>
        <TextField size="small" variant="outlined" label="Tarefa" value={task.title} onChange={(e) => setTask({ ...task, title: e.target.value })} inputProps={{ maxLength: 120 }} autoFocus />
        <TextField size="small" variant="outlined" label="Anotação" placeholder="O que não pode esquecer" value={task.note} onChange={(e) => setTask({ ...task, note: e.target.value })} multiline rows={2} inputProps={{ maxLength: 1000 }} />
        <div className={classes.quick}>
          <TextField select size="small" variant="outlined" label="Tipo" value={task.type} onChange={(e) => setTask({ ...task, type: e.target.value })}>
            {Object.entries(TASK_TYPES).map(([k, v]) => <MenuItem key={k} value={k}>{v}</MenuItem>)}
          </TextField>
          <TextField select size="small" variant="outlined" label="Prioridade" value={task.priority} onChange={(e) => setTask({ ...task, priority: e.target.value })}>
            {Object.entries(PRIORITIES).map(([k, v]) => <MenuItem key={k} value={k}>{v}</MenuItem>)}
          </TextField>
        </div>
        <div className={classes.quick}>
          {QUICK.map((q) => (
            <Button key={q.label} size="small" variant={task.dueAt === localInput(q.when()) ? "contained" : "outlined"} color="primary" disableElevation
              onClick={() => setTask({ ...task, dueAt: localInput(q.when()) })} style={{ minHeight: 36, textTransform: "none" }}>{q.label}</Button>
          ))}
        </div>
        <TextField size="small" variant="outlined" type="datetime-local" label="Quando" value={task.dueAt} onChange={(e) => setTask({ ...task, dueAt: e.target.value })} InputLabelProps={{ shrink: true }} />
      </DialogContent>
      <DialogActions>
        <Button variant="outlined" color="secondary" onClick={onClose}>Cancelar</Button>
        <Button variant="contained" color="primary" disabled={saving || !task.title.trim() || !task.dueAt} onClick={save}>{saving ? "Agendando..." : "Agendar"}</Button>
      </DialogActions>
    </Dialog>
  );
};

// ------------------------------------------------------------------ the card of a funnel (CRM > Configurações > Funis)
export const CardDialog = ({ funnel, onClose, onSaved }) => {
  const classes = useStyles();
  const [card, setCard] = useState(DEFAULT_CARD);
  const [saving, setSaving] = useState(false);
  useEffect(() => { if (funnel) setCard(cardOf(funnel.card)); }, [funnel]);
  const toggle = (key) => setCard((c) => ({ ...c, fields: c.fields.includes(key) ? c.fields.filter((k) => k !== key) : [...c.fields, key] }));
  const full = card.fields.length >= MAX_CARD_FIELDS;
  const save = async () => {
    setSaving(true);
    try {
      await api.put(`/crm/pipelines/${funnel.id}`, { card });
      toast.success("Cartão do funil salvo.", { autoClose: 2500 });
      onSaved();
      onClose();
    } catch (err) { toastError(err); } finally { setSaving(false); }
  };
  const sample = { name: "Maria Souza", contact: { channel: "whatsapp" }, lastMessage: "Pode me mandar a grade do curso?" };
  return (
    <Dialog open={!!funnel} onClose={onClose} maxWidth="xs" fullWidth scroll="paper">
      <DialogTitle>Cartão do funil{funnel ? `: ${funnel.name}` : ""}</DialogTitle>
      <DialogContent className={classes.grid}>
        <Typography variant="body2" color="textSecondary">
          O nome, a pontuação, o próximo passo, o último contato, o responsável e os avisos aparecem sempre. Escolha até {MAX_CARD_FIELDS} informações a mais.
        </Typography>
        <div>
          {CARD_FIELDS.map((f) => {
            const on = card.fields.includes(f.key);
            return (
              <FormControlLabel key={f.key} style={{ display: "flex" }} label={f.label}
                control={<Checkbox color="primary" checked={on} disabled={!on && full} onChange={() => toggle(f.key)} />} />
            );
          })}
          {full && <Typography variant="caption" color="textSecondary">Limite de {MAX_CARD_FIELDS} atingido: desmarque uma para escolher outra.</Typography>}
        </div>
        <FormControlLabel label="Foto do contato" control={<Switch color="primary" checked={card.photo} onChange={(e) => { const v = e.target.checked; setCard((c) => ({ ...c, photo: v })); }} />} />
        <FormControlLabel label="Ícone do canal" control={<Switch color="primary" checked={card.channel} onChange={(e) => { const v = e.target.checked; setCard((c) => ({ ...c, channel: v })); }} />} />
        <FormControlLabel label="Última mensagem da conversa" control={<Switch color="primary" checked={card.lastMessage} onChange={(e) => { const v = e.target.checked; setCard((c) => ({ ...c, lastMessage: v })); }} />} />
        <Typography variant="caption" color="textSecondary">Prévia</Typography>
        <div className={classes.preview} aria-hidden="true">
          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <LeadPhoto lead={sample} card={card} />
            <b style={{ fontSize: 14, flex: 1 }}>{sample.name}</b>
          </div>
          {card.lastMessage && <LastMessage lead={sample} />}
          <div style={{ display: "flex", gap: 6, flexWrap: "wrap", fontSize: 12 }}>
            {card.fields.map((k) => <span key={k} style={{ borderRadius: 999, padding: "1px 8px", background: "rgba(100,116,139,.14)" }}>{(CARD_FIELDS.find((f) => f.key === k) || {}).label}</span>)}
          </div>
        </div>
      </DialogContent>
      <DialogActions>
        <Button onClick={() => setCard(DEFAULT_CARD)}>Voltar ao padrão</Button>
        <span style={{ flex: 1 }} />
        <Button variant="outlined" color="secondary" onClick={onClose}>Cancelar</Button>
        <Button variant="contained" color="primary" disabled={saving} onClick={save}>{saving ? "Salvando..." : "Salvar"}</Button>
      </DialogActions>
    </Dialog>
  );
};

// ------------------------------------------------------------------ the saved queues ("Filas")
// ready-made queues everyone has, then the ones of the team (the management shares them) and the person's own
export const PRESET_QUEUES = [
  { id: "p-next", name: "Sem próximo passo", filters: { nextStep: "none" } },
  { id: "p-stale", name: "Esfriando", filters: { stale: "1" } },
  { id: "p-viewed", name: "Proposta vista e sem resposta", filters: { proposal: "viewed_no_reply" } },
  { id: "p-form", name: "Ficha não preenchida", filters: { formPending: "1" } },
  { id: "p-hot", name: "Quentes", filters: { temperature: "hot" } },
  { id: "p-chance", name: "Chance alta", filters: { chance: "alta" } },
];
// the filters of the board a queue keeps (the same list the server accepts, CrmServices/Stale.FILTER_KEYS)
export const QUEUE_KEYS = ["search", "ownerId", "courseId", "source", "affiliate", "tagId", "ready", "followUp", "from", "to", "nextStep", "stale", "proposal", "temperature", "formPending", "chance"];
export const queueFilters = (filters) => {
  const out = {};
  QUEUE_KEYS.forEach((k) => { if (filters[k]) out[k] = String(filters[k]); });
  return out;
};
export const sameFilters = (a, b) => {
  const x = queueFilters(a); const y = queueFilters(b);
  const keys = new Set([...Object.keys(x), ...Object.keys(y)]);
  return [...keys].every((k) => x[k] === y[k]);
};

// ------------------------------------------------------------------ "Próximo da fila"
// The leads of the queue being worked are kept in this tab only (sessionStorage): "Próximo" opens the conversation of the next one.
const KEY = "crm:queueRun";
export const readRun = () => { try { return JSON.parse(sessionStorage.getItem(KEY) || "null"); } catch (e) { return null; } };
const writeRun = (run) => { try { if (run) sessionStorage.setItem(KEY, JSON.stringify(run)); else sessionStorage.removeItem(KEY); } catch (e) { /* private window */ } };

const openConversation = async (leadId) => {
  const { data } = await api.post(`/leads/${leadId}/open-ticket`, {});
  return data.ticketId;
};

// opens the first lead of the queue that has a conversation it can open; returns false when none could be opened
export const startRun = async (history, name, leads, from = 0) => {
  for (let i = from; i < leads.length; i += 1) {
    try {
      // eslint-disable-next-line no-await-in-loop
      const ticketId = await openConversation(leads[i].id);
      writeRun({ name, leads: leads.map((l) => ({ id: l.id, name: l.name })), index: i });
      history.push(`/tickets/${ticketId}`);
      return true;
    } catch (err) {
      toast.info(`${leads[i].name}: não foi possível abrir a conversa, seguindo para o próximo.`, { autoClose: 3000 });
    }
  }
  writeRun(null);
  return false;
};

const useBarStyles = makeStyles((theme) => ({
  bar: {
    flex: "none", display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", padding: theme.spacing(0.75, 1.5), fontSize: 13,
    background: theme.palette.type === "dark" ? "#0f1d33" : "#eaf2fb", borderBottom: `1px solid ${theme.palette.divider}`, color: theme.palette.text.primary,
  },
  label: { flex: 1, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
  btn: { minHeight: 32, textTransform: "none", fontWeight: 600 },
}));

// the bar on top of the conversation while a queue is being worked
export const QueueRunBar = () => {
  const classes = useBarStyles();
  const history = useHistory();
  const [run, setRun] = useState(readRun);
  const [busy, setBusy] = useState(false);
  if (!run || !run.leads || !run.leads.length) return null;
  const last = run.index >= run.leads.length - 1;
  const stop = () => { writeRun(null); setRun(null); };
  const next = async () => {
    setBusy(true);
    const ok = await startRun(history, run.name, run.leads, run.index + 1);
    setBusy(false);
    if (ok) setRun(readRun());
    else { toast.success("Fila concluída.", { autoClose: 2500 }); setRun(null); }
  };
  return (
    <div className={classes.bar} role="region" aria-label="Fila em atendimento">
      <span className={classes.label}>Fila: <b>{run.name}</b> · {run.index + 1} de {run.leads.length}</span>
      <Button size="small" variant="contained" color="primary" disableElevation className={classes.btn} startIcon={<Play size={14} />} disabled={busy} onClick={last ? stop : next}>
        {last ? "Concluir" : busy ? "Abrindo..." : "Próximo"}
      </Button>
      <Button size="small" className={classes.btn} startIcon={<X size={14} />} onClick={stop}>Sair da fila</Button>
    </div>
  );
};

// ------------------------------------------------------------------ save and manage the queues
export const SaveQueueDialog = ({ open, manager, onClose, onSave }) => {
  const [name, setName] = useState("");
  const [shared, setShared] = useState(false);
  const [saving, setSaving] = useState(false);
  useEffect(() => { if (open) { setName(""); setShared(false); } }, [open]);
  const save = async () => {
    if (!name.trim()) return;
    setSaving(true);
    try { await onSave(name.trim(), shared); onClose(); } finally { setSaving(false); }
  };
  return (
    <Dialog open={open} onClose={onClose} maxWidth="xs" fullWidth>
      <DialogTitle>Salvar como fila</DialogTitle>
      <DialogContent style={{ display: "grid", gap: 8 }}>
        <Typography variant="body2" color="textSecondary">A fila guarda os filtros de agora. Cada pessoa vê nela só os leads que pode ver.</Typography>
        <TextField size="small" variant="outlined" label="Nome da fila" placeholder="Ex.: Proposta enviada sem retorno" value={name} autoFocus
          onChange={(e) => setName(e.target.value)} inputProps={{ maxLength: 40 }} onKeyDown={(e) => { if (e.key === "Enter") save(); }} />
        {manager && <FormControlLabel label="Compartilhar com a equipe" control={<Switch color="primary" checked={shared} onChange={(e) => { const v = e.target.checked; setShared(v); }} />} />}
      </DialogContent>
      <DialogActions>
        <Button variant="outlined" color="secondary" onClick={onClose}>Cancelar</Button>
        <Button variant="contained" color="primary" disabled={saving || !name.trim()} onClick={save}>{saving ? "Salvando..." : "Salvar"}</Button>
      </DialogActions>
    </Dialog>
  );
};

export const ManageQueuesDialog = ({ open, mine, team, manager, onClose, onMine, onTeam }) => {
  const row = (q, list, save, canPin) => (
    <div key={q.id} style={{ display: "flex", alignItems: "center", gap: 8, minHeight: 44 }}>
      <span style={{ flex: 1, minWidth: 0, overflowWrap: "anywhere", fontWeight: 600 }}>{q.name}</span>
      {canPin && (
        <Button size="small" onClick={() => save(list.map((x) => (x.id === q.id ? { ...x, pinned: !x.pinned } : x)))} style={{ textTransform: "none", minHeight: 36 }}>
          {q.pinned ? "Desafixar" : "Fixar"}
        </Button>
      )}
      <Button size="small" style={{ color: "#dc2626", textTransform: "none", minHeight: 36 }}
        onClick={async () => { if (await confirmDialog({ title: `Excluir a fila “${q.name}”?`, message: "Os leads não mudam: sai só o atalho.", confirmText: "Excluir", tone: "danger" })) save(list.filter((x) => x.id !== q.id)); }}>
        Excluir
      </Button>
    </div>
  );
  return (
    <Dialog open={open} onClose={onClose} maxWidth="xs" fullWidth scroll="paper">
      <DialogTitle>Filas salvas</DialogTitle>
      <DialogContent>
        <Typography variant="overline" color="textSecondary">Minhas filas</Typography>
        {mine.length ? mine.map((q) => row(q, mine, onMine, true)) : <Typography variant="body2" color="textSecondary">Nenhuma fila salva.</Typography>}
        {manager && (
          <>
            <Typography variant="overline" color="textSecondary" style={{ display: "block", marginTop: 12 }}>Filas da equipe</Typography>
            {team.length ? team.map((q) => row(q, team, onTeam, false)) : <Typography variant="body2" color="textSecondary">Nenhuma fila compartilhada.</Typography>}
          </>
        )}
      </DialogContent>
      <DialogActions><Button onClick={onClose}>Fechar</Button></DialogActions>
    </Dialog>
  );
};
