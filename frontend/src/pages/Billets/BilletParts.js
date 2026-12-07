import React from "react";
import { makeStyles } from "@material-ui/core";
import { AlertTriangle, Ban, BadgeCheck, CheckCircle2, Clock, HelpCircle, Hourglass, XCircle } from "lucide-react";

import { STATE_INFO } from "./billetStatus";

// Peças pequenas da tela de Boletos: o selo da situação (cor + ícone + texto, nunca só a cor) e a barra de progresso dos pagos.
// As cores vêm das variáveis do tema (claro e escuro): --c-won, --c-warn, --c-lost, --c-muted, --c-violet.
const useStyles = makeStyles(() => ({
  badge: { display: "inline-flex", alignItems: "center", gap: 5, height: 24, padding: "0 9px 0 7px", borderRadius: 999, fontSize: 12, fontWeight: 650, lineHeight: 1, whiteSpace: "nowrap", maxWidth: "100%" },
  bar: { height: 8, borderRadius: 999, background: "var(--track)", overflow: "hidden", display: "flex", minWidth: 0 },
  fill: { height: "100%", background: "var(--c-won)", transition: "width .4s ease" },
}));

const ICON = { pago: CheckCircle2, pago_informado: BadgeCheck, pendente: Clock, vencido: AlertTriangle, sem_confirmacao: HelpCircle, em_analise: Hourglass, cancelado: XCircle, sem_boleto: Ban };

export const toneStyle = (tone) => ({ color: `color-mix(in srgb, var(--c-${tone}) 72%, var(--text-1))`, background: `color-mix(in srgb, var(--c-${tone}) 15%, transparent)` });

export const StatusBadge = ({ state, label }) => {
  const classes = useStyles();
  const info = STATE_INFO[state] || STATE_INFO.sem_confirmacao;
  const Icon = ICON[state] || HelpCircle;
  return <span className={classes.badge} style={toneStyle(info.tone)} title={info.hint} data-state={state}><Icon size={14} aria-hidden="true" />{label || info.label}</span>;
};

// barra de progresso: `value` de 0 a 100; o texto fica para leitores de tela
export const ProgressBar = ({ value, label }) => {
  const classes = useStyles();
  return (
    <div className={classes.bar} role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={value} aria-label={label}>
      <div className={classes.fill} style={{ width: `${value}%` }} />
    </div>
  );
};
