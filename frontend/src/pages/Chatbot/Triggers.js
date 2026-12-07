import React, { useCallback, useEffect, useState } from "react";
import { toast } from "react-toastify";
import { Button, Chip, Dialog, DialogActions, DialogContent, DialogTitle, IconButton, ListSubheader, MenuItem, Paper, Switch, TextField, Tooltip, Typography, makeStyles } from "@material-ui/core";
import { Check, Image as ImageIcon, ListChecks, Pencil, Plus, Trash2, Zap } from "lucide-react";

import ConfirmationModal from "../../components/ConfirmationModal";
import BrandLoader from "../../components/BrandLoader";
import { ErrorState, Skeleton } from "../../components/ui";
import api from "../../services/api";
import toastError from "../../errors/toastError";
import { fetchAllUsersPage } from "../../utils/fetchAllUsers";
import useUiV2 from "../../hooks/useUiV2";
import { LinkButtonsFields } from "../../components/LinkButtonsEditor";

const useStyles = makeStyles((theme) => ({
  intro: { color: theme.palette.text.secondary, fontSize: 14, maxWidth: 760, marginBottom: theme.spacing(2) },
  head: { display: "grid", gridTemplateColumns: "70px minmax(140px,1.2fr) minmax(180px,1.4fr) minmax(160px,1.2fr) 90px 80px", gap: 12, padding: "10px 16px", fontSize: 12.5, fontWeight: 600, color: theme.palette.text.secondary, [theme.breakpoints.down("sm")]: { display: "none" } },
  row: { display: "grid", gridTemplateColumns: "70px minmax(140px,1.2fr) minmax(180px,1.4fr) minmax(160px,1.2fr) 90px 80px", gap: 12, alignItems: "center", padding: "12px 16px", borderTop: theme.border.divider, fontSize: 14, [theme.breakpoints.down("sm")]: { gridTemplateColumns: "1fr auto", rowGap: 4 } },
  hint: { fontSize: 12.5, color: theme.palette.text.secondary },
  empty: { textAlign: "center", color: theme.palette.text.secondary, padding: theme.spacing(5, 2) },
  days: { display: "flex", flexWrap: "wrap", gap: 6, margin: "8px 0 4px" },
  fieldLabel: { fontSize: 12.5, color: theme.palette.text.secondary, marginTop: 8 },
  // the post of an Instagram trigger: the chosen one (or all) and the grid to choose from
  post: { display: "flex", alignItems: "center", gap: 12, border: theme.border.divider, borderRadius: 12, padding: 10, marginTop: 8, minWidth: 0 },
  postThumb: { width: 48, height: 48, borderRadius: 8, objectFit: "cover", flex: "none", background: theme.palette.action.hover, display: "grid", placeItems: "center" },
  postText: { flex: 1, minWidth: 0, fontSize: 13.5, overflow: "hidden", textOverflow: "ellipsis", display: "-webkit-box", WebkitLineClamp: 2, WebkitBoxOrient: "vertical" },
  posts: { display: "grid", gap: 8, gridTemplateColumns: "repeat(auto-fill, minmax(120px, 1fr))" },
  postCard: { position: "relative", border: theme.border.divider, borderRadius: 10, overflow: "hidden", padding: 0, background: "none", cursor: "pointer", textAlign: "left", fontFamily: "inherit", color: "inherit", "&[aria-pressed=true]": { outline: `2px solid ${theme.palette.primary.main}` } },
  postImg: { width: "100%", aspectRatio: "1 / 1", objectFit: "cover", display: "block", background: theme.palette.action.hover },
  postCap: { fontSize: 12, padding: "6px 8px", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
  postOn: { position: "absolute", top: 6, right: 6, width: 22, height: 22, borderRadius: "50%", background: theme.palette.primary.main, color: "white", display: "grid", placeItems: "center" },
  runs: { display: "grid", gap: 8 },
  run: { border: theme.border.divider, borderRadius: 10, padding: "10px 12px", fontSize: 13.5, minWidth: 0, overflowWrap: "anywhere" },
  runHead: { display: "flex", justifyContent: "space-between", gap: 8, flexWrap: "wrap", fontWeight: 600 },
  steps: { display: "flex", gap: 6, flexWrap: "wrap", marginTop: 6 },
}));

const STATUS = { sent: "enviada", failed: "falhou", none: "não configurada" };

// the post of a comment trigger: all posts, or one chosen from the latest of the account
const PostPicker = ({ connectionId, value, onChange, label, help }) => {
  const classes = useStyles();
  const [open, setOpen] = useState(false);
  const [posts, setPosts] = useState(null);
  const [error, setError] = useState(false);
  useEffect(() => {
    if (!connectionId) { setPosts([]); return; }
    setPosts(null); setError(false);
    api.get(`/channels/${connectionId}/instagram/media`).then(({ data }) => setPosts(data)).catch(() => { setError(true); setPosts([]); });
  }, [connectionId]);
  const chosen = (posts || []).find((p) => p.id === value);
  return (
    <div>
      <div className={classes.fieldLabel}>{label}</div>
      <div className={classes.post}>
        {chosen && chosen.image ? <img className={classes.postThumb} src={chosen.image} alt="" /> : <span className={classes.postThumb}><ImageIcon size={20} /></span>}
        <span className={classes.postText}>{!value ? "Todos os posts" : chosen ? chosen.caption || "Post sem legenda" : `Post ${value}`}</span>
        <Button size="small" variant="outlined" onClick={() => setOpen(true)} disabled={!connectionId}>Escolher</Button>
      </div>
      <div className={classes.hint} style={{ marginTop: 4 }}>{connectionId ? help : "Escolha a conta do Instagram para ver os posts."}</div>
      <Dialog open={open} onClose={() => setOpen(false)} maxWidth="sm" fullWidth>
        <DialogTitle>Escolher o post</DialogTitle>
        <DialogContent>
          {posts === null && <BrandLoader size={28} label="Carregando os posts" />}
          {error && <div className={classes.empty}>Não foi possível buscar os posts. Confira a conexão do Instagram em Conexões.</div>}
          {posts && !error && posts.length === 0 && <div className={classes.empty}>Nenhum post encontrado nesta conta.</div>}
          {posts && posts.length > 0 && (
            <div className={classes.posts}>
              {posts.map((p) => (
                <button key={p.id} type="button" className={classes.postCard} aria-pressed={p.id === value} onClick={() => { onChange(p.id); setOpen(false); }} title={p.caption}>
                  {p.image ? <img className={classes.postImg} src={p.image} alt="" loading="lazy" /> : <span className={classes.postImg} />}
                  <div className={classes.postCap}>{p.caption || "Sem legenda"}</div>
                  {p.id === value && <span className={classes.postOn}><Check size={14} /></span>}
                </button>
              ))}
            </div>
          )}
        </DialogContent>
        <DialogActions>
          <Button variant="outlined" color="secondary" onClick={() => { onChange(""); setOpen(false); }}>Todos os posts</Button>
          <Button variant="contained" color="primary" onClick={() => setOpen(false)}>Fechar</Button>
        </DialogActions>
      </Dialog>
    </div>
  );
};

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

const WEEKDAYS = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];
// required parts of a trigger: no "(opcional)" in the label
const REQUIRED_KINDS = ["choice", "date", "time", "weekdays"];
// the triggers that answer comments by themselves (Instagram and the Facebook Page): they have the list of what they did
const COMMENT_EVENTS = ["instagram.comment", "facebook.comment"];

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
      const body = { name: f.name || (event ? event.label : "Gatilho"), event: f.event, flowId: f.flowId || null, config: f.config };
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
          if (flt.kind === "keywords" || flt.kind === "textarea") {
            return <TextField key={flt.key} fullWidth multiline minRows={flt.kind === "textarea" ? 3 : 2} size="small" variant="outlined" margin="dense" label={label} value={f.config[flt.key] || ""} onChange={(e) => set(e.target.value)} InputLabelProps={{ shrink: true }} helperText={flt.help} />;
          }
          if (flt.kind === "links") {
            const v = f.config[flt.key] || { text: "", buttons: [] };
            return (
              <div key={flt.key}>
                <div className={classes.fieldLabel}>{label}</div>
                <TextField fullWidth multiline minRows={2} size="small" variant="outlined" margin="dense" label="Texto com os botões" value={v.text || ""} onChange={(e) => set({ ...v, text: e.target.value })} InputLabelProps={{ shrink: true }} />
                <LinkButtonsFields idPrefix={`tr-${flt.key}`} buttons={v.buttons || []} onChange={(buttons) => set({ ...v, buttons })} />
                {flt.help && <div className={classes.hint} style={{ marginTop: 4 }}>{flt.help}</div>}
              </div>
            );
          }
          if (flt.kind === "post") {
            const conn = f.config.whatsappId || (lists.instagram.length === 1 ? lists.instagram[0].id : "");
            return <PostPicker key={flt.key} connectionId={conn} value={f.config[flt.key] || ""} onChange={set} label={label} help={flt.help} />;
          }
          if (flt.kind === "pagepost") return <TextField key={flt.key} fullWidth size="small" variant="outlined" margin="dense" label={label} value={f.config[flt.key] || ""} onChange={(e) => set(e.target.value.replace(/[^0-9_]/g, ""))} InputLabelProps={{ shrink: true }} helperText={flt.help} />;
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
          // A2: "Conexão caiu" chooses any connection; "Conversa mudou de fila" a queue; the Page triggers a Page
          const options = { stage: lists.stages, tag: lists.tags, user: lists.users, course: lists.courses, polo: lists.polos, connection: event && event.key === "connection.down" ? lists.connections || [] : lists.instagram, page: lists.pages, queue: lists.queues || [] }[flt.kind] || [];
          return (
            <TextField key={flt.key} select fullWidth size="small" variant="outlined" margin="dense" label={label} value={f.config[flt.key] || ""} onChange={(e) => set(e.target.value)} InputLabelProps={{ shrink: true }}>
              <MenuItem value="">Qualquer</MenuItem>
              {options.map((x) => <MenuItem key={x.id} value={x.id}>{x.name}</MenuItem>)}
            </TextField>
          );
        })}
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

const Triggers = ({ flows }) => {
  const classes = useStyles();
  const [rows, setRows] = useState(null);
  const [failed, setFailed] = useState(false);
  const [events, setEvents] = useState([]);
  const [lists, setLists] = useState({ stages: [], tags: [], users: [], courses: [], polos: [], instagram: [], pages: [], connections: [], queues: [] });
  // A2 (ui_v2_automacoes): the new events show only with the key; off, the list of always
  const uiV2 = useUiV2("automacoes");
  const [runsOf, setRunsOf] = useState(null);
  const [edit, setEdit] = useState(null); // null | {} (new) | trigger
  const [del, setDel] = useState(null);

  const load = useCallback(() => api.get("/automation-triggers").then(({ data }) => { setRows(data); setFailed(false); }).catch(() => setFailed(true)), []);
  useEffect(() => {
    load();
    api.get("/automation-events").then(({ data }) => setEvents(data)).catch(() => undefined);
    api.get("/lead-stages").then(({ data }) => setLists((l) => ({ ...l, stages: data }))).catch(() => undefined);
    api.get("/tags").then(({ data }) => setLists((l) => ({ ...l, tags: Array.isArray(data) ? data : data.tags || [] }))).catch(() => undefined);
    fetchAllUsersPage().then(({ data }) => setLists((l) => ({ ...l, users: data.users || [] }))).catch(() => undefined);
    api.get("/courses").then(({ data }) => setLists((l) => ({ ...l, courses: (Array.isArray(data) ? data : []).filter((c) => c.active !== false) }))).catch(() => undefined);
    api.get("/whatsapp").then(({ data }) => {
      const all = Array.isArray(data) ? data : [];
      setLists((l) => ({ ...l, instagram: all.filter((w) => w.channel === "instagram"), pages: all.filter((w) => w.channel === "messenger"), connections: all }));
    }).catch(() => undefined);
    api.get("/queue").then(({ data }) => setLists((l) => ({ ...l, queues: Array.isArray(data) ? data : [] }))).catch(() => undefined);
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
            <span style={{ display: "flex" }}>
              {COMMENT_EVENTS.includes(t.event) && <Tooltip title="Execuções"><IconButton size="small" onClick={() => setRunsOf(t)} aria-label="Execuções"><ListChecks size={16} /></IconButton></Tooltip>}
              <Tooltip title="Editar"><IconButton size="small" onClick={() => setEdit(t)} aria-label="Editar"><Pencil size={16} /></IconButton></Tooltip>
              <Tooltip title="Excluir"><IconButton size="small" onClick={() => setDel(t)} aria-label="Excluir"><Trash2 size={16} /></IconButton></Tooltip>
            </span>
          </div>
        ))}
      </Paper>
      <TriggerDialog open={!!edit} onClose={() => setEdit(null)} trigger={edit && edit.id ? edit : null} events={events.filter((e) => uiV2 || !e.v2 || (edit && edit.event === e.key))} flows={flows} lists={lists} onSaved={() => { setEdit(null); load(); }} />
      <CommentRuns trigger={runsOf} onClose={() => setRunsOf(null)} />
      <ConfirmationModal open={!!del} onClose={() => setDel(null)} title={`Excluir o gatilho “${del ? del.name : ""}”?`} onConfirm={remove}>O fluxo não é apagado; só deixa de rodar por este acontecimento.</ConfirmationModal>
    </>
  );
};

export default Triggers;
