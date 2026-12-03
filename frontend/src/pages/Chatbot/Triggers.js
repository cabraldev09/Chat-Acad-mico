import React, { useCallback, useEffect, useState } from "react";
import { toast } from "react-toastify";
import { Button, Chip, Dialog, DialogActions, DialogContent, DialogTitle, IconButton, ListSubheader, MenuItem, Paper, Switch, TextField, Tooltip, Typography, makeStyles } from "@material-ui/core";
import { Pencil, Plus, Trash2, Zap } from "lucide-react";

import ConfirmationModal from "../../components/ConfirmationModal";
import api from "../../services/api";
import toastError from "../../errors/toastError";
import { fetchAllUsersPage } from "../../utils/fetchAllUsers";

const useStyles = makeStyles((theme) => ({
  intro: { color: theme.palette.text.secondary, fontSize: 14, maxWidth: 760, marginBottom: theme.spacing(2) },
  head: { display: "grid", gridTemplateColumns: "70px minmax(140px,1.2fr) minmax(180px,1.4fr) minmax(160px,1.2fr) 90px 80px", gap: 12, padding: "10px 16px", fontSize: 12.5, fontWeight: 600, color: theme.palette.text.secondary, [theme.breakpoints.down("sm")]: { display: "none" } },
  row: { display: "grid", gridTemplateColumns: "70px minmax(140px,1.2fr) minmax(180px,1.4fr) minmax(160px,1.2fr) 90px 80px", gap: 12, alignItems: "center", padding: "12px 16px", borderTop: theme.border.divider, fontSize: 14, [theme.breakpoints.down("sm")]: { gridTemplateColumns: "1fr auto", rowGap: 4 } },
  hint: { fontSize: 12.5, color: theme.palette.text.secondary },
  empty: { textAlign: "center", color: theme.palette.text.secondary, padding: theme.spacing(5, 2) },
  days: { display: "flex", flexWrap: "wrap", gap: 6, margin: "8px 0 4px" },
  fieldLabel: { fontSize: 12.5, color: theme.palette.text.secondary, marginTop: 8 },
}));

const WEEKDAYS = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];
// required parts of a trigger: no "(opcional)" in the label
const REQUIRED_KINDS = ["choice", "date", "time", "weekdays"];

// "Toda semana (Seg, Qua) às 09:00" / "Em 07/12/2026 às 09:00"
const scheduleText = (c) => {
  if (!c || !c.time) return "";
  if (c.mode === "weekly") return `Toda semana (${(c.weekdays || []).map((d) => WEEKDAYS[d]).join(", ")}) às ${c.time}`;
  return c.date ? `Em ${c.date.split("-").reverse().join("/")} às ${c.time}` : "";
};

const TriggerDialog = ({ open, onClose, trigger, events, flows, lists, onSaved }) => {
  const classes = useStyles();
  const [f, setF] = useState({ name: "", event: "", flowId: "", config: {} });
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!open) return;
    setF(trigger ? { name: trigger.name, event: trigger.event, flowId: trigger.flowId || "", config: trigger.config || {} } : { name: "", event: "", flowId: "", config: {} });
  }, [open, trigger]);
  const event = events.find((e) => e.key === f.event);
  // a filter that depends on another one ("Dia" only when it runs once) follows its value, or the default of that filter
  const valueOf = (key) => {
    const def = event && (event.filters || []).find((x) => x.key === key);
    const v = f.config[key];
    return v === undefined || v === null || v === "" ? (def && def.defaultValue) || "" : v;
  };
  const visible = (flt) => !flt.showWhen || flt.showWhen.values.includes(String(valueOf(flt.showWhen.key)));
  const save = async () => {
    setBusy(true);
    try {
      const body = { name: f.name || (event ? event.label : "Gatilho"), event: f.event, flowId: f.flowId, config: f.config };
      if (trigger) await api.put(`/automation-triggers/${trigger.id}`, body);
      else await api.post("/automation-triggers", body);
      toast.success("Gatilho salvo.");
      onSaved();
    } catch (e) { toastError(e); }
    setBusy(false);
  };
  const groups = [...new Set(events.map((e) => e.group))];
  return (
    <Dialog open={open} onClose={onClose} maxWidth="sm" fullWidth>
      <DialogTitle>{trigger ? "Editar gatilho" : "Novo gatilho"}</DialogTitle>
      <DialogContent>
        <TextField fullWidth size="small" variant="outlined" margin="dense" label="Nome" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} InputLabelProps={{ shrink: true }} placeholder="Ex.: Boas-vindas ao novo contato" />
        <TextField select fullWidth size="small" variant="outlined" margin="dense" label="Quando isso acontecer" value={f.event} onChange={(e) => setF({ ...f, event: e.target.value, config: {} })} InputLabelProps={{ shrink: true }}>
          {groups.reduce((out, g) => [
            ...out,
            <ListSubheader key={`g-${g}`}>{g}</ListSubheader>,
            ...events.filter((e) => e.group === g).map((e) => (
              <MenuItem key={e.key} value={e.key} disabled={!e.available}>
                <span>{e.label}{!e.available && <span style={{ display: "block", fontSize: 11.5, opacity: 0.75 }}>{e.note}</span>}</span>
              </MenuItem>
            )),
          ], [])}
        </TextField>
        {event && event.available && event.note && <div className={classes.fieldLabel}>{event.note}</div>}
        {event && (event.filters || []).filter(visible).map((flt) => {
          const label = REQUIRED_KINDS.includes(flt.kind) ? flt.label : `${flt.label} (opcional)`;
          const set = (value) => setF({ ...f, config: { ...f.config, [flt.key]: value } });
          if (flt.kind === "text") return <TextField key={flt.key} fullWidth size="small" variant="outlined" margin="dense" label={label} value={f.config[flt.key] || ""} onChange={(e) => set(e.target.value)} InputLabelProps={{ shrink: true }} />;
          if (flt.kind === "date" || flt.kind === "time") return <TextField key={flt.key} type={flt.kind} fullWidth size="small" variant="outlined" margin="dense" label={label} value={f.config[flt.key] || ""} onChange={(e) => set(e.target.value)} InputLabelProps={{ shrink: true }} />;
          if (flt.kind === "choice") {
            return (
              <TextField key={flt.key} select fullWidth size="small" variant="outlined" margin="dense" label={label} value={valueOf(flt.key)} onChange={(e) => set(e.target.value)} InputLabelProps={{ shrink: true }}>
                {(flt.options || []).map((o) => <MenuItem key={o.value} value={o.value}>{o.label}</MenuItem>)}
              </TextField>
            );
          }
          if (flt.kind === "weekdays") {
            const days = Array.isArray(f.config[flt.key]) ? f.config[flt.key] : [];
            const toggle = (d) => set(days.includes(d) ? days.filter((x) => x !== d) : [...days, d].sort());
            return (
              <div key={flt.key}>
                <div className={classes.fieldLabel}>{label}</div>
                <div className={classes.days} role="group" aria-label={label}>
                  {WEEKDAYS.map((name, d) => <Chip key={name} label={name} clickable color={days.includes(d) ? "primary" : "default"} variant={days.includes(d) ? "default" : "outlined"} onClick={() => toggle(d)} aria-pressed={days.includes(d)} />)}
                </div>
              </div>
            );
          }
          const options = { stage: lists.stages, tag: lists.tags, user: lists.users, course: lists.courses, polo: lists.polos }[flt.kind] || [];
          return (
            <TextField key={flt.key} select fullWidth size="small" variant="outlined" margin="dense" label={label} value={f.config[flt.key] || ""} onChange={(e) => set(e.target.value)} InputLabelProps={{ shrink: true }}>
              <MenuItem value="">Qualquer</MenuItem>
              {options.map((x) => <MenuItem key={x.id} value={x.id}>{x.name}</MenuItem>)}
            </TextField>
          );
        })}
        <TextField select fullWidth size="small" variant="outlined" margin="dense" label="Executar o fluxo" value={f.flowId} onChange={(e) => setF({ ...f, flowId: e.target.value })} InputLabelProps={{ shrink: true }}>
          {flows.map((fl) => <MenuItem key={fl.id} value={fl.id}>{fl.name}{fl.status !== "published" ? " (rascunho: publique para valer)" : ""}</MenuItem>)}
        </TextField>
        <div style={{ fontSize: 12.5, opacity: 0.75, marginTop: 8 }}>O fluxo roda na conversa aberta da pessoa. Se ela não tiver uma conversa aberta, nada é enviado. O mesmo gatilho não repete na mesma conversa em menos de 10 minutos.</div>
      </DialogContent>
      <DialogActions>
        <Button variant="outlined" color="secondary" onClick={onClose}>Cancelar</Button>
        <Button variant="contained" color="primary" onClick={save} disabled={busy || !f.event || !f.flowId}>Salvar</Button>
      </DialogActions>
    </Dialog>
  );
};

const Triggers = ({ flows }) => {
  const classes = useStyles();
  const [rows, setRows] = useState(null);
  const [events, setEvents] = useState([]);
  const [lists, setLists] = useState({ stages: [], tags: [], users: [], courses: [], polos: [] });
  const [edit, setEdit] = useState(null); // null | {} (new) | trigger
  const [del, setDel] = useState(null);

  const load = useCallback(() => api.get("/automation-triggers").then(({ data }) => setRows(data)).catch((e) => { toastError(e); setRows([]); }), []);
  useEffect(() => {
    load();
    api.get("/automation-events").then(({ data }) => setEvents(data)).catch(() => undefined);
    api.get("/lead-stages").then(({ data }) => setLists((l) => ({ ...l, stages: data }))).catch(() => undefined);
    api.get("/tags").then(({ data }) => setLists((l) => ({ ...l, tags: Array.isArray(data) ? data : data.tags || [] }))).catch(() => undefined);
    fetchAllUsersPage().then(({ data }) => setLists((l) => ({ ...l, users: data.users || [] }))).catch(() => undefined);
    api.get("/courses").then(({ data }) => setLists((l) => ({ ...l, courses: (Array.isArray(data) ? data : []).filter((c) => c.active !== false) }))).catch(() => undefined);
    api.get("/polos").then(({ data }) => setLists((l) => ({ ...l, polos: (Array.isArray(data) ? data : (data && data.polos) || []).filter((p) => p.active !== false) }))).catch(() => undefined);
  }, [load]);

  const toggle = async (t) => { try { await api.put(`/automation-triggers/${t.id}`, { active: !t.active }); load(); } catch (e) { toastError(e); } };
  const remove = async () => { try { await api.delete(`/automation-triggers/${del.id}`); setDel(null); toast.success("Gatilho excluído."); load(); } catch (e) { toastError(e); } };

  return (
    <>
      <div className={classes.intro}>Um gatilho liga um acontecimento do sistema a um fluxo: quando um novo contato chega, uma etiqueta é colocada, o lead muda de etapa, a matrícula é confirmada ou chega o dia e a hora marcados, o fluxo escolhido roda sozinho na conversa da pessoa.</div>
      <div style={{ marginBottom: 12 }}><Button variant="contained" color="primary" startIcon={<Plus size={16} />} onClick={() => setEdit({})}>Novo gatilho</Button></div>
      <Paper variant="outlined" style={{ borderRadius: 16, overflow: "hidden" }}>
        <div className={classes.head}><span>Ativo</span><span>Nome</span><span>Quando isso acontece</span><span>Executar o fluxo</span><span>Execuções</span><span /></div>
        {rows === null && <div className={classes.empty}>Carregando gatilhos...</div>}
        {rows && rows.length === 0 && <div className={classes.empty}><Zap size={32} style={{ opacity: 0.6 }} /><div style={{ fontWeight: 700, margin: "6px 0 2px" }}>Nenhum gatilho ainda</div>Crie o primeiro, por exemplo “Novo contato → Boas-vindas”.</div>}
        {(rows || []).map((t) => (
          <div key={t.id} className={classes.row}>
            <span><Switch size="small" color="primary" checked={t.active} onChange={() => toggle(t)} inputProps={{ "aria-label": "Ativar ou pausar" }} /></span>
            <span style={{ fontWeight: 600 }}>{t.name}</span>
            <span>{t.eventLabel}{t.event === "datetime" && scheduleText(t.config) && <span className={classes.hint} style={{ display: "block" }}>{scheduleText(t.config)}</span>}</span>
            <span>{t.flowName ? <>{t.flowName}{!t.flowPublished && <Typography component="span" className={classes.hint}> · rascunho</Typography>}</> : <span className={classes.hint}>sem fluxo</span>}</span>
            <span className={classes.hint} title={t.lastRunAt ? `Última vez: ${new Date(t.lastRunAt).toLocaleString("pt-BR")}` : "Ainda não rodou"}>{t.runCount}</span>
            <span style={{ display: "flex" }}>
              <Tooltip title="Editar"><IconButton size="small" onClick={() => setEdit(t)} aria-label="Editar"><Pencil size={16} /></IconButton></Tooltip>
              <Tooltip title="Excluir"><IconButton size="small" onClick={() => setDel(t)} aria-label="Excluir"><Trash2 size={16} /></IconButton></Tooltip>
            </span>
          </div>
        ))}
      </Paper>
      <TriggerDialog open={!!edit} onClose={() => setEdit(null)} trigger={edit && edit.id ? edit : null} events={events} flows={flows} lists={lists} onSaved={() => { setEdit(null); load(); }} />
      <ConfirmationModal open={!!del} onClose={() => setDel(null)} title={`Excluir o gatilho “${del ? del.name : ""}”?`} onConfirm={remove}>O fluxo não é apagado; só deixa de rodar por este acontecimento.</ConfirmationModal>
    </>
  );
};

export default Triggers;
