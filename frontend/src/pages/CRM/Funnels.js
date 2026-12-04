import React, { useCallback, useEffect, useState } from "react";
import { Button, Chip, Dialog, DialogActions, DialogContent, DialogTitle, MenuItem, Paper, Switch, TextField, makeStyles } from "@material-ui/core";
import { Plus, Pencil, Trash2, LayoutGrid } from "lucide-react";

import api from "../../services/api";
import toastError from "../../errors/toastError";
import { ErrorState } from "../../components/ui";
import { confirmDialog } from "../../components/ConfirmDialog";
import { CardDialog } from "./CardKit";
import BrandLoader from "../../components/BrandLoader";

// CRM > Configurações > Funis: more than one funnel (Graduação, Pós-graduação, Técnico, Rematrícula...). Each funnel has its own columns
// (Etapas do funil). A new lead goes to the funnel of the level of its course; the default funnel takes all the others.
const useStyles = makeStyles((theme) => ({
  wrap: { flex: 1, overflowY: "auto", display: "grid", gap: 12, alignContent: "start", padding: theme.spacing(0.5, 0, 2), ...theme.scrollbarStyles },
  card: { padding: theme.spacing(2), borderRadius: 12, display: "grid", gap: 10, minWidth: 0 },
  head: { display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" },
  title: { margin: 0, fontSize: 16, fontWeight: 700, flex: 1, minWidth: 0 },
  hint: { margin: 0, fontSize: 13, color: theme.palette.text.secondary },
  row: { display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", padding: "8px 10px", border: `1px solid ${theme.palette.divider}`, borderRadius: 10, minWidth: 0 },
  name: { fontWeight: 600, flex: 1, minWidth: 160, overflowWrap: "anywhere" },
  muted: { fontSize: 12.5, color: theme.palette.text.secondary, fontWeight: 400 },
  btn: { height: 40, whiteSpace: "nowrap" },
  icon: { minWidth: 36, height: 36, padding: 0 },
}));

const FunnelDialog = ({ open, funnel, levels, onClose, onSaved }) => {
  const [name, setName] = useState("");
  const [picked, setPicked] = useState([]);
  const [saving, setSaving] = useState(false);
  useEffect(() => { if (open) { setName(funnel ? funnel.name : ""); setPicked(funnel ? funnel.courseLevels || [] : []); } }, [open, funnel]);
  const save = async () => {
    setSaving(true);
    try {
      if (funnel) await api.put(`/crm/pipelines/${funnel.id}`, { name, courseLevels: picked });
      else await api.post("/crm/pipelines", { name, courseLevels: picked });
      onSaved();
    } catch (err) { toastError(err); } finally { setSaving(false); }
  };
  return (
    <Dialog open={open} onClose={onClose} fullWidth maxWidth="sm" aria-labelledby="funnel-title">
      <DialogTitle id="funnel-title">{funnel ? "Editar funil" : "Novo funil"}</DialogTitle>
      <DialogContent dividers style={{ display: "grid", gap: 4 }}>
        <TextField variant="outlined" margin="dense" label="Nome do funil" value={name} required autoFocus inputProps={{ maxLength: 60 }}
          placeholder="Ex.: Pós-graduação" onChange={(e) => { const v = e.target.value; setName(v); }} />
        {!(funnel && funnel.isDefault) && (
          <TextField select variant="outlined" margin="dense" label="Leads de cursos destes níveis entram aqui" value={picked}
            onChange={(e) => { const v = e.target.value; setPicked(v); }} InputLabelProps={{ shrink: true }}
            SelectProps={{ multiple: true, displayEmpty: true, renderValue: (v) => (v.length ? v.join(", ") : "Nenhum (só quem for movido para cá)") }}
            helperText="Quando o curso do lead é de um desses níveis, ele entra neste funil. Os outros ficam no funil padrão.">
            {levels.map((l) => <MenuItem key={l} value={l}>{l}</MenuItem>)}
          </TextField>
        )}
        {!funnel && <p style={{ margin: "8px 0 0", fontSize: 13 }}>O funil novo começa com as etapas Novo lead, Em atendimento, Proposta / negociação, Matrícula em andamento, Matriculado e Sem interesse. Ajuste em “Etapas do funil”.</p>}
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose} disabled={saving}>Cancelar</Button>
        <Button variant="contained" color="primary" disableElevation onClick={save} disabled={saving || !name.trim()}>{saving ? "Salvando..." : "Salvar"}</Button>
      </DialogActions>
    </Dialog>
  );
};

const Funnels = ({ levels }) => {
  const classes = useStyles();
  const [list, setList] = useState(null);
  const [failed, setFailed] = useState(false);
  const [editing, setEditing] = useState(null);
  const [cardFor, setCardFor] = useState(null);
  const load = useCallback(() => {
    setFailed(false);
    api.get("/crm/pipelines").then(({ data }) => setList(data || [])).catch(() => setFailed(true));
  }, []);
  useEffect(() => { load(); }, [load]);
  const toggle = async (f) => {
    try { await api.put(`/crm/pipelines/${f.id}`, { active: !f.active }); load(); } catch (err) { toastError(err); }
  };
  const remove = async (f) => {
    if (!(await confirmDialog({ title: "Excluir o funil?", message: `“${f.name}” e as etapas dele saem do CRM. Só dá para excluir um funil sem leads.`, confirmText: "Excluir", tone: "danger" }))) return;
    try { await api.delete(`/crm/pipelines/${f.id}`); load(); } catch (err) { toastError(err); }
  };
  if (failed) return <ErrorState title="Não foi possível carregar os funis" onRetry={load} />;
  if (list === null) return <BrandLoader size={28} />;
  return (
    <div className={classes.wrap}>
      <Paper variant="outlined" className={classes.card}>
        <div className={classes.head}>
          <h3 className={classes.title}>Funis</h3>
          <Button className={classes.btn} variant="contained" color="primary" disableElevation startIcon={<Plus size={16} />} onClick={() => setEditing({})}>Novo funil</Button>
        </div>
        <p className={classes.hint}>Cada funil tem as suas etapas. O lead entra no funil do nível do curso dele e pode ser movido de um funil para outro pela ficha. No ícone do cartão, escolha o que os cartões do funil mostram.</p>
        {list.map((f) => (
          <div key={f.id} className={classes.row} style={f.active ? undefined : { opacity: 0.6 }}>
            <span className={classes.name}>
              {f.name}{f.isDefault ? <span className={classes.muted}> · padrão</span> : null}<br />
              <span className={classes.muted}>{f.leads} {f.leads === 1 ? "lead" : "leads"}{(f.courseLevels || []).length ? ` · ${f.courseLevels.join(", ")}` : f.isDefault ? " · todos os outros cursos" : ""}</span>
            </span>
            {f.isDefault ? <Chip size="small" label="Padrão" /> : (
              <Switch size="small" color="primary" checked={!!f.active} onChange={() => toggle(f)} inputProps={{ "aria-label": f.active ? `Desligar ${f.name}` : `Ligar ${f.name}` }} />
            )}
            <Button className={classes.icon} aria-label={`Escolher o que o cartão de ${f.name} mostra`} title="Cartão do funil" onClick={() => setCardFor(f)}><LayoutGrid size={16} /></Button>
            <Button className={classes.icon} aria-label={`Editar ${f.name}`} title="Editar" onClick={() => setEditing(f)}><Pencil size={16} /></Button>
            {!f.isDefault && <Button className={classes.icon} aria-label={`Excluir ${f.name}`} title="Excluir" onClick={() => remove(f)}><Trash2 size={16} /></Button>}
          </div>
        ))}
      </Paper>
      <CardDialog funnel={cardFor} onClose={() => setCardFor(null)} onSaved={load} />
      <FunnelDialog open={!!editing} funnel={editing && editing.id ? editing : null} levels={levels} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); load(); }} />
    </div>
  );
};

export default Funnels;
