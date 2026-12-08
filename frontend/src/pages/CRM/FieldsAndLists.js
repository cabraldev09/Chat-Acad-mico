import React, { useCallback, useEffect, useState } from "react";
import { Button, Chip, Dialog, DialogActions, DialogContent, DialogTitle, MenuItem, Paper, Switch, TextField, makeStyles } from "@material-ui/core";
import { Plus, Pencil, Trash2 } from "lucide-react";

import api from "../../services/api";
import toastError from "../../errors/toastError";
import { ErrorState } from "../../components/ui";
import { confirmDialog } from "../../components/ConfirmDialog";
import { FIELD_TYPE_LABEL } from "./CustomFields";
import BrandLoader from "../../components/BrandLoader";

// CRM > Configurações > Campos e listas: the fields the management adds to the lead (some required to enter a stage) and the
// lists of reasons of loss and sources. An item of a list is never renamed (the leads record its text): it is hidden or, when
// the management added it, removed.
const useStyles = makeStyles((theme) => ({
  wrap: { flex: 1, overflowY: "auto", display: "grid", gap: 12, alignContent: "start", padding: theme.spacing(0.5, 0, 2), ...theme.scrollbarStyles },
  card: { padding: theme.spacing(2), borderRadius: 12, display: "grid", gap: 10, minWidth: 0 },
  head: { display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" },
  title: { margin: 0, fontSize: 16, fontWeight: 700, flex: 1, minWidth: 0 },
  hint: { margin: 0, fontSize: 13, color: theme.palette.text.secondary },
  row: { display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", padding: "8px 10px", border: `1px solid ${theme.palette.divider}`, borderRadius: 10, minWidth: 0 },
  name: { fontWeight: 600, flex: 1, minWidth: 140, overflowWrap: "anywhere" },
  muted: { fontSize: 12.5, color: theme.palette.text.secondary },
  lists: { display: "grid", gap: 12, gridTemplateColumns: "1fr 1fr", [theme.breakpoints.down("sm")]: { gridTemplateColumns: "1fr" } },
  add: { display: "flex", gap: 8, alignItems: "stretch", "& .MuiOutlinedInput-root": { height: 40 } },
  btn: { height: 40, whiteSpace: "nowrap" },
  icon: { minWidth: 36, height: 36, padding: 0 },
}));

const EMPTY = { name: "", type: "text", options: "", group: "", requiredStageIds: [] };

const FieldDialog = ({ open, field, stages, onClose, onSaved }) => {
  const [v, setV] = useState(EMPTY);
  const [saving, setSaving] = useState(false);
  useEffect(() => {
    if (!open) return;
    setV(field ? { name: field.name, type: field.type, options: (field.options || []).join("\n"), group: field.group || "", requiredStageIds: field.requiredStageIds || [] } : EMPTY);
  }, [open, field]);
  const isList = v.type === "select" || v.type === "multi";
  const save = async () => {
    setSaving(true);
    try {
      const body = { name: v.name, options: v.options.split("\n"), group: v.group, requiredStageIds: v.requiredStageIds };
      if (field) await api.put(`/crm/lead-fields/${field.id}`, body);
      else await api.post("/crm/lead-fields", { ...body, type: v.type });
      onSaved();
    } catch (err) { toastError(err); } finally { setSaving(false); }
  };
  const set = (k) => (e) => { const value = e.target.value; setV((cur) => ({ ...cur, [k]: value })); };
  return (
    <Dialog open={open} onClose={onClose} fullWidth maxWidth="sm" aria-labelledby="field-title">
      <DialogTitle id="field-title">{field ? "Editar campo" : "Novo campo do lead"}</DialogTitle>
      <DialogContent dividers style={{ display: "grid", gap: 4 }}>
        <TextField variant="outlined" margin="dense" label="Nome do campo" value={v.name} onChange={set("name")} required autoFocus inputProps={{ maxLength: 80 }} placeholder="Ex.: Já tem graduação?" />
        <TextField select variant="outlined" margin="dense" label="Tipo" value={v.type} onChange={set("type")} disabled={!!field}
          helperText={field ? "O tipo não muda depois de criado (os leads já guardam valores nele)." : ""}>
          {Object.entries(FIELD_TYPE_LABEL).map(([k, label]) => <MenuItem key={k} value={k}>{label}</MenuItem>)}
        </TextField>
        {isList && (
          <TextField variant="outlined" margin="dense" label="Opções (uma por linha)" value={v.options} onChange={set("options")} multiline minRows={3} required
            helperText="Pelo menos duas opções." />
        )}
        <TextField variant="outlined" margin="dense" label="Grupo (opcional)" value={v.group} onChange={set("group")} inputProps={{ maxLength: 60 }}
          helperText="Os campos do mesmo grupo aparecem juntos na ficha do lead. Vazio = Mais informações." />
        <TextField select variant="outlined" margin="dense" label="Obrigatório para entrar nas etapas" value={v.requiredStageIds}
          onChange={(e) => { const value = e.target.value; setV((cur) => ({ ...cur, requiredStageIds: value })); }}
          SelectProps={{ multiple: true, renderValue: (ids) => stages.filter((s) => ids.includes(s.id)).map((s) => s.name).join(", ") || "Nenhuma" }}
          InputLabelProps={{ shrink: true }}
          helperText="Mover o lead para uma dessas etapas pede este campo antes.">
          {stages.map((s) => <MenuItem key={s.id} value={s.id}>{s.name}</MenuItem>)}
        </TextField>
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose} disabled={saving}>Cancelar</Button>
        <Button variant="contained" color="primary" disableElevation onClick={save} disabled={saving || !v.name.trim() || (isList && v.options.split("\n").filter((x) => x.trim()).length < 2)}>
          {saving ? "Salvando..." : "Salvar"}
        </Button>
      </DialogActions>
    </Dialog>
  );
};

const ListCard = ({ title, hint, list, items, onChanged }) => {
  const classes = useStyles();
  const [value, setValue] = useState("");
  const [busy, setBusy] = useState(false);
  const add = async () => {
    if (!value.trim()) return;
    setBusy(true);
    try { await api.post(`/crm/lists/${list}`, { value }); setValue(""); onChanged(); } catch (err) { toastError(err); } finally { setBusy(false); }
  };
  const toggle = async (item) => {
    try { await api.put(`/crm/list-items/${item.id}`, { active: !item.active }); onChanged(); } catch (err) { toastError(err); }
  };
  // a reason of loss may ask for a written note when it is chosen
  const toggleNote = async (item) => {
    try { await api.put(`/crm/list-items/${item.id}`, { requireNote: !item.requireNote }); onChanged(); } catch (err) { toastError(err); }
  };
  const remove = async (item) => {
    if (!(await confirmDialog({ title: "Excluir o item?", message: `“${item.value}” sai da lista. Os leads que já têm esse valor continuam com ele.`, confirmText: "Excluir", tone: "danger" }))) return;
    try { await api.delete(`/crm/list-items/${item.id}`); onChanged(); } catch (err) { toastError(err); }
  };
  return (
    <Paper variant="outlined" className={classes.card}>
      <div className={classes.head}><h3 className={classes.title}>{title}</h3></div>
      <p className={classes.hint}>{hint}</p>
      <div className={classes.add}>
        <TextField variant="outlined" size="small" fullWidth placeholder="Novo item" value={value} inputProps={{ maxLength: 80, "aria-label": `Novo item em ${title}` }}
          onChange={(e) => { const v = e.target.value; setValue(v); }} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); add(); } }} />
        <Button className={classes.btn} variant="outlined" color="primary" startIcon={<Plus size={16} />} onClick={add} disabled={busy || !value.trim()}>Adicionar</Button>
      </div>
      {items.map((item) => (
        <div key={item.id} className={classes.row} style={item.active ? undefined : { opacity: 0.6 }}>
          <span className={classes.name}>{item.value}</span>
          {item.system && <span className={classes.muted}>do sistema</span>}
          {list === "lostReasons" && (
            <label style={{ display: "inline-flex", alignItems: "center", gap: 2, fontSize: 12.5 }}>
              <Switch size="small" color="primary" checked={!!item.requireNote} onChange={() => toggleNote(item)} inputProps={{ "aria-label": `Pedir justificativa em ${item.value}` }} />
              Pede justificativa
            </label>
          )}
          <label style={{ display: "inline-flex" }}><Switch size="small" color="primary" checked={!!item.active} onChange={() => toggle(item)} inputProps={{ "aria-label": item.active ? `Ocultar ${item.value}` : `Mostrar ${item.value}` }} /></label>
          {!item.system && <Button className={classes.icon} aria-label={`Excluir ${item.value}`} title="Excluir" onClick={() => remove(item)}><Trash2 size={16} /></Button>}
        </div>
      ))}
    </Paper>
  );
};

const FieldsAndLists = () => {
  const classes = useStyles();
  const [fields, setFields] = useState(null);
  const [lists, setLists] = useState(null);
  const [stages, setStages] = useState([]);
  const [failed, setFailed] = useState(false);
  const [editing, setEditing] = useState(null);
  const load = useCallback(() => {
    setFailed(false);
    Promise.all([api.get("/crm/lead-fields"), api.get("/crm/lists"), api.get("/lead-stages")])
      .then(([f, l, s]) => { setFields(f.data || []); setLists(l.data || {}); setStages(s.data || []); })
      .catch(() => setFailed(true));
  }, []);
  useEffect(() => { load(); }, [load]);
  const toggleField = async (f) => {
    try { await api.put(`/crm/lead-fields/${f.id}`, { active: !f.active }); load(); } catch (err) { toastError(err); }
  };
  const removeField = async (f) => {
    if (!(await confirmDialog({ title: "Excluir o campo?", message: `“${f.name}” sai da ficha dos leads e deixa de ser pedido nas etapas. Os valores já preenchidos ficam guardados.`, confirmText: "Excluir", tone: "danger" }))) return;
    try { await api.delete(`/crm/lead-fields/${f.id}`); load(); } catch (err) { toastError(err); }
  };
  if (failed) return <ErrorState title="Não foi possível carregar os campos e listas" onRetry={load} />;
  if (fields === null) return <BrandLoader size={28} />;
  const stageName = (id) => (stages.find((s) => s.id === id) || {}).name;
  return (
    <div className={classes.wrap}>
      <Paper variant="outlined" className={classes.card}>
        <div className={classes.head}>
          <h3 className={classes.title}>Campos do lead</h3>
          <Button className={classes.btn} variant="contained" color="primary" disableElevation startIcon={<Plus size={16} />} onClick={() => setEditing({})}>Novo campo</Button>
        </div>
        <p className={classes.hint}>Informações que a instituição quer em todo lead, além das que já existem. Um campo pode ser obrigatório para mover o lead para uma etapa.</p>
        {fields.length === 0 ? (
          <p className={classes.muted}>Nenhum campo criado. Ex.: “Já tem graduação?”, “Turno do trabalho”, “Como conheceu”.</p>
        ) : fields.map((f) => (
          <div key={f.id} className={classes.row} style={f.active ? undefined : { opacity: 0.6 }}>
            <span className={classes.name}>{f.name}<br /><span className={classes.muted}>{FIELD_TYPE_LABEL[f.type] || f.type}{f.group ? ` · ${f.group}` : ""}</span></span>
            {(f.requiredStageIds || []).map((id) => stageName(id) && <Chip key={id} size="small" label={`Obrigatório em ${stageName(id)}`} />)}
            <label style={{ display: "inline-flex" }}><Switch size="small" color="primary" checked={!!f.active} onChange={() => toggleField(f)} inputProps={{ "aria-label": f.active ? `Ocultar ${f.name}` : `Mostrar ${f.name}` }} /></label>
            <Button className={classes.icon} aria-label={`Editar ${f.name}`} title="Editar" onClick={() => setEditing(f)}><Pencil size={16} /></Button>
            <Button className={classes.icon} aria-label={`Excluir ${f.name}`} title="Excluir" onClick={() => removeField(f)}><Trash2 size={16} /></Button>
          </div>
        ))}
      </Paper>
      <div className={classes.lists}>
        <ListCard title="Motivos de perda" list="lostReasons" items={(lists && lists.lostReasons) || []} onChanged={load}
          hint="Aparecem ao marcar um lead como perdido. Os do sistema podem ser ocultados, não excluídos. Com “Pede justificativa”, a pessoa precisa escrever o que aconteceu." />
        <ListCard title="Origens" list="sources" items={(lists && lists.sources) || []} onChanged={load}
          hint="De onde o lead veio. Os do sistema podem ser ocultados, não excluídos." />
      </div>
      <FieldDialog open={!!editing} field={editing && editing.id ? editing : null} stages={stages} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); load(); }} />
    </div>
  );
};

export default FieldsAndLists;
