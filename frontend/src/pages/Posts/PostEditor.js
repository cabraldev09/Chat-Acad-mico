import React, { useEffect, useMemo, useState } from "react";
import { Button, CircularProgress, Dialog, DialogActions, DialogContent, DialogTitle, MenuItem, TextField, makeStyles, useMediaQuery, useTheme } from "@material-ui/core";
import { ArrowDown, ArrowUp, ImagePlus, Trash2 } from "lucide-react";

import api from "../../services/api";
import toastError from "../../errors/toastError";
import IconAction from "../../components/IconAction";
import { NETWORKS, fromLocalParts, kindOf, kindsOf, maxFiles, networkOf, toLocalParts } from "./calendar";
import PostAutomation, { automationPayload } from "./PostAutomation";
import TiktokOptions from "./TiktokOptions";
import { emptyTiktokOptions } from "./tiktok";

// The editor of a post: the account, the type, the files, the caption, the first comment, the day and the time, and a preview.
// "Salvar rascunho" keeps it as it is; "Agendar" asks for a post ready to go out (the server checks the same rules).
const CAPTION_MAX = 2200;

const useStyles = makeStyles((theme) => ({
  body: { display: "grid", gridTemplateColumns: "minmax(0, 1fr) 280px", gap: 20, [theme.breakpoints.down("sm")]: { gridTemplateColumns: "minmax(0, 1fr)" } },
  form: { display: "grid", gap: 14, minWidth: 0, alignContent: "start" },
  row: { display: "grid", gridTemplateColumns: "minmax(0, 1fr) minmax(0, 1fr)", gap: 10, [theme.breakpoints.down("xs")]: { gridTemplateColumns: "minmax(0, 1fr)" } },
  hint: { fontSize: 12.5, color: "var(--text-2)", marginTop: -6 },
  files: { display: "grid", gap: 8 },
  file: { display: "grid", gridTemplateColumns: "44px minmax(0, 1fr) auto", gap: 10, alignItems: "center", border: "1px solid var(--line, rgba(148,163,184,.35))", borderRadius: 10, padding: 6 },
  thumb: { width: 44, height: 44, borderRadius: 8, objectFit: "cover", background: "var(--surface-2)", display: "block" },
  fileName: { fontSize: 13, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
  actions: { [theme.breakpoints.down("xs")]: { "& .MuiButton-root": { minHeight: 44 } } },
  upload: { height: 40, alignSelf: "start", [theme.breakpoints.down("xs")]: { height: 44 } },
  preview: { border: "1px solid var(--line, rgba(148,163,184,.35))", borderRadius: 14, overflow: "hidden", alignSelf: "start", background: "var(--surface)" },
  previewHead: { padding: "8px 10px", fontSize: 13, fontWeight: 650, borderBottom: "1px solid var(--line, rgba(148,163,184,.35))", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
  previewMedia: { width: "100%", aspectRatio: "4 / 5", objectFit: "cover", display: "block", background: "var(--surface-2)" },
  previewStory: { aspectRatio: "9 / 16" },
  previewEmpty: { display: "grid", placeItems: "center", color: "var(--text-2)", fontSize: 12.5, padding: 12, textAlign: "center" },
  previewText: { padding: "8px 10px", fontSize: 12.5, whiteSpace: "pre-wrap", overflowWrap: "anywhere", maxHeight: 140, overflow: "hidden" },
  previewDots: { fontSize: 11.5, color: "var(--text-2)", padding: "4px 10px 0" },
  counter: { fontSize: 11.5, textAlign: "right", color: "var(--text-2)", marginTop: -10 },
}));

// the accounts of a network: the Instagram accounts and the Facebook Pages are connections (whatsappId); a TikTok account is an account
// of its own (accountId). `source` is the overview ({ connections, accounts }) or just the list of connections.
export const accountsOf = (source, network) => {
  const own = networkOf(network).ownAccounts;
  const list = Array.isArray(source) ? (own ? [] : source) : ((own ? source && source.accounts : source && source.connections) || []);
  return list.filter((c) => (c.network || "instagram") === network);
};
export const accountField = (network) => (networkOf(network).ownAccounts ? "accountId" : "whatsappId");

export const emptyPost = (source, network = "instagram") => {
  const accounts = accountsOf(source, network);
  const only = accounts.length === 1 ? accounts[0].id : "";
  return {
    network, kind: kindsOf(network)[0].value, whatsappId: "", accountId: "", [accountField(network)]: only, caption: "", firstComment: "", media: [], poloId: "", scheduledAt: null, automation: null,
    options: network === "tiktok" ? emptyTiktokOptions() : {},
  };
};

const isVideo = (m) => m.type === "video";

const PostEditor = ({ open, post, overview, onClose, onSaved }) => {
  const classes = useStyles();
  const theme = useTheme();
  const narrow = useMediaQuery(theme.breakpoints.down("xs"));
  const [form, setForm] = useState(() => post || emptyPost(overview));
  // what still stops a TikTok post (the privacy not chosen, the commercial content...), shown next to the form
  const [tiktokIssue, setTiktokIssue] = useState(null);
  const [when, setWhen] = useState(() => toLocalParts(post && post.scheduledAt));
  const [busy, setBusy] = useState(null);
  const [uploading, setUploading] = useState(false);
  const [quota, setQuota] = useState(null);

  useEffect(() => {
    if (!open) return;
    setForm(post
      ? { ...post, network: post.network || "instagram", options: post.network === "tiktok" ? { ...emptyTiktokOptions(), ...(post.options || {}) } : post.options || {}, whatsappId: post.whatsappId || "", accountId: post.accountId || "", poloId: post.poloId || "" }
      : emptyPost(overview));
    setWhen(toLocalParts(post && post.scheduledAt));
    setTiktokIssue(null);
  }, [open, post, overview]);

  // the 24-hour limit of the chosen account (asked only with the publishing on: before, the account may not have the permission)
  const network = form.network || "instagram";
  const net = networkOf(network);
  const publishingOn = !!(overview.publishing && overview.publishing[network]);
  useEffect(() => {
    setQuota(null);
    if (!open || !publishingOn || !form.whatsappId || network !== "instagram") return undefined;
    let alive = true;
    api.get(`/posts/limit/${form.whatsappId}`).then(({ data }) => { if (alive) setQuota(data); }).catch(() => { if (alive) setQuota({ unknown: true }); });
    return () => { alive = false; };
  }, [open, publishingOn, form.whatsappId, network]);

  const kind = kindOf(form.kind, network);
  const set = (patch) => setForm((f) => ({ ...f, ...patch }));
  const accounts = accountsOf(overview, network);
  const field = accountField(network);
  const connection = accounts.find((c) => c.id === Number(form[field]));
  const tiktok = network === "tiktok";
  const showFirstComment = net.firstComment !== false;
  const max = maxFiles(kind);
  const story = form.kind === "story";

  const upload = async (fileList) => {
    const files = Array.from(fileList || []);
    if (!files.length) return;
    setUploading(true);
    const added = [];
    for (const file of files) {
      try {
        const data = new FormData();
        data.append("file", file);
        // eslint-disable-next-line no-await-in-loop
        const { data: up } = await api.post("/uploads", data);
        added.push({ file: up.filename, name: up.originalname, type: /^video\//.test(file.type) || /\.(mp4|mov)$/i.test(file.name) ? "video" : "image", url: URL.createObjectURL(file) });
      } catch (err) {
        toastError(err);
      }
    }
    setUploading(false);
    setForm((f) => ({ ...f, media: kindOf(f.kind, f.network).multiple ? [...f.media, ...added].slice(0, 10) : added.slice(-1) }));
  };
  const move = (i, d) => setForm((f) => {
    const media = [...f.media];
    [media[i], media[i + d]] = [media[i + d], media[i]];
    return { ...f, media };
  });

  const payload = (status) => ({
    network,
    kind: form.kind,
    whatsappId: tiktok ? null : form.whatsappId || null,
    accountId: tiktok ? form.accountId || null : null,
    caption: story ? "" : form.caption,
    firstComment: story || !showFirstComment ? "" : form.firstComment,
    media: form.media.map(({ file, name }) => ({ file, name })),
    poloId: form.poloId || null,
    scheduledAt: fromLocalParts(when.day, when.time),
    options: form.options || {},
    automation: story || !net.comments || (network === "facebook" && form.kind === "video") ? null : automationPayload(form.automation),
    status,
  });

  const save = async (status) => {
    setBusy(status);
    try {
      const body = payload(status);
      const { data } = form.id ? await api.put(`/posts/${form.id}`, body) : await api.post("/posts", body);
      onSaved(data, status);
    } catch (err) {
      toastError(err);
    }
    setBusy(null);
  };

  const first = form.media[0];
  const previewText = useMemo(() => (story ? "" : String(form.caption || "")), [story, form.caption]);

  return (
    <Dialog open={open} onClose={busy ? undefined : onClose} maxWidth="md" fullWidth fullScreen={narrow} aria-labelledby="post-editor-title">
      <DialogTitle id="post-editor-title">{form.id ? "Editar publicação" : "Nova publicação"}</DialogTitle>
      <DialogContent dividers>
        <div className={classes.body}>
          <div className={classes.form}>
            <div className={classes.row}>
              <TextField select variant="outlined" size="small" id="post-network" label="Rede" value={network} disabled={!!form.id} onChange={(e) => {
                const value = e.target.value;
                // another network: other accounts and other kinds; the text and the date stay
                setForm((f) => ({ ...emptyPost(overview, value), id: f.id, caption: f.caption, poloId: f.poloId }));
              }}>
                {NETWORKS.map((n) => <MenuItem key={n.value} value={n.value}>{n.label}</MenuItem>)}
              </TextField>
              <TextField select variant="outlined" size="small" id="post-kind" label="Tipo" value={form.kind} onChange={(e) => {
                const value = e.target.value;
                setForm((f) => {
                  const k = kindOf(value, f.network);
                  return { ...f, kind: value, media: f.media.filter((m) => !k.accept || k.accept.includes(m.type === "video" ? "video" : "image")).slice(0, maxFiles(k)) };
                });
              }}>
                {kindsOf(network).map((k) => <MenuItem key={k.value} value={k.value}>{k.label}</MenuItem>)}
              </TextField>
            </div>
            <TextField select variant="outlined" size="small" id="post-account" label={net.account} value={form[field] || ""} onChange={(e) => { const value = e.target.value; setForm((f) => ({ ...f, [field]: value })); }}
              helperText={accounts.length ? "" : net.none}>
              {accounts.map((c) => <MenuItem key={c.id} value={c.id}>{c.username || c.name}</MenuItem>)}
            </TextField>
            <div className={classes.hint}>{kind.hint}</div>
            {quota && (
              <div className={classes.hint}>
                {quota.unknown ? "Não foi possível consultar o limite de publicações desta conta agora." : `Limite da conta: ${quota.used} de ${quota.total} publicações pela API nas últimas 24 h.`}
              </div>
            )}
            {!publishingOn && <div className={classes.hint}>A publicação está desligada: o post fica agendado e só sai quando a administração ligar.</div>}
            {tiktok && form.accountId ? (
              <TiktokOptions accountId={Number(form.accountId)} value={form.options} videoUrl={form.media[0] && form.media[0].url}
                onChange={(patch) => setForm((f) => ({ ...f, options: { ...emptyTiktokOptions(), ...(f.options || {}), ...patch } }))} onProblem={setTiktokIssue} />
            ) : null}

            <div className={classes.files}>
              {form.media.map((m, i) => (
                <div key={`${m.file}-${i}`} className={classes.file}>
                  {isVideo(m) ? <video className={classes.thumb} src={m.url} muted preload="metadata" aria-label="Vídeo" /> : <img className={classes.thumb} src={m.url} alt="" />}
                  <span className={classes.fileName} title={m.name || m.file}>{m.name || m.file}</span>
                  <span style={{ display: "inline-flex" }}>
                    {kind.multiple && <IconAction title="Subir" disabled={i === 0} onClick={() => move(i, -1)}><ArrowUp size={16} /></IconAction>}
                    {kind.multiple && <IconAction title="Descer" disabled={i === form.media.length - 1} onClick={() => move(i, 1)}><ArrowDown size={16} /></IconAction>}
                    <IconAction title="Remover arquivo" onClick={() => setForm((f) => ({ ...f, media: f.media.filter((_, k) => k !== i) }))}><Trash2 size={16} /></IconAction>
                  </span>
                </div>
              ))}
              {form.media.length < max && (
                <Button component="label" variant="outlined" className={classes.upload} startIcon={uploading ? <CircularProgress size={16} /> : <ImagePlus size={16} />} disabled={uploading}>
                  {uploading ? "Enviando..." : kind.multiple ? "Adicionar arquivos" : "Escolher arquivo"}
                  <input hidden type="file" accept={kind.accept} multiple={kind.multiple} onChange={(e) => { const list = e.target.files; upload(list); e.target.value = ""; }} />
                </Button>
              )}
            </div>

            {!story && (
              <>
                <TextField variant="outlined" multiline minRows={4} id="post-caption" label={form.kind === "text" ? "Texto" : "Legenda"} value={form.caption || ""} onChange={(e) => set({ caption: e.target.value })} inputProps={{ maxLength: CAPTION_MAX }} />
                <div className={classes.counter}>{String(form.caption || "").length} de {CAPTION_MAX}</div>
                {network === "facebook" && form.kind === "text" && (
                  <TextField variant="outlined" size="small" id="post-link" label="Link (opcional)" placeholder="https://" value={(form.options && form.options.link) || ""} onChange={(e) => { const link = e.target.value; setForm((f) => ({ ...f, options: { ...(f.options || {}), link } })); }} />
                )}
                {showFirstComment && <TextField variant="outlined" multiline minRows={2} id="post-first-comment" label="Primeiro comentário (opcional)" value={form.firstComment || ""} onChange={(e) => set({ firstComment: e.target.value })} inputProps={{ maxLength: CAPTION_MAX }}
                  helperText={network === "facebook" ? "Publicado logo depois do post, pela própria Página." : "Publicado logo depois do post, pela própria conta. Bom para hashtags e links."} />}
              </>
            )}

            <div className={classes.row}>
              <TextField type="date" variant="outlined" size="small" id="post-day" label="Dia" InputLabelProps={{ shrink: true }} value={when.day} onChange={(e) => { const day = e.target.value; setWhen((w) => ({ ...w, day })); }} />
              <TextField type="time" variant="outlined" size="small" id="post-time" label="Hora" InputLabelProps={{ shrink: true }} value={when.time} onChange={(e) => { const time = e.target.value; setWhen((w) => ({ ...w, time })); }} />
            </div>
            {net.comments && !(network === "facebook" && form.kind === "video") && <PostAutomation open={open} kind={form.kind} value={form.automation || null} onChange={(automation) => set({ automation })} />}
            {network === "facebook" && form.kind !== "video" && form.automation ? <div className={classes.hint}>Na Página, a resposta privada vai pelo Messenger e só funciona com os comentários da Página ligados pela administração.</div> : null}
            {(overview.polos || []).length > 0 && (
              <TextField select variant="outlined" size="small" id="post-polo" label="Polo" value={form.poloId || ""} onChange={(e) => set({ poloId: e.target.value })} helperText="Quem coordena o polo também vê e edita esta publicação.">
                <MenuItem value="">{overview.isAdmin ? "Sem polo (só a administração)" : "Sem polo (só você e a administração)"}</MenuItem>
                {overview.polos.map((p) => <MenuItem key={p.id} value={p.id}>{p.name}</MenuItem>)}
              </TextField>
            )}
          </div>

          <aside className={classes.preview} aria-label="Prévia">
            <div className={classes.previewHead}>{connection ? (connection.username || connection.name) : net.account}</div>
            {first ? (
              isVideo(first)
                ? <video className={`${classes.previewMedia} ${story ? classes.previewStory : ""}`} src={first.url} controls muted preload="metadata" />
                : <img className={`${classes.previewMedia} ${story ? classes.previewStory : ""}`} src={first.url} alt="Prévia da publicação" />
            ) : form.kind === "text" ? null : (
              <div className={`${classes.previewMedia} ${classes.previewEmpty} ${story ? classes.previewStory : ""}`}>A prévia aparece quando houver um arquivo.</div>
            )}
            {form.media.length > 1 && <div className={classes.previewDots}>{form.media.length} {network === "facebook" ? "fotos" : "itens no carrossel"}</div>}
            {previewText ? <div className={classes.previewText}>{previewText}</div> : null}
            {form.kind === "text" && form.options && form.options.link ? <div className={classes.previewDots} style={{ overflowWrap: "anywhere" }}>{form.options.link}</div> : null}
            {form.kind === "text" && !previewText && !(form.options && form.options.link) ? <div className={classes.previewEmpty}>A prévia aparece quando houver texto.</div> : null}
          </aside>
        </div>
      </DialogContent>
      <DialogActions className={classes.actions} style={{ flexWrap: "wrap", gap: 6 }}>
        <Button onClick={onClose} disabled={!!busy}>Cancelar</Button>
        <Button variant="outlined" onClick={() => save("draft")} disabled={!!busy || uploading}>{busy === "draft" ? "Salvando..." : "Salvar rascunho"}</Button>
        {tiktok && tiktokIssue ? <span className={classes.hint} style={{ marginTop: 0, flex: "1 1 200px" }}>Para agendar: {tiktokIssue}</span> : null}
        <Button variant="contained" color="primary" onClick={() => save("scheduled")} disabled={!!busy || uploading || (tiktok && (!form.accountId || !!tiktokIssue))}>{busy === "scheduled" ? "Agendando..." : "Agendar"}</Button>
      </DialogActions>
    </Dialog>
  );
};

export default PostEditor;
