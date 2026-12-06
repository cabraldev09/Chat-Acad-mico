import React, { useCallback, useContext, useEffect, useMemo, useState } from "react";
import { useHistory } from "react-router-dom";
import { toast } from "react-toastify";
import {
  Button, Chip, Dialog, DialogActions, DialogContent, DialogTitle, FormControlLabel, IconButton, MenuItem, Paper, Switch, TextField, Tooltip, makeStyles,
} from "@material-ui/core";
import { ArrowLeft, ArrowRight, BookOpen, Pencil, Play, Plus, StickyNote, Tag, Trash2, UserCheck, ListChecks, Workflow } from "lucide-react";

import MainContainer from "../../components/MainContainer";
import MainHeader from "../../components/MainHeader";
import Title from "../../components/Title";
import { ErrorState } from "../../components/ui";
import api from "../../services/api";
import toastError from "../../errors/toastError";
import { confirmDialog } from "../../components/ConfirmDialog";
import { useCrmOptions } from "./shared";
import { AuthContext } from "../../context/Auth/AuthContext";
import { accessLevel } from "../../utils/access";
import { activePipelines, defaultPipeline, usePipelineChoice } from "./pipelines";

// CRM > Automatizar: the funnel as a grid (as the "funil digital" of the big CRMs). Each column of the funnel has its triggers: when a
// lead enters it (or is created in it), at once or after some time still there, the trigger does one thing. Each column also has a short
// guide, "o que fazer nesta etapa", shown on the board, on the lead and to the commercial AI. Management only.

export const ACTIONS = {
  create_task: { label: "Criar tarefa", icon: ListChecks },
  set_owner: { label: "Mudar o responsável", icon: UserCheck },
  add_tag: { label: "Pôr etiqueta", icon: Tag },
  remove_tag: { label: "Tirar etiqueta", icon: Tag },
  move_stage: { label: "Mover para outra etapa", icon: ArrowRight },
  run_flow: { label: "Iniciar um fluxo (mensagens)", icon: Workflow },
  add_note: { label: "Anotar no histórico", icon: StickyNote },
};
const TASK_TYPES = { ligar: "Ligar", whatsapp: "WhatsApp", email: "E-mail", visita: "Visita", proposta: "Proposta", documentos: "Documentos", matricula: "Matrícula", outro: "Outro" };
const UNITS = { 1: "minutos", 60: "horas", 1440: "dias" };

const splitMinutes = (m) => {
  const n = Number(m) || 0;
  if (!n) return { amount: 0, unit: 60 };
  if (n % 1440 === 0) return { amount: n / 1440, unit: 1440 };
  if (n % 60 === 0) return { amount: n / 60, unit: 60 };
  return { amount: n, unit: 1 };
};
export const waitText = (m) => {
  const { amount, unit } = splitMinutes(m);
  if (!amount) return "na hora";
  const word = { 1: ["minuto", "minutos"], 60: ["hora", "horas"], 1440: ["dia", "dias"] }[unit];
  return `depois de ${amount} ${amount === 1 ? word[0] : word[1]} na etapa`;
};

const useStyles = makeStyles((theme) => ({
  bar: { display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", padding: theme.spacing(0, 0, 1) },
  hint: { margin: 0, fontSize: 13, color: theme.palette.text.secondary, flex: "1 1 280px", minWidth: 0 },
  grid: {
    flex: 1, display: "flex", gap: 12, overflowX: "auto", overflowY: "auto", alignItems: "flex-start", padding: theme.spacing(0.5, 0, 2), ...theme.scrollbarStyles,
    [theme.breakpoints.down("xs")]: { flexDirection: "column", alignItems: "stretch", overflowX: "hidden" },
  },
  col: {
    flex: "0 0 280px", width: 280, borderRadius: 12, padding: 10, display: "grid", gap: 8, alignContent: "start", minWidth: 0,
    [theme.breakpoints.down("xs")]: { flex: "0 0 auto", width: "100%" },
  },
  colHead: { display: "flex", alignItems: "center", gap: 8, minWidth: 0 },
  dot: { width: 10, height: 10, borderRadius: 999, flex: "0 0 auto" },
  colName: { fontWeight: 700, fontSize: 14.5, flex: 1, minWidth: 0, overflowWrap: "anywhere" },
  guide: { fontSize: 12.5, color: theme.palette.text.secondary, background: theme.palette.action.hover, borderRadius: 8, padding: "6px 8px", display: "flex", gap: 6, alignItems: "flex-start", minWidth: 0 },
  guideText: { flex: 1, minWidth: 0, overflowWrap: "anywhere", whiteSpace: "pre-wrap" },
  card: { border: `1px solid ${theme.palette.divider}`, borderRadius: 10, padding: "8px 10px", display: "grid", gap: 4, minWidth: 0, background: theme.palette.background.paper },
  cardOff: { opacity: 0.6 },
  cardHead: { display: "flex", alignItems: "center", gap: 6, minWidth: 0 },
  cardTitle: { fontWeight: 600, fontSize: 13.5, flex: 1, minWidth: 0, overflowWrap: "anywhere" },
  cardSub: { fontSize: 12, color: theme.palette.text.secondary, overflowWrap: "anywhere" },
  cardFoot: { display: "flex", alignItems: "center", gap: 4, flexWrap: "wrap" },
  add: { borderStyle: "dashed", height: 40 },
  small: { minWidth: 32, width: 32, height: 32, padding: 0 },
  row: { display: "flex", gap: 8, flexWrap: "wrap", "& > *": { flex: "1 1 160px", minWidth: 0 } },
  empty: { padding: 40, textAlign: "center", color: theme.palette.text.secondary },
}));

const describe = (a, ctx) => {
  const p = a.params || {};
  const name = (list, id) => ((list || []).find((x) => Number(x.id) === Number(id)) || {}).name;
  switch (a.action) {
    case "create_task": return `Criar tarefa: ${p.title || ""}`;
    case "set_owner": return p.userId ? `Passar para ${name(ctx.users, p.userId) || "outra pessoa"}` : "Passar para o próximo do rodízio";
    case "add_tag": return `Pôr a etiqueta “${name(ctx.tags, p.tagId) || ""}”`;
    case "remove_tag": return `Tirar a etiqueta “${name(ctx.tags, p.tagId) || ""}”`;
    case "move_stage": return `Mover para “${name(ctx.allStages, p.stageId) || "outra etapa"}”${p.onlyIfNoReply ? " se não responder" : ""}`;
    case "run_flow": return `Iniciar o fluxo “${name(ctx.flows, p.flowId) || ""}”`;
    case "add_note": return `Anotar: ${p.text || ""}`;
    default: return a.action;
  }
};

const AutomationDialog = ({ open, value, stage, ctx, onClose, onSaved }) => {
  const classes = useStyles();
  const [form, setForm] = useState(null);
  const [saving, setSaving] = useState(false);
  useEffect(() => {
    if (!open) return;
    const v = value || {};
    setForm({
      when: v.when || "enter", ...splitMinutes(v.delayMinutes), action: v.action || "create_task",
      params: { dueMinutes: 60, type: "ligar", ...(v.params || {}) }, conditions: { ...(v.conditions || {}) }, active: v.active !== false,
    });
  }, [open, value]);
  if (!form) return null;
  const set = (patch) => setForm((f) => ({ ...f, ...patch }));
  const setP = (patch) => setForm((f) => ({ ...f, params: { ...f.params, ...patch } }));
  const setC = (patch) => setForm((f) => ({ ...f, conditions: { ...f.conditions, ...patch } }));
  const p = form.params;
  // the coordination: only its polos, the polo is required, and "passar para" only to the team of that polo (G-03)
  const teamOf = (poloId) => (((ctx.polos || []).find((po) => String(po.id) === String(poloId)) || {}).members || []).map((m) => m.userId || (m.user && m.user.id));
  const others = (ctx.allStages || []).filter((s) => s.id !== (stage && stage.id) && s.type !== "won");
  const due = splitMinutes(p.dueMinutes);
  const save = async () => {
    setSaving(true);
    const body = {
      stageId: stage.id, when: form.when, delayMinutes: (Number(form.amount) || 0) * Number(form.unit), action: form.action,
      params: form.params, conditions: form.conditions, active: form.active,
    };
    try {
      if (value && value.id) await api.put(`/crm/stage-automations/${value.id}`, body);
      else await api.post("/crm/stage-automations", body);
      onSaved();
    } catch (err) { toastError(err); } finally { setSaving(false); }
  };
  return (
    <Dialog open={open} onClose={onClose} fullWidth maxWidth="sm" aria-labelledby="auto-title" scroll="paper">
      <DialogTitle id="auto-title">{value && value.id ? "Editar gatilho" : "Novo gatilho"} · {stage ? stage.name : ""}</DialogTitle>
      <DialogContent dividers style={{ display: "grid", gap: 12 }}>
        <div className={classes.row}>
          <TextField select size="small" variant="outlined" label="Quando" value={form.when} onChange={(e) => set({ when: e.target.value })}>
            <MenuItem value="enter">Quando o lead entra na etapa</MenuItem>
            <MenuItem value="created">Só quando o lead é criado nesta etapa</MenuItem>
          </TextField>
        </div>
        <div className={classes.row}>
          <TextField size="small" variant="outlined" type="number" label="Esperar" inputProps={{ min: 0, max: 999 }} value={form.amount} onChange={(e) => set({ amount: e.target.value })}
            helperText={Number(form.amount) ? "Só roda se o lead ainda estiver na etapa." : "0 = na hora"} />
          <TextField select size="small" variant="outlined" label="Unidade" value={form.unit} onChange={(e) => set({ unit: Number(e.target.value) })}>
            {Object.entries(UNITS).map(([k, l]) => <MenuItem key={k} value={Number(k)}>{l}</MenuItem>)}
          </TextField>
        </div>
        <TextField select size="small" variant="outlined" label="O que fazer" value={form.action} onChange={(e) => set({ action: e.target.value, params: { dueMinutes: 60, type: "ligar" } })}>
          {Object.entries(ACTIONS).map(([k, a]) => <MenuItem key={k} value={k}>{a.label}</MenuItem>)}
        </TextField>
        {form.action === "create_task" && (
          <>
            <TextField size="small" variant="outlined" label="Título da tarefa" value={p.title || ""} onChange={(e) => setP({ title: e.target.value })} inputProps={{ maxLength: 160 }} />
            <TextField size="small" variant="outlined" label="Anotação (opcional)" placeholder="O que o consultor não pode esquecer" value={p.note || ""} onChange={(e) => setP({ note: e.target.value })} multiline rows={2} inputProps={{ maxLength: 1000 }} />
            <div className={classes.row}>
              <TextField select size="small" variant="outlined" label="Tipo" value={p.type || "outro"} onChange={(e) => setP({ type: e.target.value })}>
                {Object.entries(TASK_TYPES).map(([k, l]) => <MenuItem key={k} value={k}>{l}</MenuItem>)}
              </TextField>
              <TextField select size="small" variant="outlined" label="Prioridade" value={p.priority || "normal"} onChange={(e) => setP({ priority: e.target.value })}>
                <MenuItem value="high">Alta</MenuItem>
                <MenuItem value="normal">Normal</MenuItem>
                <MenuItem value="low">Baixa</MenuItem>
              </TextField>
              <TextField size="small" variant="outlined" type="number" label="Prazo" inputProps={{ min: 0 }} value={due.amount} onChange={(e) => setP({ dueMinutes: (Number(e.target.value) || 0) * due.unit })} />
              <TextField select size="small" variant="outlined" label="Unidade do prazo" value={due.unit} onChange={(e) => setP({ dueMinutes: (due.amount || 1) * Number(e.target.value) })}>
                {Object.entries(UNITS).map(([k, l]) => <MenuItem key={k} value={Number(k)}>{l}</MenuItem>)}
              </TextField>
            </div>
            <small style={{ color: "var(--text-2, #64748b)" }}>A tarefa vai para o responsável pelo lead.</small>
          </>
        )}
        {form.action === "set_owner" && (
          <TextField select size="small" variant="outlined" label="Novo responsável" value={p.userId || ""} onChange={(e) => setP({ userId: e.target.value || null })} SelectProps={{ displayEmpty: true }} InputLabelProps={{ shrink: true }}>
            <MenuItem value="">O próximo do rodízio</MenuItem>
            {(ctx.users || []).filter((u) => !ctx.coordination || teamOf(form.conditions.poloId).includes(u.id)).map((u) => <MenuItem key={u.id} value={u.id}>{u.name}</MenuItem>)}
          </TextField>
        )}
        {(form.action === "add_tag" || form.action === "remove_tag") && (
          <TextField select size="small" variant="outlined" label="Etiqueta" value={p.tagId || ""} onChange={(e) => setP({ tagId: e.target.value })}>
            {(ctx.tags || []).map((t) => <MenuItem key={t.id} value={t.id}>{t.name}</MenuItem>)}
          </TextField>
        )}
        {form.action === "move_stage" && (
          <>
            <TextField select size="small" variant="outlined" label="Para a etapa" value={p.stageId || ""} onChange={(e) => setP({ stageId: e.target.value })}>
              {others.map((s) => <MenuItem key={s.id} value={s.id}>{s.name}</MenuItem>)}
            </TextField>
            <FormControlLabel control={<Switch checked={!!p.onlyIfNoReply} onChange={(e) => setP({ onlyIfNoReply: e.target.checked })} color="primary" />} label="Só se o lead não responder até lá" />
          </>
        )}
        {form.action === "run_flow" && (
          <TextField select size="small" variant="outlined" label="Fluxo" value={p.flowId || ""} onChange={(e) => setP({ flowId: e.target.value })}
            helperText="As mensagens saem pelo fluxo, na conversa aberta do lead. No número oficial, fora das 24 horas, só com modelo aprovado.">
            {(ctx.flows || []).filter((f) => f.status === "published").map((f) => <MenuItem key={f.id} value={f.id}>{f.name}</MenuItem>)}
          </TextField>
        )}
        {form.action === "add_note" && (
          <TextField size="small" variant="outlined" multiline minRows={2} label="Texto" value={p.text || ""} onChange={(e) => setP({ text: e.target.value })} inputProps={{ maxLength: 1000 }} />
        )}
        <b style={{ fontSize: 13.5, marginTop: 4 }}>{ctx.coordination ? "Só para leads (o polo é obrigatório)" : "Só para leads (opcional)"}</b>
        <div className={classes.row}>
          <TextField select size="small" variant="outlined" label="Do curso" value={form.conditions.courseId || ""} onChange={(e) => setC({ courseId: e.target.value || undefined })} SelectProps={{ displayEmpty: true }} InputLabelProps={{ shrink: true }}>
            <MenuItem value="">Qualquer curso</MenuItem>
            {(ctx.courses || []).filter((c) => c.active !== false).map((c) => <MenuItem key={c.id} value={c.id}>{c.name}</MenuItem>)}
          </TextField>
          <TextField select size="small" variant="outlined" label="Da origem" value={form.conditions.source || ""} onChange={(e) => setC({ source: e.target.value || undefined })} SelectProps={{ displayEmpty: true }} InputLabelProps={{ shrink: true }}>
            <MenuItem value="">Qualquer origem</MenuItem>
            {((ctx.options && ctx.options.sources) || []).map((s) => <MenuItem key={s} value={s}>{s}</MenuItem>)}
          </TextField>
          <TextField select size="small" variant="outlined" label="Do polo" value={form.conditions.poloId || ""} onChange={(e) => setC({ poloId: e.target.value || undefined })} SelectProps={{ displayEmpty: true }} InputLabelProps={{ shrink: true }}
            required={!!ctx.coordination} error={!!ctx.coordination && !form.conditions.poloId} inputProps={{ "aria-label": "Do polo" }}>
            {!ctx.coordination && <MenuItem value="">Qualquer polo</MenuItem>}
            {(ctx.polos || []).map((po) => <MenuItem key={po.id} value={po.id}>{po.name}</MenuItem>)}
          </TextField>
        </div>
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose}>Cancelar</Button>
        <Button variant="contained" color="primary" disableElevation onClick={save} disabled={saving || (!!ctx.coordination && !form.conditions.poloId)}>{saving ? "Salvando..." : "Salvar"}</Button>
      </DialogActions>
    </Dialog>
  );
};

const GuideDialog = ({ stage, onClose, onSaved }) => {
  const [text, setText] = useState("");
  const [saving, setSaving] = useState(false);
  useEffect(() => { if (stage) setText(stage.guide || ""); }, [stage]);
  const save = async () => {
    setSaving(true);
    try { await api.put(`/lead-stages/${stage.id}`, { guide: text }); onSaved(); } catch (err) { toastError(err); } finally { setSaving(false); }
  };
  return (
    <Dialog open={!!stage} onClose={onClose} fullWidth maxWidth="sm" aria-labelledby="guide-title">
      <DialogTitle id="guide-title">Guia da etapa · {stage ? stage.name : ""}</DialogTitle>
      <DialogContent dividers style={{ display: "grid", gap: 8 }}>
        <TextField variant="outlined" multiline minRows={4} value={text} onChange={(e) => setText(e.target.value)} inputProps={{ maxLength: 600, "aria-label": "O que fazer nesta etapa" }}
          placeholder="Ex.: confirmar o curso e o turno, enviar a grade e combinar o próximo contato." helperText={`${text.length}/600. Aparece no quadro, na ficha do lead e para a IA comercial.`} />
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose}>Cancelar</Button>
        <Button variant="contained" color="primary" disableElevation onClick={save} disabled={saving}>{saving ? "Salvando..." : "Salvar"}</Button>
      </DialogActions>
    </Dialog>
  );
};

const Automations = () => {
  const classes = useStyles();
  const history = useHistory();
  const crm = useCrmOptions();
  const funnels = activePipelines(crm.pipelines);
  const [pipelineId, setPipelineId] = usePipelineChoice(crm.pipelines);
  const funnel = pipelineId || (defaultPipeline(crm.pipelines) || {}).id || undefined;
  const [data, setData] = useState(null);
  const [failed, setFailed] = useState(false);
  const [flows, setFlows] = useState([]);
  const [polos, setPolos] = useState([]);
  const [editing, setEditing] = useState(null);
  const [guideOf, setGuideOf] = useState(null);

  const load = useCallback(() => {
    setFailed(false);
    api.get("/crm/stage-automations", { params: { pipelineId: funnel } }).then(({ data: d }) => setData(d)).catch(() => setFailed(true));
  }, [funnel]);
  useEffect(() => { load(); }, [load]);
  useEffect(() => {
    api.get("/flows").then(({ data: d }) => setFlows(Array.isArray(d) ? d : [])).catch(() => {});
    api.get("/polos").then(({ data: d }) => setPolos((Array.isArray(d) ? d : (d && d.polos) || []).filter((p) => p.active !== false))).catch(() => {});
  }, []);

  const { user } = useContext(AuthContext);
  const coordination = accessLevel(user) === "coordenacao";
  // the coordination works only with its polos (the ones whose team it belongs to)
  const ownPolos = useMemo(() => (coordination ? polos.filter((po) => (po.members || []).some((m) => Number(m.userId || (m.user && m.user.id)) === Number(user && user.id))) : polos), [coordination, polos, user]);
  const ctx = useMemo(() => ({ ...crm, allStages: crm.stages, flows, polos: ownPolos, coordination }), [crm, flows, ownPolos, coordination]);
  const byStage = (id) => ((data && data.automations) || []).filter((a) => a.stageId === id);

  const toggle = async (a) => {
    try { await api.put(`/crm/stage-automations/${a.id}`, { active: !a.active }); load(); } catch (err) { toastError(err); }
  };
  const remove = async (a) => {
    if (!(await confirmDialog({ title: "Excluir o gatilho?", message: "O que ainda está agendado por ele não acontece mais.", confirmText: "Excluir", tone: "danger" }))) return;
    try { await api.delete(`/crm/stage-automations/${a.id}`); load(); } catch (err) { toastError(err); }
  };
  const apply = async (a, stage) => {
    try {
      const { data: pre } = await api.post(`/crm/stage-automations/${a.id}/apply`, {});
      if (!pre.count) { toast.info("Nenhum lead nesta etapa se encaixa no gatilho.", { autoClose: 3500 }); return; }
      const ok = await confirmDialog({
        title: "Aplicar aos leads que já estão na etapa?",
        message: `${pre.count} lead(s) em “${stage.name}”${pre.over ? " (o limite de uma vez)" : ""} recebem este gatilho agora: ${describe(a, ctx).toLowerCase()}.`,
        confirmText: "Aplicar",
      });
      if (!ok) return;
      const { data: done } = await api.post(`/crm/stage-automations/${a.id}/apply`, { confirm: true });
      toast.success(`${done.planned} lead(s) na fila. Rodam no próximo minuto.`, { autoClose: 4000 });
      load();
    } catch (err) { toastError(err); }
  };

  const stages = (data && data.stages) || [];
  return (
    <MainContainer>
      <MainHeader>
        <button type="button" onClick={() => (history.length > 1 ? history.goBack() : history.push("/crm"))} aria-label="Voltar" style={{ display: "inline-flex", alignItems: "center", gap: 6, border: 0, background: "transparent", color: "inherit", cursor: "pointer", fontFamily: "inherit", fontSize: 14, padding: "6px 8px 6px 0" }}><ArrowLeft size={18} />Voltar</button>
        <Title>Automatizar o funil</Title>
      </MainHeader>
      <div className={classes.bar}>
        <p className={classes.hint}>Cada etapa tem os seus gatilhos: quando o lead entra, na hora ou depois de um tempo parado nela. Mensagens saem por um fluxo publicado.</p>
        {funnels.length > 1 && (
          <TextField select size="small" variant="outlined" label="Funil" value={funnel || ""} onChange={(e) => setPipelineId(e.target.value)} style={{ minWidth: 170 }}>
            {funnels.map((f) => <MenuItem key={f.id} value={f.id}>{f.name}</MenuItem>)}
          </TextField>
        )}
      </div>
      {failed ? (
        <ErrorState title="Não foi possível carregar as automações" text="Confira a conexão e tente de novo." onRetry={load} compact />
      ) : data === null ? (
        <div className={classes.empty}>Carregando as etapas...</div>
      ) : stages.length === 0 ? (
        <div className={classes.empty}>Este funil ainda não tem etapas. Crie as etapas em CRM, Configurações.</div>
      ) : (
        <div className={classes.grid}>
          {stages.map((s) => (
            <Paper key={s.id} variant="outlined" className={classes.col}>
              <div className={classes.colHead}>
                <span className={classes.dot} style={{ background: s.color || "#94a3b8" }} aria-hidden="true" />
                <span className={classes.colName}>{s.name}</span>
                <Chip size="small" label={byStage(s.id).length} aria-label={`${byStage(s.id).length} gatilhos`} />
              </div>
              <div className={classes.guide}>
                <BookOpen size={14} aria-hidden="true" style={{ marginTop: 2, flex: "0 0 auto" }} />
                <span className={classes.guideText}>{s.guide || "Sem guia. Escreva o que fazer nesta etapa."}</span>
                <Tooltip title="Editar o guia da etapa"><IconButton size="small" aria-label={`Editar o guia de ${s.name}`} onClick={() => setGuideOf(s)}><Pencil size={14} /></IconButton></Tooltip>
              </div>
              {byStage(s.id).map((a) => {
                const Icon = (ACTIONS[a.action] || {}).icon || Play;
                return (
                  <div key={a.id} className={`${classes.card} ${a.active ? "" : classes.cardOff}`}>
                    <div className={classes.cardHead}>
                      <Icon size={16} aria-hidden="true" />
                      <span className={classes.cardTitle}>{describe(a, ctx)}</span>
                    </div>
                    <span className={classes.cardSub}>
                      {a.when === "created" ? "Lead criado nesta etapa" : "Ao entrar"}, {waitText(a.delayMinutes)}
                      {a.conditions && Object.keys(a.conditions).length ? " · com condições" : ""}
                    </span>
                    <span className={classes.cardSub}>
                      {a.runCount ? `Rodou ${a.runCount} ${a.runCount === 1 ? "vez" : "vezes"}` : "Ainda não rodou"}{a.waiting ? ` · ${a.waiting} na fila` : ""}
                    </span>
                    <div className={classes.cardFoot}>
                      <Switch size="small" color="primary" checked={!!a.active} onChange={() => toggle(a)} inputProps={{ "aria-label": a.active ? "Desligar o gatilho" : "Ligar o gatilho" }} />
                      <span style={{ flex: 1 }} />
                      <Tooltip title="Aplicar aos que já estão nesta etapa"><span><IconButton size="small" className={classes.small} aria-label="Aplicar aos que já estão nesta etapa" disabled={!a.active} onClick={() => apply(a, s)}><Play size={15} /></IconButton></span></Tooltip>
                      <Tooltip title="Editar"><IconButton size="small" className={classes.small} aria-label="Editar o gatilho" onClick={() => setEditing({ value: a, stage: s })}><Pencil size={15} /></IconButton></Tooltip>
                      <Tooltip title="Excluir"><IconButton size="small" className={classes.small} aria-label="Excluir o gatilho" onClick={() => remove(a)}><Trash2 size={15} /></IconButton></Tooltip>
                    </div>
                  </div>
                );
              })}
              <Button variant="outlined" className={classes.add} startIcon={<Plus size={15} />} onClick={() => setEditing({ value: null, stage: s })}>Adicionar gatilho</Button>
            </Paper>
          ))}
        </div>
      )}
      <AutomationDialog open={!!editing} value={editing && editing.value} stage={editing && editing.stage} ctx={ctx}
        onClose={() => setEditing(null)} onSaved={() => { setEditing(null); toast.success("Gatilho salvo.", { autoClose: 2500 }); load(); }} />
      <GuideDialog stage={guideOf} onClose={() => setGuideOf(null)} onSaved={() => { setGuideOf(null); load(); }} />
    </MainContainer>
  );
};

export default Automations;
