import React from "react";
import { makeStyles } from "@material-ui/core";

// Summary of the month by polo (GET /billets/months/:month/summary): one compact card per polo, the chosen one highlighted. Numbers only.
const useStyles = makeStyles((theme) => ({
  wrap: { display: "grid", gap: 10, gridTemplateColumns: "repeat(auto-fill, minmax(220px, 1fr))", minWidth: 0, [theme.breakpoints.down("xs")]: { display: "flex", overflowX: "auto", paddingBottom: 4 } },
  card: { textAlign: "left", cursor: "pointer", font: "inherit", color: "inherit", background: theme.palette.background.paper, border: "1px solid rgba(127,140,160,.35)", borderRadius: 14, padding: "12px 14px", display: "grid", gap: 6, minWidth: 0, [theme.breakpoints.down("xs")]: { flex: "0 0 220px" },
    "&:hover": { borderColor: theme.palette.primary.main }, "&:focus-visible": { outline: `2px solid ${theme.palette.primary.main}`, outlineOffset: 2 } },
  on: { borderColor: theme.palette.primary.main, boxShadow: `0 0 0 2px ${theme.palette.primary.main}33` },
  name: { fontWeight: 700, fontSize: 14.5, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
  line: { display: "flex", flexWrap: "wrap", gap: "2px 12px", fontSize: 12.5, color: theme.palette.text.secondary },
  tag: { fontSize: 11.5, fontWeight: 600, padding: "1px 8px", borderRadius: 99, width: "fit-content", background: "rgba(127,140,160,.18)" },
  ok: { background: "rgba(46,160,90,.18)", color: "#1f7a46" }, warn: { background: "rgba(214,140,20,.2)", color: "#8a5a00" }, bad: { background: "rgba(214,60,60,.16)", color: "#b02a2a" },
}));

const state = (p) => {
  if (!p.selected) return ["Fora do envio", ""];
  if (p.sends.failed) return [`${p.sends.failed} com falha`, "bad"];
  if (p.billets.conferir || p.billets.bloqueado) return [`${p.billets.conferir + p.billets.bloqueado} PDF(s) a conferir`, "warn"];
  if (p.batches.aguardando) return ["Lote aguardando aprovação", "warn"];
  if (p.sends.total && !p.sends.queued) return ["Envio concluído", "ok"];
  if (p.batches.aprovado) return ["Enviando", "ok"];
  if (p.batches.rascunho) return ["Lote em rascunho", ""];
  return [p.billets.ok ? "Boletos conferidos" : "Nada importado", ""];
};

const PoloCards = ({ polos, poloId, onPick }) => {
  const classes = useStyles();
  return (
    <div className={classes.wrap} role="list" aria-label="Polos do mês" data-testid="polo-cards">
      {polos.map((p) => {
        const [label, tone] = state(p);
        return (
          <button key={p.id} type="button" role="listitem" aria-pressed={String(p.id) === String(poloId)} className={`${classes.card} ${String(p.id) === String(poloId) ? classes.on : ""}`} onClick={() => onPick(String(p.id))}>
            <span className={classes.name}>{p.name}</span>
            <span className={`${classes.tag} ${classes[tone] || ""}`}>{label}</span>
            <span className={classes.line}>
              <span>{p.students} aluno(s)</span>
              <span>{p.billets.ok} conferido(s)</span>
              {p.sends.total > 0 && <span>{p.sends.delivered} de {p.sends.total} entregues</span>}
            </span>
          </button>
        );
      })}
    </div>
  );
};

export default PoloCards;
