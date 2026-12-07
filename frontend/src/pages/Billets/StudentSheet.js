import React, { useCallback, useEffect, useState } from "react";
import { Button, Drawer, IconButton, makeStyles, useMediaQuery, useTheme } from "@material-ui/core";
import { X } from "lucide-react";

import api from "../../services/api";
import { ErrorState, Skeleton } from "../../components/ui";
import { StatusBadge } from "./BilletParts";
import { Details, useStudentStyles } from "./StudentsPanel";
import { CHANNEL_SHORT, SEND_INFO, STATE } from "./billetStatus";
import { stateText } from "./boardModel";
import { when } from "./format";

// O painel lateral do aluno (T17, PR 2): o boleto, o envio, o PDF, o opt-in, os ajustes, a baixa e, para o administrador, o histórico das
// mudanças do boleto. Fecha com Esc; no celular ocupa a tela toda. Nada novo no servidor: mostra o que a relação já trouxe e o histórico que
// a rota do boleto já dá ao administrador.
const useStyles = makeStyles((theme) => ({
  paper: { width: 460, maxWidth: "100vw", display: "flex", flexDirection: "column", background: "var(--surface)", paddingTop: "env(safe-area-inset-top)" },
  head: { display: "flex", alignItems: "flex-start", gap: "var(--sp-2)", padding: "var(--sp-3)", borderBottom: "1px solid var(--line)" },
  title: { margin: 0, fontSize: "var(--fs-md)", fontWeight: 600, overflowWrap: "anywhere" },
  muted: { fontSize: "var(--fs-xs)", color: "var(--text-2)" },
  body: { flex: 1, minHeight: 0, overflowY: "auto", overflowX: "hidden" },
  section: { padding: "var(--sp-3)", borderTop: "1px solid var(--line)", display: "grid", gap: "var(--sp-2)", minWidth: 0 },
  h: { margin: 0, fontSize: "var(--fs-sm)", fontWeight: 600 },
  line: { fontSize: "var(--fs-sm)", overflowWrap: "anywhere" },
  actions: { display: "flex", gap: "var(--sp-2)", flexWrap: "wrap" },
  action: { height: "var(--ctl-h)" },
}));

const FIELD = { payStatus: "Pagamento", situation: "Situação", onHold: "Em análise", canceledAt: "Cancelamento", checkStatus: "Conferência" };
const VALUE = { pago: "pago", nao_verificado: "não verificado", pago_informado: "pago informado" };

const History = ({ billetId, classes }) => {
  const [events, setEvents] = useState(null);
  const [failed, setFailed] = useState(false);
  const load = useCallback(() => {
    setFailed(false);
    setEvents(null);
    api.get(`/billets/items/${billetId}/events`).then(({ data }) => setEvents((data && data.events) || [])).catch(() => setFailed(true));
  }, [billetId]);
  useEffect(() => { load(); }, [load]);
  if (failed) return <ErrorState compact title="Não foi possível carregar o histórico." onRetry={load} />;
  if (events === null) return <Skeleton height={48} style={{ borderRadius: 8 }} />;
  if (!events.length) return <div className={classes.muted}>Nenhuma mudança registrada neste boleto.</div>;
  return events.map((e, i) => (
    <div key={`${e.at}-${i}`} className={classes.line}>
      {when(e.at)} · {FIELD[e.field] || e.field}: {VALUE[e.to] || e.to || "-"}{e.actor && e.actor.name ? ` · ${e.actor.name}` : ""}{e.reason ? ` · ${e.reason}` : ""}
    </div>
  ));
};

const StudentSheet = ({ row, onClose, me, busy, actions, noPdf, noMoney, paymentReady }) => {
  const classes = useStyles();
  const details = useStudentStyles();
  const theme = useTheme();
  const narrow = useMediaQuery(theme.breakpoints.down("xs"));
  const open = !!row;
  const b = row && row.billet;
  const canPay = row && me.admin && paymentReady && actions.paymentOn !== false && b && b.situation && ![STATE.pago, STATE.cancelado, STATE.semBoleto, STATE.aguardando].includes(row.state);
  return (
    <Drawer anchor="right" open={open} onClose={onClose} classes={{ paper: classes.paper }} PaperProps={{ style: narrow ? { width: "100%" } : undefined, role: "dialog", "aria-label": row ? `Boleto de ${row.name}` : "Boleto do aluno" }}>
      {row && (
        <>
          <div className={classes.head}>
            <div style={{ flex: 1, minWidth: 0 }}>
              <h2 className={classes.title}>{row.name}</h2>
              <div className={classes.muted}>RGM {row.rgm || "-"}{row.course ? ` · ${row.course}` : ""}</div>
              {paymentReady && <div style={{ marginTop: 6 }}><StatusBadge state={row.state} label={stateText(row.state)} /></div>}
              {paymentReady && row.state === STATE.vencido && <div className={classes.muted}>Sem confirmação de pagamento: não quer dizer que o aluno não pagou.</div>}
            </div>
            <IconButton aria-label="Fechar o painel do aluno" onClick={onClose} autoFocus><X size={18} aria-hidden="true" /></IconButton>
          </div>
          <div className={classes.body}>
            <div className={classes.actions} style={{ padding: "var(--sp-3) var(--sp-3) 0" }}>
              {canPay && <Button variant="contained" color="primary" className={classes.action} disabled={busy} onClick={() => actions.pay(row)}>Dar baixa</Button>}
              {!noPdf && b && b.hasPdf && <Button variant="outlined" className={classes.action} onClick={() => actions.openPdf(b.id)}>Abrir PDF</Button>}
            </div>
            <Details row={row} me={me} busy={busy} actions={actions} classes={details} noMoney={noMoney} />
            <section className={classes.section} aria-label="Envio">
              <h3 className={classes.h}>Envio</h3>
              <div className={classes.line}>{row.send ? SEND_INFO[row.send] || row.send : "Ainda não entrou numa fila de envio."}{row.sentAt ? ` em ${when(row.sentAt)}` : ""}{row.channel ? ` · ${CHANNEL_SHORT[row.channel] || row.channel}` : ""}</div>
            </section>
            {me.admin && b && b.id && (
              <section className={classes.section} aria-label="Histórico do boleto">
                <h3 className={classes.h}>Histórico do boleto</h3>
                <History billetId={b.id} classes={classes} />
              </section>
            )}
          </div>
        </>
      )}
    </Drawer>
  );
};

export default StudentSheet;
