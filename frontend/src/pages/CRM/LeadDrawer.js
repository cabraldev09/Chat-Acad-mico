import React, { useCallback, useContext, useEffect, useState } from "react";
import { useHistory } from "react-router-dom";
import { toast } from "react-toastify";
import {
  Drawer, IconButton, Tabs, Tab, Button, TextField, MenuItem, Checkbox, Typography,
  Dialog, DialogTitle, DialogContent, DialogActions, makeStyles, CircularProgress,
} from "@material-ui/core";
import {
  X, MessageSquare, Phone, Mail, StickyNote, PhoneCall, MapPin, ArrowRight, ListTodo,
  Info, Trash2, Trophy, ThumbsDown, Check, FileText, FilePlus2, Download, CopyPlus, SendHorizonal, Send, Clock,
} from "lucide-react";
import { format, parseISO } from "date-fns";
import { winColor, winWhy } from "./CardKit";
import StageSuggestionBanner from "./StageSuggestionBanner";
import { bestTimeText, nextBestSlot } from "./bestTime";

import EnrollDialog from "./EnrollDialog";
import IconAction from "../../components/IconAction";
import { AuthContext } from "../../context/Auth/AuthContext";
import { isManager, isStrictAdmin } from "../../utils/access";
import api from "../../services/api";
import toastError from "../../errors/toastError";
import openSocket from "../../services/socket-io";
import { WhatsAppBrand } from "../../icons/brands";
import LeadFields from "./LeadFields";
import { activePipelines, defaultPipeline, stagesIn } from "./pipelines";
import { customFieldsPayload } from "./CustomFields";
import ConfirmationModal from "../../components/ConfirmationModal";
import ProposalStudio from "./ProposalStudio";
import PaymentTab from "./PaymentTab";
import EnrollmentsList from "./EnrollmentsList";
import DocumentsTab from "./DocumentsTab";
import NotALead from "./NotALead";
import LinkLead from "./LinkLead";
import { ScoreRing, SourceIcon, StagePill, ago, isOverdue, burst, initials, useCrmOptions } from "./shared";
import { onColor, tint } from "../../utils/color";
import AiBrief from "../../components/AiBrief";
import StudentRecord from "./StudentRecord";
import AffiliatePicker from "./AffiliatePicker";
import { confirmDialog } from "../../components/ConfirmDialog";
import { putStage } from "./moveStage";
import RunFlowButton from "../../components/RunFlowDialog";

const useStyles = makeStyles((theme) => ({
  paper: { width: 500, maxWidth: "100vw", display: "flex", flexDirection: "column", borderLeft: theme.border.divider, animation: "slide-in-left .0s" },
  // beside the conversation: it does not block the chat, so the consultant can copy from it and paste here
  paperSide: { width: "min(500px, 38vw)", minWidth: "min(380px, 100vw)", top: 56, height: "calc(100% - 56px)", boxShadow: "-8px 0 24px -12px rgba(0,0,0,.25)" },
  head: { padding: theme.spacing(2.5, 2.5, 1.5), borderBottom: theme.border.divider },
  titleRow: { display: "flex", alignItems: "center", gap: theme.spacing(1.5) },
  avatar: { width: 44, height: 44, borderRadius: 12, background: "#0B4279", color: "#fff", display: "grid", placeItems: "center", fontWeight: 600, flex: "none" },
  name: { fontSize: 18, fontWeight: 600, letterSpacing: "-0.01em", lineHeight: 1.2 },
  meta: { display: "flex", alignItems: "center", gap: 8, color: theme.palette.text.secondary, fontSize: 13, flexWrap: "wrap", marginTop: 2 },
  stepper: { display: "flex", flexWrap: "wrap", gap: 6, marginTop: theme.spacing(1.75) },
  step: {
    border: theme.border.divider, borderRadius: 999, padding: "3px 11px", fontSize: 12.5, fontWeight: 500, cursor: "pointer",
    background: "transparent", color: theme.palette.text.secondary, fontFamily: "inherit",
    transition: "border-color .2s var(--ease-out), color .2s var(--ease-out), background-color .2s var(--ease-out)", "&:hover": { borderColor: theme.palette.accent.main, color: theme.palette.text.primary },
  },
  stepDone: { background: theme.palette.action.selected, color: theme.palette.text.primary },
  stepNow: { background: "#0B4279", color: "#fff", borderColor: "#0B4279", boxShadow: "0 4px 12px -4px rgba(11,66,121,.6)" },
  actions: { display: "flex", gap: 8, marginTop: theme.spacing(1.75), flexWrap: "wrap" },
  body: { flex: 1, overflowY: "auto", overflowX: "hidden", padding: theme.spacing(2, 2.5, 3), ...theme.scrollbarStyles },
  footer: { borderTop: theme.border.divider, padding: theme.spacing(1.5, 2.5), display: "flex", justifyContent: "flex-end", gap: 8 },
  tl: { position: "relative", marginTop: theme.spacing(2) },
  tlItem: { display: "flex", gap: 12, paddingBottom: theme.spacing(2), position: "relative", animation: "page-in .3s var(--ease-out) both",
    "&:not(:last-child)::before": { content: '""', position: "absolute", left: 13, top: 28, bottom: 0, width: 1, background: theme.palette.divider } },
  tlIcon: { width: 28, height: 28, borderRadius: "50%", display: "grid", placeItems: "center", background: theme.palette.action.selected, flex: "none", color: theme.palette.text.secondary },
  tlBody: { fontSize: 14, lineHeight: 1.45, overflowWrap: "anywhere", whiteSpace: "pre-wrap" },
  tlMeta: { fontSize: 12, color: theme.palette.text.secondary },
  tab: { padding: "4px 13px", fontSize: 13, minWidth: 0, whiteSpace: "nowrap" },
  tabCount: { marginLeft: 5, fontSize: 11, fontWeight: 600, padding: "0 6px", borderRadius: 999, background: theme.palette.action.selected },
  taskRow: { display: "flex", alignItems: "center", gap: 4, padding: theme.spacing(0.5, 0), borderBottom: theme.border.divider },
}));

const TYPE_ICON = {
  note: StickyNote, call: PhoneCall, whatsapp: WhatsAppBrand, email: Mail, visit: MapPin,
  stage: ArrowRight, task: ListTodo, system: Info,
};
const TYPE_LABEL = { note: "Nota", call: "Ligação", whatsapp: "WhatsApp", email: "E-mail", visit: "Visita" };
const TASK_LABEL = { ligar: "Ligar", whatsapp: "Enviar WhatsApp", email: "Enviar e-mail", visita: "Visita", proposta: "Enviar proposta", documentos: "Cobrar documentos", outro: "Outro" };

// notesRequired: the reasons of loss that ask for a written note (CRM > Configurações > Campos e listas); not given, it comes from the
// options of the CRM (the board and the card of the conversation open this dialog too)
const LostDialogWithOptions = (props) => {
  const { options } = useCrmOptions();
  return <LostDialogBody {...props} notesRequired={(options && options.lostReasonsRequireNote) || []} />;
};
export const LostDialog = (props) => (props.notesRequired ? <LostDialogBody {...props} /> : <LostDialogWithOptions {...props} />);
const LostDialogBody = ({ open, reasons = [], notesRequired, onClose, onConfirm }) => {
  const [reason, setReason] = useState("");
  const [note, setNote] = useState("");
  const withNote = notesRequired || [];
  const needsNote = !!reason && withNote.includes(reason);
  useEffect(() => { if (open) { setReason(""); setNote(""); } }, [open]);
  return (
    <Dialog open={open} onClose={onClose} maxWidth="xs" fullWidth>
      <DialogTitle>Por que o lead foi perdido?</DialogTitle>
      <DialogContent>
        <TextField id="lost-reason" select fullWidth variant="outlined" margin="dense" label="Motivo" value={reason} onChange={(e) => setReason(e.target.value)}>
          {reasons.map((r) => (<MenuItem key={r} value={r}>{r}</MenuItem>))}
        </TextField>
        <TextField id="lost-note" fullWidth multiline rows={3} variant="outlined" margin="dense" required={needsNote}
          label={needsNote ? "Justificativa (obrigatória)" : "Observação (opcional)"} value={note} onChange={(e) => setNote(e.target.value)}
          helperText={needsNote ? "Este motivo pede que você explique o que aconteceu." : undefined} />
      </DialogContent>
      <DialogActions>
        <Button variant="outlined" color="secondary" onClick={onClose}>Cancelar</Button>
        <Button variant="contained" color="primary" disabled={!reason || (needsNote && !note.trim())} onClick={() => onConfirm(reason, note)}>Marcar como perdido</Button>
      </DialogActions>
    </Dialog>
  );
};

const LeadDrawer = ({ leadId, onClose, ctx, onChanged, initialTab, side = false }) => {
  const classes = useStyles();
  const history = useHistory();
  const { user: me } = useContext(AuthContext);
  // the person's own WhatsApp (QR Code) connected now: the lead the bot passed on is called from it
  const [myNumber, setMyNumber] = useState(null);
  useEffect(() => {
    if (!me || !me.id) return undefined;
    let alive = true;
    api.get("/whatsapp").then(({ data }) => {
      const mine = (Array.isArray(data) ? data : []).find((w) => Number(w.ownerId) === Number(me.id) && (w.channel || "whatsapp") === "whatsapp" && w.status === "CONNECTED");
      if (alive) setMyNumber(mine || null);
    }).catch(() => undefined);
    return () => { alive = false; };
  }, [me]);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const { options, courses, stages, users, tags } = ctx;
  // sending a proposal to the affiliate: the management, or the consultant who owns the lead (the server refuses the others)
  const canSendToAffiliate = (l) => !!me && (isManager(me) || (me.role === "consultor" && l && l.ownerId === me.id));
  const [lead, setLead] = useState(null);
  const [draft, setDraft] = useState(null);
  const [tab, setTab] = useState(0);
  const [acts, setActs] = useState([]);
  const [tasks, setTasks] = useState([]);
  const [note, setNote] = useState({ type: "note", body: "" });
  const [task, setTask] = useState({ title: "", type: "ligar", dueAt: "" });
  const [enrollOpen, setEnrollOpen] = useState(false);
  const [againOpen, setAgainOpen] = useState(false);
  const [lostOpen, setLostOpen] = useState(false);
  const [proposals, setProposals] = useState([]);
  const [studio, setStudio] = useState(null); // { id } | {}
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    if (!leadId) return;
    try {
      const [l, a, t, pr] = await Promise.all([
        api.get(`/leads/${leadId}`), api.get(`/leads/${leadId}/activities`), api.get(`/leads/${leadId}/tasks`),
        api.get("/proposals", { params: { leadId } }),
      ]);
      setProposals(pr.data);
      setLead(l.data);
      setDraft((prev) => (prev && prev.id === l.data.id && prev.__dirty ? prev : { ...l.data, tagIds: (l.data.tags || []).map((x) => x.id) }));
      setActs(a.data);
      setTasks(t.data);
    } catch (err) {
      toastError(err);
    }
  }, [leadId]);

  useEffect(() => { setLead(null); setDraft(null); setTab(initialTab || 0); load(); }, [leadId, load, initialTab]);
  // Onda 4: when this lead usually answers (its own messages, else the course's, else every lead's); nothing when there is no data
  const [best, setBest] = useState(null);
  useEffect(() => {
    let alive = true;
    setBest(null);
    if (leadId) api.get(`/leads/${leadId}/best-time`).then(({ data }) => { if (alive) setBest(data); }).catch(() => { if (alive) setBest(null); });
    return () => { alive = false; };
  }, [leadId]);

  useEffect(() => {
    if (!leadId) return undefined;
    const socket = openSocket();
    socket.on("lead", (d) => { if (d.lead && d.lead.id === leadId) load(); });
    return () => socket.disconnect();
  }, [leadId, load]);

  const changed = () => { load(); onChanged && onChanged(); };
  // the proposal whose enrollment fee the payment uses: the last one sent, else the last draft (the server picks the same)
  const feeProposalId = (() => {
    const sent = proposals.filter((p) => p.status === "sent").sort((a, b) => String(b.sentAt || "").localeCompare(String(a.sentAt || "")) || b.id - a.id);
    return sent.length ? sent[0].id : proposals.length ? proposals[0].id : null;
  })();

  const save = async () => {
    setSaving(true);
    try {
      const { __dirty, ...d } = draft;
      await api.put(`/leads/${lead.id}`, {
        name: d.name, phone: d.phone, email: d.email, city: d.city, state: d.state, courseId: d.courseId,
        entryTerm: d.entryTerm, educationLevel: d.educationLevel, cpf: d.cpf || null, admissionType: d.admissionType,
        entrySemester: d.entrySemester || 1, extraSemesters: d.extraSemesters || 0, decisionTimeline: d.decisionTimeline, motivation: d.motivation,
        enemScore: d.admissionType === "ENEM" ? d.enemScore : null, source: d.source, notes: d.notes, ownerId: d.ownerId, tagIds: d.tagIds,
        ...((options.leadFields || []).length ? { customFields: customFieldsPayload(options.leadFields, d.customFields) } : {}),
      });
      toast.success("Lead atualizado");
      setDraft(null);
      changed();
    } catch (err) {
      toastError(err);
    } finally {
      setSaving(false);
    }
  };

  const move = async (stage, e, extra = {}) => { e && e.persist && e.persist();
    // confirming an enrollment hands the student to the tutor: dedicated dialog
    if (stage.type === "won" && !extra.skipEnroll) { setEnrollOpen(true); return; }
    try {
      const pos = e ? { x: e.clientX, y: e.clientY } : null;
      if (!(await putStage(lead.id, stage, extra))) return;
      if (stage.type === "won" && pos) burst(pos.x, pos.y);
      toast.success(`Movido para “${stage.name}”`);
      changed();
    } catch (err) {
      toastError(err);
    }
  };

  const openChat = async (viaMine) => {
    try {
      const { data } = await api.post(`/leads/${lead.id}/open-ticket`, viaMine && myNumber ? { whatsappId: myNumber.id } : {});
      history.push(`/tickets/${data.ticketId}`);
    } catch (err) {
      toastError(err);
    }
  };

  const addNote = async () => {
    if (!note.body.trim()) return;
    try {
      await api.post(`/leads/${lead.id}/activities`, note);
      setNote({ type: note.type, body: "" });
      changed();
    } catch (err) { toastError(err); }
  };

  const addTask = async () => {
    if (!task.title.trim() || !task.dueAt) return toast.error("Informe a tarefa e a data");
    try {
      await api.post(`/leads/${lead.id}/tasks`, { ...task, dueAt: new Date(task.dueAt).toISOString() });
      setTask({ title: "", type: task.type, dueAt: "" });
      tasksChanged();
    } catch (err) { toastError(err); }
  };

  // the counters of the menu and of the strip on top follow every change made here
  const tasksChanged = () => { changed(); try { window.dispatchEvent(new Event("tasks:changed")); } catch (e) { /* old browser */ } };
  const setTaskDone = async (t, done) => {
    try { await api.put(`/leads/${lead.id}/tasks/${t.id}/done`, { done }); tasksChanged(); } catch (err) { toastError(err); }
  };
  const tomorrow = async (t) => {
    const d = new Date(); d.setDate(d.getDate() + 1); d.setHours(9, 0, 0, 0);
    try { await api.put(`/leads/${lead.id}/tasks/${t.id}`, { dueAt: d.toISOString() }); toast.success("Remarcada para amanhã às 9h.", { autoClose: 2500 }); tasksChanged(); } catch (err) { toastError(err); }
  };
  const removeTask = async (t) => {
    if (!(await confirmDialog({ title: "Apagar a tarefa?", message: `"${t.title}" sai da lista. Fica registrado no histórico do lead.`, confirmText: "Apagar", tone: "danger" }))) return;
    try { await api.delete(`/leads/${lead.id}/tasks/${t.id}`); tasksChanged(); } catch (err) { toastError(err); }
  };

  // the columns of the lead's funnel only (a column of another funnel = "Mudar de funil" below)
  const funnels = activePipelines(ctx.pipelines);
  const mine = lead ? stagesIn(stages, ctx.pipelines, lead.pipelineId) : stages;
  const openStages = mine.filter((s) => s.type === "open");
  const won = mine.find((s) => s.type === "won");
  const lost = mine.find((s) => s.type === "lost");
  const changeFunnel = async (pipelineId) => {
    const first = stagesIn(stages, ctx.pipelines, pipelineId).find((s) => s.type === "open");
    if (!first) { toast.error("Esse funil não tem etapa aberta."); return; }
    await move(first);
  };
  const currentIdx = lead ? openStages.findIndex((s) => s.id === lead.stageId) : -1;

  return (
    <Drawer anchor="right" variant={side ? "persistent" : "temporary"} open={!!leadId} onClose={onClose} classes={{ paper: side ? `${classes.paper} ${classes.paperSide}` : classes.paper }}>
      {!lead || !draft ? (
        <div style={{ margin: "auto" }}><CircularProgress /></div>
      ) : (
        <>
          <EnrollDialog open={enrollOpen} lead={lead} onClose={() => setEnrollOpen(false)} onDone={() => { changed(); }} />
          {againOpen && <EnrollDialog open additional lead={lead} onClose={() => setAgainOpen(false)} onDone={() => { setAgainOpen(false); changed(); }} />}
          <LostDialog open={lostOpen} reasons={options.lostReasons} notesRequired={options.lostReasonsRequireNote || []} onClose={() => setLostOpen(false)}
            onConfirm={(reason, n) => { setLostOpen(false); move(lost, null, { lostReason: reason, lostNote: n }); }} />
          <div className={classes.head}>
            <div className={classes.titleRow}>
              <div className={classes.avatar}>{initials(lead.name)}</div>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div className={classes.name}>{lead.name}</div>
                <div className={classes.meta}>
                  <SourceIcon source={lead.source} /> {lead.source}
                  {(lead.adHeadline || lead.adSourceId) && (
                    <span style={{ minWidth: 0, maxWidth: "100%", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                      · Anúncio:{" "}
                      {/^https?:\/\//i.test(lead.adSourceUrl || "")
                        ? <a href={lead.adSourceUrl} target="_blank" rel="noopener noreferrer" style={{ color: "#0b4279", fontWeight: 600 }}>{lead.adHeadline || "ver anúncio"}</a>
                        : <b>{lead.adHeadline || "sem título"}</b>}
                    </span>
                  )}
                  {lead.affiliate && <span style={{ color: "#0b4279", fontWeight: 600 }}>· indicado por {lead.affiliate.name}</span>}
                  {lead.course && <span>· {lead.course.name}</span>}
                  {lead.payments && lead.payments.length > 0 && <span style={{ color: "#15803d", fontWeight: 600 }}>· taxa de matrícula paga</span>}
                  <span>· criado {ago(lead.createdAt)}</span>
                </div>
              </div>
              <ScoreRing value={lead.score} size={38} />
              <IconButton size="small" onClick={onClose} aria-label="Fechar"><X /></IconButton>
            </div>

            {/* Onda 4: the chance of enrollment, always with the why (the daily model; nothing while there is not enough history) */}
            {lead.winChance !== null && lead.winChance !== undefined && !lead.wonAt && (() => {
              const why = winWhy(lead);
              return (
                <div role="note" aria-label={`Chance de matrícula: ${lead.winChance}%`} style={{ display: "flex", alignItems: "baseline", gap: 8, flexWrap: "wrap", margin: "0 0 10px", fontSize: 13 }}>
                  <b style={{ color: winColor(lead.winChance) }}>Chance de matrícula: {lead.winChance}%</b>
                  {why.up.length > 0 && <span style={{ opacity: 0.85 }}>A favor: {why.up.join(", ")}.</span>}
                  {why.down.length > 0 && <span style={{ opacity: 0.85 }}>Contra: {why.down.join(", ")}.</span>}
                </div>
              );
            })()}

            <StageSuggestionBanner leadId={lead.id} version={`${lead.stageId}-${lead.updatedAt}`} onChanged={changed}
              onMove={(stage, extra) => move(stage, null, extra)} />
            {bestTimeText(best) && (
              <div role="note" style={{ margin: "0 0 10px", fontSize: 13, opacity: 0.85 }}>{bestTimeText(best)}</div>
            )}

            <div className={classes.stepper}>
              {lead.stage.type === "open" ? openStages.map((s, i) => (
                <button type="button" key={s.id} onClick={() => move(s)}
                  className={classes.step}
                  style={i === currentIdx
                    ? { background: s.color, color: onColor(s.color), borderColor: s.color, fontWeight: 700, boxShadow: `0 4px 12px -4px ${tint(s.color, 0.7)}` }
                    : i < currentIdx
                      ? { background: tint(s.color, 0.2), color: "inherit", borderColor: tint(s.color, 0.5) }
                      : { borderColor: tint(s.color, 0.45) }}
                  title={i === currentIdx ? "Etapa atual do lead" : i < currentIdx ? "Etapa já passada" : "Próxima etapa: clique para mover"}>
                  {s.name}
                </button>
              )) : (
                <button type="button" className={classes.step} style={{ background: lead.stage.color, color: onColor(lead.stage.color), borderColor: lead.stage.color }}
                  onClick={() => move(openStages[0])} title="Reabrir lead">
                  {lead.stage.name}{lead.lostReason ? ` · ${lead.lostReason}` : ""} (reabrir)
                </button>
              )}
            </div>

            {(() => {
              const guide = ((mine.find((s) => s.id === lead.stageId) || {}).guide) || (lead.stage && lead.stage.guide);
              return guide ? (
                <div role="note" style={{ fontSize: 13, background: "var(--surface-2, rgba(148,163,184,.12))", borderRadius: 8, padding: "6px 10px", margin: "0 0 8px", overflowWrap: "anywhere", whiteSpace: "pre-wrap" }}>
                  <b>O que fazer nesta etapa:</b> {guide}
                </div>
              ) : null;
            })()}
            {funnels.length > 1 && (
              <TextField select size="small" variant="outlined" label="Funil" value={lead.pipelineId || (defaultPipeline(ctx.pipelines) || {}).id || ""}
                onChange={(e) => { const v = Number(e.target.value); changeFunnel(v); }} style={{ margin: "4px 0 8px", minWidth: 200 }}
                helperText="Mudar de funil leva o lead para a primeira etapa aberta do outro funil.">
                {funnels.map((f) => <MenuItem key={f.id} value={f.id}>{f.name}</MenuItem>)}
              </TextField>
            )}

            <div className={classes.actions}>
              <Button size="small" variant="contained" color="primary" startIcon={<MessageSquare size={16} />} onClick={() => openChat(false)}>Abrir conversa</Button>
              {myNumber && <Button size="small" variant="outlined" color="primary" startIcon={<WhatsAppBrand size={16} />} onClick={() => openChat(true)} title={`Abre a conversa no seu WhatsApp (${myNumber.name}); a conversa do número oficial é encerrada com uma nota`}>Chamar pelo meu WhatsApp</Button>}
              {lead.phone && <RunFlowButton leadId={lead.id} onDone={() => changed()} />}
              {lead.phone && <Button size="small" variant="outlined" startIcon={<Phone size={16} />} onClick={() => {
                const number = `+${String(lead.phone).replace(/\D/g, "")}`;
                (navigator.clipboard ? navigator.clipboard.writeText(number) : Promise.reject(new Error("sem área de transferência")))
                  .then(() => toast.success(`Número copiado: ${number}`))
                  .catch(() => toast.error("Não foi possível copiar. Selecione o número e copie."));
              }}>Copiar número</Button>}
              {lead.email && <Button size="small" variant="outlined" startIcon={<Mail size={16} />} href={`mailto:${lead.email}`}>E-mail</Button>}
              <Button size="small" variant="contained" color="primary" startIcon={<FilePlus2 size={16} />} onClick={() => setStudio({})}>Gerar proposta</Button>
              {lead.stage.type === "open" && (
                <>
                  <Button size="small" variant="outlined" startIcon={<Trophy size={16} />} onClick={(e) => won && move(won, e)} style={{ color: "#16a34a", borderColor: "rgba(22,163,74,.5)" }}>Matriculado</Button>
                  <Button size="small" variant="outlined" startIcon={<ThumbsDown size={16} />} onClick={() => setLostOpen(true)} style={{ color: "#dc2626", borderColor: "rgba(220,38,38,.4)" }}>Perdido</Button>
                </>
              )}
              {lead.enrolledAt && (
                <Button size="small" variant="outlined" startIcon={<Trophy size={16} />} onClick={() => setAgainOpen(true)} style={{ color: "#16a34a", borderColor: "rgba(22,163,74,.5)" }}
                  title="O aluno já é matriculado: registra mais uma matrícula (outro curso) que conta de novo para você e para o polo">Nova matrícula</Button>
              )}
              {!lead.enrolledAt && <NotALead lead={lead} onDone={() => { changed(); onClose(); }} />}
              <LinkLead lead={lead} onDone={() => { changed(); onClose(); }} />
              {!lead.enrolledAt && !lead.wonAt && me && isStrictAdmin(me) && (
                <Button size="small" variant="outlined" startIcon={<Trash2 size={15} />} onClick={() => setDeleteOpen(true)} style={{ color: "#dc2626", borderColor: "rgba(220,38,38,.4)" }}
                  title="Apaga o lead do CRM (a conversa e o contato continuam)">Excluir lead</Button>
              )}
              <ConfirmationModal title="Excluir este lead?" open={deleteOpen} onClose={() => setDeleteOpen(false)}
                onConfirm={async () => {
                  setDeleteOpen(false);
                  try { await api.delete(`/leads/${lead.id}`); toast.success(`${lead.name} foi excluído do CRM.`); changed(); onClose(); } catch (err) { toastError(err); }
                }}>
                {`${lead.name} será apagado do CRM com o histórico, as tarefas e as propostas. A conversa e o contato continuam. Isso não pode ser desfeito.`}
              </ConfirmationModal>            </div>
          </div>

          <Tabs value={tab} onChange={(e, v) => setTab(v)} variant="scrollable" scrollButtons="auto" style={{ margin: "12px 20px 0" }}>
            <Tab className={classes.tab} label="Resumo" />
            <Tab className={classes.tab} label={<span>Atividade{acts.length ? <b className={classes.tabCount}>{acts.length}</b> : null}</span>} />
            <Tab className={classes.tab} label={<span>Tarefas{tasks.filter((t) => !t.doneAt).length ? <b className={classes.tabCount}>{tasks.filter((t) => !t.doneAt).length}</b> : null}</span>} />
            <Tab className={classes.tab} label={<span>Propostas{proposals.length ? <b className={classes.tabCount}>{proposals.length}</b> : null}</span>} />
            <Tab className={classes.tab} label="Matrícula" />
            <Tab className={classes.tab} label="Ficha e documentos" />
          </Tabs>

          <div className={classes.body}>
            {tab === 0 && (
              <>
                {lead.commercial && <div style={{ marginBottom: 16 }}><AiBrief leadId={lead.id} /></div>}
                <StudentRecord lead={lead} users={users} manager={!!me && isManager(me)} onChanged={changed} />
                <AffiliatePicker lead={lead} user={me} onChanged={changed} />
                <LeadFields lead={draft} options={options} courses={courses} users={users} tags={tags}
                  onChange={(d) => setDraft({ ...d, __dirty: true })} />
              </>
            )}

            {tab === 1 && (
              <>
                <div style={{ display: "grid", gap: 8 }}>
                  <div style={{ display: "flex", gap: 8 }}>
                    <TextField select size="small" variant="outlined" value={note.type} onChange={(e) => setNote({ ...note, type: e.target.value })} style={{ minWidth: 130 }}>
                      {Object.entries(TYPE_LABEL).map(([k, v]) => (<MenuItem key={k} value={k}>{v}</MenuItem>))}
                    </TextField>
                    <Button variant="contained" color="primary" size="small" onClick={addNote} disabled={!note.body.trim()}>Registrar</Button>
                  </div>
                  <TextField multiline rows={2} variant="outlined" fullWidth placeholder="O que aconteceu? Combinados, objeções, próximos passos…" value={note.body} onChange={(e) => setNote({ ...note, body: e.target.value })} />
                </div>
                <div className={classes.tl}>
                  {acts.map((a) => {
                    const Icon = TYPE_ICON[a.type] || Info;
                    return (
                      <div key={a.id} className={classes.tlItem}>
                        <span className={classes.tlIcon}><Icon size={14} /></span>
                        <div style={{ minWidth: 0 }}>
                          <div className={classes.tlBody}>{a.body}</div>
                          <div className={classes.tlMeta}>{a.user ? `${a.user.name} · ` : ""}{ago(a.createdAt)}</div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </>
            )}

            {tab === 2 && (
              <>
                <div style={{ display: "grid", gap: 8 }}>
                  <TextField size="small" variant="outlined" fullWidth label="Nova tarefa" placeholder="Ex.: Ligar para confirmar visita" value={task.title} onChange={(e) => setTask({ ...task, title: e.target.value })} />
                  <div style={{ display: "flex", gap: 8 }}>
                    <TextField select size="small" variant="outlined" value={task.type} onChange={(e) => setTask({ ...task, type: e.target.value })} style={{ minWidth: 170 }}>
                      {Object.entries(TASK_LABEL).map(([k, v]) => (<MenuItem key={k} value={k}>{v}</MenuItem>))}
                    </TextField>
                    <TextField size="small" variant="outlined" type="datetime-local" value={task.dueAt} onChange={(e) => setTask({ ...task, dueAt: e.target.value })} InputLabelProps={{ shrink: true }} style={{ flex: 1 }} />
                    <Button variant="contained" color="primary" size="small" onClick={addTask}>Agendar</Button>
                  </div>
                  {nextBestSlot(best && best.window) && (
                    <div>
                      <Button size="small" color="primary" onClick={() => setTask({ ...task, dueAt: nextBestSlot(best.window) })}>No melhor horário</Button>
                    </div>
                  )}
                </div>
                <div style={{ marginTop: 16 }}>
                  {tasks.length === 0 && <Typography color="textSecondary" variant="body2">Nenhuma tarefa. Agende o próximo contato para não esfriar o lead.</Typography>}
                  {tasks.map((t) => (
                    <div key={t.id} className={classes.taskRow}>
                      <Checkbox size="small" color="primary" checked={!!t.doneAt} inputProps={{ "aria-label": t.doneAt ? "Reabrir a tarefa" : "Concluir a tarefa" }} onChange={() => setTaskDone(t, !t.doneAt)} />
                      <div style={{ flex: 1, minWidth: 0, opacity: t.doneAt ? 0.55 : 1 }}>
                        <div style={{ fontSize: 14, textDecoration: t.doneAt ? "line-through" : "none" }}>{t.title}</div>
                        <div className={classes.tlMeta} style={{ color: !t.doneAt && isOverdue(t.dueAt) ? "#dc2626" : undefined }}>
                          {t.priority === "high" && !t.doneAt ? "Urgente · " : ""}{TASK_LABEL[t.type]} · {format(parseISO(t.dueAt), "dd/MM HH:mm")}{t.user ? ` · ${t.user.name}` : " · sem responsável"}
                        </div>
                      </div>
                      {!t.doneAt && <IconButton aria-label="Remarcar para amanhã às 9h" title="Remarcar para amanhã às 9h" size="small" onClick={() => tomorrow(t)}><Clock size={16} /></IconButton>}
                      <IconButton aria-label="Excluir" size="small" onClick={() => removeTask(t)}><Trash2 size={16} /></IconButton>
                    </div>
                  ))}
                </div>
              </>
            )}
            {tab === 4 && lead.enrolledAt && <EnrollmentsList leadId={lead.id} version={acts.length} />}
            {tab === 4 && <PaymentTab lead={lead} acts={acts} onChanged={changed} onEditSummary={() => setTab(0)} />}
            {tab === 5 && <DocumentsTab lead={lead} onChanged={changed} />}

            {tab === 3 && (
              <>
                <Button variant="contained" color="primary" size="small" startIcon={<FilePlus2 size={16} />} onClick={() => setStudio({})}>Nova proposta</Button>
                <div style={{ marginTop: 14 }}>
                  {proposals.length === 0 && <Typography color="textSecondary" variant="body2">Nenhuma proposta ainda. Escolha o curso, ajuste a bolsa e envie o PDF ao candidato pela própria conversa.</Typography>}
                  {proposals.length > 1 && <Typography color="textSecondary" variant="body2" style={{ marginBottom: 6 }}>A taxa de matrícula usa a última proposta enviada, marcada abaixo.</Typography>}
                  {proposals.map((pr) => (
                    <div key={pr.id} className={classes.taskRow} style={{ alignItems: "flex-start", padding: "10px 0" }}>
                      <FileText size={18} style={{ marginTop: 3, opacity: 0.7 }} />
                      <div style={{ flex: 1, minWidth: 0, marginLeft: 8 }}>
                        <div style={{ fontWeight: 600, fontSize: 14, display: "flex", gap: 6, alignItems: "center", flexWrap: "wrap" }}>
                          #{pr.id} · {pr.courseName}
                          <span className={classes.tabCount} style={{ background: pr.status === "draft" ? undefined : pr.viewedAt ? "#16a34a" : "#2563eb", color: pr.status === "draft" ? undefined : "#fff" }}>{pr.status === "draft" ? "Rascunho" : pr.viewedAt ? "Vista" : "Enviada"}</span>
                          {feeProposalId === pr.id && proposals.length > 1 && <span className={classes.tabCount}>Vale para a taxa</span>}
                        </div>
                        {pr.entry && (pr.entry.turma || pr.entry.term) && (
                          <div className={classes.tlMeta}>{pr.entry.turma ? `Turma de ${pr.entry.turma.toLowerCase()} ${pr.entry.term || ""}` : `Ingresso ${pr.entry.term}`}{pr.entry.firstDueDate ? ` · 1º vencimento ${pr.entry.firstDueDate.split("-").reverse().join("/")}` : ""}</div>
                        )}
                        <div className={classes.tlMeta}>
                          1ª mensalidade {Number(pr.firstMonthly).toLocaleString("pt-BR", { style: "currency", currency: "BRL" })} · bolsa {Number(pr.bolsaPct).toFixed(2).replace(".", ",")}%
                        </div>
                        <div className={classes.tlMeta}>
                          {pr.status === "draft" ? "" : `Enviada ${ago(pr.sentAt)}${pr.viewedAt ? ` · visualizada ${ago(pr.viewedAt)}` : " · ainda não visualizada"}`}
                          {pr.author ? `${pr.status === "draft" ? "" : " · "}${pr.author.name}` : ""}
                          {pr.affiliate ? ` · indicado pelo afiliado ${pr.affiliate.name}` : ""}
                        </div>
                      </div>
                      <div style={{ display: "flex", gap: 2, flexWrap: "wrap", justifyContent: "flex-end", maxWidth: 190 }}>
                        <IconAction title={pr.status === "draft" ? "Editar proposta" : "Ver proposta"} onClick={() => setStudio({ id: pr.id })}><FileText size={16} /></IconAction>
                        <IconAction title="Copiar mensagem do WhatsApp" onClick={async () => {
                          try {
                            const { data } = await api.get(`/proposals/${pr.id}`);
                            await navigator.clipboard.writeText((data.messages || []).map((m) => m.text).join("\n\n"));
                            toast.success("Mensagem copiada. Cole na conversa do WhatsApp.");
                          } catch (e) { toastError(e); }
                        }}><MessageSquare size={16} /></IconAction>
                        {lead.affiliate && pr.status !== "draft" && canSendToAffiliate(lead) && (
                          <IconAction title={`Enviar ao afiliado ${lead.affiliate.name} para encaminhar`} onClick={async () => {
                            const affiliateId = lead.affiliate.id;
                            try { await api.post(`/affiliates/${affiliateId}/send-proposal`, { proposalId: pr.id }); toast.success("Proposta enviada ao afiliado."); } catch (e) { toastError(e); }
                          }}><Send size={16} /></IconAction>
                        )}
                        <IconAction title="Baixar PDF" onClick={async () => {
                          try { const r = await api.get(`/proposals/${pr.id}/pdf`, { responseType: "blob" }); const u = URL.createObjectURL(r.data); const a = document.createElement("a"); a.href = u; a.download = `Proposta - ${lead.name}.pdf`; a.click(); URL.revokeObjectURL(u); } catch (e) { toastError(e); }
                        }}><Download size={16} /></IconAction>
                        <IconAction title={pr.status === "draft" ? "Enviar ao candidato" : "Reenviar ao candidato"} onClick={async () => {
                          // sending goes straight to the candidate's WhatsApp: asked first, like in the proposal studio
                          if (!(await confirmDialog({ title: pr.status === "draft" ? "Enviar a proposta ao candidato?" : "Reenviar a proposta ao candidato?", message: `O PDF e o resumo vão para o WhatsApp de ${lead.name}.`, confirmText: pr.status === "draft" ? "Enviar" : "Reenviar" }))) return;
                          try { await api.post(`/proposals/${pr.id}/send`, {}); toast.success("Proposta enviada ao candidato."); changed(); } catch (e) { toastError(e); }
                        }}><SendHorizonal size={16} /></IconAction>
                        <IconAction title="Duplicar como novo rascunho" onClick={async () => { try { const { data } = await api.post(`/proposals/${pr.id}/duplicate`); changed(); setStudio({ id: data.id }); } catch (e) { toastError(e); } }}><CopyPlus size={16} /></IconAction>
                        {pr.status === "draft" && <IconAction title="Excluir rascunho" onClick={async () => { if (!(await confirmDialog({ title: `Excluir o rascunho #${pr.id}?`, message: "A proposta ainda não foi enviada ao lead.", confirmText: "Excluir", tone: "danger" }))) return; try { await api.delete(`/proposals/${pr.id}`); toast.success("Rascunho excluído."); changed(); } catch (e) { toastError(e); } }}><Trash2 size={16} /></IconAction>}
                      </div>
                    </div>
                  ))}
                </div>
              </>
            )}
          </div>

          {studio && (
            <ProposalStudio lead={lead} proposalId={studio.id} ctx={ctx}
              onSaved={changed} onClose={(sent) => { setStudio(null); if (sent) setTab(3); changed(); }} />
          )}

          {tab === 0 && draft.__dirty && (
            <div className={classes.footer} style={{ animation: "page-in .25s var(--ease-out)" }}>
              <Button variant="outlined" color="secondary" onClick={() => { setDraft(null); load(); }}>Descartar</Button>
              <Button variant="contained" color="primary" startIcon={saving ? <CircularProgress size={14} /> : <Check size={16} />} onClick={save} disabled={saving}>Salvar alterações</Button>
            </div>
          )}
        </>
      )}
    </Drawer>
  );
};

export default LeadDrawer;
