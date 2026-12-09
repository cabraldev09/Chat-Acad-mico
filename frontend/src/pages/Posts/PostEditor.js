import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  Button, Checkbox, CircularProgress, Dialog, DialogActions, DialogContent, DialogTitle, FormControlLabel, MenuItem, Switch, TextField, makeStyles, useMediaQuery, useTheme,
} from "@material-ui/core";
import { ArrowDown, ArrowUp, Check, Globe, Heart, ImagePlus, MessageCircle, Send, Trash2 } from "lucide-react";

import api from "../../services/api";
import toastError from "../../errors/toastError";
import IconAction from "../../components/IconAction";
import { Segmented } from "../../components/ui";
import { fromLocalParts, kindOf, networkOf, toLocalParts } from "./calendar";
import PostAutomation, { automationPayload } from "./PostAutomation";
import TiktokOptions from "./TiktokOptions";
import NetworkIcon from "./NetworkIcon";
import { StateChip, accountState } from "./AccountsPanel";
import { emptyTiktokOptions } from "./tiktok";
import { measureFile } from "./measure";
import { confirmDialog } from "../../components/ConfirmDialog";
import {
  CAPTION_LIMITS, captionFor, destKey, destinationChoices, emptyForm, formOf, kindFor, networksOf, noCommentPages, payloadOf, problemsOf, strictestLimit,
} from "./publication";

// O editor de uma publicação: as contas onde ela sai (uma ou mais, de redes diferentes), os arquivos, a legenda comum e a de cada rede,
// o dia e a hora, e a prévia de cada rede. Cada conta escolhida vira um post próprio (mesmo grupo): uma rede que falha não segura a
// outra. "Salvar rascunho" guarda como está; "Agendar" pede tudo pronto em todas as redes (o servidor confere as mesmas regras).
const ACCEPT = "image/jpeg,image/png,image/webp,video/mp4,video/quicktime";
const IMAGE_ACCEPT = "image/jpeg,image/png,image/webp";

const useStyles = makeStyles((theme) => ({
  body: { display: "grid", gridTemplateColumns: "minmax(0, 1fr) 320px", gap: 24, [theme.breakpoints.down("sm")]: { gridTemplateColumns: "minmax(0, 1fr)" } },
  form: { display: "grid", gap: 16, minWidth: 0, alignContent: "start" },
  group: { display: "grid", gap: 8, minWidth: 0, border: 0, margin: 0, padding: 0 },
  legend: { fontSize: 13.5, fontWeight: 700, padding: 0, marginBottom: 2 },
  row: { display: "grid", gridTemplateColumns: "minmax(0, 1fr) minmax(0, 1fr)", gap: 10, [theme.breakpoints.down("xs")]: { gridTemplateColumns: "minmax(0, 1fr)" } },
  hint: { fontSize: 12.5, color: "var(--text-2)", overflowWrap: "anywhere" },
  dests: { display: "grid", gap: 8, gridTemplateColumns: "repeat(auto-fill, minmax(190px, 1fr))", [theme.breakpoints.down("xs")]: { gridTemplateColumns: "minmax(0, 1fr)" } },
  dest: {
    display: "grid", gridTemplateColumns: "22px minmax(0, 1fr) 20px", gap: 10, alignItems: "center", textAlign: "left", font: "inherit", color: "inherit", cursor: "pointer",
    minHeight: 56, padding: "8px 10px", borderRadius: 12, border: "1px solid var(--line)", background: "var(--surface)", width: "100%", minWidth: 0,
    "&:focus-visible": { outline: "2px solid var(--c-leads)", outlineOffset: 2 },
    "&[aria-checked=true]": { borderColor: "var(--c-leads)", background: "var(--accent-soft)" },
    "&:disabled": { cursor: "default", opacity: 0.85 },
  },
  destName: { fontSize: 13.5, fontWeight: 650, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
  destMeta: { fontSize: 12, color: "var(--text-2)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
  tick: { width: 20, height: 20, borderRadius: 6, border: "1px solid var(--line-strong)", display: "grid", placeItems: "center", color: "var(--surface)" },
  tickOn: { background: "var(--c-leads)", borderColor: "var(--c-leads)" },
  files: { display: "grid", gap: 8 },
  file: { display: "grid", gridTemplateColumns: "44px minmax(0, 1fr) auto", gap: 10, alignItems: "center", border: "1px solid var(--line)", borderRadius: 10, padding: 6 },
  thumb: { width: 44, height: 44, borderRadius: 8, objectFit: "cover", background: "var(--surface-2)", display: "block" },
  fileName: { fontSize: 13, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
  upload: { height: 40, justifySelf: "start", [theme.breakpoints.down("xs")]: { height: 44 } },
  counter: { fontSize: 12, textAlign: "right", color: "var(--text-2)", marginTop: -8 },
  over: { color: "var(--c-lost)", fontWeight: 650 },
  custom: { display: "grid", gap: 10, border: "1px solid var(--line)", borderRadius: 12, padding: "6px 12px 12px", minWidth: 0 },
  customHead: { display: "flex", alignItems: "center", gap: 8, fontWeight: 650, fontSize: 13.5, minHeight: 44 },
  problems: { margin: 0, padding: "8px 12px 8px 28px", borderRadius: 10, background: "var(--note-warn-bg)", border: "1px solid var(--note-warn-line)", color: "var(--note-warn-text)", fontSize: 12.5, display: "grid", gap: 2 },
  actions: { [theme.breakpoints.down("xs")]: { "& .MuiButton-root": { minHeight: 44 } } },
  aside: { display: "grid", gap: 10, alignContent: "start", alignSelf: "start", minWidth: 0, [theme.breakpoints.up("md")]: { position: "sticky", top: 0 } },
  card: { border: "1px solid var(--line)", borderRadius: 14, overflow: "hidden", background: "var(--surface)", minWidth: 0 },
  cardHead: { display: "flex", alignItems: "center", gap: 8, padding: "10px 12px", minWidth: 0 },
  avatar: { width: 30, height: 30, borderRadius: 99, flex: "none", display: "grid", placeItems: "center", fontSize: 12.5, fontWeight: 700, background: "var(--surface-2)", border: "1px solid var(--line)" },
  who: { fontSize: 13, fontWeight: 650, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", minWidth: 0 },
  sub: { fontSize: 11.5, color: "var(--text-2)", display: "flex", alignItems: "center", gap: 4 },
  media: { width: "100%", display: "block", objectFit: "cover", background: "var(--surface-2)" },
  square: { aspectRatio: "1 / 1" },
  tall: { aspectRatio: "9 / 16", maxHeight: 460 },
  wide: { aspectRatio: "4 / 3" },
  blank: { display: "grid", placeItems: "center", color: "var(--text-2)", fontSize: 12.5, padding: 16, textAlign: "center" },
  text: { padding: "8px 12px 12px", fontSize: 13, whiteSpace: "pre-wrap", overflowWrap: "anywhere", maxHeight: 180, overflow: "hidden" },
  icons: { display: "flex", gap: 14, padding: "10px 12px 0" },
  more: { fontSize: 11.5, color: "var(--text-2)", padding: "6px 12px 0" },
  tt: { position: "relative", aspectRatio: "9 / 16", maxHeight: 460, background: "var(--surface-2)", overflow: "hidden" },
  ttText: { position: "absolute", left: 0, right: 0, bottom: 0, padding: "40px 12px 12px", fontSize: 12.5, color: "white", background: "linear-gradient(transparent, rgba(0,0,0,.65))", overflowWrap: "anywhere", maxHeight: "50%", overflow: "hidden" },
  locked: { fontSize: 12.5, color: "var(--text-2)", display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" },
}));

const isVideo = (m) => m.type === "video";
const initial = (s) => String(s || "?").replace(/^@/, "").trim().charAt(0).toUpperCase() || "?";

// a prévia do Instagram: o cartão do feed (ou o Story, em pé)
const InstagramPreview = ({ classes, name, media, caption, story }) => {
  const first = media[0];
  const shape = story ? classes.tall : classes.square;
  return (
    <div className={classes.card} data-testid="preview-instagram">
      <div className={classes.cardHead}><span className={classes.avatar}>{initial(name)}</span><span className={classes.who}>{name}</span></div>
      {first ? (isVideo(first) ? <video className={`${classes.media} ${shape}`} src={first.url} muted controls preload="metadata" /> : <img className={`${classes.media} ${shape}`} src={first.url} alt="Prévia no Instagram" />)
        : <div className={`${classes.media} ${shape} ${classes.blank}`}>O Instagram precisa de uma imagem ou de um vídeo.</div>}
      {!story && <div className={classes.icons} aria-hidden="true"><Heart size={20} /><MessageCircle size={20} /><Send size={20} /></div>}
      {media.length > 1 && <div className={classes.more}>{media.length} itens no carrossel</div>}
      {!story && caption ? <div className={classes.text}><b>{String(name || "").replace(/^@/, "")}</b> {caption}</div> : null}
      {story ? <div className={classes.more} style={{ paddingBottom: 10 }}>Story não leva legenda.</div> : null}
    </div>
  );
};

// a prévia da Página do Facebook: o texto em cima, as fotos ou o vídeo embaixo
const FacebookPreview = ({ classes, name, media, caption, link }) => {
  const first = media[0];
  return (
    <div className={classes.card} data-testid="preview-facebook">
      <div className={classes.cardHead}>
        <span className={classes.avatar}>{initial(name)}</span>
        <span style={{ minWidth: 0 }}><div className={classes.who}>{name}</div><div className={classes.sub}>Agendado <Globe size={11} aria-hidden="true" /></div></span>
      </div>
      {caption ? <div className={classes.text} style={{ paddingTop: 0 }}>{caption}</div> : null}
      {first ? (isVideo(first) ? <video className={`${classes.media} ${classes.wide}`} src={first.url} muted controls preload="metadata" /> : <img className={`${classes.media} ${classes.wide}`} src={first.url} alt="Prévia na Página do Facebook" />) : null}
      {media.length > 1 && <div className={classes.more} style={{ paddingBottom: 10 }}>{media.length} fotos no post</div>}
      {!first && link ? <div className={classes.more} style={{ paddingBottom: 10, overflowWrap: "anywhere" }}>{link}</div> : null}
      {!first && !caption && !link ? <div className={classes.blank}>A prévia aparece quando houver texto, link ou fotos.</div> : null}
    </div>
  );
};

// a prévia do TikTok: o vídeo em pé, com a legenda por cima
const TiktokPreview = ({ classes, name, media, caption }) => {
  const first = media[0];
  return (
    <div className={classes.card} data-testid="preview-tiktok">
      <div className={classes.tt}>
        {first && isVideo(first) ? <video className={classes.media} style={{ height: "100%" }} src={first.url} muted controls preload="metadata" /> : <div className={classes.blank} style={{ height: "100%" }}>O TikTok publica um vídeo.</div>}
        {first && isVideo(first) ? <div className={classes.ttText}><b>{name}</b>{caption ? <div>{caption}</div> : null}</div> : null}
      </div>
    </div>
  );
};

// as opções do TikTok de uma conta escolhida (o que o TikTok exige na tela: privacidade, interações, conteúdo comercial)
const TiktokDestination = ({ accountId, value, videoUrl, onChange, onProblem }) => {
  const change = useCallback((patch) => onChange(accountId, patch), [accountId, onChange]);
  const problem = useCallback((p) => onProblem(accountId, p), [accountId, onProblem]);
  return <TiktokOptions accountId={Number(accountId)} value={value} videoUrl={videoUrl} onChange={change} onProblem={problem} />;
};

// `initialForm`: um formulário pronto (duplicar uma publicação); senão, o do grupo em edição ou um vazio
const PostEditor = ({ open, group, initialForm, overview, onClose, onSaved }) => {
  const classes = useStyles();
  const theme = useTheme();
  const narrow = useMediaQuery(theme.breakpoints.down("xs"));
  const [form, setForm] = useState(() => initialForm || (group ? formOf(group) : emptyForm(overview)));
  const [when, setWhen] = useState({ day: "", time: "" });
  const [busy, setBusy] = useState(null);
  const [uploading, setUploading] = useState(false);
  const [tab, setTab] = useState(null);
  const [tiktokIssues, setTiktokIssues] = useState({});
  const [quota, setQuota] = useState(null);

  useEffect(() => {
    if (!open) return;
    const f = initialForm || (group ? formOf(group) : emptyForm(overview));
    setForm(f);
    setWhen(toLocalParts(f.scheduledAt));
    setTiktokIssues({});
    setTab(null);
    // the editor opens on the publication, not on the accounts: they change only when it opens
  }, [open, group, initialForm]); // eslint-disable-line react-hooks/exhaustive-deps

  const choices = useMemo(() => destinationChoices(overview), [overview]);
  const lockedDests = form.destinations.filter((d) => d.locked);
  const active = form.destinations.filter((d) => !d.locked);
  const networks = networksOf(active);
  const previewNetworks = networksOf(form.destinations);
  const current = previewNetworks.includes(tab) ? tab : previewNetworks[0] || null;
  const limit = strictestLimit(networks, form);
  const scheduledAt = fromLocalParts(when.day, when.time);
  const problems = problemsOf(form, { schedule: true, scheduledAt });
  const draftProblems = problemsOf(form, { schedule: false });
  const tiktokProblem = active.filter((d) => d.network === "tiktok").map((d) => tiktokIssues[d.accountId]).find(Boolean);
  const set = (patch) => setForm((f) => ({ ...f, ...patch }));
  const hasComments = networks.some((n) => n === "facebook" || (n === "instagram" && !form.story));
  // o primeiro comentário: só onde a conta pode comentar (a Página sem pages_manage_engagement fica de fora, e a tela diz)
  const noComment = noCommentPages(overview);
  const blockedPages = active.filter((d) => d.network === "facebook" && noComment.includes(d.whatsappId));
  const commentTargets = active.filter((d) => (d.network === "instagram" && !form.story) || (d.network === "facebook" && !noComment.includes(d.whatsappId)));
  const igKind = networks.includes("instagram") ? kindFor("instagram", form.media, { story: form.story }) : null;
  const onlyStory = networks.length === 1 && networks[0] === "instagram" && form.story;

  // the 24-hour limit of the Instagram account (one account chosen, with the publishing on)
  const igAccounts = active.filter((d) => d.network === "instagram" && d.whatsappId);
  const igId = igAccounts.length === 1 ? igAccounts[0].whatsappId : null;
  const igOn = !!(overview.publishing && overview.publishing.instagram);
  useEffect(() => {
    setQuota(null);
    if (!open || !igOn || !igId) return undefined;
    let alive = true;
    api.get(`/posts/limit/${igId}`).then(({ data }) => { if (alive) setQuota(data); }).catch(() => { if (alive) setQuota({ unknown: true }); });
    return () => { alive = false; };
  }, [open, igOn, igId]);

  const toggleDest = (choice) => setForm((f) => {
    const k = destKey(choice);
    const has = f.destinations.find((d) => !d.locked && destKey(d) === k);
    if (has) return { ...f, destinations: f.destinations.filter((d) => d !== has) };
    // a publication that already went out on this account does not get it again
    if (f.destinations.some((d) => d.locked && destKey(d) === k)) return f;
    const tiktok = choice.network === "tiktok" && !(f.tiktok || {})[choice.accountId] ? { ...(f.tiktok || {}), [choice.accountId]: emptyTiktokOptions() } : f.tiktok;
    return { ...f, tiktok, destinations: [...f.destinations, { network: choice.network, whatsappId: choice.whatsappId || null, accountId: choice.accountId || null, name: choice.name }] };
  });
  const setCustom = (network, patch) => setForm((f) => ({ ...f, custom: { ...(f.custom || {}), [network]: { on: false, caption: f.caption || "", ...((f.custom || {})[network] || {}), ...patch } } }));
  const setTiktok = useCallback((accountId, patch) => setForm((f) => ({ ...f, tiktok: { ...(f.tiktok || {}), [accountId]: { ...emptyTiktokOptions(), ...((f.tiktok || {})[accountId] || {}), ...patch } } })), []);
  const setTiktokIssue = useCallback((accountId, p) => setTiktokIssues((m) => (m[accountId] === p ? m : { ...m, [accountId]: p })), []);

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
        const url = URL.createObjectURL(file);
        added.push({ file: up.filename, name: up.originalname, type: /^video\//.test(file.type) || /\.(mp4|mov)$/i.test(file.name) ? "video" : "image", url, ...(file.size ? { size: file.size } : {}) });
        // as medidas (proporção e duração) chegam depois, sem segurar o envio
        const name = up.filename;
        measureFile(file, url).then((m) => setForm((f) => ({ ...f, media: f.media.map((x) => (x.file === name ? { ...x, ...m } : x)) })));
      } catch (err) {
        toastError(err);
      }
    }
    setUploading(false);
    setForm((f) => ({ ...f, media: [...f.media, ...added].slice(0, 10) }));
  };
  // a capa do Reels: uma imagem enviada à parte
  const uploadCover = async (file) => {
    if (!file) return;
    setUploading(true);
    try {
      const data = new FormData();
      data.append("file", file);
      const { data: up } = await api.post("/uploads", data);
      setForm((f) => ({ ...f, cover: { file: up.filename, name: up.originalname, url: URL.createObjectURL(file) } }));
    } catch (err) {
      toastError(err);
    }
    setUploading(false);
  };
  const move = (i, d) => setForm((f) => {
    const media = [...f.media];
    [media[i], media[i + d]] = [media[i + d], media[i]];
    return { ...f, media };
  });

  const save = async (status) => {
    // uma rede que a rede não confirmou (pode ter saído): a pessoa confere antes, para não publicar duas vezes
    const uncertain = (group || []).filter((p) => p.uncertain && active.some((d) => d.id === p.id));
    let confirm = false;
    if (uncertain.length) {
      confirm = await confirmDialog({
        title: "Conferiu na rede?",
        message: `${uncertain.map((p) => networkOf(p.network).short).join(" e ")}: a rede não respondeu quando a publicação ia sair, e ela pode ter sido publicada. Confira na conta. Se ela não está lá, salve; se está, cancele, ou ela sai duas vezes.`,
        confirmText: "Não saiu, salvar",
      });
      if (!confirm) return;
    }
    setBusy(status);
    try {
      const body = {
        ...payloadOf(form, { status, scheduledAt, automation: hasComments ? automationPayload(form.automation) : null, noComment }),
        ...(confirm ? { confirm: true } : {}),
      };
      const { data } = form.key ? await api.put(`/posts/groups/${form.key}`, body) : await api.post("/posts", body);
      onSaved(data, status);
    } catch (err) {
      toastError(err);
    }
    setBusy(null);
  };

  const nameOf = (network) => {
    const d = form.destinations.find((x) => x.network === network);
    return (d && d.name) || networkOf(network).short;
  };
  const canDraft = active.length > 0 && !draftProblems.length;
  const canSchedule = canDraft && !problems.length && !tiktokProblem;
  const counterText = (text, max) => `${String(text || "").length.toLocaleString("pt-BR")} de ${max.toLocaleString("pt-BR")}`;

  return (
    <Dialog open={open} onClose={busy ? undefined : onClose} maxWidth="lg" fullWidth fullScreen={narrow} aria-labelledby="post-editor-title">
      <DialogTitle id="post-editor-title">{form.key ? "Editar publicação" : "Nova publicação"}</DialogTitle>
      <DialogContent dividers>
        <div className={classes.body}>
          <div className={classes.form}>
            <fieldset className={classes.group}>
              <legend className={classes.legend}>Onde publicar</legend>
              {choices.length || lockedDests.length ? (
                <div className={classes.dests}>
                  {lockedDests.map((d) => (
                    <button key={`locked-${d.id}`} type="button" role="checkbox" aria-checked="true" aria-disabled="true" disabled className={classes.dest} aria-label={`${networkOf(d.network).short}: ${d.name}, já ${d.status === "published" ? "publicado" : "saindo"}`}>
                      <NetworkIcon network={d.network} size={20} />
                      <span style={{ minWidth: 0 }}><div className={classes.destName}>{d.name}</div><div className={classes.destMeta}>{d.status === "published" ? "Já publicado: não muda" : "Saindo agora: não muda"}</div></span>
                      <span className={`${classes.tick} ${classes.tickOn}`}><Check size={14} /></span>
                    </button>
                  ))}
                  {choices.filter((c) => !lockedDests.some((d) => destKey(d) === destKey(c))).map((c) => {
                    const on = active.some((d) => destKey(d) === destKey(c));
                    const s = accountState(c);
                    return (
                      <button key={destKey(c)} type="button" role="checkbox" aria-checked={on} className={classes.dest} onClick={() => toggleDest(c)} aria-label={`${networkOf(c.network).short}: ${c.name}`}>
                        <NetworkIcon network={c.network} size={20} />
                        <span style={{ minWidth: 0 }}>
                          <div className={classes.destName}>{c.name}</div>
                          <div className={classes.destMeta} style={s.tone === "bad" ? { color: "var(--c-lost)" } : undefined}>{s.tone === "bad" ? s.label : networkOf(c.network).label}</div>
                        </span>
                        <span className={`${classes.tick} ${on ? classes.tickOn : ""}`} aria-hidden="true">{on ? <Check size={14} /> : null}</span>
                      </button>
                    );
                  })}
                </div>
              ) : (
                <div className={classes.hint}>Nenhuma conta para publicar. O Instagram e a Página do Facebook são conectados em Conexões; o TikTok, em Contas, nesta tela.</div>
              )}
              {lockedDests.length ? <div className={classes.hint}>As redes onde a publicação já saiu ficam como estão; a edição muda só as outras.</div> : null}
            </fieldset>

            <div className={classes.group}>
              <span className={classes.legend}>Arquivos</span>
              <div className={classes.files}>
                {form.media.map((m, i) => (
                  <div key={`${m.file}-${i}`} className={classes.file}>
                    {isVideo(m) ? <video className={classes.thumb} src={m.url} muted preload="metadata" aria-label="Vídeo" /> : <img className={classes.thumb} src={m.url} alt="" />}
                    <span className={classes.fileName} title={m.name || m.file}>{m.name || m.file}</span>
                    <span style={{ display: "inline-flex" }}>
                      {form.media.length > 1 && <IconAction title="Subir" disabled={i === 0} onClick={() => move(i, -1)}><ArrowUp size={16} /></IconAction>}
                      {form.media.length > 1 && <IconAction title="Descer" disabled={i === form.media.length - 1} onClick={() => move(i, 1)}><ArrowDown size={16} /></IconAction>}
                      <IconAction title="Remover arquivo" onClick={() => setForm((f) => ({ ...f, media: f.media.filter((_, k) => k !== i) }))}><Trash2 size={16} /></IconAction>
                    </span>
                  </div>
                ))}
                {form.media.length < 10 && (
                  <Button component="label" variant="outlined" className={classes.upload} startIcon={uploading ? <CircularProgress size={16} /> : <ImagePlus size={16} />} disabled={uploading}>
                    {uploading ? "Enviando..." : form.media.length ? "Adicionar arquivos" : "Escolher arquivos"}
                    <input hidden type="file" accept={ACCEPT} multiple onChange={(e) => { const list = e.target.files; upload(list); e.target.value = ""; }} />
                  </Button>
                )}
              </div>
              <div className={classes.hint}>Imagens JPG, PNG ou WEBP e vídeos MP4 ou MOV, até 10 arquivos. Cada rede usa o que aceita: o tipo de post sai dos arquivos.</div>
            </div>

            {!onlyStory && (
              <div className={classes.group}>
                <TextField variant="outlined" multiline minRows={4} id="post-caption" label={networks.length > 1 ? "Legenda (comum às redes)" : "Legenda"} value={form.caption || ""} onChange={(e) => set({ caption: e.target.value })} />
                <div className={`${classes.counter} ${String(form.caption || "").length > limit.max ? classes.over : ""}`} data-testid="caption-counter">
                  {counterText(form.caption, limit.max)}{limit.network && networks.length > 1 ? ` (limite do ${networkOf(limit.network).short})` : ""}
                </div>
              </div>
            )}

            {networks.map((network) => {
              const own = (form.custom || {})[network] || {};
              const label = networkOf(network).short;
              const kind = kindFor(network, form.media, { story: form.story });
              return (
                <section key={network} className={classes.custom} aria-label={`Ajustes para o ${label}`}>
                  <div className={classes.customHead}><NetworkIcon network={network} size={16} />{networkOf(network).label}{kind ? <span className={classes.hint} style={{ fontWeight: 400 }}>· {kindOf(kind, network).label}</span> : null}</div>
                  {network === "instagram" && (
                    <FormControlLabel control={<Checkbox color="primary" checked={!!form.story} onChange={(e) => set({ story: e.target.checked })} disabled={form.media.length > 1} />} label="Publicar como Story (sem legenda)" />
                  )}
                  {network === "instagram" && igKind === "reel" && (
                    <>
                      <FormControlLabel control={<Switch color="primary" checked={form.shareToFeed !== false} onChange={(e) => set({ shareToFeed: e.target.checked })} />} label="Mostrar também no feed" />
                      <div className={classes.hint}>Desligado, o Reels aparece só na aba de Reels do perfil.</div>
                      <div className={classes.file} style={{ gridTemplateColumns: form.cover ? "44px minmax(0, 1fr) auto" : "minmax(0, 1fr)" }}>
                        {form.cover ? <img className={classes.thumb} src={form.cover.url || ""} alt="" /> : null}
                        <span className={classes.fileName}>{form.cover ? `Capa: ${form.cover.name || form.cover.file}` : "Sem capa escolhida: o Instagram usa um quadro do vídeo."}</span>
                        {form.cover ? <IconAction title="Tirar a capa" onClick={() => set({ cover: null })}><Trash2 size={16} /></IconAction> : null}
                      </div>
                      <Button component="label" variant="outlined" className={classes.upload} startIcon={<ImagePlus size={16} />} disabled={uploading}>
                        {form.cover ? "Trocar a capa" : "Escolher a capa (opcional)"}
                        <input hidden type="file" accept={IMAGE_ACCEPT} onChange={(e) => { const f = e.target.files && e.target.files[0]; uploadCover(f); e.target.value = ""; }} />
                      </Button>
                    </>
                  )}
                  {network === "instagram" && igKind === "image" && (
                    <TextField variant="outlined" size="small" multiline id="post-alt-text" label="Texto alternativo (opcional)" value={form.altText || ""} onChange={(e) => set({ altText: e.target.value })}
                      inputProps={{ maxLength: 1000 }} helperText="Descreve a imagem para quem usa leitor de tela." />
                  )}
                  {!(network === "instagram" && form.story) && (
                    <FormControlLabel control={<Switch color="primary" checked={!!own.on} onChange={(e) => setCustom(network, { on: e.target.checked })} />} label={`Personalizar para o ${label}`} />
                  )}
                  {own.on && !(network === "instagram" && form.story) && (
                    <>
                      <TextField variant="outlined" multiline minRows={3} id={`post-caption-${network}`} label={`Legenda do ${label}`} value={own.caption || ""} onChange={(e) => setCustom(network, { caption: e.target.value })} />
                      <div className={`${classes.counter} ${String(own.caption || "").length > CAPTION_LIMITS[network] ? classes.over : ""}`}>{counterText(own.caption, CAPTION_LIMITS[network])}</div>
                    </>
                  )}
                  {network === "instagram" && quota && (
                    <div className={classes.hint}>{quota.unknown ? "Não foi possível consultar o limite de publicações desta conta agora." : `Limite da conta: ${quota.used} de ${quota.total} publicações pela API nas últimas 24 h.`}</div>
                  )}
                  {network === "facebook" && !form.media.length && (
                    <TextField variant="outlined" size="small" id="post-link" label="Link (opcional)" placeholder="https://" value={form.link || ""} onChange={(e) => set({ link: e.target.value })} />
                  )}
                  {network === "tiktok" && active.filter((d) => d.network === "tiktok" && d.accountId).map((d) => (
                    <TiktokDestination key={d.accountId} accountId={d.accountId} value={(form.tiktok || {})[d.accountId] || emptyTiktokOptions()} videoUrl={form.media[0] && form.media[0].url} onChange={setTiktok} onProblem={setTiktokIssue} />
                  ))}
                  {!(overview.publishing && overview.publishing[network]) && <div className={classes.hint}>A publicação {network === "facebook" ? "na Página" : `no ${label}`} está desligada: o post fica agendado e só sai quando a administração ligar.</div>}
                </section>
              );
            })}

            {blockedPages.length > 0 && (
              <div className={classes.hint}>
                {blockedPages.map((d) => d.name).join(", ")}: a Página não deu a permissão de comentar (pages_manage_engagement), então o primeiro comentário não vai para ela. Use Entrar de novo na Página em Conexões depois que a Meta aprovar.
              </div>
            )}
            {commentTargets.length > 0 && (
              <TextField variant="outlined" multiline minRows={2} id="post-first-comment" label="Primeiro comentário (opcional)" value={form.firstComment || ""} onChange={(e) => set({ firstComment: e.target.value })} inputProps={{ maxLength: 2200 }}
                helperText="Sai logo depois do post, pela própria conta ou Página. O TikTok não tem primeiro comentário." />
            )}

            <div className={classes.row}>
              <TextField type="date" variant="outlined" size="small" id="post-day" label="Dia" InputLabelProps={{ shrink: true }} value={when.day} onChange={(e) => { const day = e.target.value; setWhen((w) => ({ ...w, day })); }} />
              <TextField type="time" variant="outlined" size="small" id="post-time" label="Hora" InputLabelProps={{ shrink: true }} value={when.time} onChange={(e) => { const time = e.target.value; setWhen((w) => ({ ...w, time })); }} />
            </div>
            <div className={classes.hint} style={{ marginTop: -10 }}>No horário da empresa. Todas as redes saem no mesmo horário; cada uma é acompanhada separada.</div>

            {hasComments && <PostAutomation open={open} kind={form.story ? "story" : "image"} value={form.automation || null} onChange={(automation) => set({ automation })} />}

            {(overview.polos || []).length > 0 && (
              <TextField select variant="outlined" size="small" id="post-polo" label="Polo" value={form.poloId || ""} onChange={(e) => set({ poloId: e.target.value })} helperText="Quem coordena o polo também vê e edita esta publicação.">
                <MenuItem value="">{overview.isAdmin ? "Sem polo (só a administração)" : "Sem polo (só você e a administração)"}</MenuItem>
                {overview.polos.map((p) => <MenuItem key={p.id} value={p.id}>{p.name}</MenuItem>)}
              </TextField>
            )}

            {active.length > 0 && (problems.length > 0 || tiktokProblem) && (
              <ul className={classes.problems} role="status" aria-label="O que falta para agendar">
                {problems.map((p, i) => <li key={i}>{p.text}</li>)}
                {tiktokProblem ? <li>TikTok: {tiktokProblem}</li> : null}
              </ul>
            )}
          </div>

          <aside className={classes.aside} aria-label="Prévia">
            {previewNetworks.length > 1 && (
              <Segmented label="Prévia por rede" items={previewNetworks.map((n) => [n, networkOf(n).short])} value={current} onChange={setTab} />
            )}
            {current === "instagram" && <InstagramPreview classes={classes} name={nameOf("instagram")} media={form.media} caption={captionFor(form, "instagram")} story={form.story} />}
            {current === "facebook" && <FacebookPreview classes={classes} name={nameOf("facebook")} media={form.media} caption={captionFor(form, "facebook")} link={form.media.length ? "" : form.link} />}
            {current === "tiktok" && <TiktokPreview classes={classes} name={nameOf("tiktok")} media={form.media} caption={captionFor(form, "tiktok")} />}
            {!current && <div className={`${classes.card} ${classes.blank}`} style={{ minHeight: 200 }}>Escolha onde publicar para ver a prévia de cada rede.</div>}
            {lockedDests.length ? (
              <div className={classes.locked}>{lockedDests.map((d) => <StateChip key={d.id} tone={d.status === "published" ? "ok" : "warn"}>{networkOf(d.network).short}: {d.status === "published" ? "publicado" : "saindo"}</StateChip>)}</div>
            ) : null}
          </aside>
        </div>
      </DialogContent>
      <DialogActions className={classes.actions} style={{ flexWrap: "wrap", gap: 6 }}>
        <Button onClick={onClose} disabled={!!busy}>Cancelar</Button>
        <Button variant="outlined" onClick={() => save("draft")} disabled={!!busy || uploading || !canDraft}>{busy === "draft" ? "Salvando..." : "Salvar rascunho"}</Button>
        <Button variant="contained" color="primary" onClick={() => save("scheduled")} disabled={!!busy || uploading || !canSchedule}>
          {busy === "scheduled" ? "Agendando..." : networks.length > 1 ? `Agendar em ${networks.length} redes` : "Agendar"}
        </Button>
      </DialogActions>
    </Dialog>
  );
};

export default PostEditor;
