import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useHistory } from "react-router-dom";
import { Dialog, IconButton, InputAdornment, TextField, makeStyles } from "@material-ui/core";
import { Search } from "lucide-react";

import { searchMenu } from "./menuModel";
import { OPEN_SEARCH_EVENT } from "./HelpButton";

// A busca rápida de tela do menu novo (ESP-025, T01): Ctrl+K (ou Cmd+K) abre, digitar filtra, as setas escolhem, Enter abre e Esc fecha.
// Só aparece o que o menu mostra para esta pessoa (a lista vem do mesmo modelo do menu). Esconder um item não troca o 403 da rota.
const useStyles = makeStyles((theme) => ({
  trigger: {
    display: "flex", alignItems: "center", gap: 8, width: "100%", height: "var(--ctl-h, 40px)", margin: theme.spacing(0.5, 0, 1), padding: "0 12px",
    border: "1px solid rgba(255,255,255,.18)", borderRadius: theme.borderRadius.small, background: "rgba(255,255,255,.08)", color: "rgba(255,255,255,.82)",
    font: "inherit", fontSize: 14, cursor: "pointer", textAlign: "left",
    "&:hover": { background: "rgba(255,255,255,.14)", color: "white" },
    // on a touch screen: a target of 44 px and no keyboard hint
    "@media (pointer: coarse)": { height: "var(--touch-min, 44px)", "& $kbd": { display: "none" } },
  },
  triggerLabel: { flex: 1, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
  kbd: { flex: "none", fontSize: 11, fontWeight: 600, padding: "2px 6px", borderRadius: 6, border: "1px solid rgba(255,255,255,.28)", color: "rgba(255,255,255,.78)" },
  iconOnly: { width: "var(--touch-min, 44px)", height: "var(--touch-min, 44px)", margin: "0 auto 4px", display: "flex", color: "rgba(255,255,255,.82)", "&:hover": { background: "rgba(255,255,255,.12)", color: "white" } },
  paper: { borderRadius: 14, overflow: "hidden", margin: theme.spacing(1), width: "100%", [theme.breakpoints.up("sm")]: { alignSelf: "flex-start", marginTop: "10vh" } },
  field: { padding: theme.spacing(1.5, 2), borderBottom: "1px solid var(--line)", "& .MuiOutlinedInput-root": { height: "var(--ctl-h, 40px)" } },
  list: { listStyle: "none", margin: 0, padding: theme.spacing(0.5), maxHeight: "min(60vh, 420px)", overflowY: "auto" },
  option: {
    display: "flex", alignItems: "center", gap: 12, minHeight: "var(--touch-min, 44px)", padding: "0 12px", borderRadius: 10, cursor: "pointer", color: "var(--text-1)",
    "& svg": { width: 18, height: 18, flex: "none", color: "var(--text-2)" },
  },
  optionOn: { background: "var(--accent-soft)", boxShadow: "inset 0 0 0 1px var(--accent-line)" },
  optionName: { flex: 1, minWidth: 0, fontSize: "var(--fs-sm, 14px)", fontWeight: 600, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
  optionGroup: { flex: "none", fontSize: "var(--fs-xs, 12px)", color: "var(--text-2)" },
  empty: { padding: theme.spacing(3, 2), textAlign: "center", fontSize: "var(--fs-sm, 14px)", color: "var(--text-2)" },
  hint: { padding: "8px 16px", borderTop: "1px solid var(--line)", fontSize: "var(--fs-xs, 12px)", color: "var(--text-2)" },
}));

// where the shortcut must not act: an editable thing has the focus, or a window (dialog) other than ours is open
const EDITABLE = 'input, textarea, select, [contenteditable=""], [contenteditable="true"], [role="textbox"], [role="combobox"], [role="searchbox"], .ql-editor, .ProseMirror, .CodeMirror, .monaco-editor';
export const shouldLeaveKey = (target, doc = typeof document !== "undefined" ? document : null) => {
  const el = target && target.closest ? target : doc && doc.activeElement;
  if (el && el.closest && el.closest(EDITABLE)) return true;
  if (el && el.isContentEditable) return true;
  // another window is open (a modal of the screen): the key belongs to it
  return !!(doc && doc.querySelector('[role="dialog"], [role="alertdialog"], [aria-modal="true"]'));
};

const isMac = () => typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent || "");

const MenuSearch = ({ items, collapsed }) => {
  const classes = useStyles();
  const history = useHistory();
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const [at, setAt] = useState(0);
  const listRef = useRef(null);
  const found = useMemo(() => searchMenu(items, q), [items, q]);

  const close = useCallback(() => { setOpen(false); setQ(""); setAt(0); }, []);
  const go = useCallback((item) => { if (!item) return; close(); history.push(item.to); }, [close, history]);

  // Ctrl+K (Cmd+K on a Mac) opens it from any screen, but never takes the key from somebody who is typing (a text field, an editor, a
  // field of a window that is open: in an editor the key means "insert a link") nor from another window that is already open
  useEffect(() => {
    const onKey = (e) => {
      if (!((e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && String(e.key).toLowerCase() === "k")) return;
      if (e.defaultPrevented || e.isComposing || shouldLeaveKey(e.target)) return;
      e.preventDefault();
      setOpen(true);
    };
    // the help button of the footer asks for it too
    const onAsk = () => setOpen(true);
    window.addEventListener("keydown", onKey);
    window.addEventListener(OPEN_SEARCH_EVENT, onAsk);
    return () => { window.removeEventListener("keydown", onKey); window.removeEventListener(OPEN_SEARCH_EVENT, onAsk); };
  }, []);

  // the chosen option stays in view
  useEffect(() => {
    const el = listRef.current && listRef.current.querySelector('[aria-selected="true"]');
    if (el && el.scrollIntoView) el.scrollIntoView({ block: "nearest" });
  }, [at, open]);

  const onKeyDown = (e) => {
    if (e.key === "ArrowDown") { e.preventDefault(); setAt((n) => Math.min(n + 1, Math.max(found.length - 1, 0))); }
    else if (e.key === "ArrowUp") { e.preventDefault(); setAt((n) => Math.max(n - 1, 0)); }
    else if (e.key === "Enter") { e.preventDefault(); go(found[at]); }
  };

  const hint = isMac() ? "Cmd K" : "Ctrl K";
  return (
    <>
      {collapsed ? (
        <IconButton className={classes.iconOnly} aria-label={`Buscar tela (${hint})`} aria-haspopup="dialog" aria-expanded={open} title={`Buscar tela (${hint})`} onClick={(e) => { e.stopPropagation(); setOpen(true); }}>
          <Search size={20} aria-hidden="true" />
        </IconButton>
      ) : (
        <button type="button" className={classes.trigger} aria-label={`Buscar tela (${hint})`} aria-haspopup="dialog" aria-expanded={open} onClick={(e) => { e.stopPropagation(); setOpen(true); }}>
          <Search size={16} aria-hidden="true" />
          <span className={classes.triggerLabel}>Buscar tela</span>
          <span className={classes.kbd} aria-hidden="true">{hint}</span>
        </button>
      )}
      <Dialog open={open} onClose={close} fullWidth maxWidth="sm" classes={{ paper: classes.paper }} aria-label="Buscar tela" onClick={(e) => e.stopPropagation()}>
        <div className={classes.field}>
          <TextField
            autoFocus fullWidth variant="outlined" size="small" placeholder="Buscar tela" value={q}
            onChange={(e) => { const v = e.target.value; setQ(v); setAt(0); }} onKeyDown={onKeyDown}
            inputProps={{ "aria-label": "Buscar tela", role: "combobox", "aria-expanded": found.length > 0, "aria-controls": "menu-search-list", "aria-autocomplete": "list", "aria-activedescendant": found[at] ? `menu-search-${found[at].id}` : undefined }}
            InputProps={{ startAdornment: <InputAdornment position="start"><Search size={16} aria-hidden="true" /></InputAdornment> }}
          />
        </div>
        {found.length === 0 ? (
          <div className={classes.empty} role="status">Nenhuma tela encontrada. Tente outra palavra.</div>
        ) : (
          <ul className={classes.list} id="menu-search-list" role="listbox" aria-label="Telas" ref={listRef}>
            {found.map((item, i) => {
              const Icon = item.icon;
              return (
                <li key={item.id} id={`menu-search-${item.id}`} role="option" aria-selected={i === at} className={`${classes.option} ${i === at ? classes.optionOn : ""}`}
                  onMouseMove={() => { if (i !== at) setAt(i); }} onClick={() => go(item)}>
                  <Icon aria-hidden="true" />
                  <span className={classes.optionName}>{item.label}</span>
                  <span className={classes.optionGroup}>{item.group}</span>
                </li>
              );
            })}
          </ul>
        )}
        <div className={classes.hint}>Setas para escolher, Enter para abrir, Esc para fechar.</div>
      </Dialog>
    </>
  );
};

export default MenuSearch;
