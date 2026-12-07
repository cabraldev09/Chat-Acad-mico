import React, { useCallback, useEffect, useRef, useState } from "react";
import QRCode from "qrcode.react";
import { toast } from "react-toastify";
import {
  Button, Dialog, DialogActions, DialogContent, DialogTitle, FormControlLabel, IconButton, MenuItem, Switch, TextField, makeStyles, useMediaQuery, useTheme,
} from "@material-ui/core";
import { ArrowDown, ArrowUp, Copy, ExternalLink, Image as ImageIcon, QrCode, Trash2 } from "lucide-react";

import api from "../../services/api";
import toastError from "../../errors/toastError";
import { ErrorState } from "../../components/ui";
import { confirmDialog } from "../../components/ConfirmDialog";
import BrandLoader from "../../components/BrandLoader";
import { useUniversities } from "../../hooks/useUniversities";
import { SetCard } from "./ui";
import { CaptureView } from "../PoloPages/Capture";
import { LinksView } from "../PoloPages/Links";
import { coverSrc } from "../PoloPages/shared";
import { POLO_QR_COLORS } from "../../theme/poloPages";

// Configurações > Captação > Páginas dos polos: the capture page (/p/<endereço>) and the links page (/l/<endereço>) of each polo. The
// administration manages every polo; the coordination only the polos it belongs to (the server decides: the list of polos comes with
// the pages). Who signs up becomes a lead of the polo with the origin "Página de captura"; a click on a link is only a number.
const useStyles = makeStyles((theme) => ({
  hint: { fontSize: 12.5, color: theme.palette.text.secondary, lineHeight: 1.5 },
  item: { display: "grid", gap: 8, padding: "14px 0", borderTop: theme.border ? theme.border.divider : "1px solid rgba(0,0,0,.08)", minWidth: 0 },
  head: { display: "flex", gap: 8, alignItems: "baseline", flexWrap: "wrap", minWidth: 0 },
  name: { fontWeight: 700, fontSize: 15, overflowWrap: "anywhere" },
  tag: { fontSize: 11.5, fontWeight: 700, borderRadius: 999, padding: "2px 8px" },
  on: { background: "rgba(22,163,74,.12)", color: "#16a34a" },
  off: { background: theme.palette.action.hover, color: theme.palette.text.secondary },
  url: { display: "flex", gap: 6, alignItems: "center", flexWrap: "wrap", minWidth: 0 },
  mono: { fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace", fontSize: 12.5, background: theme.palette.action.hover, borderRadius: 8, padding: "6px 10px", wordBreak: "break-all", flex: "1 1 220px", minWidth: 0 },
  actions: { display: "flex", gap: 6, flexWrap: "wrap" },
  form: { display: "grid", gap: 14, gridTemplateColumns: "repeat(2, minmax(0, 1fr))", [theme.breakpoints.down("xs")]: { gridTemplateColumns: "minmax(0, 1fr)" } },
  full: { gridColumn: "1 / -1" },
  linkRow: { display: "grid", gap: 8, gridTemplateColumns: "150px minmax(0,1fr) minmax(0,1.3fr) auto", alignItems: "center", padding: "10px 0", borderTop: theme.border ? theme.border.divider : "1px solid rgba(0,0,0,.08)", [theme.breakpoints.down("sm")]: { gridTemplateColumns: "minmax(0, 1fr)" } },
  rowTools: { display: "flex", gap: 2, alignItems: "center", flexWrap: "wrap" },
  editor: { display: "grid", gap: 24, gridTemplateColumns: "minmax(0, 1fr) 380px", alignItems: "start", [theme.breakpoints.down("sm")]: { gridTemplateColumns: "minmax(0, 1fr)" } },
  sections: { display: "grid", gap: 22, minWidth: 0 },
  section: { minWidth: 0 },
  secTitle: { margin: "0 0 12px", fontSize: 15, fontWeight: 700 },
  label: { fontSize: 13.5, fontWeight: 600 },
  swatch: { width: 18, height: 18, borderRadius: 5, marginRight: 8, flex: "none", border: "1px solid rgba(0,0,0,.2)" },
  faqRow: { display: "grid", gap: 8, gridTemplateColumns: "minmax(0, 1fr) minmax(0, 1.4fr) auto", alignItems: "start", padding: "8px 0", [theme.breakpoints.down("xs")]: { gridTemplateColumns: "minmax(0, 1fr)" } },
  cover: { display: "flex", gap: 14, alignItems: "flex-start", minWidth: 0, flexWrap: "wrap" },
  coverThumb: { width: 128, height: 72, borderRadius: 10, overflow: "hidden", flex: "none", display: "grid", placeItems: "center", background: theme.palette.action.hover, color: theme.palette.text.secondary, "& img": { width: "100%", height: "100%", objectFit: "cover" } },
  coverText: { display: "grid", gap: 6, flex: "1 1 220px", minWidth: 0 },
  previewCol: { position: "sticky", top: 0, minWidth: 0 },
  previewBox: { display: "grid", gap: 8, minWidth: 0 },
  previewTabs: { display: "flex", gap: 6 },
  previewFrame: { height: "min(68vh, 720px)", overflowY: "auto", overflowX: "hidden", borderRadius: 14, border: theme.border ? theme.border.divider : "1px solid rgba(0,0,0,.12)", [theme.breakpoints.down("sm")]: { height: "auto", maxHeight: "none" } },
  qrHidden: { position: "absolute", left: -10000, top: 0, width: 1, height: 1, overflow: "hidden" },
  sub: { display: "flex", gap: 10, alignItems: "baseline", padding: "8px 0", borderTop: theme.border ? theme.border.divider : "1px solid rgba(0,0,0,.08)", flexWrap: "wrap", fontSize: 13.5 },
}));

const KINDS = { whatsapp: "WhatsApp", capture: "Página de captura", site: "Site", custom: "Outro link" };
const PLACEHOLDER = { whatsapp: "(69) 3222-1000", site: "https://", custom: "https://" };
const WELCOME = { sent: "Boas-vindas enviada", skipped: "Boas-vindas não enviada (sem número oficial ou modelo aprovado)", failed: "Boas-vindas falhou" };
const when = (d) => (d ? new Date(d).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }) : "");
const copy = (text) => { try { navigator.clipboard.writeText(text); toast.success("Link copiado."); } catch (e) { toast.error("Não foi possível copiar."); } };
const EMPTY = {
  poloId: "", title: "", slug: "", intro: "", institutionId: "", courseId: "", color: "", whatsapp: "", captureEnabled: true, linksEnabled: true, welcomeEnabled: false, welcomeTemplate: "",
  address: "", hours: "", mapsUrl: "", highlights: ["", "", "", ""], faq: [],
};
const MAX_COVER = 2 * 1024 * 1024;
const rateOf = (sent, views) => (views > 0 ? `${((sent / views) * 100).toFixed(1).replace(".", ",")}%` : "sem visitas ainda");

// the QR Code of a link as a PNG: drawn only when asked (off the screen), saved and removed
const QrButton = ({ url, file, label }) => {
  const c = useStyles();
  const [on, setOn] = useState(false);
  const box = useRef(null);
  useEffect(() => {
    if (!on) return;
    const canvas = box.current && box.current.querySelector("canvas");
    try {
      if (!canvas) throw new Error("no canvas");
      const a = document.createElement("a");
      a.href = canvas.toDataURL("image/png");
      a.download = file;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
    } catch (e) { toast.error("Não foi possível gerar o QR Code."); }
    setOn(false);
  }, [on, file]);
  return (
    <>
      <IconButton size="small" onClick={() => setOn(true)} aria-label={`Baixar o QR Code do ${label}`} title="Baixar QR Code (PNG)"><QrCode size={16} /></IconButton>
      {on && <div className={c.qrHidden} ref={box} aria-hidden="true"><QRCode value={url} size={768} level="M" includeMargin fgColor={POLO_QR_COLORS.fg} bgColor={POLO_QR_COLORS.bg} /></div>}
    </>
  );
};

const UrlRow = ({ url, label, file }) => {
  const c = useStyles();
  return (
    <div className={c.url}>
      <span className={c.mono} aria-label={label}>{url}</span>
      <IconButton size="small" onClick={() => copy(url)} aria-label={`Copiar ${label}`} title="Copiar"><Copy size={16} /></IconButton>
      <IconButton size="small" component="a" href={url} target="_blank" rel="noopener noreferrer" aria-label={`Abrir ${label}`} title="Abrir"><ExternalLink size={16} /></IconButton>
      <QrButton url={url} file={file} label={label} />
    </div>
  );
};

// the draft as the public page reads it: the editor shows the real page (CaptureView / LinksView) with what is on the form
const CONSENT_PREVIEW = "Autorizo o uso do meu nome e WhatsApp para receber contato sobre cursos e matrícula, conforme a LGPD. Posso pedir a exclusão dos meus dados a qualquer momento.";
const draftOf = (f, { page, polos, courses, universities, cover }) => {
  const polo = polos.find((p) => String(p.id) === String(f.poloId));
  const uni = universities.find((u) => String(u.id) === String(f.institutionId)) || universities.find((u) => u.isDefault) || null;
  const fixed = f.courseId ? courses.find((x) => String(x.id) === String(f.courseId)) : null;
  const list = (fixed ? [fixed] : courses.slice(0, 8)).map((x) => ({ id: x.id, name: x.name, modality: x.modality || null }));
  const waLink = page && (page.links || []).find((l) => l.kind === "whatsapp" && l.active !== false && l.url);
  const links = page ? (page.links || []).filter((l) => l.active !== false && (l.kind !== "capture" || f.captureEnabled))
    .map((l) => ({ id: l.id, kind: l.kind, label: l.label, href: l.kind === "whatsapp" ? `https://wa.me/${l.url}` : l.kind === "capture" ? `/p/${f.slug || "endereco"}` : l.url || "#" })) : [];
  return {
    title: f.title.trim() || "Título da página",
    intro: f.intro.trim(),
    polo: { name: polo ? polo.name : "Polo", city: null, state: null },
    institution: uni ? { name: uni.shortName || uni.name, logo: null, site: null } : null,
    color: /^#[0-9a-fA-F]{6}$/.test(f.color) ? f.color : (uni && uni.brandColor) || null,
    coverUrl: cover || null,
    address: f.address.trim() || null,
    hours: f.hours.trim() || null,
    mapsUrl: /^https:\/\//i.test(f.mapsUrl.trim()) ? f.mapsUrl.trim() : null,
    highlights: f.highlights.map((h) => h.trim()).filter(Boolean),
    faq: f.faq.map((x) => ({ q: x.q.trim(), a: x.a.trim() })).filter((x) => x.q && x.a),
    courses: list,
    fixedCourseId: fixed ? fixed.id : null,
    whatsapp: waLink ? waLink.url : f.whatsapp.replace(/\D/g, "").length >= 10 ? `55${f.whatsapp.replace(/\D/g, "")}` : null,
    consent: CONSENT_PREVIEW,
    links,
  };
};

const Preview = ({ data, slug }) => {
  const c = useStyles();
  const [which, setWhich] = useState("capture");
  return (
    <div className={c.previewBox}>
      <div className={c.previewTabs} role="group" aria-label="Qual página ver">
        <Button size="small" variant={which === "capture" ? "contained" : "outlined"} color="primary" disableElevation onClick={() => setWhich("capture")}>Captura</Button>
        <Button size="small" variant={which === "links" ? "contained" : "outlined"} color="primary" disableElevation onClick={() => setWhich("links")}>Links</Button>
      </div>
      <div className={c.previewFrame} aria-label="Prévia da página" data-testid="polo-page-preview">
        {which === "capture" ? <CaptureView data={data} slug={slug} preview /> : <LinksView data={data} slug={slug} preview />}
      </div>
      <div className={c.hint}>Os cursos da prévia são uma amostra. A página mostra os cursos que o polo oferece.</div>
    </div>
  );
};

// the cover photo of a saved page: sent at once (JPG, PNG or WebP up to 2 MB)
const CoverField = ({ page, cover, onChange }) => {
  const c = useStyles();
  const [busy, setBusy] = useState(false);
  const input = useRef(null);
  if (!page) return <div className={c.hint}>Salve a página para enviar a foto de capa.</div>;
  const upload = async (e) => {
    const file = e.target.files && e.target.files[0];
    e.target.value = "";
    if (!file) return;
    if (!/^image\/(jpeg|png|webp)$/.test(file.type)) { toast.error("Envie a foto de capa em JPG, PNG ou WebP."); return; }
    if (file.size > MAX_COVER) { toast.error("A foto de capa pode ter no máximo 2 MB."); return; }
    const body = new FormData();
    body.append("file", file);
    setBusy(true);
    try {
      const { data } = await api.post(`/polo-pages/${page.id}/cover`, body);
      onChange(data && data.coverUrl ? data.coverUrl : null);
      toast.success("Foto de capa salva.");
    } catch (err) { toastError(err); }
    setBusy(false);
  };
  const remove = async () => {
    setBusy(true);
    try {
      await api.delete(`/polo-pages/${page.id}/cover`);
      onChange(null);
      toast.success("Foto de capa removida.");
    } catch (err) { toastError(err); }
    setBusy(false);
  };
  const src = coverSrc(cover);
  return (
    <div className={c.cover}>
      <div className={c.coverThumb} aria-hidden="true">{src ? <img src={src} alt="" /> : <ImageIcon size={22} />}</div>
      <div className={c.coverText}>
        <b>Foto de capa</b>
        <span className={c.hint}>JPG, PNG ou WebP, até 2 MB. Uma foto da fachada ou da sala do polo, deitada. Sem foto, a página usa a cor.</span>
        <div className={c.actions}>
          <input ref={input} type="file" accept="image/jpeg,image/png,image/webp" hidden onChange={upload} aria-label="Escolher a foto de capa" />
          <Button size="small" variant="outlined" disabled={busy} onClick={() => input.current && input.current.click()}>{busy ? "Enviando..." : src ? "Trocar foto" : "Enviar foto"}</Button>
          {src && <Button size="small" disabled={busy} onClick={remove}>Remover</Button>}
        </div>
      </div>
    </div>
  );
};

// create or change one page
const PageDialog = ({ open, page, polos, courses, onClose, onSaved, onCover }) => {
  const c = useStyles();
  const theme = useTheme();
  const phone = useMediaQuery(theme.breakpoints.down("xs"), { noSsr: true });
  const narrow = useMediaQuery(theme.breakpoints.down("sm"), { noSsr: true });
  const universities = useUniversities();
  const [f, setF] = useState(EMPTY);
  const [cover, setCover] = useState(null);
  const [busy, setBusy] = useState(false);
  const [previewOpen, setPreviewOpen] = useState(false);
  const pageId = page ? page.id : null;
  useEffect(() => {
    if (!open) return;
    setF(page ? {
      ...EMPTY, ...page, institutionId: page.institutionId || "", courseId: page.courseId || "", color: page.color || "", whatsapp: "", intro: page.intro || "",
      address: page.address || "", hours: page.hours || "", mapsUrl: page.mapsUrl || "",
      highlights: [0, 1, 2, 3].map((i) => (page.highlights || [])[i] || ""),
      faq: (page.faq || []).map((x) => ({ q: x.q || "", a: x.a || "" })),
    } : { ...EMPTY, poloId: polos.length === 1 ? polos[0].id : "" });
    setCover(page ? page.coverUrl || null : null);
    setPreviewOpen(false);
    // only when the dialog opens or another page is chosen: a new list (after the photo is sent) must not wipe what is being typed
  }, [open, pageId, polos]); // eslint-disable-line react-hooks/exhaustive-deps
  const field = (k) => (e) => { const v = e.target.value; setF((x) => ({ ...x, [k]: v })); };
  const flag = (k) => (e) => { const v = e.target.checked; setF((x) => ({ ...x, [k]: v })); };
  const highlight = (i) => (e) => { const v = e.target.value; setF((x) => ({ ...x, highlights: x.highlights.map((h, j) => (j === i ? v : h)) })); };
  const question = (i, k) => (e) => { const v = e.target.value; setF((x) => ({ ...x, faq: x.faq.map((q, j) => (j === i ? { ...q, [k]: v } : q)) })); };
  const coverChanged = (url) => { setCover(url); if (onCover) onCover(); };
  const save = async () => {
    setBusy(true);
    const body = {
      poloId: f.poloId, title: f.title, intro: f.intro, institutionId: f.institutionId || null, courseId: f.courseId || null, color: f.color.trim() || null,
      captureEnabled: f.captureEnabled, linksEnabled: f.linksEnabled, welcomeEnabled: f.welcomeEnabled, welcomeTemplate: f.welcomeTemplate.trim(),
      address: f.address.trim(), hours: f.hours.trim(), mapsUrl: f.mapsUrl.trim(),
      highlights: f.highlights.map((h) => h.trim()).filter(Boolean),
      faq: f.faq.map((x) => ({ q: x.q.trim(), a: x.a.trim() })).filter((x) => x.q || x.a),
      ...(f.slug.trim() || page ? { slug: f.slug.trim() } : {}),
      ...(!page && f.whatsapp.trim() ? { whatsapp: f.whatsapp.trim() } : {}),
    };
    try {
      if (page) await api.put(`/polo-pages/${page.id}`, body);
      else await api.post("/polo-pages", body);
      toast.success(page ? "Página salva." : "Página criada.");
      onSaved();
    } catch (e) { toastError(e); }
    setBusy(false);
  };
  const draft = draftOf(f, { page, polos, courses, universities, cover });
  const slug = f.slug || (page && page.slug) || "endereco";
  return (
    <Dialog open={open} onClose={busy ? undefined : onClose} fullScreen={phone} maxWidth="lg" fullWidth>
      <DialogTitle>{page ? "Editar página do polo" : "Nova página do polo"}</DialogTitle>
      <DialogContent>
        <div className={c.editor}>
          <div className={c.sections}>
            <section className={c.section} aria-labelledby="pp-ed-content">
              <h3 id="pp-ed-content" className={c.secTitle}>Conteúdo</h3>
              <div className={c.form}>
                <TextField select variant="outlined" size="small" label="Polo" value={f.poloId} onChange={field("poloId")} required>
                  {polos.map((p) => <MenuItem key={p.id} value={p.id}>{p.name}</MenuItem>)}
                </TextField>
                <TextField id="pp-title" variant="outlined" size="small" label="Título" value={f.title} onChange={field("title")} required inputProps={{ maxLength: 120 }} placeholder="Graduação no Polo Centro" />
                <TextField className={c.full} variant="outlined" size="small" label="Endereço da página" value={f.slug} onChange={field("slug")} inputProps={{ maxLength: 60 }}
                  helperText={`${window.location.origin}/p/${f.slug || "endereco"} e /l/${f.slug || "endereco"}. ${page ? "" : "Vazio: gerado a partir do título. "}Letras minúsculas, números e hífen.`} />
                <TextField className={c.full} variant="outlined" size="small" label="Texto da página" value={f.intro} onChange={field("intro")} multiline minRows={3} inputProps={{ maxLength: 1000 }}
                  helperText="Opcional. Sem texto, a página diz que um consultor do polo fala com a pessoa pelo WhatsApp." />
                <div className={c.full}><CoverField page={page} cover={cover} onChange={coverChanged} /></div>
                <TextField select variant="outlined" size="small" label="Universidade" value={f.institutionId} onChange={field("institutionId")} helperText="A marca, a cor e os cursos da página.">
                  <MenuItem value="">A padrão</MenuItem>
                  {universities.map((u) => <MenuItem key={u.id} value={u.id}>{u.shortName || u.name}</MenuItem>)}
                </TextField>
                <TextField select variant="outlined" size="small" label="Curso" value={f.courseId} onChange={field("courseId")} helperText="Vazio: a pessoa escolhe entre os cursos que o polo oferece.">
                  <MenuItem value="">A pessoa escolhe</MenuItem>
                  {courses.map((x) => <MenuItem key={x.id} value={x.id}>{x.name}</MenuItem>)}
                </TextField>
                <TextField variant="outlined" size="small" label="Cor" value={f.color} onChange={field("color")} placeholder="#RRGGBB" inputProps={{ maxLength: 7 }}
                  helperText="Opcional, no formato #RRGGBB. Vazio: a cor da universidade."
                  InputProps={{ startAdornment: <span aria-hidden="true" className={c.swatch} style={{ background: /^#[0-9a-fA-F]{6}$/.test(f.color) ? f.color : "transparent" }} /> }} />
                <span />
                <div className={c.full}>
                  <div className={c.label}>Destaques do polo</div>
                  <div className={c.hint}>Até 4 frases curtas sobre o polo, como a estrutura ou o atendimento. Não coloque preço, bolsa ou prazo.</div>
                </div>
                {f.highlights.map((h, i) => (
                  <TextField key={i} id={`pp-high-${i}`} variant="outlined" size="small" label={`Destaque ${i + 1}`} value={h} onChange={highlight(i)} inputProps={{ maxLength: 80 }} />
                ))}
              </div>
            </section>

            <section className={c.section} aria-labelledby="pp-ed-place">
              <h3 id="pp-ed-place" className={c.secTitle}>Contato e local</h3>
              <div className={c.form}>
                {!page && (
                  <TextField className={c.full} variant="outlined" size="small" label="WhatsApp do polo" value={f.whatsapp} onChange={field("whatsapp")} inputProps={{ maxLength: 20, inputMode: "tel" }}
                    helperText="Opcional. Vira o primeiro link da página de links e o botão de WhatsApp da página de captura." />
                )}
                {page && <div className={`${c.full} ${c.hint}`}>O botão de WhatsApp da página usa o primeiro link de WhatsApp ativo da página de links.</div>}
                <TextField className={c.full} variant="outlined" size="small" label="Endereço do polo" value={f.address} onChange={field("address")} inputProps={{ maxLength: 200 }} placeholder="Rua das Flores, 100 - Centro" />
                <TextField variant="outlined" size="small" label="Horário de atendimento" value={f.hours} onChange={field("hours")} inputProps={{ maxLength: 200 }} placeholder="Segunda a sexta, das 8h às 18h" />
                <TextField variant="outlined" size="small" label="Link do mapa" value={f.mapsUrl} onChange={field("mapsUrl")} inputProps={{ maxLength: 500 }} placeholder="https://maps.app.goo.gl/..."
                  helperText="Opcional, começando com https://. Vazio: o mapa busca o endereço." />
              </div>
            </section>

            <section className={c.section} aria-labelledby="pp-ed-faq">
              <h3 id="pp-ed-faq" className={c.secTitle}>Perguntas</h3>
              <div className={c.hint} style={{ marginBottom: 8 }}>Até 6 perguntas com resposta. Responda só o que o polo garante.</div>
              {f.faq.length === 0 && <div className={c.hint} style={{ padding: "4px 0 8px" }}>Nenhuma pergunta. A seção não aparece na página.</div>}
              {f.faq.map((x, i) => (
                <div key={i} className={c.faqRow}>
                  <TextField id={`pp-faq-q-${i}`} variant="outlined" size="small" label={`Pergunta ${i + 1}`} value={x.q} onChange={question(i, "q")} inputProps={{ maxLength: 160 }} />
                  <TextField id={`pp-faq-a-${i}`} variant="outlined" size="small" label={`Resposta ${i + 1}`} value={x.a} onChange={question(i, "a")} multiline minRows={2} inputProps={{ maxLength: 600 }} />
                  <IconButton size="small" onClick={() => setF((y) => ({ ...y, faq: y.faq.filter((_, j) => j !== i) }))} aria-label={`Remover a pergunta ${i + 1}`}><Trash2 size={16} /></IconButton>
                </div>
              ))}
              <Button size="small" disabled={f.faq.length >= 6} onClick={() => setF((y) => ({ ...y, faq: [...y.faq, { q: "", a: "" }] }))}>Adicionar pergunta</Button>
            </section>

            <section className={c.section} aria-labelledby="pp-ed-links">
              <h3 id="pp-ed-links" className={c.secTitle}>Links</h3>
              <div className={c.form}>
                <FormControlLabel control={<Switch color="primary" checked={!!f.captureEnabled} onChange={flag("captureEnabled")} />} label="Página de captura no ar" />
                <FormControlLabel control={<Switch color="primary" checked={!!f.linksEnabled} onChange={flag("linksEnabled")} />} label="Página de links no ar" />
                <div className={`${c.full} ${c.hint}`}>Os botões da página de links (nomes, endereços e ordem) ficam no botão Links, na lista de páginas.</div>
              </div>
            </section>

            <section className={c.section} aria-labelledby="pp-ed-welcome">
              <h3 id="pp-ed-welcome" className={c.secTitle}>Boas-vindas</h3>
              <FormControlLabel control={<Switch color="primary" checked={!!f.welcomeEnabled} onChange={flag("welcomeEnabled")} />} label="Mandar boas-vindas pelo WhatsApp" />
              <div className={c.hint}>Desligada por padrão. Sai só pelo número oficial do polo (ou o oficial da instituição), com um modelo aprovado pela Meta que use no máximo o primeiro nome. Sem isso, nada é enviado e o consultor faz o primeiro contato.</div>
              {f.welcomeEnabled && (
                <TextField fullWidth style={{ marginTop: 12 }} variant="outlined" size="small" label="Modelo aprovado da Meta" value={f.welcomeTemplate} onChange={field("welcomeTemplate")} inputProps={{ maxLength: 512 }} placeholder="boas_vindas_polo" />
              )}
            </section>
          </div>
          {!narrow && <aside className={c.previewCol}><Preview data={draft} slug={slug} /></aside>}
        </div>
      </DialogContent>
      <DialogActions>
        {narrow && <Button onClick={() => setPreviewOpen(true)} style={{ marginRight: "auto" }}>Ver prévia</Button>}
        <Button onClick={onClose} disabled={busy}>Cancelar</Button>
        <Button variant="contained" color="primary" onClick={save} disabled={busy || !f.poloId || f.title.trim().length < 2}>{busy ? "Salvando..." : "Salvar"}</Button>
      </DialogActions>
      {narrow && (
        <Dialog open={previewOpen} onClose={() => setPreviewOpen(false)} fullScreen={phone} maxWidth="sm" fullWidth>
          <DialogTitle>Prévia da página</DialogTitle>
          <DialogContent><Preview data={draft} slug={slug} /></DialogContent>
          <DialogActions><Button onClick={() => setPreviewOpen(false)}>Fechar</Button></DialogActions>
        </Dialog>
      )}
    </Dialog>
  );
};

// the links of the links page, in order
const LinksDialog = ({ page, onClose, onSaved }) => {
  const c = useStyles();
  const phone = useMediaQuery(useTheme().breakpoints.down("xs"), { noSsr: true });
  const [rows, setRows] = useState([]);
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (page) setRows(page.links.map((l) => ({ ...l, url: l.url || "" }))); }, [page]);
  const change = (i, k, v) => setRows((list) => list.map((r, j) => (j === i ? { ...r, [k]: v } : r)));
  const move = (i, d) => setRows((list) => {
    const out = [...list];
    const [row] = out.splice(i, 1);
    out.splice(i + d, 0, row);
    return out;
  });
  const save = async () => {
    setBusy(true);
    try {
      await api.put(`/polo-pages/${page.id}/links`, { links: rows.map((r) => ({ id: r.id, kind: r.kind, label: r.label, url: r.kind === "capture" ? null : r.url, active: r.active !== false })) });
      toast.success("Links salvos.");
      onSaved();
    } catch (e) { toastError(e); }
    setBusy(false);
  };
  return (
    <Dialog open={!!page} onClose={busy ? undefined : onClose} fullScreen={phone} maxWidth="md" fullWidth>
      <DialogTitle>Links da página</DialogTitle>
      <DialogContent>
        <div className={c.hint} style={{ marginBottom: 8 }}>O primeiro link aparece em destaque. Cada clique só soma 1 no contador; quem clicou não fica guardado.</div>
        {rows.length === 0 && <div className={c.hint} style={{ padding: "12px 0" }}>Nenhum link. Adicione o primeiro.</div>}
        {rows.map((r, i) => (
          <div key={r.id || `n${i}`} className={c.linkRow}>
            <TextField select variant="outlined" size="small" label="Tipo" value={r.kind} onChange={(e) => change(i, "kind", e.target.value)}>
              {Object.keys(KINDS).map((k) => <MenuItem key={k} value={k}>{KINDS[k]}</MenuItem>)}
            </TextField>
            <TextField variant="outlined" size="small" label="Nome do botão" value={r.label} onChange={(e) => change(i, "label", e.target.value)} inputProps={{ maxLength: 80 }} />
            {r.kind === "capture"
              ? <span className={c.hint}>Leva para a página de captura deste polo.</span>
              : <TextField variant="outlined" size="small" label={r.kind === "whatsapp" ? "Número com DDD" : "Endereço"} value={r.url} placeholder={PLACEHOLDER[r.kind]} onChange={(e) => change(i, "url", e.target.value)} inputProps={{ maxLength: 500 }} />}
            <div className={c.rowTools}>
              <Switch size="small" color="primary" checked={r.active !== false} onChange={(e) => change(i, "active", e.target.checked)} inputProps={{ "aria-label": "Mostrar na página" }} />
              <IconButton size="small" disabled={i === 0} onClick={() => move(i, -1)} aria-label="Subir"><ArrowUp size={16} /></IconButton>
              <IconButton size="small" disabled={i === rows.length - 1} onClick={() => move(i, 1)} aria-label="Descer"><ArrowDown size={16} /></IconButton>
              <IconButton size="small" onClick={() => setRows((list) => list.filter((_, j) => j !== i))} aria-label="Remover"><Trash2 size={16} /></IconButton>
              {r.id ? <span className={c.hint}>{r.clicks || 0} clique(s)</span> : null}
            </div>
          </div>
        ))}
        <Button size="small" style={{ marginTop: 8 }} disabled={rows.length >= 12} onClick={() => setRows((list) => [...list, { kind: "custom", label: "", url: "", active: true }])}>Adicionar link</Button>
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose} disabled={busy}>Cancelar</Button>
        <Button variant="contained" color="primary" onClick={save} disabled={busy}>{busy ? "Salvando..." : "Salvar links"}</Button>
      </DialogActions>
    </Dialog>
  );
};

// the last sign-ups of a page
const SubmissionsDialog = ({ page, onClose }) => {
  const c = useStyles();
  const phone = useMediaQuery(useTheme().breakpoints.down("xs"), { noSsr: true });
  const [rows, setRows] = useState(null);
  const [failed, setFailed] = useState(false);
  const load = useCallback(() => {
    if (!page) return;
    setRows(null);
    setFailed(false);
    api.get(`/polo-pages/${page.id}/envios`).then(({ data }) => setRows(Array.isArray(data) ? data : [])).catch(() => setFailed(true));
  }, [page]);
  useEffect(() => { load(); }, [load]);
  return (
    <Dialog open={!!page} onClose={onClose} fullScreen={phone} maxWidth="sm" fullWidth>
      <DialogTitle>Cadastros da página</DialogTitle>
      <DialogContent>
        {failed ? <ErrorState compact title="Não foi possível carregar os cadastros." onRetry={load} />
          : !rows ? <BrandLoader size={28} />
            : rows.length === 0 ? <div className={c.hint} style={{ padding: "12px 0" }}>Ninguém se cadastrou por esta página ainda.</div>
              : rows.map((r) => (
                <div key={r.id} className={c.sub}>
                  <span style={{ minWidth: 92 }}>{when(r.createdAt)}</span>
                  <b style={{ overflowWrap: "anywhere" }}>{r.otherPolo ? "Já era lead de outro polo" : r.name || "Lead removido"}</b>
                  <span className={c.hint}>{r.created ? "Novo lead" : "Já estava no CRM"}</span>
                  {WELCOME[r.welcome] && <span className={c.hint}>{WELCOME[r.welcome]}</span>}
                </div>
              ))}
      </DialogContent>
      <DialogActions><Button onClick={onClose}>Fechar</Button></DialogActions>
    </Dialog>
  );
};

const PoloPages = () => {
  const c = useStyles();
  const [data, setData] = useState(null);
  const [failed, setFailed] = useState(false);
  const [courses, setCourses] = useState([]);
  const [editing, setEditing] = useState(null); // null = closed, {} = new, page = edit
  const [linksOf, setLinksOf] = useState(null);
  const [sentOf, setSentOf] = useState(null);

  const load = useCallback(() => {
    setFailed(false);
    api.get("/polo-pages").then(({ data: d }) => setData({ pages: d.pages || [], polos: d.polos || [] })).catch(() => setFailed(true));
  }, []);
  useEffect(() => { load(); }, [load]);
  useEffect(() => {
    api.get("/courses", { params: { pageNumber: 1, searchParam: "", active: true } })
      .then(({ data: d }) => setCourses((Array.isArray(d) ? d : d.courses || d.rows || []).filter((x) => x.active !== false)))
      .catch(() => setCourses([]));
  }, []);

  const remove = async (p) => {
    if (!(await confirmDialog({ title: "Apagar esta página?", message: `${p.title}: os endereços /p/${p.slug} e /l/${p.slug} saem do ar. Os leads que vieram dela continuam no CRM.`, confirmText: "Apagar", tone: "danger" }))) return;
    try {
      await api.delete(`/polo-pages/${p.id}`);
      toast.success("Página apagada.");
      load();
    } catch (e) { toastError(e); }
  };
  const toggle = async (p, key, value) => {
    try {
      await api.put(`/polo-pages/${p.id}`, { [key]: value });
      load();
    } catch (e) { toastError(e); }
  };

  const title = "Páginas dos polos";
  const sub = "A página de captura (/p/...) e a página de links para a bio (/l/...) de cada polo. Quem se cadastra vira lead do polo, com a origem Página de captura e o UTM do link.";
  if (failed && !data) return <SetCard title={title} sub={sub}><ErrorState compact title="Não foi possível carregar as páginas." onRetry={load} /></SetCard>;
  if (!data) return <SetCard title={title} sub={sub}><BrandLoader size={28} /></SetCard>;
  const origin = window.location.origin;
  return (
    <SetCard title={title} sub={sub} right={<Button variant="contained" color="primary" size="small" disabled={!data.polos.length} onClick={() => setEditing({})}>Nova página</Button>}>
      {data.pages.length === 0 && (
        <div className={c.hint}>
          {data.polos.length ? "Nenhuma página ainda. Crie a primeira para divulgar o polo nas redes e nos anúncios." : "Você não está em nenhum polo. Peça à administração para incluir você em Polos e equipes."}
        </div>
      )}
      {data.pages.map((p) => (
        <div key={p.id} className={c.item}>
          <div className={c.head}>
            <span className={c.name}>{p.title}</span>
            <span className={c.hint}>{p.poloName}</span>
            <span className={`${c.tag} ${p.captureEnabled ? c.on : c.off}`}>Captura {p.captureEnabled ? "no ar" : "desligada"}</span>
            <span className={`${c.tag} ${p.linksEnabled ? c.on : c.off}`}>Links {p.linksEnabled ? "no ar" : "desligados"}</span>
            {p.welcomeEnabled && <span className={`${c.tag} ${c.on}`}>Boas-vindas ligada</span>}
          </div>
          <div className={c.hint}>
            Visitas: {p.views || 0} · envios: {p.submissions.total} (hoje: {p.submissions.today}) · taxa: {rateOf(p.submissions.total, p.views || 0)} · cliques nos links: {p.clicks}
          </div>
          <UrlRow url={`${origin}/p/${p.slug}`} label="link da página de captura" file={`qr-${p.slug}-captura.png`} />
          <UrlRow url={`${origin}/l/${p.slug}`} label="link da página de links" file={`qr-${p.slug}-links.png`} />
          <div className={c.actions}>
            <Button size="small" variant="outlined" onClick={() => setEditing(p)}>Editar</Button>
            <Button size="small" variant="outlined" onClick={() => setLinksOf(p)}>Links</Button>
            <Button size="small" variant="outlined" onClick={() => setSentOf(p)}>Cadastros</Button>
            <Button size="small" onClick={() => toggle(p, "captureEnabled", !p.captureEnabled)}>{p.captureEnabled ? "Tirar captura do ar" : "Pôr captura no ar"}</Button>
            <Button size="small" onClick={() => remove(p)} style={{ color: "#dc2626" }}>Apagar</Button>
          </div>
        </div>
      ))}
      <PageDialog open={!!editing} page={editing && editing.id ? editing : null} polos={data.polos} courses={courses} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); load(); }} onCover={load} />
      <LinksDialog page={linksOf} onClose={() => setLinksOf(null)} onSaved={() => { setLinksOf(null); load(); }} />
      <SubmissionsDialog page={sentOf} onClose={() => setSentOf(null)} />
    </SetCard>
  );
};

export default PoloPages;
