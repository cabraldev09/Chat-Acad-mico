import React from "react";
import { makeStyles } from "@material-ui/core";
import { Building2 } from "lucide-react";

import { ProgressBar, toneStyle } from "./BilletParts";
import { pct, poloPayment } from "./billetStatus";
import { brl } from "./format";

// Cartões dos polos do mês (GET /billets/months/:mes/summary): cada um abre a relação do polo. Mostram o andamento da cobrança (pagos,
// valor total e valor pago, só o que a API devolve) e a etapa do envio. O polo escolhido fica destacado.
const useStyles = makeStyles((theme) => ({
  // o elemento de fora não rola (um item de grade com rolagem pode encolher até sumir quando a tela é baixa); o de dentro rola no celular
  outer: { minWidth: 0 },
  wrap: { display: "grid", gap: 10, gridTemplateColumns: "repeat(auto-fill, minmax(240px, 1fr))", minWidth: 0, [theme.breakpoints.down("xs")]: { display: "flex", overflowX: "auto", paddingBottom: 4 } },
  card: { textAlign: "left", cursor: "pointer", font: "inherit", color: "inherit", background: "var(--surface)", border: "1px solid var(--line)", borderRadius: 14, padding: "14px 16px", display: "grid", gap: 8, minWidth: 0, alignContent: "start",
    transition: "border-color .15s ease, box-shadow .15s ease",
    [theme.breakpoints.down("xs")]: { flex: "0 0 240px" },
    "&:hover": { borderColor: "var(--accent)" }, "&:focus-visible": { outline: "2px solid var(--accent)", outlineOffset: 2 } },
  on: { borderColor: "var(--accent)", boxShadow: "0 0 0 2px var(--accent-soft)" },
  head: { display: "flex", alignItems: "center", gap: 8, minWidth: 0 },
  ico: { display: "inline-grid", placeItems: "center", width: 28, height: 28, borderRadius: 8, background: "var(--surface-2)", border: "1px solid var(--line)", color: "var(--text-2)", flex: "0 0 auto" },
  name: { fontWeight: 700, fontSize: 14.5, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", minWidth: 0 },
  tag: { fontSize: 11.5, fontWeight: 650, padding: "2px 9px", borderRadius: 99, width: "fit-content", maxWidth: "100%", background: "var(--track)", color: "var(--text-2)" },
  line: { display: "flex", flexWrap: "wrap", justifyContent: "space-between", gap: "2px 10px", fontSize: 12.5, color: "var(--text-2)" },
  strong: { color: "var(--text-1)", fontWeight: 650, fontVariantNumeric: "tabular-nums" },
}));

// a etapa do envio do polo (o que já existia): uma frase e um tom
const stage = (p) => {
  if (!p.selected) return ["Fora do envio", ""];
  if (p.sends.failed) return [`${p.sends.failed} com falha`, "lost"];
  if (p.billets.conferir || p.billets.bloqueado) return [`${p.billets.conferir + p.billets.bloqueado} PDF(s) a conferir`, "warn"];
  if (p.batches.aguardando) return ["Lote aguardando aprovação", "warn"];
  if (p.sends.total && !p.sends.queued) return ["Envio concluído", "won"];
  if (p.batches.aprovado) return ["Enviando", "won"];
  if (p.batches.rascunho) return ["Lote em rascunho", ""];
  return [p.billets.ok ? "Boletos conferidos" : "Nada importado", ""];
};

const PoloCards = ({ polos, poloId, onPick, noMoney = false }) => {
  const classes = useStyles();
  return (
    <div className={classes.outer}>
    <div className={classes.wrap} role="list" aria-label="Polos do mês" data-testid="polo-cards">
      {polos.map((p) => {
        const [label, tone] = stage(p);
        const pay = poloPayment(p);
        const on = String(p.id) === String(poloId);
        const percent = pay ? pct(pay.paid, pay.total) : 0;
        return (
          <button key={p.id} type="button" role="listitem" aria-pressed={on} aria-label={`Abrir a relação de ${p.name}`} className={`${classes.card} ${on ? classes.on : ""}`} onClick={() => onPick(String(p.id))}>
            <span className={classes.head}><span className={classes.ico}><Building2 size={16} aria-hidden="true" /></span><span className={classes.name} title={p.name}>{p.name}</span></span>
            <span className={classes.tag} style={tone ? toneStyle(tone) : undefined}>{label}</span>
            {pay ? (
              <>
                <ProgressBar value={percent} label={`Pagos em ${p.name}`} />
                <span className={classes.line}><span><span className={classes.strong}>{pay.paid}</span> de {pay.total} pagos</span><span className={classes.strong}>{percent}%</span></span>
                {!noMoney && <span className={classes.line}><span>Total {brl(pay.totalCents)}</span><span>Pago {brl(pay.paidCents)}</span></span>}
              </>
            ) : (
              <span className={classes.line}><span>{p.students} aluno(s)</span><span>Pagamento ainda não informado</span></span>
            )}
            {p.sends.total > 0 && <span className={classes.line}><span>{p.sends.delivered} de {p.sends.total} entregues</span></span>}
          </button>
        );
      })}
    </div>
    </div>
  );
};

export default PoloCards;
