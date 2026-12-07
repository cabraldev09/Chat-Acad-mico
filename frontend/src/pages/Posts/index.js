import { appTz } from "../../utils/appTime";
import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Button, Dialog, DialogActions, DialogContent, DialogTitle, makeStyles } from "@material-ui/core";
import { ChevronLeft, ChevronRight, ExternalLink, Plus } from "lucide-react";
import { toast } from "react-toastify";

import MainContainer from "../../components/MainContainer";
import { EmptyState, ErrorState, PageHeader, Segmented, Skeleton } from "../../components/ui";
import { confirmDialog } from "../../components/ConfirmDialog";
import api from "../../services/api";
import openSocket from "../../services/socket-io";
import toastError from "../../errors/toastError";
import PostEditor from "./PostEditor";
import PublishingBanner from "./PublishingBanner";
import TiktokAccounts from "./TiktokAccounts";
import { tiktokResult } from "./tiktok";
import {
  addDays, dayKey, fromLocalParts, groupByDay, kindOf, networkOf, pageState, postDate, shortCaption, statusOf, timeOf, weekDays, weekLabel, weekStartOf, weekdayLabel, zoneDayKey, zoneToday,
} from "./calendar";

// Publicações (docs/PUBLICACOES.md): the week of the posts of the social networks, as a calendar or as a list. The administration and
// the coordination (its polos) create drafts, schedule and follow what went out.
const useStyles = makeStyles((theme) => ({
  bar: { display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", marginBottom: 12 },
  nav: { display: "inline-flex", gap: 6, alignItems: "center" },
  navBtn: { height: 36, minWidth: 36, padding: "0 10px", [theme.breakpoints.down("xs")]: { height: 44, minWidth: 44 } },
  actions: { [theme.breakpoints.down("xs")]: { "& .MuiButton-root": { minHeight: 44 } } },
  topBtn: { height: 36, [theme.breakpoints.down("xs")]: { height: 44 } },
  weekTitle: { fontWeight: 650, fontSize: 15, marginLeft: 4 },
  grid: {
    display: "grid", gridTemplateColumns: "repeat(7, minmax(0, 1fr))", gap: 8,
    [theme.breakpoints.down("sm")]: { gridTemplateColumns: "minmax(0, 1fr)" },
  },
  day: {
    border: "1px solid var(--line, rgba(148,163,184,.35))", borderRadius: 12, background: "var(--surface)", minHeight: 180, minWidth: 0,
    display: "flex", flexDirection: "column", [theme.breakpoints.down("sm")]: { minHeight: 0 },
  },
  dayHead: { padding: "8px 10px", fontSize: 12.5, fontWeight: 700, borderBottom: "1px solid var(--line, rgba(148,163,184,.35))", display: "flex", gap: 6, alignItems: "baseline" },
  today: { color: "var(--accent)" },
  dayBody: { padding: 6, display: "grid", gap: 6, alignContent: "start" },
  dayEmpty: { fontSize: 12, color: "var(--text-2)", padding: "6px 4px" },
  chip: {
    textAlign: "left", font: "inherit", color: "inherit", cursor: "pointer", border: "1px solid var(--line, rgba(148,163,184,.35))", borderLeft: "4px solid", borderRadius: 8,
    background: "var(--surface-2, rgba(11,66,121,.04))", padding: "6px 8px", display: "grid", gap: 2, minWidth: 0, width: "100%",
  },
  chipTop: { display: "flex", justifyContent: "space-between", gap: 6, fontSize: 11.5, fontWeight: 700 },
  chipText: { fontSize: 12.5, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
  badge: { display: "inline-flex", alignItems: "center", gap: 4, fontSize: 11.5, fontWeight: 650, whiteSpace: "nowrap" },
  dot: { width: 8, height: 8, borderRadius: 99, flex: "none" },
  section: { marginTop: 16 },
  sectionTitle: { fontSize: 13, fontWeight: 700, margin: "0 0 8px" },
  undated: { display: "grid", gap: 6, gridTemplateColumns: "repeat(auto-fill, minmax(220px, 1fr))", [theme.breakpoints.down("xs")]: { gridTemplateColumns: "minmax(0, 1fr)" } },
  list: { display: "grid", gap: 8 },
  row: {
    display: "grid", gridTemplateColumns: "150px 110px minmax(0, 1fr) 130px", gap: 12, alignItems: "center", textAlign: "left", font: "inherit", color: "inherit",
    border: "1px solid var(--line, rgba(148,163,184,.35))", borderRadius: 12, background: "var(--surface)", padding: "10px 12px", cursor: "pointer", width: "100%",
    [theme.breakpoints.down("sm")]: { gridTemplateColumns: "minmax(0, 1fr)", gap: 4 },
  },
  rowText: { minWidth: 0, fontSize: 13.5, overflowWrap: "anywhere" },
  rowError: { fontSize: 12.5, color: "var(--c-lost)", marginTop: 2 },
  muted: { fontSize: 12.5, color: "var(--text-2)" },
  detailMedia: { width: "100%", maxHeight: 320, objectFit: "contain", borderRadius: 10, background: "var(--surface-2)", display: "block" },
  detailGrid: { display: "grid", gap: 10 },
  error: { background: "var(--note-bad-bg)", color: "var(--note-bad-text)", borderRadius: 10, padding: "8px 10px", fontSize: 13, overflowWrap: "anywhere" },
}));

const Badge = ({ status }) => {
  const classes = useStyles();
  const s = statusOf(status);
  return <span className={classes.badge}><span className={classes.dot} style={{ background: s.color }} />{s.label}</span>;
};

const when = (p) => {
  const d = postDate(p);
  return d ? `${d.toLocaleDateString("pt-BR", { weekday: "short", day: "2-digit", month: "2-digit", timeZone: appTz() })} ${timeOf(d)}` : "Sem data";
};

const Posts = () => {
  const classes = useStyles();
  const [view, setView] = useState("semana");
  const [start, setStart] = useState(() => weekStartOf(zoneToday()));
  const [posts, setPosts] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [overview, setOverview] = useState({ connections: [], polos: [], isAdmin: false });
  const [editing, setEditing] = useState(null);
  const [detail, setDetail] = useState(null);
  const [tiktokOpen, setTiktokOpen] = useState(false);
  // the return of the TikTok login (?tiktok=ok|erro): says how it went and opens the accounts
  useEffect(() => {
    const r = tiktokResult(window.location.search);
    if (!r) return;
    if (r.ok) toast.success(r.text);
    else toast.error(r.text);
    setTiktokOpen(true);
    window.history.replaceState({}, "", window.location.pathname);
  }, []);

  const days = useMemo(() => weekDays(start), [start]);

  const load = useCallback(() => {
    setLoading(true);
    setError(false);
    const from = fromLocalParts(dayKey(start), "00:00");
    const to = fromLocalParts(dayKey(addDays(start, 7)), "00:00");
    return api.get("/posts", { params: { from, to } })
      .then(({ data }) => { setPosts(Array.isArray(data) ? data : []); setLoading(false); })
      .catch(() => { setError(true); setLoading(false); });
  }, [start]);
  const loadOverview = useCallback(() => api.get("/posts/overview").then(({ data }) => setOverview(data)).catch(() => {}), []);

  useEffect(() => { load(); }, [load]);
  useEffect(() => { loadOverview(); }, [loadOverview]);
  // the publisher says when a post changed (it went out or failed): the week is read again
  useEffect(() => {
    const socket = openSocket();
    const changed = () => load();
    socket.on("socialPost", changed);
    return () => { socket.off("socialPost", changed); socket.disconnect(); };
  }, [load]);

  const state = pageState({ loading, error, posts });
  const { byDay, undated } = useMemo(() => groupByDay(posts || [], days), [posts, days]);
  const todayKey = zoneDayKey(new Date());
  const editable = (p) => ["draft", "scheduled", "failed"].includes(p.status);

  const open = (p) => setDetail(p);
  const saved = (data, status) => {
    setEditing(null);
    setDetail(null);
    toast.success(status === "scheduled" ? "Publicação agendada." : "Rascunho salvo.");
    const d = postDate(data);
    if (d && dayKey(weekStartOf(zoneToday(d))) !== dayKey(start)) setStart(weekStartOf(zoneToday(d)));
    else load();
  };
  const retry = async (p) => {
    try {
      await api.post(`/posts/${p.id}/retry`);
      toast.success("A publicação voltou para a fila.");
      setDetail(null);
      load();
    } catch (err) { toastError(err); }
  };
  const remove = async (p) => {
    const published = p.status === "published";
    const ok = await confirmDialog({
      title: "Apagar esta publicação?",
      message: published ? `Ela sai só desta lista. O post continua no ${networkOf(p.network).short}.` : "O rascunho ou o agendamento é apagado e nada é publicado.",
      confirmText: "Apagar", tone: "danger",
    });
    if (!ok) return;
    try {
      await api.delete(`/posts/${p.id}`);
      setDetail(null);
      load();
    } catch (err) { toastError(err); }
  };

  const chip = (p) => {
    const s = statusOf(p.status);
    const d = postDate(p);
    return (
      <button key={p.id} type="button" className={classes.chip} style={{ borderLeftColor: s.color }} onClick={() => open(p)} aria-label={`${kindOf(p.kind, p.network).label}, ${s.label}${d ? `, ${timeOf(d)}` : ""}: ${shortCaption(p)}`}>
        <span className={classes.chipTop}><span>{d ? timeOf(d) : "Sem data"} · {networkOf(p.network).short} · {kindOf(p.kind, p.network).label}</span><Badge status={p.status} /></span>
        <span className={classes.chipText}>{shortCaption(p)}</span>
      </button>
    );
  };

  const newPost = () => setEditing({});

  return (
    <MainContainer>
      <PageHeader
        title="Publicações"
        subtitle="Prepare e agende os posts do Instagram, da Página do Facebook e do TikTok. O rascunho fica só aqui; o agendado sai no horário escolhido."
        actions={(
          <>
            <Segmented label="Como ver as publicações" items={[["semana", "Semana"], ["lista", "Lista"]]} value={view} onChange={setView} />
            <Button variant="outlined" onClick={() => setTiktokOpen(true)} className={classes.topBtn}>Contas do TikTok</Button>
            <Button variant="contained" color="primary" startIcon={<Plus size={16} />} onClick={newPost} className={classes.topBtn}>Nova publicação</Button>
          </>
        )}
      />
      <PublishingBanner overview={overview} onChanged={loadOverview} />
      <div className={classes.bar}>
        <span className={classes.nav}>
          <Button variant="outlined" className={classes.navBtn} onClick={() => setStart(addDays(start, -7))} aria-label="Semana anterior"><ChevronLeft size={16} /></Button>
          <Button variant="outlined" className={classes.navBtn} onClick={() => setStart(weekStartOf(zoneToday()))}>Hoje</Button>
          <Button variant="outlined" className={classes.navBtn} onClick={() => setStart(addDays(start, 7))} aria-label="Próxima semana"><ChevronRight size={16} /></Button>
        </span>
        <span className={classes.weekTitle}>{weekLabel(start)}</span>
      </div>

      {state === "loading" && (
        <div className={classes.grid} aria-busy="true" aria-label="Carregando as publicações">
          {days.map((d) => <Skeleton key={dayKey(d)} height={120} style={{ borderRadius: 12 }} />)}
        </div>
      )}
      {state === "error" && <ErrorState title="Não foi possível carregar as publicações." onRetry={load} />}
      {state === "empty" && (
        <EmptyState
          title="Nenhuma publicação nesta semana"
          text="Crie um rascunho ou agende um post. Você pode agendar mesmo antes de a publicação estar ligada."
          action={<Button variant="outlined" startIcon={<Plus size={16} />} onClick={newPost}>Nova publicação</Button>}
        />
      )}
      {state === "ready" && view === "semana" && (
        <>
          <div className={classes.grid}>
            {days.map((d) => {
              const list = byDay[dayKey(d)] || [];
              return (
                <section key={dayKey(d)} className={classes.day} aria-label={d.toLocaleDateString("pt-BR", { weekday: "long", day: "numeric", month: "long" })}>
                  <div className={`${classes.dayHead} ${dayKey(d) === todayKey ? classes.today : ""}`}>{weekdayLabel(d)} <span>{d.getDate()}</span></div>
                  <div className={classes.dayBody}>{list.length ? list.map(chip) : <div className={classes.dayEmpty}>Nada neste dia</div>}</div>
                </section>
              );
            })}
          </div>
          {undated.length > 0 && (
            <div className={classes.section}>
              <h2 className={classes.sectionTitle}>Rascunhos sem data</h2>
              <div className={classes.undated}>{undated.map(chip)}</div>
            </div>
          )}
        </>
      )}
      {state === "ready" && view === "lista" && (
        <div className={classes.list}>
          {[...(posts || [])].sort((a, b) => (postDate(a) || Infinity) - (postDate(b) || Infinity)).map((p) => (
            <button key={p.id} type="button" className={classes.row} onClick={() => open(p)}>
              <span className={classes.muted}>{when(p)}</span>
              <span>{kindOf(p.kind, p.network).label}</span>
              <span className={classes.rowText}>
                {shortCaption(p, 120)}
                {p.connectionName ? <span className={classes.muted}> · {p.connectionName}</span> : null}
                {p.status === "failed" && p.error ? <div className={classes.rowError}>{p.error}</div> : null}
              </span>
              <Badge status={p.status} />
            </button>
          ))}
        </div>
      )}

      <Dialog open={!!detail} onClose={() => setDetail(null)} maxWidth="sm" fullWidth aria-labelledby="post-detail-title">
        {detail && (
          <>
            <DialogTitle id="post-detail-title">{kindOf(detail.kind, detail.network).label} · {when(detail)}</DialogTitle>
            <DialogContent dividers>
              <div className={classes.detailGrid}>
                <Badge status={detail.status} />
                {detail.error && ["failed", "scheduled", "published"].includes(detail.status) ? <div className={classes.error}>{detail.error}</div> : null}
                {detail.status === "scheduled" && detail.attempts > 0 ? <div className={classes.muted}>Tentativa {detail.attempts} falhou; o sistema tenta de novo sozinho.</div> : null}
                {detail.media && detail.media[0] ? (
                  detail.media[0].type === "video"
                    ? <video className={classes.detailMedia} src={detail.media[0].url} controls muted preload="metadata" />
                    : <img className={classes.detailMedia} src={detail.media[0].url} alt="Prévia da publicação" />
                ) : null}
                {detail.media && detail.media.length > 1 ? <div className={classes.muted}>{detail.media.length} itens</div> : null}
                {detail.caption ? <div style={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere", fontSize: 14 }}>{detail.caption}</div> : null}
                {detail.firstComment ? <div className={classes.muted}>Primeiro comentário: {detail.firstComment}</div> : null}
                {detail.triggerId ? <div className={classes.muted}>Automação de comentários ligada: veja em Chatbot e fluxos, na aba Gatilhos.</div> : null}
                {detail.automation && !detail.triggerId && detail.status !== "published" ? <div className={classes.muted}>Automação de comentários: liga quando o post sair.</div> : null}
                <div className={classes.muted}>{detail.connectionName || "Sem conta escolhida"}{detail.createdByName ? ` · criado por ${detail.createdByName}` : ""}</div>
              </div>
            </DialogContent>
            <DialogActions className={classes.actions} style={{ flexWrap: "wrap", gap: 6 }}>
              <Button onClick={() => remove(detail)} style={{ color: "var(--c-lost)" }} disabled={detail.status === "publishing"}>Apagar</Button>
              {detail.permalink ? <Button component="a" href={detail.permalink} target="_blank" rel="noopener noreferrer" startIcon={<ExternalLink size={15} />}>{networkOf(detail.network).open}</Button> : null}
              {detail.status === "failed" ? <Button variant="outlined" onClick={() => retry(detail)}>Tentar de novo</Button> : null}
              {editable(detail) ? <Button variant="contained" color="primary" onClick={() => { setEditing(detail); setDetail(null); }}>Editar</Button> : null}
            </DialogActions>
          </>
        )}
      </Dialog>

      <TiktokAccounts open={tiktokOpen} onClose={() => setTiktokOpen(false)} onChanged={loadOverview} />
      <PostEditor open={!!editing} post={editing && editing.id ? editing : null} overview={overview} onClose={() => setEditing(null)} onSaved={saved} />
    </MainContainer>
  );
};

export default Posts;
