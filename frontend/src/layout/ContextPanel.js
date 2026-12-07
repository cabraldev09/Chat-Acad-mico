import React, { useCallback, useContext, useEffect, useMemo, useState } from "react";
import { NavLink, useLocation } from "react-router-dom";
import { Dialog, IconButton, InputAdornment, TextField, makeStyles } from "@material-ui/core";
import { ArrowLeft, ChevronLeft, ChevronRight, Search } from "lucide-react";

import api from "../services/api";
import { AuthContext } from "../context/Auth/AuthContext";
import { isManager } from "../utils/access";
import { EmptyState, ErrorState, Skeleton } from "../components/ui";

// O painel contextual do menu novo (ESP-025, T01, atrás da chave ui_v2_menu): o segundo nível ao lado do menu, com a lista do módulo aberto, para
// pular de um item a outro sem voltar à lista. Serve Automações (os fluxos, por situação) e Agentes de IA (os agentes), só para a gestão e só
// dentro de um item (a própria lista já é a tela quando se abre o módulo). Configurações já tem a sua lista de grupos na tela e não ganha um
// segundo caminho. Recolhe e abre, e lembra a escolha por módulo e por pessoa. No celular vira uma tela cheia, com "Voltar".
const fold = (s) => String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

export const MODULES = {
  automacoes: {
    title: "Automações", listPath: "/chatbot", itemRe: /^\/chatbot\/\d+/, aria: "Fluxos", empty: "Nenhum fluxo ainda.", error: "Não foi possível carregar os fluxos.",
    load: () => api.get("/flows").then(({ data }) => (Array.isArray(data) ? data : []).filter((f) => f.kind !== "agent")),
    toItem: (f) => ({ id: f.id, name: f.name, to: `/chatbot/${f.id}`, group: f.status === "published" ? "Publicados" : "Rascunhos", extra: f.status === "published" && f.changed ? "Alterações não publicadas" : "" }),
    groups: ["Publicados", "Rascunhos"],
  },
  agentes: {
    title: "Agentes de IA", listPath: "/ai-agents", itemRe: /^\/ai-agents\/\d+/, aria: "Agentes", empty: "Nenhum agente ainda.", error: "Não foi possível carregar os agentes.",
    load: () => api.get("/ai-agents").then(({ data }) => (Array.isArray(data) ? data : [])),
    toItem: (a) => ({ id: a.id, name: a.name, to: `/ai-agents/${a.id}/central`, group: a.active ? "Ligados" : "Desligados", also: [`/ai-agents/${a.id}`], extra: "" }),
    groups: ["Ligados", "Desligados"],
  },
};

// the module of the open address, only inside an item (null: no panel)
export const moduleOf = (pathname) => Object.keys(MODULES).find((k) => MODULES[k].itemRe.test(String(pathname || ""))) || null;

const KEY = (userId, module) => `ui_v2_ctx_${userId || 0}_${module}`;
export const readFolded = (userId, module) => { try { return window.localStorage.getItem(KEY(userId, module)) === "closed"; } catch (e) { return false; } };
const writeFolded = (userId, module, closed) => { try { window.localStorage.setItem(KEY(userId, module), closed ? "closed" : "open"); } catch (e) { /* private window */ } };

const useStyles = makeStyles((theme) => ({
  panel: { width: 280, flex: "none", display: "flex", flexDirection: "column", minHeight: 0, boxSizing: "border-box", paddingTop: theme.sizing.appBar, borderRight: "1px solid var(--line)", background: "var(--surface)" },
  head: { display: "flex", alignItems: "center", gap: 8, padding: "var(--sp-3) var(--sp-3) var(--sp-2)" },
  title: { flex: 1, margin: 0, minWidth: 0, fontSize: "var(--fs-md)", fontWeight: 600, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
  field: { padding: "0 var(--sp-3) var(--sp-2)", "& .MuiOutlinedInput-root": { height: "var(--ctl-h)" } },
  scroll: { flex: 1, minHeight: 0, overflowY: "auto", padding: "0 var(--sp-2) var(--sp-3)" },
  group: { padding: "var(--sp-2) var(--sp-2) var(--sp-1)", fontSize: "var(--fs-xs)", fontWeight: 600, letterSpacing: ".06em", textTransform: "uppercase", color: "var(--text-2)" },
  item: { display: "flex", flexDirection: "column", gap: 2, minHeight: "var(--touch-min)", justifyContent: "center", padding: "var(--sp-1) var(--sp-2)", borderRadius: "var(--radius-ctl)", color: "var(--text-1)", textDecoration: "none", fontSize: "var(--fs-sm)", minWidth: 0, "&:hover": { background: "var(--accent-soft)" } },
  itemOn: { background: "var(--accent-softer)", boxShadow: "inset 0 0 0 1px var(--accent-line)", fontWeight: 600 },
  itemName: { overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
  itemExtra: { fontSize: "var(--fs-xs)", color: "var(--ink-warn)" },
  handleSlot: { position: "relative", width: 0, flex: "none", zIndex: 2 },
  handle: { position: "absolute", left: 0, top: "50%", width: 28, minHeight: "var(--touch-min)", display: "flex", alignItems: "center", justifyContent: "center", border: "1px solid var(--line)", borderLeft: 0, borderRadius: "0 10px 10px 0", background: "var(--surface)", color: "var(--text-2)", cursor: "pointer" },
  fab: { position: "fixed", left: 12, bottom: 12, zIndex: 3, minHeight: "var(--touch-min)", padding: "0 var(--sp-3)", border: "1px solid var(--line-strong)", borderRadius: 999, background: "var(--surface)", color: "var(--text-1)", font: "inherit", fontSize: "var(--fs-sm)", fontWeight: 600, boxShadow: "var(--shadow-pop)", cursor: "pointer" },
  sheetHead: { display: "flex", alignItems: "center", gap: 8, padding: "var(--sp-2) var(--sp-3)", borderBottom: "1px solid var(--line)" },
}));

// the list of the module: loading, error with retry, empty, and the items by group with a search
const useItems = (module) => {
  const def = MODULES[module];
  const [items, setItems] = useState(null);
  const [failed, setFailed] = useState(false);
  const load = useCallback(() => {
    setFailed(false);
    def.load().then((rows) => setItems(rows.map(def.toItem))).catch(() => { setFailed(true); setItems([]); });
  }, [def]);
  useEffect(() => { setItems(null); load(); }, [load]);
  return { items, failed, load };
};

const List = ({ module, classes }) => {
  const def = MODULES[module];
  const { pathname } = useLocation();
  const { items, failed, load } = useItems(module);
  const [q, setQ] = useState("");
  const shown = useMemo(() => (items || []).filter((i) => !q.trim() || fold(i.name).includes(fold(q))), [items, q]);
  return (
    <>
      <div className={classes.field}>
        <TextField fullWidth variant="outlined" size="small" placeholder={`Buscar em ${def.aria.toLowerCase()}`} value={q} inputProps={{ "aria-label": `Buscar em ${def.aria.toLowerCase()}` }}
          onChange={(e) => { const v = e.target.value; setQ(v); }} InputProps={{ startAdornment: <InputAdornment position="start"><Search size={16} aria-hidden="true" /></InputAdornment> }} />
      </div>
      <div className={classes.scroll}>
        {items === null ? (
          <div aria-busy="true" data-testid="context-loading" style={{ display: "grid", gap: 8 }}>{[0, 1, 2, 3].map((i) => <Skeleton key={i} height={44} style={{ borderRadius: 8 }} />)}</div>
        ) : failed ? (
          <ErrorState compact title={def.error} onRetry={load} />
        ) : items.length === 0 ? (
          <EmptyState title={def.empty} text="" />
        ) : shown.length === 0 ? (
          <EmptyState title="Nada encontrado." text="Tente outra palavra." />
        ) : (
          <nav aria-label={def.aria}>
            {def.groups.map((g) => {
              const rows = shown.filter((i) => i.group === g);
              if (!rows.length) return null;
              return (
                <div key={g}>
                  <div className={classes.group}>{g} ({rows.length})</div>
                  {rows.map((i) => (
                    <NavLink key={i.id} to={i.to} className={classes.item} activeClassName={classes.itemOn}
                      isActive={(match, location) => !!match || (i.also || []).some((p) => location.pathname === p || location.pathname.startsWith(`${p}/`))}>
                      <span className={classes.itemName} title={i.name}>{i.name}</span>
                      {i.extra ? <span className={classes.itemExtra}>{i.extra}</span> : null}
                    </NavLink>
                  ))}
                </div>
              );
            })}
          </nav>
        )}
      </div>
    </>
  );
};

// `narrow` = the phone: a button opens the list in full screen, with "Voltar"
const ContextPanel = ({ narrow }) => {
  const classes = useStyles();
  const { pathname } = useLocation();
  const { user } = useContext(AuthContext);
  const userId = user && user.id;
  const module = moduleOf(pathname);
  const [folded, setFolded] = useState(() => (module ? readFolded(userId, module) : false));
  const [sheet, setSheet] = useState(false);
  useEffect(() => { if (module) setFolded(readFolded(userId, module)); setSheet(false); }, [module, userId]);
  // on the phone the list closes when an item is chosen
  useEffect(() => { setSheet(false); }, [pathname]);
  // only the management (the lists of flows and agents are theirs; the others get no panel and no request to the server)
  if (!module || !isManager(user)) return null;
  const def = MODULES[module];
  const toggle = (value) => { setFolded(value); writeFolded(userId, module, value); };

  if (narrow) {
    return (
      <>
        <button type="button" className={classes.fab} onClick={() => setSheet(true)} aria-haspopup="dialog" data-testid="context-open">Lista: {def.title}</button>
        <Dialog fullScreen open={sheet} onClose={() => setSheet(false)} aria-label={def.title}>
          <div className={classes.sheetHead}>
            <IconButton aria-label="Voltar" onClick={() => setSheet(false)}><ArrowLeft size={20} aria-hidden="true" /></IconButton>
            <h2 className={classes.title}>{def.title}</h2>
          </div>
          <List module={module} classes={classes} />
        </Dialog>
      </>
    );
  }
  if (folded) {
    return (
      <div className={classes.handleSlot}>
        <button type="button" className={classes.handle} aria-label={`Abrir a lista de ${def.title}`} title={`Abrir a lista de ${def.title}`} onClick={() => toggle(false)} data-testid="context-handle"><ChevronRight size={18} aria-hidden="true" /></button>
      </div>
    );
  }
  return (
    <aside className={classes.panel} aria-label={def.title} data-testid="context-panel">
      <div className={classes.head}>
        <h2 className={classes.title}>{def.title}</h2>
        <IconButton size="small" aria-label={`Recolher a lista de ${def.title}`} title="Recolher" onClick={() => toggle(true)}><ChevronLeft size={18} aria-hidden="true" /></IconButton>
      </div>
      <List module={module} classes={classes} />
    </aside>
  );
};

export default ContextPanel;
