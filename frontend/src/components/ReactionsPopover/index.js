import React, { useEffect, useState } from "react";
import { Avatar, CircularProgress, Popover, makeStyles } from "@material-ui/core";
import api from "../../services/api";

// "Who reacted", as on WhatsApp: the total on top, one chip per emoji (with "all" first) and the people with their picture and emoji.
const useStyles = makeStyles((theme) => ({
  paper: { width: 320, maxWidth: "calc(100vw - 24px)", borderRadius: 14, padding: "12px 0 6px", background: theme.palette.background.paper },
  title: { fontSize: 15, fontWeight: 700, padding: "0 16px 10px", color: theme.palette.text.primary },
  chips: { display: "flex", gap: 8, padding: "0 16px 8px", flexWrap: "wrap", borderBottom: `1px solid ${theme.palette.divider}` },
  chip: {
    display: "inline-flex", alignItems: "center", gap: 6, height: 32, padding: "0 12px", borderRadius: 16, border: `1px solid ${theme.palette.divider}`,
    background: "transparent", color: theme.palette.text.primary, font: "inherit", fontSize: 14, cursor: "pointer",
    "&:focus-visible": { outline: `2px solid ${theme.palette.primary.main}`, outlineOffset: 2 },
  },
  chipOn: { background: theme.palette.type === "dark" ? "rgba(255,255,255,.10)" : "rgba(11,66,121,.08)", borderColor: "transparent", fontWeight: 700 },
  list: { listStyle: "none", margin: 0, padding: "4px 0", maxHeight: 320, overflowY: "auto" },
  row: { display: "flex", alignItems: "center", gap: 12, padding: "8px 16px", minHeight: 52 },
  name: { flex: 1, minWidth: 0, fontSize: 14.5, color: theme.palette.text.primary, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
  emoji: { fontSize: 20, flex: "none" },
  state: { padding: "16px", fontSize: 13.5, color: theme.palette.text.secondary, display: "flex", alignItems: "center", gap: 10 },
}));

const initials = (name) => String(name || "?").trim().split(/\s+/).slice(0, 2).map((w) => w[0]).join("").toUpperCase();

const ReactionsPopover = ({ messageId, anchorEl, onClose }) => {
  const classes = useStyles();
  const [data, setData] = useState(null);
  const [failed, setFailed] = useState(false);
  const [emoji, setEmoji] = useState("");

  useEffect(() => {
    if (!anchorEl || !messageId) return undefined;
    let alive = true;
    setData(null);
    setFailed(false);
    setEmoji("");
    api.get(`/messages/${messageId}/reactions`)
      .then(({ data: d }) => { if (alive) setData(d); })
      .catch(() => { if (alive) setFailed(true); });
    return () => { alive = false; };
  }, [messageId, anchorEl]);

  const items = (data && data.items) || [];
  const byEmoji = [...new Set(items.map((i) => i.emoji))].map((e) => ({ emoji: e, n: items.filter((i) => i.emoji === e).length }));
  const shown = emoji ? items.filter((i) => i.emoji === emoji) : items;

  return (
    <Popover open={!!anchorEl} anchorEl={anchorEl} onClose={onClose} classes={{ paper: classes.paper }}
      anchorOrigin={{ vertical: "top", horizontal: "left" }} transformOrigin={{ vertical: "bottom", horizontal: "left" }}>
      {!data && !failed && <div className={classes.state}><CircularProgress size={16} /> Carregando reações…</div>}
      {failed && <div className={classes.state} role="alert">Não foi possível carregar as reações.</div>}
      {data && (
        <>
          <div className={classes.title}>{data.total === 1 ? "1 reação" : `${data.total} reações`}</div>
          {byEmoji.length > 1 && (
            <div className={classes.chips} role="tablist" aria-label="Filtrar por emoji">
              <button type="button" role="tab" aria-selected={!emoji} className={`${classes.chip} ${!emoji ? classes.chipOn : ""}`} onClick={() => setEmoji("")}>Todas {items.length}</button>
              {byEmoji.map((b) => (
                <button key={b.emoji} type="button" role="tab" aria-selected={emoji === b.emoji} className={`${classes.chip} ${emoji === b.emoji ? classes.chipOn : ""}`} onClick={() => setEmoji(b.emoji)}>
                  <span>{b.emoji}</span>{b.n}
                </button>
              ))}
            </div>
          )}
          {items.length === 0 ? <div className={classes.state}>Nenhuma reação.</div> : (
            <ul className={classes.list}>
              {shown.map((p, i) => (
                <li key={`${p.name}-${p.emoji}-${i}`} className={classes.row}>
                  <Avatar src={p.profilePicUrl || undefined} alt="" style={{ width: 36, height: 36, fontSize: 14 }}>{initials(p.name)}</Avatar>
                  <span className={classes.name} title={p.number ? `${p.name} · +${p.number}` : p.name}>{p.name}</span>
                  <span className={classes.emoji} aria-label={`reagiu com ${p.emoji}`}>{p.emoji}</span>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </Popover>
  );
};

export default ReactionsPopover;
