import React, { useCallback, useEffect, useState } from "react";
import { useHistory } from "react-router-dom";
import { toast } from "react-toastify";
import { Button, Chip, Dialog, DialogActions, DialogContent, DialogTitle, IconButton, MenuItem, Paper, Switch, TextField, Tooltip, Typography, makeStyles } from "@material-ui/core";
import { ExternalLink, ListChecks, Pencil, Plus, Trash2, Zap } from "lucide-react";

import ConfirmationModal from "../../components/ConfirmationModal";
import BrandLoader from "../../components/BrandLoader";
import { ErrorState, Skeleton } from "../../components/ui";
import api from "../../services/api";
import toastError from "../../errors/toastError";
import useUiV2 from "../../hooks/useUiV2";
import { COMMENT_EVENTS, EventFilters, EventSelect, eventsFor, scheduleText, useTriggerLists } from "./TriggerFields";

const useStyles = makeStyles((theme) => ({
  intro: { color: theme.palette.text.secondary, fontSize: 14, maxWidth: 760, marginBottom: theme.spacing(2) },
  head: { display: "grid", gridTemplateColumns: "70px minmax(140px,1.2fr) minmax(180px,1.4fr) minmax(160px,1.2fr) 90px minmax(80px, auto)", gap: 12, padding: "10px 16px", fontSize: 12.5, fontWeight: 600, color: theme.palette.text.secondary, [theme.breakpoints.down("sm")]: { display: "none" } },
  row: { display: "grid", gridTemplateColumns: "70px minmax(140px,1.2fr) minmax(180px,1.4fr) minmax(160px,1.2fr) 90px minmax(80px, auto)", gap: 12, alignItems: "center", padding: "12px 16px", borderTop: theme.border.divider, fontSize: 14, [theme.breakpoints.down("sm")]: { gridTemplateColumns: "1fr auto", rowGap: 4 } },
  hint: { fontSize: 12.5, color: theme.palette.text.secondary },
  empty: { textAlign: "center", color: theme.palette.text.secondary, padding: theme.spacing(5, 2) },
  runs: { display: "grid", gap: 8 },
  run: { border: theme.border.divider, borderRadius: 10, padding: "10px 12px", fontSize: 13.5, minWidth: 0, overflowWrap: "anywhere" },
  runHead: { display: "flex", justifyContent: "space-between", gap: 8, flexWrap: "wrap", fontWeight: 600 },
  steps: { display: "flex", gap: 6, flexWrap: "wrap", marginTop: 6 },
  open: { whiteSpace: "nowrap", marginRight: 4 },
}));

const STATUS = { sent: "enviada", failed: "falhou", none: "não configurada" };

// what a comment trigger did with the last comments
const CommentRuns = ({ trigger, onClose }) => {
  const classes = useStyles();
  const [rows, setRows] = useState(null);
  const [error, setError] = useState(false);
  useEffect(() => {
    if (!trigger) return;
    setRows(null); setError(false);
    api.get(`/automation-triggers/${trigger.id}/comment-runs`).then(({ data }) => setRows(data)).catch(() => { setError(true); setRows([]); });
  }, [trigger]);
  return (
    <Dialog open={!!trigger} onClose={onClose} maxWidth="sm" fullWidth>
      <DialogTitle>Execuções: {trigger ? trigger.name : ""}</DialogTitle>
      <DialogContent>
        {rows === null && <BrandLoader size={28} label="Carregando as execuções" />}
        {error && <div className={classes.empty}>Não foi possível carregar as execuções.</div>}
        {rows && !error && rows.length === 0 && <div className={classes.empty}>Nenhum comentário respondido ainda.</div>}
        <div className={classes.runs}>
          {(rows || []).map((r) => (
            <div key={r.id} className={classes.run}>
              <div className={classes.runHead}><span>{r.username ? `@${r.username}` : "Alguém"}</span><span className={classes.hint}>{new Date(r.createdAt).toLocaleString("pt-BR")}</span></div>
              <div style={{ marginTop: 4 }}>{r.text || "(sem texto)"}</div>
              <div className={classes.steps}>
                <Chip size="small" label={`Resposta pública: ${STATUS[r.publicStatus] || r.publicStatus}`} color={r.publicStatus === "failed" ? "secondary" : "default"} />
                <Chip size="small" label={`Mensagem privada: ${STATUS[r.dmStatus] || r.dmStatus}`} color={r.dmStatus === "failed" ? "secondary" : "default"} />
                {r.followAsked && !r.flowStarted && <Chip size="small" label="Pedimos para seguir o perfil" />}
                {r.flowStarted && <Chip size="small" label="Respondeu e recebeu o que o gatilho entrega" color="primary" />}
              </div>
              {r.error && <div className={classes.hint} style={{ marginTop: 6 }}>{r.error}</div>}
            </div>
          ))}
        </div>
      </DialogContent>
      <DialogActions><Button variant="contained" color="primary" onClick={onClose}>Fechar</Button></DialogActions>
    </Dialog>
  );
};

export const TriggerDialog = ({ open, onClose, trigger, events, flows, lists, onSaved }) => {
  const [f, setF] = useState({ name: "", event: "", flowId: "", config: {} });
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!open) return;
    setF(trigger ? { name: trigger.name, event: trigger.event, flowId: trigger.flowId || "", config: trigger.config || {} } : { name: "", event: "", flowId: "", config: {} });
  }, [open, trigger]);
  const event = events.find((e) => e.key === f.event);
  const save = async () => {
    setBusy(true);
    try {
      const body = { name: f.name || (event ? event.label : "Gatilho"), event: f.event, flowId: f.flowId || null, config: f.config };
      if (trigger) await api.put(`/automation-triggers/${trigger.id}`, body);
      else await api.post("/automation-triggers", body);
      toast.success("Gatilho salvo.");
      onSaved();
    } catch (e) { toastError(e); }
    setBusy(false);
  };
  return (
    <Dialog open={open} onClose={onClose} maxWidth="sm" fullWidth>
      <DialogTitle>{trigger ? "Editar gatilho" : "Novo gatilho"}</DialogTitle>
      <DialogContent>
        <TextField fullWidth size="small" variant="outlined" margin="dense" label="Nome" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} InputLabelProps={{ shrink: true }} placeholder="Ex.: Boas-vindas ao novo contato" />
        <EventSelect events={events} value={f.event} onChange={(v) => setF({ ...f, event: v, config: {} })} />
        <EventFilters event={event} config={f.config} onChange={(config) => setF({ ...f, config })} lists={lists} idPrefix="tr" />
        {event && event.noFlow ? <div style={{ fontSize: 12.5, opacity: 0.75, marginTop: 8 }}>Este gatilho só avisa a equipe no sino: nenhum fluxo roda.</div> : <>
        <TextField select fullWidth size="small" variant="outlined" margin="dense" label={event && event.flowOptional ? `${event.flowLabel || "Executar o fluxo"} (opcional)` : "Executar o fluxo"} value={f.flowId} onChange={(e) => setF({ ...f, flowId: e.target.value })} InputLabelProps={{ shrink: true }}>
          {event && event.flowOptional && <MenuItem value="">Nenhum: a conversa segue com o agente ou a equipe</MenuItem>}
          {flows.map((fl) => <MenuItem key={fl.id} value={fl.id}>{fl.name}{fl.status !== "published" ? " (rascunho: publique para valer)" : ""}</MenuItem>)}
        </TextField>
        {event && event.flowOptional ? <div style={{ fontSize: 12.5, opacity: 0.75, marginTop: 8 }}>O fluxo começa quando a pessoa responder a mensagem privada, em até 7 dias.</div> : <div style={{ fontSize: 12.5, opacity: 0.75, marginTop: 8 }}>O fluxo roda na conversa aberta da pessoa. Se ela não tiver uma conversa aberta, nada é enviado. O mesmo gatilho não repete na mesma conversa em menos de 10 minutos.</div>}
        </>}
      </DialogContent>
      <DialogActions>
        <Button variant="outlined" color="secondary" onClick={onClose}>Cancelar</Button>
        <Button variant="contained" color="primary" onClick={save} disabled={busy || !f.event || (!f.flowId && !(event && event.flowOptional))}>Salvar</Button>
      </DialogActions>
    </Dialog>
  );
};

// "Novo gatilho": a trigger lives in the start block of its automation; one without an automation (only tells the team, or only answers
// comments) is made here
const NewTriggerDialog = ({ open, onClose, flows, onPick, onWithout }) => {
  const [flowId, setFlowId] = useState("");
  useEffect(() => { if (open) setFlowId(""); }, [open]);
  return (
    <Dialog open={open} onClose={onClose} maxWidth="xs" fullWidth>
      <DialogTitle>Novo gatilho</DialogTitle>
      <DialogContent>
        <div style={{ fontSize: 13.5, opacity: 0.8, marginBottom: 4 }}>Escolha a automação que este gatilho vai começar. O gatilho fica no bloco de início dela.</div>
        <TextField id="new-trigger-flow" select fullWidth size="small" variant="outlined" margin="dense" label="Automação" value={flowId} onChange={(e) => setFlowId(e.target.value)} InputLabelProps={{ shrink: true }}>
          {flows.length === 0 && <MenuItem value="" disabled>Nenhuma automação ainda</MenuItem>}
          {flows.map((fl) => <MenuItem key={fl.id} value={fl.id}>{fl.name}{fl.status !== "published" ? " (desligada)" : ""}</MenuItem>)}
        </TextField>
        <Button size="small" style={{ marginTop: 8 }} onClick={onWithout}>Sem automação: só avisar a equipe ou responder comentários</Button>
      </DialogContent>
      <DialogActions>
        <Button variant="outlined" color="secondary" onClick={onClose}>Cancelar</Button>
        <Button variant="contained" color="primary" disabled={!flowId} onClick={() => onPick(flowId)}>Abrir o início</Button>
      </DialogActions>
    </Dialog>
  );
};

const Triggers = ({ flows }) => {
  const classes = useStyles();
  const history = useHistory();
  const [rows, setRows] = useState(null);
  const [failed, setFailed] = useState(false);
  const { events, lists } = useTriggerLists();
  const [choosing, setChoosing] = useState(false);
  // A2 (ui_v2_automacoes): the new events show only with the key; off, the list of always
  const uiV2 = useUiV2("automacoes");
  const [runsOf, setRunsOf] = useState(null);
  const [edit, setEdit] = useState(null); // null | {} (new) | trigger
  const [del, setDel] = useState(null);

  const load = useCallback(() => api.get("/automation-triggers").then(({ data }) => { setRows(data); setFailed(false); }).catch(() => setFailed(true)), []);
  useEffect(() => { load(); }, [load]);
  // a trigger is edited in the start block of its automation (the editor opens with it selected)
  const openIn = (flowId, fresh) => history.push(`/chatbot/${flowId}?inicio=${fresh ? "novo" : "1"}`);

  const toggle = async (t) => { try { await api.put(`/automation-triggers/${t.id}`, { active: !t.active }); load(); } catch (e) { toastError(e); } };
  const remove = async () => { try { await api.delete(`/automation-triggers/${del.id}`); setDel(null); toast.success("Gatilho excluído."); load(); } catch (e) { toastError(e); } };

  return (
    <>
      <div className={classes.intro}>Um gatilho liga um acontecimento do sistema a uma automação: quando um novo contato chega, uma etiqueta é colocada, o lead muda de etapa, a matrícula é confirmada ou chega o dia e a hora marcados, a automação roda sozinha na conversa da pessoa. Cada gatilho fica no bloco de início da sua automação; aqui estão todos juntos.</div>
      <div style={{ marginBottom: 12 }}><Button variant="contained" color="primary" startIcon={<Plus size={16} />} onClick={() => setChoosing(true)}>Novo gatilho</Button></div>
      <Paper variant="outlined" style={{ borderRadius: 16, overflow: "hidden" }}>
        <div className={classes.head}><span>Ativo</span><span>Nome</span><span>Quando isso acontece</span><span>Automação</span><span>Execuções</span><span /></div>
        {failed && !rows && <ErrorState title="Não foi possível carregar os gatilhos." onRetry={load} />}
        {rows === null && !failed && (
          <div style={{ display: "grid", gap: 8, padding: 12 }} aria-busy="true" aria-label="Carregando os gatilhos">
            {[0, 1, 2].map((i) => <Skeleton key={i} height={44} />)}
          </div>
        )}
        {rows && rows.length === 0 && <div className={classes.empty}><Zap size={32} style={{ opacity: 0.6 }} /><div style={{ fontWeight: 700, margin: "6px 0 2px" }}>Nenhum gatilho ainda</div>Crie o primeiro, por exemplo “Novo contato → Boas-vindas”.</div>}
        {(rows || []).map((t) => (
          <div key={t.id} className={classes.row}>
            <span><Switch size="small" color="primary" checked={t.active} onChange={() => toggle(t)} inputProps={{ "aria-label": "Ativar ou pausar" }} /></span>
            <span style={{ fontWeight: 600 }}>{t.name}</span>
            <span>{t.eventLabel}{t.event === "datetime" && scheduleText(t.config) && <span className={classes.hint} style={{ display: "block" }}>{scheduleText(t.config)}</span>}</span>
            <span>{t.flowName ? <>{t.flowName}{!t.flowPublished && <Typography component="span" className={classes.hint}> · rascunho</Typography>}</> : <span className={classes.hint}>{COMMENT_EVENTS.includes(t.event) ? "só responde o comentário" : "sem fluxo"}</span>}</span>
            <span className={classes.hint} title={t.lastRunAt ? `Última vez: ${new Date(t.lastRunAt).toLocaleString("pt-BR")}` : "Ainda não rodou"}>{t.runCount}</span>
            <span style={{ display: "flex", alignItems: "center", flexWrap: "wrap", gap: 2 }}>
              {t.flowId ? <Button size="small" variant="outlined" startIcon={<ExternalLink size={14} />} onClick={() => openIn(t.flowId)} className={classes.open}>Abrir na automação</Button> : null}
              {COMMENT_EVENTS.includes(t.event) && <Tooltip title="Execuções"><IconButton size="small" onClick={() => setRunsOf(t)} aria-label="Execuções"><ListChecks size={16} /></IconButton></Tooltip>}
              <Tooltip title="Editar"><IconButton size="small" onClick={() => setEdit(t)} aria-label="Editar"><Pencil size={16} /></IconButton></Tooltip>
              <Tooltip title="Excluir"><IconButton size="small" onClick={() => setDel(t)} aria-label="Excluir"><Trash2 size={16} /></IconButton></Tooltip>
            </span>
          </div>
        ))}
      </Paper>
      <TriggerDialog open={!!edit} onClose={() => setEdit(null)} trigger={edit && edit.id ? edit : null} events={eventsFor(events, uiV2, edit && edit.event)} flows={flows} lists={lists} onSaved={() => { setEdit(null); load(); }} />
      <NewTriggerDialog open={choosing} onClose={() => setChoosing(false)} flows={flows} onPick={(flowId) => { setChoosing(false); openIn(flowId, true); }} onWithout={() => { setChoosing(false); setEdit({}); }} />
      <CommentRuns trigger={runsOf} onClose={() => setRunsOf(null)} />
      <ConfirmationModal open={!!del} onClose={() => setDel(null)} title={`Excluir o gatilho “${del ? del.name : ""}”?`} onConfirm={remove}>O fluxo não é apagado; só deixa de rodar por este acontecimento.</ConfirmationModal>
    </>
  );
};

export default Triggers;
