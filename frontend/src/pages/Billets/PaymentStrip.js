import React from "react";
import { makeStyles } from "@material-ui/core";
import { AlertTriangle, CheckCircle2, Clock, HelpCircle, Send, UserCircle2 } from "lucide-react";

import { Skeleton } from "../../components/ui";
import { ProgressBar, toneStyle } from "./BilletParts";
import { NO_PAYMENT_TEXT, pct } from "./billetStatus";
import { brl } from "./format";

// A faixa de indicadores do polo escolhido: alunos, enviados, pagos, pendentes, vencidos e sem confirmação, com a barra de pagos.
// `totals` vem do billetStatus (a relação carregada ou o resumo do polo); `null` = carregando.
const useStyles = makeStyles((theme) => ({
  wrap: { display: "grid", gap: theme.spacing(1.5), minWidth: 0 },
  grid: { display: "grid", gap: 10, gridTemplateColumns: "repeat(6, minmax(0, 1fr))", minWidth: 0,
    [theme.breakpoints.down("md")]: { gridTemplateColumns: "repeat(3, minmax(0, 1fr))" },
    [theme.breakpoints.down("xs")]: { gridTemplateColumns: "repeat(2, minmax(0, 1fr))" } },
  tile: { padding: "12px 14px", display: "grid", gap: 4, minWidth: 0, borderRadius: 14 },
  top: { display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, fontSize: 12.5, fontWeight: 550, color: "var(--text-2)", minWidth: 0, minHeight: 32, alignItems: "flex-start" },
  icon: { display: "inline-grid", placeItems: "center", width: 26, height: 26, borderRadius: 8, flex: "0 0 auto" },
  n: { fontSize: 26, fontWeight: 700, letterSpacing: "-0.03em", lineHeight: 1.1, fontVariantNumeric: "tabular-nums" },
  prog: { display: "grid", gap: 6, padding: "12px 14px", borderRadius: 14, minWidth: 0 },
  progTop: { display: "flex", flexWrap: "wrap", justifyContent: "space-between", gap: "2px 12px", fontSize: 13 },
  hint: { fontSize: 12.5, color: "var(--text-2)" },
}));

// [chave, rótulo, ícone, cor, legenda]: vencido e "sem confirmação" são o mesmo estado (o aluno pode ter pago); "aguardando" é o aluno sem boleto conferido
const TILES = [
  ["students", "Alunos", UserCircle2, "muted", ""],
  ["sent", "Enviados", Send, "leads", ""],
  ["paid", "Pagos", CheckCircle2, "won", "com baixa registrada"],
  ["pending", "Pendentes", Clock, "warn", "pagamento não verificado"],
  ["overdue", "Vencidos", AlertTriangle, "lost", "sem confirmação de pagamento"],
  ["waiting", "Aguardando boleto", HelpCircle, "muted", "sem boleto conferido"],
];

const PaymentStrip = ({ title, totals, allPolos, paymentReady = true, noMoney = false }) => {
  const classes = useStyles();
  if (!totals) {
    return (
      <div className={classes.wrap} data-testid="payment-strip-loading" aria-busy="true">
        <div className={classes.grid}>{TILES.map(([k]) => <Skeleton key={k} height={78} style={{ borderRadius: 14 }} />)}</div>
        <Skeleton height={64} style={{ borderRadius: 14 }} />
      </div>
    );
  }
  // sem a situação de pagamento do servidor: só o que é verdade (os alunos) e a frase de que ela chega na próxima atualização
  if (!paymentReady) {
    return (
      <div className={classes.wrap} data-testid="payment-strip">
        <div className={classes.grid} role="list" aria-label={`Indicadores de ${title}`}>
          <div role="listitem" className={`ui-card ${classes.tile}`}>
            <div className={classes.top}><span>Alunos</span><span className={classes.icon} style={toneStyle("muted")}><UserCircle2 size={15} aria-hidden="true" /></span></div>
            <div className={classes.n} data-testid="ind-students">{totals.students}</div>
          </div>
        </div>
        <div className={`ui-card ${classes.prog}`} role="status"><div className={classes.hint}>{NO_PAYMENT_TEXT}</div></div>
      </div>
    );
  }
  const percent = pct(totals.paid, totals.total);
  return (
    <div className={classes.wrap} data-testid="payment-strip">
      <div className={classes.grid} role="list" aria-label={`Indicadores de ${title}`}>
        {TILES.map(([k, label, Icon, tone, sub]) => (
          <div key={k} role="listitem" className={`ui-card ${classes.tile}`}>
            <div className={classes.top}><span>{label}</span><span className={classes.icon} style={toneStyle(tone)}><Icon size={15} aria-hidden="true" /></span></div>
            <div className={classes.n} data-testid={`ind-${k}`}>{totals[k]}</div>
            <div className={classes.hint} style={{ minHeight: 18 }}>{sub}</div>
          </div>
        ))}
      </div>
      <div className={`ui-card ${classes.prog}`}>
        <div className={classes.progTop}>
          <strong>{title}: {totals.paid} de {totals.total} pagos ({percent}%)</strong>
          {!noMoney && <span className={classes.hint}>{brl(totals.paidCents)} pagos de {brl(totals.totalCents)}</span>}
        </div>
        <ProgressBar value={percent} label={`Pagos em ${title}`} />
        {totals.informed > 0 && <div className={classes.hint}>{totals.informed} pago(s) informado(s), ainda sem baixa, não entram na conta.</div>}
        {allPolos && <div className={classes.hint}>{allPolos}</div>}
      </div>
    </div>
  );
};

export default PaymentStrip;
