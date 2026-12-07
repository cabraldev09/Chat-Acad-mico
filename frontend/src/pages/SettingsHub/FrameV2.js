import React, { useEffect, useRef, useState } from "react";
import { Button, InputAdornment, TextField, makeStyles } from "@material-ui/core";
import { ArrowLeft, ArrowRight, ChevronDown, ChevronRight, Search, Store } from "lucide-react";

import api from "../../services/api";

// A moldura nova das Configurações (ESP-025, T06b, atrás da chave ui_v2_config): lista lateral FIXA à esquerda, com a busca e "Meu perfil" no topo
// e grupos que abrem e fecham (lembrados por pessoa), e a página à direita com título, descrição e ações. No celular a lista é a primeira tela e
// cada página abre inteira, com "Voltar". O conteúdo de cada página é o mesmo de sempre e os endereços (?secao=) não mudam.
const useStyles = makeStyles((theme) => ({
  root: { flex: 1, minHeight: 0, minWidth: 0, display: "grid", gridTemplateColumns: "280px minmax(0, 1fr)", gridTemplateRows: "minmax(0, 1fr)", background: "var(--surface)", border: "1px solid var(--line)", borderRadius: 14, overflow: "hidden",
    [theme.breakpoints.down("sm")]: { display: "block", overflowY: "auto", border: 0, borderRadius: 0 } },
  side: { minHeight: 0, display: "flex", flexDirection: "column", borderRight: "1px solid var(--line)", background: "var(--surface-2)", [theme.breakpoints.down("sm")]: { borderRight: 0 } },
  sideTop: { padding: "var(--sp-3) var(--sp-3) var(--sp-2)", display: "grid", gap: "var(--sp-2)" },
  sideTitle: { margin: 0, fontSize: "var(--fs-lg)", fontWeight: 600, letterSpacing: "-0.01em" },
  find: { "& .MuiOutlinedInput-root": { height: "var(--ctl-h)", background: "var(--surface)" } },
  list: { flex: 1, minHeight: 0, overflowY: "auto", overflowX: "hidden", padding: "0 var(--sp-2) var(--sp-3)", [theme.breakpoints.down("sm")]: { overflow: "visible" } },
  group: { display: "flex", alignItems: "center", justifyContent: "space-between", width: "100%", minHeight: 36, padding: "var(--sp-2) var(--sp-2) var(--sp-1)", border: 0, background: "transparent", color: "var(--text-2)", font: "inherit", fontSize: "var(--fs-xs)", fontWeight: 600, letterSpacing: ".07em", textTransform: "uppercase", cursor: "pointer", [theme.breakpoints.down("sm")]: { minHeight: "var(--touch-min)" } },
  item: { display: "flex", alignItems: "center", gap: "var(--sp-2)", width: "100%", minHeight: 38, padding: "var(--sp-1) var(--sp-2)", border: 0, borderRadius: "var(--radius-ctl)", background: "transparent", color: "var(--text-1)", font: "inherit", fontSize: "var(--fs-sm)", textAlign: "left", cursor: "pointer", "& > svg": { flex: "none", color: "var(--text-2)" }, "&:hover": { background: "var(--accent-soft)" }, [theme.breakpoints.down("sm")]: { minHeight: "var(--touch-min)" } },
  on: { background: "var(--accent-softer)", fontWeight: 600, boxShadow: "inset 3px 0 0 var(--accent-strong)", "& > svg": { color: "var(--accent-strong)" } },
  itemName: { flex: 1, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
  pending: { flex: "none" },
  shortcut: { margin: "var(--sp-2) 0 0", border: "1px solid var(--line-strong)", background: "var(--surface)" },
  empty: { padding: "var(--sp-2)", fontSize: "var(--fs-sm)", color: "var(--text-2)" },
  main: { minWidth: 0, minHeight: 0, display: "flex", flexDirection: "column", [theme.breakpoints.down("sm")]: { display: "block" } },
  head: { display: "flex", alignItems: "flex-start", justifyContent: "space-between", flexWrap: "wrap", gap: "var(--sp-2) var(--sp-3)", padding: "var(--sp-3) var(--sp-4)", borderBottom: "1px solid var(--line)", [theme.breakpoints.down("sm")]: { padding: "var(--sp-2) var(--sp-1)" } },
  headText: { minWidth: 0, flex: "1 1 280px" },
  title: { margin: 0, fontSize: "var(--fs-lg)", fontWeight: 600, letterSpacing: "-0.01em", overflowWrap: "anywhere" },
  sub: { margin: "2px 0 0", fontSize: "var(--fs-sm)", color: "var(--text-2)" },
  actions: { display: "flex", gap: "var(--sp-2)", flexWrap: "wrap", alignItems: "center" },
  action: { height: "var(--ctl-h)" },
  // on the phone "Voltar" is a touch target of 44 px
  back: { minHeight: "var(--touch-min)" },
  page: { flex: 1, minHeight: 0, overflowY: "auto", overflowX: "hidden", padding: "var(--sp-3) var(--sp-4) var(--sp-5)", [theme.breakpoints.down("sm")]: { overflow: "visible", padding: "var(--sp-2) var(--sp-1) var(--sp-5)" } },
  inner: { display: "grid", gap: "var(--sp-3)", maxWidth: 860, minWidth: 0 },
  wide: { maxWidth: "none" },
}));

const KEY = (userId) => `ui_v2_cfg_closed_${userId || 0}`;
export const readClosed = (userId) => { try { const v = JSON.parse(window.localStorage.getItem(KEY(userId)) || "[]"); return Array.isArray(v) ? v : []; } catch (e) { return []; } };
const writeClosed = (userId, list) => { try { window.localStorage.setItem(KEY(userId), JSON.stringify(list)); } catch (e) { /* private window */ } };

// the shortcut "Revenda" only for the owner of the resale: a light call that only the owner may make (the others get 403 or 404)
const useResaleOwner = (system) => {
  const [owner, setOwner] = useState(false);
  useEffect(() => {
    if (!system) return undefined;
    let alive = true;
    api.get("/revenda/aviso-atraso").then(() => { if (alive) setOwner(true); }).catch(() => undefined);
    return () => { alive = false; };
  }, [system]);
  return owner;
};

const FrameV2 = ({ items, found, query, setQuery, current, onOpen, narrow, listOnPhone, onBackToList, pendingCount, system, userId, actions, pageRef, children }) => {
  const classes = useStyles();
  const owner = useResaleOwner(system);
  const [closed, setClosed] = useState(() => readClosed(userId));
  const toggle = (section) => setClosed((cur) => {
    const next = cur.includes(section) ? cur.filter((s) => s !== section) : [...cur, section];
    writeClosed(userId, next);
    return next;
  });

  // the item of the open page is brought into view (a page at the end of the list is not left hidden below the fold)
  const listRef = useRef(null);
  useEffect(() => {
    const on = listRef.current && listRef.current.querySelector('[aria-current="page"]');
    if (on && on.scrollIntoView) on.scrollIntoView({ block: "nearest" });
  }, [current.id, listOnPhone, owner]);

  const searching = !!query.trim();
  const showList = !narrow || listOnPhone || searching;
  const showPage = !narrow || (!listOnPhone && !searching);
  // "Meu perfil" comes first, outside the groups; the resale is a shortcut of its own, at the end
  const base = searching ? found : items;
  const profile = base.find((g) => g.id === "perfil");
  const listed = base.filter((g) => g.id !== "perfil" && g.id !== "revenda");
  const resaleFound = found.some((g) => g.id === "revenda");
  const sections = listed.reduce((out, g) => { (out.find((s) => s.name === g.section) || out[out.push({ name: g.section, items: [] }) - 1]).items.push(g); return out; }, []);

  // the shortcut of the resale: only for its owner, and in a search only when the words find it
  const shortcut = owner && (!searching || resaleFound);

  const item = (g) => {
    const Icon = g.icon;
    const on = current.id === g.id && !(narrow && listOnPhone);
    return (
      <button key={g.id} type="button" className={`${classes.item} ${on ? classes.on : ""}`} aria-current={on ? "page" : undefined} title={g.hint} onClick={() => { setQuery(""); onOpen(g.id); }}>
        <Icon size={17} aria-hidden="true" />
        <span className={classes.itemName}>{g.label}</span>
        {g.id === "prontidao" && pendingCount > 0 && <span className={`v2-chip ${classes.pending}`} data-tone="lost" aria-label={`${pendingCount} pendência(s) obrigatória(s)`}>{pendingCount}</span>}
      </button>
    );
  };

  return (
    <div className={`v2-screen ${classes.root}`} data-testid="settings-v2">
      {showList && (
        <nav className={classes.side} aria-label="Grupos de configurações">
          <div className={classes.sideTop}>
            <h1 className={classes.sideTitle}>Configurações</h1>
            <TextField fullWidth size="small" variant="outlined" className={classes.find} placeholder="Buscar uma configuração" value={query} inputProps={{ "aria-label": "Buscar uma configuração" }}
              onChange={(e) => { const v = e.target.value; setQuery(v); }} InputProps={{ startAdornment: <InputAdornment position="start"><Search size={16} aria-hidden="true" /></InputAdornment> }} />
          </div>
          <div className={classes.list} ref={listRef}>
            {profile && item(profile)}
            {sections.map((s) => {
              // a search shows what it found; otherwise a group closes, except the one of the open page
              const open = searching || !closed.includes(s.name) || s.items.some((g) => g.id === current.id);
              return (
                <div key={s.name}>
                  <button type="button" className={classes.group} aria-expanded={open} onClick={() => toggle(s.name)}>
                    <span>{s.name}</span>{open ? <ChevronDown size={14} aria-hidden="true" /> : <ChevronRight size={14} aria-hidden="true" />}
                  </button>
                  {open && s.items.map(item)}
                </div>
              );
            })}
            {shortcut && (
              <button type="button" className={`${classes.item} ${classes.shortcut} ${current.id === "revenda" ? classes.on : ""}`} aria-current={current.id === "revenda" ? "page" : undefined} onClick={() => { setQuery(""); onOpen("revenda"); }}>
                <Store size={17} aria-hidden="true" /><span className={classes.itemName}>Revenda</span><ArrowRight size={15} aria-hidden="true" />
              </button>
            )}
            {/* nothing on the screen for these words (also when only the hidden resale matched): say so */}
            {searching && sections.length === 0 && !profile && !shortcut && <div className={classes.empty} role="status">Nada encontrado com “{query}”.</div>}
          </div>
        </nav>
      )}
      {showPage && (
        <section className={classes.main} aria-label={current.label}>
          {/* a list that is a page of its own (people, polos, queues...) brings its title and its buttons: no second title above it */}
          {(!current.embed || narrow) && (
            <header className={classes.head}>
              <div className={classes.headText}>
                {narrow && <Button size="small" className={classes.back} startIcon={<ArrowLeft size={16} aria-hidden="true" />} onClick={onBackToList}>Voltar</Button>}
                {!current.embed && <h2 className={classes.title}>{current.label}</h2>}
                {!current.embed && <p className={classes.sub}>{current.hint}</p>}
              </div>
              {actions ? <div className={classes.actions}>{actions}</div> : null}
            </header>
          )}
          <div ref={pageRef} className={classes.page}><div className={`${classes.inner} ${current.embed ? classes.wide : ""}`}>{children}</div></div>
        </section>
      )}
    </div>
  );
};

export default FrameV2;
