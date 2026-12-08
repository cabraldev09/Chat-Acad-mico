import React, { useCallback, useEffect, useState } from "react";
import { Button, makeStyles } from "@material-ui/core";
import { Zap } from "lucide-react";

import api from "../../services/api";
import ActivateDialog from "./ActivateDialog";

const useStyles = makeStyles((theme) => ({
  wrap: { display: "flex", flexDirection: "column", gap: theme.spacing(1.25), marginBottom: theme.spacing(2) },
  title: { fontSize: 16, fontWeight: 700, margin: 0, display: "flex", alignItems: "center", gap: 8 },
  hint: { fontSize: 13, color: theme.palette.text.secondary, margin: 0 },
  grid: { display: "grid", gap: theme.spacing(1.5), gridTemplateColumns: "repeat(auto-fill, minmax(min(100%, 280px), 1fr))" },
  card: { display: "flex", flexDirection: "column", gap: theme.spacing(1), padding: theme.spacing(2), borderRadius: 14, border: `1px dashed ${theme.palette.primary.main}`, background: theme.palette.cards ? theme.palette.cards.background : theme.palette.background.paper, minWidth: 0 },
  name: { fontSize: 15, fontWeight: 700, overflowWrap: "anywhere" },
  text: { fontSize: 13, color: theme.palette.text.secondary, flex: 1 },
  chip: { alignSelf: "flex-start", borderRadius: 999, padding: "2px 9px", fontSize: 12, fontWeight: 600, background: theme.palette.action.hover, color: theme.palette.text.secondary },
  row: { display: "flex", gap: 8, flexWrap: "wrap" },
  error: { fontSize: 13, color: theme.palette.text.secondary },
}));

// "Pronto para ativar": the items of the ready pack (services/SystemServices/StarterPack) that were not activated yet, with the button that
// asks only the number. kind: "agent" (the agents page) or "flow" (the automations page). Nothing shows when there is nothing to activate.
const ReadyToActivate = ({ kind, onActivated, onOpen }) => {
  const classes = useStyles();
  const [items, setItems] = useState(null);
  const [failed, setFailed] = useState(false);
  const [active, setActive] = useState(null);
  const load = useCallback(() => {
    setFailed(false);
    api.get("/starter-pack").then(({ data }) => setItems((data && (kind === "agent" ? data.agents : data.flows)) || [])).catch(() => { setFailed(true); setItems([]); });
  }, [kind]);
  useEffect(() => { load(); }, [load]);

  // loading: the section does not push the page while it waits (it shows up when there is something)
  if (!items) return null;
  if (failed) {
    return <div className={classes.wrap}><p className={classes.error}>Não foi possível carregar os itens prontos para ativar. <Button size="small" onClick={load}>Tentar de novo</Button></p></div>;
  }
  if (!items.length) return null;
  return (
    <section className={classes.wrap} aria-labelledby={`pronto-${kind}`}>
      <h2 className={classes.title} id={`pronto-${kind}`}><Zap size={18} />Pronto para ativar</h2>
      <p className={classes.hint}>{kind === "agent" ? "Agentes já montados, desligados. Ative escolhendo o número: o agente passa a atender nele." : "Automações já montadas, em rascunho. Ative escolhendo o número: a automação é publicada e o gatilho dela é ligado."}</p>
      <div className={classes.grid}>
        {items.map((it) => (
          <div key={it.id} className={classes.card}>
            <span className={classes.name}>{it.name}</span>
            {it.trigger && <span className={classes.chip}>Gatilho: {it.trigger}</span>}
            <span className={classes.text}>{it.description}</span>
            <div className={classes.row}>
              <Button variant="contained" color="primary" disableElevation onClick={() => setActive({ kind, id: it.id, name: it.name })} aria-label={`Ativar ${it.name}`}>Ativar</Button>
              {onOpen && <Button variant="outlined" onClick={() => onOpen(it)}>Ver e ajustar</Button>}
            </div>
          </div>
        ))}
      </div>
      <ActivateDialog item={active} onClose={() => setActive(null)} onDone={() => { setActive(null); load(); if (onActivated) onActivated(); }} />
    </section>
  );
};

export default ReadyToActivate;
