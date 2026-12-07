import React, { Suspense, lazy, useCallback, useContext, useEffect, useRef, useState } from "react";
import { Button, CircularProgress, Dialog, DialogContent, DialogTitle, IconButton, LinearProgress, makeStyles, useTheme } from "@material-ui/core";
import { Check, ChevronDown, ChevronLeft, ChevronRight, ChevronUp, Route, Sparkles, Send, Settings2, Workflow, X, FileText, GraduationCap, UserPlus } from "lucide-react";
import { toast } from "react-toastify";
import api from "../../services/api";
import toastError from "../../errors/toastError";
import EnrollDialog from "../../pages/CRM/EnrollDialog";
import { AuthContext } from "../../context/Auth/AuthContext";
import { canEnrollLead } from "../../utils/access";
const ProposalStudio = lazy(() => import("../../pages/CRM/ProposalStudio"));
import CopilotSettings from "./Settings";

const useStyles = makeStyles(theme => { const accent = theme.palette.primary.main; return ({
  root: { flex: "none", minWidth: 0, position: "relative", zIndex: 5, color: theme.palette.text.primary, background: theme.palette.background.paper, borderBottom: "2px solid var(--line-strong, #cbd5e1)" },
  header: { display: "flex", alignItems: "center", gap: 8, padding: "5px 12px", minHeight: 44, flexWrap: "nowrap", [theme.breakpoints.down("xs")]: { padding: "5px 8px" }, background: "var(--surface-2, #f8fafc)", borderBottom: "1px solid var(--line, #e2e8f0)" },
  emblem: { display: "grid", placeItems: "center", width: 26, height: 26, borderRadius: 8, flexShrink: 0, color: accent, background: `${accent}1a`, [theme.breakpoints.down("xs")]: { display: "none" } },
  title: { fontSize: 14, fontWeight: 700, lineHeight: 1.4 },
  muted: { fontSize: 12.5, color: "var(--text-2, #475569)", lineHeight: 1.5 },
  body: { fontSize: 13.5, lineHeight: 1.55, color: "var(--text-1, #0f172a)" },
  body2: { fontSize: 13, lineHeight: 1.5, color: "var(--text-1, #0f172a)", opacity: 0.85 },
  note: { display: "flex", alignItems: "center", gap: 8, padding: "8px 12px", marginBottom: 10, borderRadius: 10, fontSize: 13, color: "var(--text-1, #0f172a)", background: "rgba(217,119,6,.10)", border: "1px solid rgba(217,119,6,.35)" },
  link: { textTransform: "none", fontSize: 12.5, fontWeight: 600, color: accent, padding: "2px 6px", minHeight: 0 },
  badge: { display: "inline-flex", whiteSpace: "nowrap", borderRadius: 20, padding: "2px 9px", fontSize: 11, fontWeight: 700, background: "var(--surface, #fff)", color: "var(--text-1, #0f172a)", border: "1px solid var(--line-strong, #cbd5e1)" },
  primary: { background: accent, color: "#fff", borderRadius: 9, textTransform: "none", fontWeight: 600, boxShadow: "none", "&:hover": { background: accent, filter: "brightness(.92)", boxShadow: "none" },
    [theme.breakpoints.down("xs")]: { minWidth: 32, width: 32, height: 32, padding: 0, borderRadius: 999, "& .MuiButton-startIcon": { margin: 0 } } },
  button: { textTransform: "none", borderRadius: 8, fontSize: 12, fontWeight: 600, color: "var(--text-1, #0f172a)", border: "1px solid var(--line-strong, #cbd5e1)", background: "var(--surface, #fff)", padding: "3px 10px", "&:hover": { background: "var(--surface-2, #f1f5f9)" } },
  wide: { [theme.breakpoints.down("xs")]: { display: "none !important" } },
  // on the phone the row keeps the step, the count and the suggestion; the gear moves into the open panel
  hideXs: { [theme.breakpoints.down("xs")]: { display: "none !important" } },
  showXs: { display: "none", [theme.breakpoints.down("xs")]: { display: "block" } },
  line: { fontSize: 13, lineHeight: 1.4, color: "var(--text-2, #475569)", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" },
  // open, the copilot floats over the conversation (the messages never move): a panel on the right; on the phone a sheet from the bottom
  content: {
    position: "absolute", top: "100%", right: 12, width: "min(380px, calc(100% - 24px))", maxHeight: "min(70vh, 640px)", overflowY: "auto",
    padding: "12px 14px", display: "grid", gap: 10, alignContent: "start", background: "var(--surface-2, #f8fafc)", border: "1px solid var(--line-strong, #cbd5e1)",
    borderRadius: 12, boxShadow: "0 18px 40px -16px rgba(15,23,42,.45)", marginTop: 6, ...theme.scrollbarStyles,
    [theme.breakpoints.down("xs")]: { position: "fixed", top: "auto", bottom: 0, left: 0, right: 0, width: "100%", maxHeight: "65vh", borderRadius: "16px 16px 0 0", marginTop: 0, padding: "12px" }
  },
  steps: { padding: 0, margin: 0, listStyle: "none", display: "grid", gap: 2 },
  step: { borderRadius: 10, padding: "6px 8px", border: "1px solid transparent" },
  stepRow: { display: "flex", alignItems: "center", gap: 10, minHeight: 32 },
  stepLabel: { flex: 1, minWidth: 0, fontSize: 13, color: "var(--text-1, #0f172a)" },
  stepMore: { display: "grid", gap: 8, justifyItems: "start", padding: "4px 0 2px 38px" },
  selected: { background: `${accent}14`, borderColor: `${accent}59`, "& $stepButton": { fontWeight: 700 } },
  dot: { width: 28, height: 28, borderRadius: "50%", border: "1px solid var(--line-strong, #cbd5e1)", flexShrink: 0, display: "grid", placeItems: "center", fontSize: 11, background: "var(--surface, #fff)", color: "var(--text-2, #475569)", cursor: "pointer", font: "inherit", padding: 0, "&:disabled": { cursor: "default" }, "&:focus-visible": { outline: `2px solid ${accent}`, outlineOffset: 2 } },
  done: { color: accent, background: `${accent}1f`, borderColor: "transparent" },
  current: { color: "#fff", background: accent, borderColor: accent },
  lineButton: { flex: "1 1 160px", minWidth: 0, display: "flex", alignItems: "center", gap: 8, border: 0, background: "transparent", padding: "4px 2px", cursor: "pointer", font: "inherit", fontSize: 13, color: "var(--text-2, #475569)", textAlign: "left", "& b": { whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }, "&:focus-visible": { outline: `2px solid ${accent}`, borderRadius: 6 } },
  count: { flex: "none", fontSize: 12, fontWeight: 700, padding: "1px 8px", borderRadius: 999, background: `${accent}1a`, color: accent },
  error: { padding: "10px 16px", fontSize: 12, display: "flex", gap: 12, alignItems: "center" },
  // why the AI cannot suggest now (no key, limit reached, turned off): visible under the button, not only in a tooltip
  aiNote: { padding: "4px 12px", fontSize: 12, lineHeight: 1.4, textAlign: "right", color: theme.palette.type === "dark" ? "#fcd34d" : "#92400e", background: "var(--surface-2, #f8fafc)", borderBottom: "1px solid var(--line, #e2e8f0)", overflowWrap: "anywhere" },
  // the emblem: a route with a small star (the way to the enrollment, guided)
  emblemStar: { position: "absolute", top: -3, right: -3, color: "#f59e0b" },
  // "Próximo passo" decided by the AI with the suggestion, under the bar
  nextStep: { display: "flex", alignItems: "center", gap: 8, padding: "6px 12px", fontSize: 13, color: "var(--text-1, #0f172a)", background: theme.palette.type === "dark" ? "rgba(94,234,212,.08)" : "#f0fdfa", borderBottom: "1px solid var(--line, #e2e8f0)", "& b": { fontWeight: 700 }, "& span": { flex: 1, minWidth: 0 } },
  // the panel in three groups, with arrows to walk the steps
  nav: { display: "flex", alignItems: "center", gap: 6 },
  navTitle: { flex: 1, minWidth: 0, fontSize: 13.5, fontWeight: 700, color: "var(--text-1, #0f172a)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
  group: { fontSize: 11, fontWeight: 700, letterSpacing: ".04em", textTransform: "uppercase", color: "var(--text-2, #475569)", padding: "8px 8px 2px" },
  stepButton: { flex: 1, minWidth: 0, textAlign: "left", border: 0, background: "transparent", padding: "4px 0", cursor: "pointer", font: "inherit", fontSize: 13, color: "var(--text-1, #0f172a)", "&:focus-visible": { outline: `2px solid ${accent}`, borderRadius: 6 } },
  ready: { whiteSpace: "pre-wrap", fontSize: 13, lineHeight: 1.5, color: "var(--text-1, #0f172a)", padding: "8px 10px", borderRadius: 8, background: "var(--surface, #fff)", border: "1px solid var(--line, #e2e8f0)", width: "100%", boxSizing: "border-box" },
  // "Is this person a lead?": a compact card in the flow of the page (never over the messages or the bar above), wrapping on the phone
  ask: {
    display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap", margin: "8px 12px", padding: "10px 12px", borderRadius: 12,
    background: theme.palette.type === "dark" ? "rgba(245,158,11,.10)" : "#fffbeb", border: "1px solid rgba(245,158,11,.35)", borderLeft: "4px solid #f59e0b",
    // on the phone one compact row (the question and the two buttons): the conversation keeps the height of the screen
    [theme.breakpoints.down("xs")]: { margin: "6px 8px", gap: 8, padding: "6px 8px", flexWrap: "nowrap" }
  },
  askIcon: { width: 32, height: 32, borderRadius: "50%", display: "grid", placeItems: "center", flex: "none", color: "#b45309", background: "rgba(245,158,11,.18)", [theme.breakpoints.down("xs")]: { display: "none" } },
  askText: {
    flex: "1 1 220px", minWidth: 0, display: "grid", gap: 2, "& b": { fontSize: 13.5, color: "var(--text-1, #0f172a)" }, "& span": { fontSize: 12.5, color: "var(--text-2, #475569)" },
    [theme.breakpoints.down("xs")]: { flex: "1 1 auto", "& b": { fontSize: 12.5, lineHeight: 1.25 }, "& span": { display: "none" } }
  },
  askActions: { display: "flex", gap: 8, flex: "none", [theme.breakpoints.down("xs")]: { gap: 6, "& > *": { padding: "0 10px" } } },
  askButton: { height: 32, borderRadius: 8, textTransform: "none", fontWeight: 600, fontSize: 13, padding: "0 14px", boxShadow: "none", "&:hover": { boxShadow: "none" } },
  // one line: the current step as a pill with the progress inside it, the next step beside it and the button at the end
  pill: { flex: "0 1 auto", minWidth: 0, display: "inline-flex", alignItems: "center", gap: 8, border: `1px solid ${accent}55`, borderRadius: 999, padding: "4px 10px 4px 12px", cursor: "pointer", font: "inherit", fontSize: 13, color: "var(--text-1, #0f172a)", maxWidth: "100%",
    background: `linear-gradient(90deg, ${accent}2b var(--p, 0%), transparent var(--p, 0%))`, "& b": { whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }, "&:hover": { borderColor: accent }, "&:focus-visible": { outline: `2px solid ${accent}`, outlineOffset: 2 } },
  next: { flex: "1 1 0", minWidth: 0, display: "flex", alignItems: "center", gap: 6, fontSize: 12.5, color: "var(--text-2, #475569)", "& span": { overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", minWidth: 0 }, "& b": { color: "var(--text-1, #0f172a)", flex: "none" }, [theme.breakpoints.down("xs")]: { display: "none" } }
}); });

export default function Copilot({ ticket }) {
  // A separate instance per ticket prevents a late request from showing another contact's suggestion.
  return <Panel key={ticket.id} ticket={ticket} />;
}
function Panel({ ticket }) {
  const { user } = useContext(AuthContext) || {};
  const c = useStyles();
  const theme = useTheme();
  const accentOf = theme.palette.primary.main;
  const [data, setData] = useState(null);
  const [error, setError] = useState(false);
  // the conversation comes first: the list of steps starts closed and remembers the choice of the person (this browser)
  const [open, setOpenState] = useState(() => { try { return window.localStorage.getItem("copilot_open") === "1"; } catch (e) { return false; } });
  const setOpen = (fn) => setOpenState((v) => { const next = typeof fn === "function" ? fn(v) : fn; try { window.localStorage.setItem("copilot_open", next ? "1" : "0"); } catch (e) { /* private mode */ } return next; });
  const rootRef = useRef(null);
  // Esc or a click outside closes the floating list (a dialog opened from it does not count)
  useEffect(() => {
    if (!open) return undefined;
    const key = (e) => { if (e.key === "Escape") setOpen(false); };
    const click = (e) => {
      if (rootRef.current && rootRef.current.contains(e.target)) return;
      if (e.target && e.target.closest && e.target.closest(".MuiDialog-root, .MuiPopover-root, .MuiMenu-paper")) return;
      setOpen(false);
    };
    document.addEventListener("keydown", key);
    document.addEventListener("mousedown", click);
    return () => { document.removeEventListener("keydown", key); document.removeEventListener("mousedown", click); };
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps
  const [busy, setBusy] = useState(false);
  const [editor, setEditor] = useState(false);
  // the next step the AI decided with the last suggestion; the step shown in the panel (the current one unless the person walks the list)
  const [nextStep, setNextStep] = useState(null);
  const [viewKey, setViewKey] = useState(null);
  const [enrollLead, setEnrollLead] = useState(null);
  // the proposal step opens the proposal studio of the lead (the step is done when a proposal is really sent)
  const [studio, setStudio] = useState(null);
  const alive = useRef(true);
  const requestSequence = useRef(0);
  const show = !!ticket.id && !ticket.isGroup && !ticket.isHistorical && ticket.status !== "closed";
  const reload = useCallback(async () => {
    const sequence = ++requestSequence.current;
    try {
      const { data: result } = await api.get(`/tickets/${ticket.id}/copilot`);
      if (alive.current && sequence === requestSequence.current) { setData(result); setError(false); }
    } catch (e) { if (alive.current && sequence === requestSequence.current) setError(true); }
  }, [ticket.id]);
  useEffect(() => {
    alive.current = true;
    if (!show) return undefined;
    reload();
    let timer;
    const refresh = e => {
      if (e.detail && e.detail.ticketId && Number(e.detail.ticketId) !== Number(ticket.id)) return;
      clearTimeout(timer);
      timer = setTimeout(reload, 900);
    };
    const poll = setInterval(() => { if (!document.hidden) reload(); }, 60000);
    window.addEventListener("copilotRefresh", refresh);
    return () => { alive.current = false; clearInterval(poll); clearTimeout(timer); window.removeEventListener("copilotRefresh", refresh); };
  }, [ticket.id, show, reload]);
  useEffect(() => { if (show) reload(); }, [ticket.userId, ticket.aiActive, show, reload]);
  if (!show) return null;
  if (error && !data) return <div className={c.error}>Não foi possível carregar o processo.<Button size="small" onClick={reload}>Tentar novamente</Button></div>;
  if (!data || !data.enabled) return null;

  const steps = data.steps || [];
  const current = steps.find(s => s.key === data.current);
  const required = steps.filter(s => !s.optional);
  const completed = required.filter(s => s.done).length;
  const canSend = !!ticket.userId && !ticket.aiActive && ticket.status === "open";
  const gradeId = data.suggestion && data.suggestion.action === "send_grade" ? data.suggestion.gradeId : null;
  const run = async fn => {
    if (busy) return;
    setBusy(true);
    try { await fn(); } catch (e) { toastError(e); }
    finally { if (alive.current) { setBusy(false); reload(); } }
  };
  // the AI writes the answer to the last message of the lead and it goes to the message box, to be read and edited before sending
  // the button is never greyed out for a reason the person cannot see: a conversation not taken is taken first, one with the AI agent is
  // taken back from it first, and what only the administrator can fix (key, limit, turned off) is said under the button and on the click
  const withAi = !!ticket.aiActive;
  const notTaken = !withAi && (!ticket.userId || ticket.status !== "open");
  const suggestLabel = withAi ? "Tirar da IA e sugerir" : notTaken ? "Assumir e sugerir" : "Sugerir resposta";
  const suggestHint = data.aiNote || (withAi ? "A IA para de responder, a conversa fica com você e a IA escreve uma sugestão" : notTaken ? "A conversa passa a ser sua e a IA escreve uma sugestão" : "A IA escreve a resposta para a última mensagem");
  const suggest = () => run(async () => {
    if (data.aiNote) { toast.info(data.aiNote); return; }
    if (withAi) await api.post(`/tickets/${ticket.id}/ai`, { active: false });
    else if (notTaken) await api.post(`/tickets/${ticket.id}/claim`);
    const { data: result } = await api.post(`/tickets/${ticket.id}/suggest-reply`, {});
    if (!result.text) { toast.info(result.note || "Sem sugestão neste momento."); return; }
    if (alive.current) setNextStep(result.step || null);
    window.dispatchEvent(new CustomEvent("fillMessageInput", { detail: { ticketId: ticket.id, text: result.text, typing: true } }));
    if (result.id) api.put(`/tickets/${ticket.id}/copilot/requests/${result.id}/take`).catch(() => undefined);
    toast.info("Sugestão na caixa de mensagem. Revise antes de enviar.", { autoClose: 2500 });
  });
  const markLead = () => run(async () => { await api.post(`/leads/from-contact/${ticket.contactId}`); toast.success("Lead criado. As etapas do processo aparecem aqui."); setOpen(true); });
  // a friend or family: the copilot leaves this conversation at once (the server says the same on the next reading)
  const markNotLead = () => run(async () => { await api.put(`/contacts/${ticket.contactId}/relation`, { relation: "friend" }); if (alive.current) setData({ enabled: false, personal: true }); toast.success("Marcado como contato pessoal: fica fora do funil."); });
  // a step marked by hand (the enrollment only by the CRM); the next click gives it back to the automatic reading
  const toggle = s => run(async () => {
    const { data: result } = await api.put(`/tickets/${ticket.id}/copilot/progress`, { key: s.key, done: s.manual && s.done === true ? null : !s.done });
    if (alive.current) setData(result);
  });
  const openProposal = () => run(async () => {
    const [{ data: lead }, { data: options }] = await Promise.all([api.get(`/leads/${data.leadId}`), api.get("/crm/options").catch(() => ({ data: {} }))]);
    if (alive.current) setStudio({ lead, options });
  });
  const enrollment = () => run(async () => { const { data: lead } = await api.get(`/leads/${data.leadId}`); if (alive.current) setEnrollLead(lead); });
  const sendGrade = () => run(async () => { await api.post(`/grades/${gradeId}/send`, { ticketId: ticket.id, summary: false }); toast.success("Grade enviada."); });
  // the one shortcut of the step, only on the step it belongs to
  const shortcut = s => {
    if (!data.leadId || s.done) return null;
    if (s.key === "proposal") return <Button size="small" className={c.button} startIcon={<FileText size={14} />} disabled={busy} onClick={openProposal}>Abrir proposta</Button>;
    // the enrollment is confirmed by the commercial side and the management; the others would get 403 (N-1): no button
    if (s.key === "enroll") return !canEnrollLead(user) ? null : <Button size="small" className={c.button} startIcon={<GraduationCap size={14} />} disabled={busy || !canSend} onClick={enrollment}>Registrar matrícula</Button>;
    if (s.key === "grade" && gradeId) return <Button size="small" className={c.button} startIcon={<Send size={13} />} disabled={busy || !canSend} onClick={sendGrade}>Enviar a grade</Button>;
    return null;
  };

  return <section className={c.root} aria-label="Copiloto do consultor" ref={rootRef}>
    <div className={c.header}>
      <div className={c.emblem} style={{ position: "relative" }} aria-hidden="true"><Route size={15} /><Sparkles size={10} className={c.emblemStar} /></div>
      <button type="button" className={c.pill} style={{ "--p": `${required.length ? Math.round(completed / required.length * 100) : 0}%` }} onClick={() => { setViewKey(null); setOpen(v => !v); }} aria-expanded={open} title="Ver as etapas">
        <b>{current ? current.label : "Processo concluído"}</b>
        <span className={c.count}>{completed}/{required.length}</span>
        {open ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
      </button>
      <div className={c.next} title={nextStep || ""}>{nextStep && <><Sparkles size={13} aria-hidden="true" style={{ color: accentOf, flex: "none" }} /><b>Próximo passo:</b><span>{nextStep}</span><IconButton size="small" aria-label="Fechar o próximo passo" onClick={() => setNextStep(null)}><X size={13} /></IconButton></>}</div>
      {data.canManage && <IconButton size="small" className={c.hideXs} title="Editar o processo da equipe" aria-label="Editar processo" onClick={() => setEditor(true)}><Settings2 size={17} /></IconButton>}
      <Button variant="contained" size="small" className={c.primary} disabled={busy} title={suggestHint} aria-label={suggestLabel} startIcon={busy ? <CircularProgress size={14} color="inherit" /> : <Workflow size={14} />} onClick={suggest}><span className={c.wide}>{busy ? "Aguarde…" : suggestLabel}</span></Button>
    </div>
    {data.aiNote && <div className={c.aiNote} role="status">{data.aiNote}</div>}
    <LinearProgress variant="determinate" value={required.length ? completed / required.length * 100 : 0} style={{ height: 2 }} aria-label="Progresso até a matrícula" />
    {/* a conversation with nobody in the CRM yet (copied from the phone, or a contact just saved): the person says what it is, in one tap,
        instead of eleven steps that depend on a lead. The reading of the copied conversations also decides it by itself. */}
    {!data.hasLead && <div className={c.ask} role="status">
      <span className={c.askIcon} aria-hidden="true"><UserPlus size={16} /></span>
      <div className={c.askText}><b>Este contato ainda não está no CRM</b><span>É alguém interessado em estudar?</span></div>
      <div className={c.askActions}>
        <Button size="small" variant="contained" color="primary" disableElevation className={c.askButton} disabled={busy || !ticket.contactId} onClick={markLead}>É lead</Button>
        <Button size="small" variant="outlined" className={c.askButton} disabled={busy || !ticket.contactId} onClick={markNotLead} title="Amigo, família ou colega: sai do funil e das estatísticas">Não é lead</Button>
      </div>
    </div>}
    {open && <div className={c.content}>
      {data.canManage && <div className={c.showXs}><Button size="small" className={c.link} startIcon={<Settings2 size={15} />} onClick={() => setEditor(true)}>Editar o processo da equipe</Button></div>}
      {error && <div className={c.note} role="status"><span style={{ flex: 1 }}>O processo pode estar desatualizado.</span><Button size="small" className={c.button} onClick={reload}>Atualizar</Button></div>}
      {data.hasLead && (() => {
        const shown = steps.find(s => s.key === viewKey) || current || steps[steps.length - 1];
        const at = steps.indexOf(shown);
        const go = d => { const n = steps[at + d]; if (n) setViewKey(n.key); };
        const groups = [["Feito", steps.filter(s => s.done)], ["Agora", steps.filter(s => !s.done && s.key === data.current)], ["Próximos", steps.filter(s => !s.done && s.key !== data.current)]];
        const ready = shown && shown.key === data.current && data.suggestion && data.suggestion.text;
        return <>
          {shown && <div className={c.nav}>
            <IconButton size="small" aria-label="Etapa anterior" disabled={at <= 0} onClick={() => go(-1)}><ChevronLeft size={16} /></IconButton>
            <span className={c.navTitle} title={shown.label}>{at + 1}. {shown.label}{shown.key === data.current ? " (agora)" : shown.done ? " (feito)" : ""}</span>
            <IconButton size="small" aria-label="Próxima etapa" disabled={at >= steps.length - 1} onClick={() => go(1)}><ChevronRight size={16} /></IconButton>
          </div>}
          {shown && (shown.instruction || ready || shortcut(shown)) && <div className={c.stepMore} style={{ padding: "0 4px 4px" }}>
            {shown.instruction && <div className={c.muted}>{shown.instruction}</div>}
            {ready && <div className={c.ready}>{data.suggestion.text}</div>}
            {ready && canSend && <Button size="small" className={c.button} onClick={() => window.dispatchEvent(new CustomEvent("fillMessageInput", { detail: { ticketId: ticket.id, text: data.suggestion.text, typing: true } }))}>Usar texto</Button>}
            {shortcut(shown)}
          </div>}
          {groups.filter(([, list]) => list.length).map(([title, list]) => <div key={title}>
            <div className={c.group}>{title}</div>
            <ol className={c.steps} aria-label={`Etapas: ${title}`}>
              {list.map(s => {
                const i = steps.indexOf(s);
                const isCurrent = s.key === data.current;
                return <li key={s.key} className={`${c.step} ${s.key === (shown && shown.key) ? c.selected : ""}`} aria-current={isCurrent ? "step" : undefined}>
                  <div className={c.stepRow}>
                    <button type="button" className={`${c.dot} ${s.done ? c.done : isCurrent ? c.current : ""}`} disabled={busy || s.key === "enroll" || (!canSend && !data.canManage)}
                      aria-label={s.key === "enroll" ? "A matrícula é registrada no CRM" : s.done ? `Desmarcar: ${s.label}` : `Marcar como feita: ${s.label}`} title={s.key === "enroll" ? "A matrícula é registrada no CRM" : s.done ? "Desmarcar" : "Marcar como feita"}
                      onClick={() => toggle(s)}>{s.done ? <Check size={13} /> : i + 1}</button>
                    <button type="button" className={c.stepButton} onClick={() => setViewKey(s.key)} aria-label={`Ver a etapa ${s.label}`}>{s.label}</button>
                  </div>
                </li>;
              })}
            </ol>
          </div>)}
        </>;
      })()}
    </div>}
    <Dialog open={editor} onClose={() => setEditor(false)} fullWidth maxWidth="md" aria-labelledby="copilot-editor-title">
      <DialogTitle id="copilot-editor-title"><div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>Processo da equipe<IconButton aria-label="Fechar editor" onClick={() => setEditor(false)}><X size={18} /></IconButton></div></DialogTitle>
      <DialogContent><CopilotSettings processOnly onSaved={() => { setEditor(false); reload(); }} /></DialogContent>
    </Dialog>
    {enrollLead && <EnrollDialog open lead={enrollLead} onClose={() => setEnrollLead(null)} onDone={() => { setEnrollLead(null); reload(); }} />}
    {studio && (
      <Suspense fallback={null}>
        <ProposalStudio lead={studio.lead} ctx={{ options: studio.options }} onSaved={() => reload()} onClose={() => { setStudio(null); reload(); }} />
      </Suspense>
    )}
  </section>;
}
