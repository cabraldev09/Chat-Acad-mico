import React, { useCallback, useEffect, useState } from "react";
import { Button, Chip, Dialog, DialogActions, DialogContent, DialogTitle, ListSubheader, MenuItem, TextField, makeStyles } from "@material-ui/core";
import { Check, Image as ImageIcon } from "lucide-react";

import BrandLoader from "../../components/BrandLoader";
import api from "../../services/api";
import { fetchAllUsersPage } from "../../utils/fetchAllUsers";
import { LinkButtonsFields } from "../../components/LinkButtonsEditor";

// The pieces of a trigger shared by the tab "Gatilhos" and the start block of the editor: the lists the filters choose from, the
// choice of the event, its filters and the sentence that says when it runs.
const useStyles = makeStyles((theme) => ({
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
}));

export const WEEKDAYS = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];
// required parts of a trigger: no "(opcional)" in the label
const REQUIRED_KINDS = ["choice", "date", "time", "weekdays"];
// the triggers that answer comments by themselves (Instagram and the Facebook Page): they have the list of what they did
export const COMMENT_EVENTS = ["instagram.comment", "facebook.comment"];

// "Toda semana (Seg, Qua) às 09:00" / "Em 07/12/2026 às 09:00"
export const scheduleText = (c) => {
  if (!c || !c.time) return "";
  if (c.mode === "weekly") return `Toda semana (${(c.weekdays || []).map((d) => WEEKDAYS[d]).join(", ")}) às ${c.time}`;
  return c.date ? `Em ${c.date.split("-").reverse().join("/")} às ${c.time}` : "";
};

// the events a screen offers: the A2 ones (v2) only with the new screen, and always the one a trigger already uses
export const eventsFor = (events, uiV2, current) => (events || []).filter((e) => uiV2 || !e.v2 || e.key === current);

const EMPTY_LISTS = { stages: [], tags: [], users: [], courses: [], polos: [], instagram: [], pages: [], connections: [], queues: [] };
// the catalog of events and everything their filters choose from
export const useTriggerLists = () => {
  const [events, setEvents] = useState([]);
  const [lists, setLists] = useState(EMPTY_LISTS);
  const [eventsFailed, setEventsFailed] = useState(false);
  const loadEvents = useCallback(() => {
    setEventsFailed(false);
    api.get("/automation-events").then(({ data }) => setEvents(Array.isArray(data) ? data : [])).catch(() => setEventsFailed(true));
  }, []);
  useEffect(() => {
    loadEvents();
    api.get("/lead-stages").then(({ data }) => setLists((l) => ({ ...l, stages: Array.isArray(data) ? data : [] }))).catch(() => undefined);
    api.get("/tags").then(({ data }) => setLists((l) => ({ ...l, tags: Array.isArray(data) ? data : (data && data.tags) || [] }))).catch(() => undefined);
    fetchAllUsersPage().then(({ data }) => setLists((l) => ({ ...l, users: data.users || [] }))).catch(() => undefined);
    api.get("/courses").then(({ data }) => setLists((l) => ({ ...l, courses: (Array.isArray(data) ? data : []).filter((c) => c.active !== false) }))).catch(() => undefined);
    api.get("/whatsapp").then(({ data }) => {
      const all = Array.isArray(data) ? data : [];
      setLists((l) => ({ ...l, instagram: all.filter((w) => w.channel === "instagram"), pages: all.filter((w) => w.channel === "messenger"), connections: all }));
    }).catch(() => undefined);
    api.get("/queue").then(({ data }) => setLists((l) => ({ ...l, queues: Array.isArray(data) ? data : [] }))).catch(() => undefined);
    api.get("/polos").then(({ data }) => setLists((l) => ({ ...l, polos: (Array.isArray(data) ? data : (data && data.polos) || []).filter((p) => p.active !== false) }))).catch(() => undefined);
  }, [loadEvents]);
  return { events, lists, eventsFailed, reloadEvents: loadEvents };
};

// the list a filter of this kind chooses from ("Conexão caiu" chooses any connection; the other connection filters an Instagram account)
const optionsOf = (flt, event, lists) => ({ stage: lists.stages, tag: lists.tags, user: lists.users, course: lists.courses, polo: lists.polos, connection: event && event.key === "connection.down" ? lists.connections || [] : lists.instagram, page: lists.pages, queue: lists.queues || [] }[flt.kind] || []);

// "Quando: Etiqueta colocada (Bolsista)": the event and the value of its first filter that is set, by name
export const triggerSummary = (trigger, events, lists = {}) => {
  const event = (events || []).find((e) => e.key === trigger.event);
  const label = (event && event.label) || trigger.eventLabel || trigger.event;
  if (trigger.event === "datetime" && scheduleText(trigger.config)) return `Quando: ${scheduleText(trigger.config)}`;
  const config = trigger.config || {};
  const filter = ((event && event.filters) || []).find((flt) => config[flt.key] !== undefined && config[flt.key] !== "" && config[flt.key] !== null && !["textarea", "links", "keywords"].includes(flt.kind));
  let detail = "";
  if (filter) {
    const value = config[filter.key];
    const named = optionsOf(filter, event, { ...EMPTY_LISTS, ...lists }).find((x) => String(x.id) === String(value));
    const choice = (filter.options || []).find((o) => o.value === String(value));
    detail = named ? named.name : choice ? choice.label : ["stage", "tag", "user", "course", "polo", "connection", "page", "queue"].includes(filter.kind) ? "" : String(value);
  }
  return `Quando: ${label}${detail ? ` (${detail})` : ""}`;
};

// the event of a trigger, by group; the ones that do not apply here say why
export const EventSelect = ({ id, events, value, onChange, label = "Quando isso acontecer" }) => {
  const groups = [...new Set(events.map((e) => e.group))];
  return (
    <TextField id={id} select fullWidth size="small" variant="outlined" margin="dense" label={label} value={value} onChange={(e) => onChange(e.target.value)} InputLabelProps={{ shrink: true }}>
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
  );
};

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

// the filters of an event (only the ones that apply to the values chosen so far)
export const EventFilters = ({ event, config, onChange, lists, idPrefix = "tr" }) => {
  const classes = useStyles();
  if (!event) return null;
  // a filter that depends on another one ("Dia" only when it runs once) follows its value, or the default of that filter
  const valueOf = (key) => {
    const def = (event.filters || []).find((x) => x.key === key);
    const v = config[key];
    return v === undefined || v === null || v === "" ? (def && def.defaultValue) || "" : v;
  };
  const visible = (flt) => !flt.showWhen || flt.showWhen.values.includes(String(valueOf(flt.showWhen.key)));
  return (
    <>
      {event.available && event.note && <div className={classes.fieldLabel}>{event.note}</div>}
      {(event.filters || []).filter(visible).map((flt) => {
        const label = REQUIRED_KINDS.includes(flt.kind) ? flt.label : `${flt.label} (opcional)`;
        const set = (value) => onChange({ ...config, [flt.key]: value });
        const id = `${idPrefix}-${flt.key}`;
        if (flt.kind === "keywords" || flt.kind === "textarea") {
          return <TextField id={id} key={flt.key} fullWidth multiline minRows={flt.kind === "textarea" ? 3 : 2} size="small" variant="outlined" margin="dense" label={label} value={config[flt.key] || ""} onChange={(e) => set(e.target.value)} InputLabelProps={{ shrink: true }} helperText={flt.help} />;
        }
        if (flt.kind === "links") {
          const v = config[flt.key] || { text: "", buttons: [] };
          return (
            <div key={flt.key}>
              <div className={classes.fieldLabel}>{label}</div>
              <TextField id={id} fullWidth multiline minRows={2} size="small" variant="outlined" margin="dense" label="Texto com os botões" value={v.text || ""} onChange={(e) => set({ ...v, text: e.target.value })} InputLabelProps={{ shrink: true }} />
              <LinkButtonsFields idPrefix={`${idPrefix}-lb-${flt.key}`} buttons={v.buttons || []} onChange={(buttons) => set({ ...v, buttons })} />
              {flt.help && <div className={classes.hint} style={{ marginTop: 4 }}>{flt.help}</div>}
            </div>
          );
        }
        if (flt.kind === "post") {
          const conn = config.whatsappId || (lists.instagram.length === 1 ? lists.instagram[0].id : "");
          return <PostPicker key={flt.key} connectionId={conn} value={config[flt.key] || ""} onChange={set} label={label} help={flt.help} />;
        }
        if (flt.kind === "pagepost") return <TextField id={id} key={flt.key} fullWidth size="small" variant="outlined" margin="dense" label={label} value={config[flt.key] || ""} onChange={(e) => set(e.target.value.replace(/[^0-9_]/g, ""))} InputLabelProps={{ shrink: true }} helperText={flt.help} />;
        if (flt.kind === "text") return <TextField id={id} key={flt.key} fullWidth size="small" variant="outlined" margin="dense" label={label} value={config[flt.key] || ""} onChange={(e) => set(e.target.value)} InputLabelProps={{ shrink: true }} />;
        if (flt.kind === "date" || flt.kind === "time") return <TextField id={id} key={flt.key} type={flt.kind} fullWidth size="small" variant="outlined" margin="dense" label={label} value={config[flt.key] || ""} onChange={(e) => set(e.target.value)} InputLabelProps={{ shrink: true }} />;
        if (flt.kind === "choice") {
          return (
            <TextField id={id} key={flt.key} select fullWidth size="small" variant="outlined" margin="dense" label={label} value={valueOf(flt.key)} onChange={(e) => set(e.target.value)} InputLabelProps={{ shrink: true }}>
              {(flt.options || []).map((o) => <MenuItem key={o.value} value={o.value}>{o.label}</MenuItem>)}
            </TextField>
          );
        }
        if (flt.kind === "weekdays") {
          const days = Array.isArray(config[flt.key]) ? config[flt.key] : [];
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
        const options = optionsOf(flt, event, lists);
        return (
          <TextField id={id} key={flt.key} select fullWidth size="small" variant="outlined" margin="dense" label={label} value={config[flt.key] || ""} onChange={(e) => set(e.target.value)} InputLabelProps={{ shrink: true }}>
            <MenuItem value="">Qualquer</MenuItem>
            {options.map((x) => <MenuItem key={x.id} value={x.id}>{x.name}</MenuItem>)}
          </TextField>
        );
      })}
    </>
  );
};
