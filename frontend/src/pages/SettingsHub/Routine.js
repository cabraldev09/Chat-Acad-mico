import React, { useCallback, useContext, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { toast } from "react-toastify";
import { Button, Dialog, DialogActions, DialogContent, DialogTitle, FormControlLabel, MenuItem, Switch, TextField, Typography, makeStyles } from "@material-ui/core";
import { ArrowUpRight, Pencil, Plus, Trash2 } from "lucide-react";

import api from "../../services/api";
import toastError from "../../errors/toastError";
import { AuthContext } from "../../context/Auth/AuthContext";
import { confirmDialog } from "../../components/ConfirmDialog";
import { EmptyState, ErrorState, Skeleton } from "../../components/ui";
import { fetchAllUsers } from "../../utils/fetchAllUsers";
import { SetCard } from "./ui";

// Rotina e tarefas padrão: what each person of the team must do every day (the server creates the tasks once a day, at the hour chosen,
// workers/DailyRoutine). The tasks by stage of the funnel are the automations of the funnel (/crm/automatizar): only a link here.
export const ROLE_OPTIONS = { consultor: "Consultores", tutor: "Tutores", relacionamento: "Relacionamento", coordenacao: "Coordenação", admin: "Administradores" };
const TYPES = { ligar: "Ligar", whatsapp: "WhatsApp", email: "E-mail", visita: "Visita", proposta: "Proposta", documentos: "Documentos", matricula: "Matrícula", outro: "Outro" };
const PRIORITIES = { high: "Alta", normal: "Normal", low: "Baixa" };
const EMPTY = { title: "", note: "", type: "outro", priority: "normal", dueTime: "09:00", roles: ["consultor"], userIds: [], poloIds: [], active: true };

const useStyles = makeStyles((theme) => ({
  row: { display: "flex", alignItems: "center", gap: 8, padding: "10px 0", borderTop: theme.border ? theme.border.divider : "1px solid rgba(148,163,184,.35)", minWidth: 0, "&:first-of-type": { borderTop: 0 } },
  text: { flex: 1, minWidth: 0 },
  title: { fontWeight: 600, overflowWrap: "anywhere" },
  sub: { fontSize: 12.5, color: theme.palette.text.secondary, overflowWrap: "anywhere" },
  icon: { minWidth: 36, height: 36, padding: 0 },
  pair: { display: "flex", gap: 8, flexWrap: "wrap", "& > *": { flex: "1 1 140px", minWidth: 0 } },
  grid: { display: "grid", gap: theme.spacing(1.5) },
}));

// who gets it, in one short sentence
export const targetText = (t, users = [], polos = []) => {
  const name = (list, id) => ((list.find((x) => x.id === id) || {}).name || `#${id}`);
  const parts = [];
  if (t.roles && t.roles.length) parts.push(t.roles.map((r) => ROLE_OPTIONS[r] || r).join(", "));
  if (t.poloIds && t.poloIds.length) parts.push(`${t.roles && t.roles.length ? "dos polos" : "todos dos polos"} ${t.poloIds.map((id) => name(polos, id)).join(", ")}`);
  if (t.userIds && t.userIds.length) parts.push(`${parts.length ? "e " : ""}${t.userIds.map((id) => name(users, id)).join(", ")}`);
  return parts.join(" ");
};

const TemplateDialog = ({ open, value, users, polos, coordination, onClose, onSaved }) => {
  const classes = useStyles();
  const [form, setForm] = useState(EMPTY);
  const [saving, setSaving] = useState(false);
  useEffect(() => { if (open) setForm(value ? { ...EMPTY, ...value, note: value.note || "" } : EMPTY); }, [open, value]);
  const set = (patch) => setForm((f) => ({ ...f, ...patch }));
  const save = async () => {
    setSaving(true);
    try {
      const body = { ...form, title: form.title.trim(), note: form.note.trim() };
      if (value && value.id) await api.put(`/task-templates/${value.id}`, body);
      else await api.post("/task-templates", body);
      toast.success("Tarefa da rotina salva.", { autoClose: 2500 });
      onSaved();
      onClose();
    } catch (err) { toastError(err); } finally { setSaving(false); }
  };
  const many = (labelOf) => ({
    multiple: true,
    renderValue: (ids) => ids.map(labelOf).join(", "),
    MenuProps: { PaperProps: { style: { maxHeight: 320 } } },
  });
  return (
    <Dialog open={open} onClose={onClose} maxWidth="sm" fullWidth scroll="paper">
      <DialogTitle>{value && value.id ? "Editar tarefa da rotina" : "Nova tarefa da rotina"}</DialogTitle>
      <DialogContent className={classes.grid}>
        <TextField size="small" variant="outlined" label="Tarefa" placeholder="Ex.: Responder os leads novos da noite" value={form.title} autoFocus
          onChange={(e) => set({ title: e.target.value })} inputProps={{ maxLength: 160 }} />
        <TextField size="small" variant="outlined" label="Anotação (opcional)" placeholder="Como fazer, o que conferir" value={form.note}
          onChange={(e) => set({ note: e.target.value })} multiline rows={2} inputProps={{ maxLength: 1000 }} />
        <div className={classes.pair}>
          <TextField select size="small" variant="outlined" label="Tipo" value={form.type} onChange={(e) => set({ type: e.target.value })}>
            {Object.entries(TYPES).map(([k, l]) => <MenuItem key={k} value={k}>{l}</MenuItem>)}
          </TextField>
          <TextField select size="small" variant="outlined" label="Prioridade" value={form.priority} onChange={(e) => set({ priority: e.target.value })}>
            {Object.entries(PRIORITIES).map(([k, l]) => <MenuItem key={k} value={k}>{l}</MenuItem>)}
          </TextField>
          <TextField size="small" variant="outlined" type="time" label="Horário" value={form.dueTime} onChange={(e) => set({ dueTime: e.target.value })} InputLabelProps={{ shrink: true }} />
        </div>
        <TextField select size="small" variant="outlined" label="Perfis" value={form.roles} onChange={(e) => set({ roles: e.target.value })}
          SelectProps={many((r) => ROLE_OPTIONS[r] || r)}>
          {Object.entries(ROLE_OPTIONS).map(([k, l]) => <MenuItem key={k} value={k}>{l}</MenuItem>)}
        </TextField>
        <TextField select size="small" variant="outlined" label="Polos" value={form.poloIds} onChange={(e) => set({ poloIds: e.target.value })}
          SelectProps={many((id) => (polos.find((p) => p.id === id) || {}).name || `#${id}`)} disabled={!polos.length}>
          {polos.map((p) => <MenuItem key={p.id} value={p.id}>{p.name}</MenuItem>)}
        </TextField>
        <TextField select size="small" variant="outlined" label="Pessoas" value={form.userIds} onChange={(e) => set({ userIds: e.target.value })}
          SelectProps={many((id) => (users.find((u) => u.id === id) || {}).name || `#${id}`)} disabled={!users.length}>
          {users.map((u) => <MenuItem key={u.id} value={u.id}>{u.name}</MenuItem>)}
        </TextField>
        <Typography variant="caption" color="textSecondary">
          Recebe: os perfis escolhidos (só nos polos marcados, se houver), todos dos polos marcados quando nenhum perfil é escolhido, e as pessoas escolhidas.
          {coordination ? " A coordenação escolhe perfis só junto com os seus polos." : ""}
        </Typography>
        <FormControlLabel label="Ativa" control={<Switch color="primary" checked={form.active} onChange={(e) => { const v = e.target.checked; set({ active: v }); }} />} />
      </DialogContent>
      <DialogActions>
        <Button variant="outlined" color="secondary" onClick={onClose}>Cancelar</Button>
        <Button variant="contained" color="primary" disabled={saving || !form.title.trim()} onClick={save}>{saving ? "Salvando..." : "Salvar"}</Button>
      </DialogActions>
    </Dialog>
  );
};

const Routine = () => {
  const classes = useStyles();
  const { user } = useContext(AuthContext);
  const coordination = !!user && user.profile !== "admin" && user.role === "coordenacao";
  const [list, setList] = useState(null);
  const [failed, setFailed] = useState(false);
  const [users, setUsers] = useState([]);
  const [polos, setPolos] = useState([]);
  const [editing, setEditing] = useState(null);
  const load = useCallback(() => {
    setFailed(false);
    api.get("/task-templates").then(({ data }) => setList(Array.isArray(data) ? data : [])).catch(() => setFailed(true));
  }, []);
  useEffect(() => {
    load();
    fetchAllUsers().then((all) => setUsers(all || [])).catch(() => undefined);
    api.get("/polos").then(({ data }) => setPolos((Array.isArray(data) ? data : (data && data.polos) || []).filter((p) => p.active !== false))).catch(() => undefined);
  }, [load]);
  const toggle = async (t) => {
    try { await api.put(`/task-templates/${t.id}`, { active: !t.active }); load(); } catch (err) { toastError(err); }
  };
  const remove = async (t) => {
    if (!(await confirmDialog({ title: `Apagar “${t.title}”?`, message: "Sai da rotina a partir de amanhã. As tarefas já criadas ficam.", confirmText: "Apagar", tone: "danger" }))) return;
    try { await api.delete(`/task-templates/${t.id}`); toast.success("Tarefa da rotina apagada.", { autoClose: 2500 }); load(); } catch (err) { toastError(err); }
  };
  return (
    <>
      <SetCard title="Rotina diária" sub="Tarefas que cada pessoa recebe todo dia, no horário escolhido. Em dia sem expediente não são criadas."
        right={<Button variant="contained" color="primary" disableElevation startIcon={<Plus size={16} />} onClick={() => setEditing({})} style={{ minHeight: 36 }}>Nova tarefa</Button>}>
        {failed ? <ErrorState title="Não foi possível carregar a rotina." onRetry={load} compact /> : list === null ? (
          <div style={{ display: "grid", gap: 8 }} aria-busy="true" aria-label="Carregando a rotina">
            {[0, 1, 2].map((i) => <Skeleton key={i} height={40} />)}
          </div>
        ) : list.length === 0 ? (
          <EmptyState title="Nenhuma tarefa na rotina ainda." text="Crie a primeira, por exemplo: responder os leads novos às 9h."
            action={<Button variant="contained" color="primary" disableElevation startIcon={<Plus size={16} />} onClick={() => setEditing({})}>Nova tarefa</Button>} />
        ) : (
          <div>
            {list.map((t) => (
              <div key={t.id} className={classes.row}>
                <div className={classes.text} style={{ opacity: t.active ? 1 : 0.55 }}>
                  <div className={classes.title}>{t.dueTime} · {t.title}{t.priority === "high" ? " (alta)" : t.priority === "low" ? " (baixa)" : ""}</div>
                  <div className={classes.sub}>{targetText(t, users, polos) || "Ninguém"}{t.note ? ` · ${t.note}` : ""}</div>
                </div>
                <Switch color="primary" checked={!!t.active} onChange={() => toggle(t)} inputProps={{ "aria-label": t.active ? `Pausar: ${t.title}` : `Ativar: ${t.title}` }} />
                <Button className={classes.icon} aria-label={`Editar: ${t.title}`} onClick={() => setEditing(t)}><Pencil size={16} /></Button>
                <Button className={classes.icon} aria-label={`Apagar: ${t.title}`} onClick={() => remove(t)} style={{ color: "var(--c-lost)" }}><Trash2 size={16} /></Button>
              </div>
            ))}
          </div>
        )}
      </SetCard>
      <SetCard title="Tarefas por etapa do funil" sub="Quando o lead entra numa etapa, a tarefa vai para o responsável dele, com anotação e prioridade.">
        <Button component={Link} to="/crm/automatizar" variant="outlined" color="primary" endIcon={<ArrowUpRight size={16} />} style={{ justifySelf: "start", minHeight: 36, textTransform: "none" }}>
          Tarefas por etapa do funil
        </Button>
      </SetCard>
      <TemplateDialog open={!!editing} value={editing} users={users} polos={polos} coordination={coordination} onClose={() => setEditing(null)} onSaved={load} />
    </>
  );
};

export default Routine;
