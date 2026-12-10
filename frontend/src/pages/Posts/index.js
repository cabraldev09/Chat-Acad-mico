import { appTz } from "../../utils/appTime";
import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Button, Dialog, DialogActions, DialogContent, DialogTitle, InputAdornment, MenuItem, TextField, makeStyles } from "@material-ui/core";
import { AlertCircle, CalendarClock, CheckCircle2, ChevronLeft, ChevronRight, Copy, ExternalLink, FileText, Plus, Search, Users } from "lucide-react";
import { toast } from "react-toastify";

import MainContainer from "../../components/MainContainer";
import { EmptyState, ErrorState, PageHeader, Segmented, Skeleton, StatCard } from "../../components/ui";
import { confirmDialog } from "../../components/ConfirmDialog";
import api from "../../services/api";
import openSocket from "../../services/socket-io";
import toastError from "../../errors/toastError";
import PostEditor from "./PostEditor";
import PublishingNotice from "./PublishingNotice";
import AccountsPanel, { StateChip } from "./AccountsPanel";
import NetworkIcon from "./NetworkIcon";
import { tiktokResult } from "./tiktok";
import { MISSING_ROUTE, duplicateForm, filterGroups, groupPosts, isLocked, routeMissing } from "./publication";
import {
  NETWORKS, addDays, addMonths, dayKey, fromLocalParts, kindOf, monthGrid, monthLabel, monthStartOf, networkOf, postDate, shortCaption, statusOf, timeOf, weekDays, weekLabel,
  weekStartOf, weekdayLabel, zoneDayKey, zoneToday,
} from "./calendar";

// Publicações (docs/PUBLICACOES.md): a semana das publicações nas redes, em calendário ou em lista. Uma publicação pode sair em várias
// redes ao mesmo tempo; cada rede tem a sua situação. A administração e a coordenação (dos seus polos) criam rascunhos, agendam e
// acompanham o que saiu.
const useStyles = makeStyles((theme) => ({
  // the page scrolls inside the frame of the app (MainContainer does not scroll); on the phone, the side gutter of 16 px
  scroll: { flex: 1, minHeight: 0, overflowY: "auto", paddingBottom: 24, [theme.breakpoints.down("xs")]: { padding: "12px 16px 24px" } },
  stats: { display: "grid", gap: 12, gridTemplateColumns: "repeat(4, minmax(0, 1fr))", marginBottom: 16, [theme.breakpoints.down("sm")]: { gridTemplateColumns: "repeat(2, minmax(0, 1fr))", gap: 8 } },
  bar: { display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", marginBottom: 12, justifyContent: "space-between" },
  nav: { display: "inline-flex", gap: 6, alignItems: "center", flexWrap: "wrap" },
  navBtn: { height: 36, minWidth: 36, padding: "0 10px", [theme.breakpoints.down("xs")]: { height: 44, minWidth: 44 } },
  topBtn: { height: 36, [theme.breakpoints.down("xs")]: { height: 44 } },
  weekTitle: { fontWeight: 650, fontSize: 15, marginLeft: 4 },
  filters: { display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" },
  netBtn: {
    display: "inline-flex", alignItems: "center", gap: 6, height: 36, padding: "0 12px", borderRadius: 999, border: "1px solid var(--line)", background: "var(--surface)",
    font: "inherit", fontSize: 13, color: "inherit", cursor: "pointer", [theme.breakpoints.down("xs")]: { height: 44 },
    "&[aria-pressed=true]": { borderColor: "var(--c-leads)", background: "var(--accent-soft)", fontWeight: 650 },
    "&:focus-visible": { outline: "2px solid var(--c-leads)", outlineOffset: 2 },
  },
  search: { minWidth: 220, "& .MuiOutlinedInput-root": { height: 36, [theme.breakpoints.down("xs")]: { height: 44 } }, [theme.breakpoints.down("xs")]: { flex: "1 1 100%" } },
  statusSelect: { minWidth: 190, "& .MuiOutlinedInput-root": { height: 36, [theme.breakpoints.down("xs")]: { height: 44 } }, [theme.breakpoints.down("xs")]: { flex: "1 1 100%" } },
  grid: { display: "grid", gridTemplateColumns: "repeat(7, minmax(0, 1fr))", gap: 8, [theme.breakpoints.down("sm")]: { gridTemplateColumns: "minmax(0, 1fr)" } },
  day: { border: "1px solid var(--line)", borderRadius: 12, background: "var(--surface)", minHeight: 180, minWidth: 0, display: "flex", flexDirection: "column", [theme.breakpoints.down("sm")]: { minHeight: 0 } },
  dayHead: { padding: "8px 10px", fontSize: 12.5, fontWeight: 700, borderBottom: "1px solid var(--line)", display: "flex", gap: 6, alignItems: "baseline" },
  today: { color: "var(--c-leads)" },
  // the month: seven columns of small days; on the phone, one day under the other and only the days with posts
  monthHead: { display: "grid", gridTemplateColumns: "repeat(7, minmax(0, 1fr))", gap: 6, fontSize: 12, fontWeight: 700, color: "var(--text-2)", marginBottom: 6, [theme.breakpoints.down("sm")]: { display: "none" } },
  monthGrid: { display: "grid", gridTemplateColumns: "repeat(7, minmax(0, 1fr))", gap: 6, [theme.breakpoints.down("sm")]: { gridTemplateColumns: "minmax(0, 1fr)" } },
  monthDay: { border: "1px solid var(--line)", borderRadius: 10, background: "var(--surface)", minHeight: 96, minWidth: 0, display: "flex", flexDirection: "column", [theme.breakpoints.down("sm")]: { minHeight: 0 } },
  monthOut: { opacity: 0.55 },
  monthEmpty: { [theme.breakpoints.down("sm")]: { display: "none" } },
  monthBody: { padding: 4, display: "grid", gap: 4, alignContent: "start" },
  chip: {
    textAlign: "left", font: "inherit", fontSize: 12, color: "inherit", cursor: "pointer", border: "1px solid var(--line)", borderRadius: 8, background: "var(--surface-2)",
    padding: "4px 6px", minHeight: 28, width: "100%", minWidth: 0, display: "flex", gap: 6, alignItems: "center", overflow: "hidden", whiteSpace: "nowrap", textOverflow: "ellipsis",
    "&:focus-visible": { outline: "2px solid var(--c-leads)", outlineOffset: 2 }, [theme.breakpoints.down("xs")]: { minHeight: 44 },
  },
  chipText: { overflow: "hidden", textOverflow: "ellipsis", minWidth: 0 },
  warn: { background: "var(--note-warn-bg)", color: "var(--note-warn-text)", borderRadius: 8, padding: "6px 8px", fontSize: 12.5, overflowWrap: "anywhere", marginTop: 6 },
  dayBody: { padding: 6, display: "grid", gap: 6, alignContent: "start" },
  dayEmpty: { fontSize: 12, color: "var(--text-2)", padding: "6px 4px" },
  card: {
    textAlign: "left", font: "inherit", color: "inherit", cursor: "pointer", border: "1px solid var(--line)", borderRadius: 10, background: "var(--surface-2)",
    padding: "8px 9px", display: "grid", gap: 5, minWidth: 0, width: "100%", minHeight: 44,
    "&:hover": { borderColor: "var(--line-strong)" }, "&:focus-visible": { outline: "2px solid var(--c-leads)", outlineOffset: 2 },
  },
  cardTop: { display: "flex", justifyContent: "space-between", alignItems: "center", gap: 6, fontSize: 12, fontWeight: 700 },
  nets: { display: "inline-flex", gap: 4, alignItems: "center" },
  net: { position: "relative", display: "inline-flex" },
  netDot: { position: "absolute", right: -2, bottom: -2, width: 8, height: 8, borderRadius: 99, border: "1.5px solid var(--surface-2)" },
  cardText: { fontSize: 12.5, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
  section: { marginTop: 16 },
  sectionTitle: { fontSize: 13, fontWeight: 700, margin: "0 0 8px" },
  undated: { display: "grid", gap: 6, gridTemplateColumns: "repeat(auto-fill, minmax(220px, 1fr))", [theme.breakpoints.down("xs")]: { gridTemplateColumns: "minmax(0, 1fr)" } },
  list: { display: "grid", gap: 8 },
  row: {
    display: "grid", gridTemplateColumns: "150px minmax(0, 1fr) auto", gap: 12, alignItems: "center", textAlign: "left", font: "inherit", color: "inherit",
    border: "1px solid var(--line)", borderRadius: 12, background: "var(--surface)", padding: "10px 12px", cursor: "pointer", width: "100%", minHeight: 44,
    "&:focus-visible": { outline: "2px solid var(--c-leads)", outlineOffset: 2 },
    [theme.breakpoints.down("sm")]: { gridTemplateColumns: "minmax(0, 1fr)", gap: 6 },
  },
  rowText: { minWidth: 0, fontSize: 13.5, overflowWrap: "anywhere" },
  rowChips: { display: "flex", gap: 6, flexWrap: "wrap", justifyContent: "flex-end", [theme.breakpoints.down("sm")]: { justifyContent: "flex-start" } },
  rowError: { fontSize: 12.5, color: "var(--c-lost)", marginTop: 2 },
  muted: { fontSize: 12.5, color: "var(--text-2)" },
  detailMedia: { width: "100%", maxHeight: 320, objectFit: "contain", borderRadius: 10, background: "var(--surface-2)", display: "block" },
  detailGrid: { display: "grid", gap: 12 },
  nets2: { listStyle: "none", margin: 0, padding: 0, display: "grid", gap: 8 },
  netRow: {
    display: "grid", gridTemplateColumns: "20px minmax(0, 1fr) auto", gap: 10, alignItems: "start", border: "1px solid var(--line)", borderRadius: 10, padding: "10px 12px",
    [theme.breakpoints.down("xs")]: { gridTemplateColumns: "20px minmax(0, 1fr)", "& > :last-child": { gridColumn: 2, justifySelf: "start" } },
  },
  netActions: { display: "flex", gap: 6, flexWrap: "wrap", marginTop: 6, "& .MuiButton-root": { minHeight: 36, [theme.breakpoints.down("xs")]: { minHeight: 44 } } },
  error: { background: "var(--note-bad-bg)", color: "var(--note-bad-text)", borderRadius: 8, padding: "6px 8px", fontSize: 12.5, overflowWrap: "anywhere", marginTop: 6 },
  actions: { [theme.breakpoints.down("xs")]: { "& .MuiButton-root": { minHeight: 44 } } },
}));

const Status = ({ status }) => <StateChip color={statusOf(status).color}>{statusOf(status).label}</StateChip>;

const when = (g) => {
  const d = postDate(g);
  return d ? `${d.toLocaleDateString("pt-BR", { weekday: "short", day: "2-digit", month: "2-digit", timeZone: appTz() })} ${timeOf(d)}` : "Sem data";
};

// os símbolos das redes de uma publicação, cada um com o ponto da situação daquela rede
const Networks = ({ posts, classes }) => (
  <span className={classes.nets}>
    {posts.map((p) => (
      <span key={p.id} className={classes.net} title={`${networkOf(p.network).short}: ${statusOf(p.status).label}`}>
        <NetworkIcon network={p.network} size={15} title={`${networkOf(p.network).short}: ${statusOf(p.status).label}`} />
        <span className={classes.netDot} style={{ background: statusOf(p.status).color }} aria-hidden="true" />
      </span>
    ))}
  </span>
);

const STATUS_FILTERS = [["all", "Todas as situações"], ["scheduled", "Agendadas"], ["published", "Publicadas"], ["failed", "Com falha"], ["draft", "Rascunhos"]];

const Posts = () => {
  const classes = useStyles();
  const [view, setView] = useState("semana");
  const [start, setStart] = useState(() => weekStartOf(zoneToday()));
  const [posts, setPosts] = useState(null);
  const [loadError, setLoadError] = useState(null);
  const [summary, setSummary] = useState(null);
  const [overview, setOverview] = useState({ connections: [], accounts: [], polos: [], isAdmin: false, loaded: false });
  const [editing, setEditing] = useState(null);
  const [detail, setDetail] = useState(null);
  const [accountsOpen, setAccountsOpen] = useState(false);
  const [month, setMonth] = useState(() => monthStartOf(zoneToday()));
  const [network, setNetwork] = useState("all");
  const [status, setStatus] = useState("all");
  const [q, setQ] = useState("");
  const [poloId, setPoloId] = useState("");

  // a volta do login do TikTok (?tiktok=ok|erro): diz como foi e abre as contas
  useEffect(() => {
    const r = tiktokResult(window.location.search);
    if (!r) return;
    if (r.ok) toast.success(r.text);
    else toast.error(r.text);
    setAccountsOpen(true);
    window.history.replaceState({}, "", window.location.pathname);
  }, []);

  const isMonth = view === "mes";
  const grid = useMemo(() => monthGrid(month), [month]);
  const days = useMemo(() => (isMonth ? grid.days : weekDays(start)), [isMonth, grid, start]);
  const range = useMemo(() => (isMonth
    ? { from: fromLocalParts(dayKey(grid.start), "00:00"), to: fromLocalParts(dayKey(grid.end), "00:00") }
    : { from: fromLocalParts(dayKey(start), "00:00"), to: fromLocalParts(dayKey(addDays(start, 7)), "00:00") }), [isMonth, grid, start]);
  const weekRange = useMemo(() => ({ from: fromLocalParts(dayKey(start), "00:00"), to: fromLocalParts(dayKey(addDays(start, 7)), "00:00") }), [start]);

  // a lista vem em páginas: lê todas as do período (a API antiga devolve tudo de uma vez, como lista)
  const load = useCallback(async () => {
    setPosts(null);
    setLoadError(null);
    api.get("/posts/summary", { params: weekRange }).then(({ data }) => setSummary(data)).catch(() => setSummary({ failed: null }));
    try {
      const all = [];
      for (let page = 1; page <= 50; page += 1) {
        // eslint-disable-next-line no-await-in-loop
        const { data } = await api.get("/posts", { params: { ...range, page, pageSize: 200 } });
        if (Array.isArray(data)) { all.push(...data); break; }
        all.push(...((data && data.posts) || []));
        if (!data || !data.hasMore) break;
      }
      setPosts(all);
    } catch (err) {
      setLoadError(routeMissing(err) ? "missing" : "error");
    }
  }, [range, weekRange]);
  const loadOverview = useCallback(() => api.get("/posts/overview").then(({ data }) => setOverview({ ...data, loaded: true })).catch(() => {}), []);

  useEffect(() => { load(); }, [load]);
  useEffect(() => { loadOverview(); }, [loadOverview]);
  // o publicador avisa quando um post muda (saiu ou falhou): a semana é lida de novo
  useEffect(() => {
    const socket = openSocket();
    const changed = () => load();
    socket.on("socialPost", changed);
    return () => { socket.off("socialPost", changed); socket.disconnect(); };
  }, [load]);

  const groups = useMemo(() => groupPosts(posts || []), [posts]);
  const shown = useMemo(() => filterGroups(groups, { network, status, q, poloId }), [groups, network, status, q, poloId]);
  const byDay = useMemo(() => {
    const out = Object.fromEntries(days.map((d) => [dayKey(d), []]));
    shown.forEach((g) => { const d = postDate(g); if (d && out[zoneDayKey(d)]) out[zoneDayKey(d)].push(g); });
    Object.values(out).forEach((l) => l.sort((a, b) => postDate(a) - postDate(b)));
    return out;
  }, [shown, days]);
  const undated = shown.filter((g) => !postDate(g));
  const todayKey = zoneDayKey(new Date());
  const state = loadError ? "error" : !posts ? "loading" : !groups.length ? "empty" : !shown.length ? "filtered" : "ready";
  const polos = overview.polos || [];

  // a publicação aberta, sempre com os dados da última leitura
  const openGroup = detail ? groups.find((g) => g.key === detail) : null;
  const editable = (g) => g.posts.some((p) => !isLocked(p));

  const saved = (data, st) => {
    setEditing(null);
    setDetail(null);
    const n = data && Array.isArray(data.posts) ? data.posts.length : 1;
    toast.success(st === "scheduled" ? (n > 1 ? `Publicação agendada em ${n} redes.` : "Publicação agendada.") : "Rascunho salvo.");
    const first = data && Array.isArray(data.posts) ? data.posts[0] : data;
    const d = first ? postDate(first) : null;
    if (d && isMonth && dayKey(monthStartOf(zoneToday(d))) !== dayKey(month)) setMonth(monthStartOf(zoneToday(d)));
    else if (d && !isMonth && dayKey(weekStartOf(zoneToday(d))) !== dayKey(start)) setStart(weekStartOf(zoneToday(d)));
    else load();
  };
  // um post incerto (a rede não respondeu quando ele ia sair) pode já estar na rede: a pessoa confere antes de mandar de novo
  const retry = async (p) => {
    if (p.uncertain) {
      const ok = await confirmDialog({
        title: "Conferiu na rede?",
        message: `O ${networkOf(p.network).short} não respondeu quando esta publicação ia sair, e ela pode ter sido publicada. Confira na conta. Se ela não está lá, tente de novo; se está, não tente, ou ela sai duas vezes.`,
        confirmText: "Não saiu, tentar de novo",
      });
      if (!ok) return;
    }
    try {
      if (p.uncertain) await api.post(`/posts/${p.id}/retry`, { confirm: true });
      else await api.post(`/posts/${p.id}/retry`);
      toast.success(`A publicação no ${networkOf(p.network).short} voltou para a fila.`);
      load();
    } catch (err) { toastError(err); }
  };
  const remove = async (g) => {
    const out = g.posts.filter((p) => p.status === "published").map((p) => networkOf(p.network).short);
    const ok = await confirmDialog({
      title: "Apagar esta publicação?",
      message: out.length
        ? `Ela sai desta lista em todas as redes. O que já saiu continua no ${[...new Set(out)].join(" e no ")}.`
        : "O rascunho ou o agendamento é apagado em todas as redes e nada é publicado.",
      confirmText: "Apagar", tone: "danger",
    });
    if (!ok) return;
    try {
      await api.delete(`/posts/groups/${g.key}`);
      setDetail(null);
      load();
    } catch (err) { toastError(err); }
  };
  const newPost = () => setEditing({ posts: null });
  const duplicate = (g) => { setEditing({ posts: null, form: duplicateForm(g.posts) }); setDetail(null); };
  const clearFilters = () => { setNetwork("all"); setStatus("all"); setQ(""); setPoloId(""); };
  const today = () => { setStart(weekStartOf(zoneToday())); setMonth(monthStartOf(zoneToday())); };
  const step = (n) => (isMonth ? setMonth(addMonths(month, n)) : setStart(addDays(start, 7 * n)));

  const card = (g) => (
    <button key={g.key} type="button" className={classes.card} style={{ borderLeft: `4px solid ${statusOf(g.status).color}` }} onClick={() => setDetail(g.key)}
      aria-label={`${postDate(g) ? timeOf(postDate(g)) : "Sem data"}, ${g.posts.map((p) => `${networkOf(p.network).short} ${statusOf(p.status).label}`).join(", ")}: ${shortCaption(g)}`}>
      <span className={classes.cardTop}><span>{postDate(g) ? timeOf(postDate(g)) : "Sem data"}</span><Networks posts={g.posts} classes={classes} /></span>
      <span className={classes.cardText}>{shortCaption(g)}</span>
      <span><Status status={g.status} /></span>
    </button>
  );

  // no mês, um chip pequeno por publicação: a hora, as redes e o começo da legenda
  const chip = (g) => (
    <button key={g.key} type="button" className={classes.chip} style={{ borderLeft: `3px solid ${statusOf(g.status).color}` }} onClick={() => setDetail(g.key)}
      aria-label={`${postDate(g) ? timeOf(postDate(g)) : "Sem data"}, ${g.posts.map((p) => `${networkOf(p.network).short} ${statusOf(p.status).label}`).join(", ")}: ${shortCaption(g)}`}>
      <span>{postDate(g) ? timeOf(postDate(g)) : ""}</span>
      <Networks posts={g.posts} classes={classes} />
      <span className={classes.chipText}>{shortCaption(g, 40)}</span>
    </button>
  );

  const stat = (key, label, icon, tone) => (
    <StatCard key={key} label={label} icon={icon} tone={tone} format={(v) => (typeof v === "number" ? v.toLocaleString("pt-BR") : v)}
      value={summary ? (summary[key] === null || summary[key] === undefined ? "–" : summary[key]) : "…"}
      onClick={key === "publishedWeek" ? () => setStatus("published") : () => setStatus(key)} />
  );

  return (
    <MainContainer>
      <div className={classes.scroll}>
      <PageHeader
        title="Publicações"
        subtitle="Prepare e agende os posts do Instagram, da Página do Facebook e do TikTok, numa rede ou em várias de uma vez. Cada rede sai e é acompanhada separada."
        actions={(
          <>
            <Segmented label="Como ver as publicações" items={[["semana", "Semana"], ["mes", "Mês"], ["lista", "Lista"]]} value={view} onChange={setView} />
            <Button variant="outlined" startIcon={<Users size={16} />} onClick={() => setAccountsOpen(true)} className={classes.topBtn}>Contas</Button>
            <Button variant="contained" color="primary" startIcon={<Plus size={16} />} onClick={newPost} className={classes.topBtn}>Nova publicação</Button>
          </>
        )}
      />

      <div className={classes.stats} aria-label="Resumo das publicações">
        {stat("scheduled", "Agendadas", <CalendarClock size={15} />)}
        {stat("publishedWeek", "Publicadas na semana", <CheckCircle2 size={15} />)}
        {stat("failed", "Com falha", <AlertCircle size={15} />, summary && summary.failed ? "var(--c-lost)" : undefined)}
        {stat("draft", "Rascunhos", <FileText size={15} />)}
      </div>

      <PublishingNotice overview={overview} onChanged={loadOverview} onOpenAccounts={() => setAccountsOpen(true)} />

      <div className={classes.bar}>
        <span className={classes.nav}>
          <Button variant="outlined" className={classes.navBtn} onClick={() => step(-1)} aria-label={isMonth ? "Mês anterior" : "Semana anterior"}><ChevronLeft size={16} /></Button>
          <Button variant="outlined" className={classes.navBtn} onClick={today}>Hoje</Button>
          <Button variant="outlined" className={classes.navBtn} onClick={() => step(1)} aria-label={isMonth ? "Próximo mês" : "Próxima semana"}><ChevronRight size={16} /></Button>
          <span className={classes.weekTitle}>{isMonth ? monthLabel(month) : weekLabel(start)}</span>
        </span>
        <span className={classes.filters} role="group" aria-label="Filtros">
          <TextField variant="outlined" size="small" className={classes.search} value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar"
            inputProps={{ "aria-label": "Buscar nas publicações" }} InputProps={{ startAdornment: <InputAdornment position="start"><Search size={16} /></InputAdornment> }} />
          <button type="button" className={classes.netBtn} aria-pressed={network === "all"} onClick={() => setNetwork("all")}>Todas as redes</button>
          {NETWORKS.map((n) => (
            <button key={n.value} type="button" className={classes.netBtn} aria-pressed={network === n.value} onClick={() => setNetwork(network === n.value ? "all" : n.value)} aria-label={`Só ${n.short}`}>
              <NetworkIcon network={n.value} size={15} />{n.short}
            </button>
          ))}
          <TextField select variant="outlined" size="small" className={classes.statusSelect} value={status} onChange={(e) => setStatus(e.target.value)} inputProps={{ "aria-label": "Situação" }}>
            {STATUS_FILTERS.map(([v, l]) => <MenuItem key={v} value={v}>{l}</MenuItem>)}
          </TextField>
          {polos.length > 1 && (
            <TextField select variant="outlined" size="small" className={classes.statusSelect} value={poloId} onChange={(e) => setPoloId(e.target.value)} inputProps={{ "aria-label": "Polo" }} SelectProps={{ displayEmpty: true }}>
              <MenuItem value="">Todos os polos</MenuItem>
              {polos.map((p) => <MenuItem key={p.id} value={String(p.id)}>{p.name}</MenuItem>)}
            </TextField>
          )}
        </span>
      </div>

      {state === "loading" && (
        <div className={classes.grid} aria-busy="true" aria-label="Carregando as publicações">
          {days.map((d) => <Skeleton key={dayKey(d)} height={120} style={{ borderRadius: 12 }} />)}
        </div>
      )}
      {state === "error" && (loadError === "missing"
        ? <ErrorState title={MISSING_ROUTE.title} text={MISSING_ROUTE.text} onRetry={load} />
        : <ErrorState title="Não foi possível carregar as publicações." onRetry={load} />)}
      {state === "empty" && (
        <EmptyState
          icon={<CalendarClock size={20} />}
          title={isMonth ? "Nenhuma publicação neste mês" : "Nenhuma publicação nesta semana"}
          text="Crie um rascunho ou agende um post para uma ou mais redes. Dá para agendar mesmo antes de a publicação estar ligada."
          action={<Button variant="contained" color="primary" startIcon={<Plus size={16} />} onClick={newPost} className={classes.topBtn}>Nova publicação</Button>}
        />
      )}
      {state === "filtered" && (
        <EmptyState title="Nenhuma publicação com estes filtros" text={`Mude a busca, a rede, a situação ou o polo para ver as outras publicações ${isMonth ? "do mês" : "da semana"}.`}
          action={<Button variant="outlined" onClick={clearFilters} className={classes.topBtn}>Limpar os filtros</Button>} />
      )}
      {state === "ready" && view === "semana" && (
        <>
          <div className={classes.grid}>
            {days.map((d) => {
              const list = byDay[dayKey(d)] || [];
              return (
                <section key={dayKey(d)} className={classes.day} aria-label={d.toLocaleDateString("pt-BR", { weekday: "long", day: "numeric", month: "long" })}>
                  <div className={`${classes.dayHead} ${dayKey(d) === todayKey ? classes.today : ""}`}>{weekdayLabel(d)} <span>{d.getDate()}</span></div>
                  <div className={classes.dayBody}>{list.length ? list.map(card) : <div className={classes.dayEmpty}>Nada neste dia</div>}</div>
                </section>
              );
            })}
          </div>
          {undated.length > 0 && (
            <div className={classes.section}>
              <h2 className={classes.sectionTitle}>Rascunhos sem data</h2>
              <div className={classes.undated}>{undated.map(card)}</div>
            </div>
          )}
        </>
      )}
      {state === "ready" && isMonth && (
        <>
          <div className={classes.monthHead} aria-hidden="true">{grid.days.slice(0, 7).map((d) => <span key={dayKey(d)}>{weekdayLabel(d)}</span>)}</div>
          <div className={classes.monthGrid}>
            {grid.days.map((d) => {
              const list = byDay[dayKey(d)] || [];
              const out = d.getMonth() !== month.getMonth();
              return (
                <section key={dayKey(d)} className={`${classes.monthDay} ${out ? classes.monthOut : ""} ${list.length ? "" : classes.monthEmpty}`}
                  aria-label={d.toLocaleDateString("pt-BR", { weekday: "long", day: "numeric", month: "long" })}>
                  <div className={`${classes.dayHead} ${dayKey(d) === todayKey ? classes.today : ""}`}>{d.getDate()}</div>
                  <div className={classes.monthBody}>{list.map(chip)}</div>
                </section>
              );
            })}
          </div>
          {undated.length > 0 && (
            <div className={classes.section}>
              <h2 className={classes.sectionTitle}>Rascunhos sem data</h2>
              <div className={classes.undated}>{undated.map(card)}</div>
            </div>
          )}
        </>
      )}
      {state === "ready" && view === "lista" && (
        <div className={classes.list}>
          {[...shown].sort((a, b) => (postDate(a) || Infinity) - (postDate(b) || Infinity)).map((g) => (
            <button key={g.key} type="button" className={classes.row} onClick={() => setDetail(g.key)}>
              <span className={classes.muted}>{when(g)}</span>
              <span className={classes.rowText}>
                {shortCaption(g, 120)}
                <span className={classes.muted}> · {g.posts.map((p) => p.connectionName || networkOf(p.network).short).join(", ")}</span>
                {g.posts.filter((p) => p.status === "failed" && p.error).map((p) => <div key={p.id} className={classes.rowError}>{networkOf(p.network).short}: {p.error}</div>)}
              </span>
              <span className={classes.rowChips}>
                {g.posts.map((p) => <span key={p.id} style={{ display: "inline-flex", alignItems: "center", gap: 4 }}><NetworkIcon network={p.network} size={14} /><Status status={p.status} /></span>)}
              </span>
            </button>
          ))}
        </div>
      )}

      <Dialog open={!!openGroup} onClose={() => setDetail(null)} maxWidth="sm" fullWidth aria-labelledby="post-detail-title">
        {openGroup && (
          <>
            <DialogTitle id="post-detail-title">{when(openGroup)}</DialogTitle>
            <DialogContent dividers>
              <div className={classes.detailGrid}>
                {openGroup.media && openGroup.media[0] ? (
                  openGroup.media[0].type === "video"
                    ? <video className={classes.detailMedia} src={openGroup.media[0].url} controls muted preload="metadata" />
                    : <img className={classes.detailMedia} src={openGroup.media[0].url} alt="Prévia da publicação" />
                ) : null}
                {openGroup.media && openGroup.media.length > 1 ? <div className={classes.muted}>{openGroup.media.length} arquivos</div> : null}
                <ul className={classes.nets2} aria-label="Situação em cada rede">
                  {openGroup.posts.map((p) => (
                    <li key={p.id} className={classes.netRow}>
                      <NetworkIcon network={p.network} size={18} />
                      <div style={{ minWidth: 0 }}>
                        <div style={{ fontWeight: 650, fontSize: 13.5, overflowWrap: "anywhere" }}>{p.connectionName || "Sem conta escolhida"}</div>
                        <div className={classes.muted}>{networkOf(p.network).label} · {kindOf(p.kind, p.network).label}</div>
                        {p.caption && p.caption !== openGroup.caption ? <div className={classes.muted} style={{ overflowWrap: "anywhere" }}>Legenda própria: {shortCaption(p, 90)}</div> : null}
                        {p.error && ["failed", "scheduled", "published"].includes(p.status) ? <div className={classes.error}>{p.error}</div> : null}
                        {p.uncertain ? <div className={classes.warn}>A rede não respondeu na hora de publicar: a publicação pode ter sido publicada. Confira na conta antes de tentar de novo ou editar.</div> : null}
                        {p.missingId && !p.error ? <div className={classes.warn}>Publicado, mas a rede não devolveu o id do post: não há link aqui. Confira o post na conta.</div> : null}
                        {p.status === "scheduled" && p.attempts > 0 ? <div className={classes.muted}>Tentativa {p.attempts} falhou; o sistema tenta de novo sozinho.</div> : null}
                        {p.triggerId ? <div className={classes.muted}>Automação de comentários ligada: veja em Chatbot e fluxos, na aba Gatilhos.</div> : null}
                        {(p.status === "failed" || p.permalink) && (
                          <div className={classes.netActions}>
                            {p.status === "failed" ? <Button size="small" variant="outlined" onClick={() => retry(p)} aria-label={`Tentar de novo no ${networkOf(p.network).short}`}>Tentar de novo</Button> : null}
                            {p.permalink ? <Button size="small" component="a" href={p.permalink} target="_blank" rel="noopener noreferrer" startIcon={<ExternalLink size={14} />}>{networkOf(p.network).open}</Button> : null}
                          </div>
                        )}
                      </div>
                      <Status status={p.status} />
                    </li>
                  ))}
                </ul>
                {openGroup.caption ? <div style={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere", fontSize: 14 }}>{openGroup.caption}</div> : null}
                {openGroup.posts[0].firstComment ? <div className={classes.muted}>Primeiro comentário: {openGroup.posts[0].firstComment}</div> : null}
                {openGroup.posts[0].createdByName ? <div className={classes.muted}>Criado por {openGroup.posts[0].createdByName}</div> : null}
              </div>
            </DialogContent>
            <DialogActions className={classes.actions} style={{ flexWrap: "wrap", gap: 6 }}>
              <Button onClick={() => remove(openGroup)} style={{ color: "var(--c-lost)" }} disabled={openGroup.posts.some((p) => p.status === "publishing")}>Apagar</Button>
              <Button onClick={() => setDetail(null)}>Fechar</Button>
              <Button variant="outlined" startIcon={<Copy size={14} />} onClick={() => duplicate(openGroup)}>Duplicar</Button>
              {editable(openGroup) ? <Button variant="contained" color="primary" onClick={() => { setEditing({ posts: openGroup.posts }); setDetail(null); }}>Editar</Button> : null}
            </DialogActions>
          </>
        )}
      </Dialog>

      </div>

      <AccountsPanel open={accountsOpen} onClose={() => setAccountsOpen(false)} overview={overview} onChanged={loadOverview} />
      <PostEditor open={!!editing} group={editing && editing.posts} initialForm={editing && editing.form} overview={overview} onClose={() => setEditing(null)} onSaved={saved} />
    </MainContainer>
  );
};

export default Posts;
