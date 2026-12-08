import React, { useCallback, useEffect, useState } from "react";
import BrandLoader from "../../components/BrandLoader";
import { Button, Chip, MenuItem, Paper, TextField, makeStyles } from "@material-ui/core";
import { toast } from "react-toastify";

import api from "../../services/api";
import toastError from "../../errors/toastError";
import { promptDialog, confirmDialog } from "../../components/ConfirmDialog";
import { EmptyState, ErrorState } from "../../components/ui";
import { appTz } from "../../utils/appTime";
import { AreaHint } from "./AreaHint";

// ESP-021 2C: os boletos pelo número QR do tutor de cada aluno. O canal do ciclo de cada polo, o painel do lote por tutor (com a estimativa
// de término antes da aprovação), os números dos tutores (pausa e retomada só pelo administrador) e a tela do tutor (só os próprios alunos,
// sem valor, vencimento, PDF ou telefone).
const useStyles = makeStyles((theme) => ({
  card: { borderRadius: 16, padding: theme.spacing(2), display: "grid", gap: theme.spacing(1.25), minWidth: 0 },
  h: { fontWeight: 700, fontSize: 15 },
  hint: { fontSize: 12.5, color: theme.palette.text.secondary },
  warn: { fontSize: 12.5, color: theme.palette.warning ? theme.palette.warning.dark : "#8a5a00" },
  row: { display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" },
  tableWrap: { overflowX: "auto", minWidth: 0 },
  table: { width: "100%", borderCollapse: "collapse", fontSize: 13.5 },
  cell: { padding: "6px 8px", borderTop: "1px solid rgba(127,140,160,.25)", textAlign: "left", verticalAlign: "top" },
  num: { padding: "6px 8px", borderTop: "1px solid rgba(127,140,160,.25)", textAlign: "right", fontVariantNumeric: "tabular-nums", verticalAlign: "top", whiteSpace: "nowrap" },
}));

export const CHANNEL_LABEL = { qr_tutor: "Número do tutor (QR)", oficial: "Número oficial do polo" };
const STATE_LABEL = { ativo: "Ativo", pausado: "Pausado", desconectado: "Desconectado" };
const SEND_STATE = { pendente: "Pendente", enviado: "Enviado", falhou: "Falhou", sem_canal: "Sem canal", cancelado: "Cancelado" };
const brDate = (iso) => (/^\d{4}-\d{2}-\d{2}/.test(String(iso || "")) ? String(iso).slice(0, 10).split("-").reverse().join("/") : "-");
const when = (v) => (v ? new Date(v).toLocaleString("pt-BR", { timeZone: appTz(), dateStyle: "short", timeStyle: "short" }) : "-");

// the channel of the cycle of one polo: the tutor's QR number (default) or the official number, only when the polo has it connected
export const ChannelSelect = ({ month, polo, disabled, onSaved }) => {
  const [busy, setBusy] = useState(false);
  const change = async (channel) => {
    if (channel === polo.channel) return;
    if (!(await confirmDialog({ title: `Enviar os boletos de ${polo.name} por ${CHANNEL_LABEL[channel].toLowerCase()}?`, message: "Os lotes abertos deste mês voltam para rascunho e precisam de nova aprovação.", confirmText: "Mudar o canal" }))) return;
    setBusy(true);
    try { await api.put(`/billets/cycles/${month}/${polo.id}/channel`, { channel }); toast.success("Canal salvo."); if (onSaved) onSaved(); } catch (e) { toastError(e); } finally { setBusy(false); }
  };
  return (
    <TextField select variant="outlined" size="small" label="Canal do WhatsApp" value={polo.channel || "qr_tutor"} disabled={disabled || busy} style={{ minWidth: 220 }}
      onChange={(e) => { const v = e.target.value; change(v); }} inputProps={{ "aria-label": `Canal do WhatsApp do polo ${polo.name}` }}>
      <MenuItem value="qr_tutor">{CHANNEL_LABEL.qr_tutor}</MenuItem>
      <MenuItem value="oficial" disabled={!polo.officialAvailable}>{CHANNEL_LABEL.oficial}{polo.officialAvailable ? "" : " (o polo não tem)"}</MenuItem>
    </TextField>
  );
};

// the panel of a batch by tutor: pending, sent, failed and without channel, the state of each number, and (before the start) the estimate
export const BatchPanel = ({ id, dueHint }) => {
  const classes = useStyles();
  const [p, setP] = useState(null);
  const [failed, setFailed] = useState(false);
  const load = useCallback(() => {
    setFailed(false);
    api.get(`/billets/batches/${id}/panel`).then(({ data }) => setP(data)).catch(() => setFailed(true));
  }, [id]);
  useEffect(() => { load(); }, [load]);
  if (failed) return <ErrorState title="Não foi possível carregar o painel por tutor." onRetry={load} compact />;
  if (!p) return <div className={classes.hint}>Carregando o painel por tutor...</div>;
  if (!p.tutors.length && !p.semCanal.length) return null;
  const late = p.tutors.filter((t) => t.estimate && t.estimate.late);
  return (
    <div style={{ display: "grid", gap: 8 }}>
      <div className={classes.row}>
        <div className={classes.h}>Por tutor</div>
        <Button size="small" onClick={load}>Atualizar</Button>
      </div>
      {late.length > 0 && <div className={classes.warn}>{late.length} tutor(es) terminam depois da véspera do vencimento{dueHint ? ` (${dueHint})` : ""}. A fila não acelera para caber: o aprovador decide.</div>}
      <div className={classes.tableWrap}>
        <table className={`${classes.table} pk-stack`}>
          <thead><tr>
            <th className={classes.cell}>Tutor</th><th className={classes.cell}>Número</th>
            <th className={classes.num}>Pendente</th><th className={classes.num}>Enviado</th><th className={classes.num}>Falhou</th><th className={classes.num}>Sem canal</th>
            {!p.started && <th className={classes.cell}>Estimativa</th>}
          </tr></thead>
          <tbody>
            {p.tutors.map((t) => (
              <tr key={`${t.tutorId || 0}`}>
                <td className={classes.cell} data-main="1">{t.tutor || <span className={classes.hint}>sem tutor</span>}</td>
                <td className={classes.cell} data-label="Número">{t.number ? <>{STATE_LABEL[t.number.state] || t.number.state}{t.number.reasonText && <div className={classes.hint}>{t.number.reasonText}</div>}</> : "-"}</td>
                <td className={classes.num} data-label="Pendente">{t.counts.pendente}</td>
                <td className={classes.num} data-label="Enviado">{t.counts.enviado}</td>
                <td className={classes.num} data-label="Falhou">{t.counts.falhou}</td>
                <td className={classes.num} data-label="Sem canal">{t.counts.sem_canal}</td>
                {!p.started && <td className={classes.cell} data-label="Estimativa" data-wide="1">{t.estimate ? <>{t.estimate.days} dia(s) útil(eis), até {brDate(t.estimate.finish)}{t.estimate.late && <div className={classes.warn}>passa da véspera do vencimento</div>}</> : "-"}</td>}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {p.semCanal.length > 0 && (
        <div style={{ display: "grid", gap: 2 }}>
          <div className={classes.h}>Sem canal ({p.semCanal.length})</div>
          <div className={classes.hint}>Não é falha de envio: a coordenação do polo resolve (tutor responsável, número do tutor conectado, conversa anterior). Nada sai por outro número.</div>
          {p.semCanal.slice(0, 300).map((x) => <div key={x.studentId} className={classes.hint}>{x.name || "-"}: {x.reasonText || x.reason}</div>)}
        </div>
      )}
    </div>
  );
};

// the numbers of the tutors for the slips: a paused one is resumed only by the administrator, with a reason (never by itself)
export const Senders = ({ clean = false }) => {
  const classes = useStyles();
  const [list, setList] = useState(null);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const load = useCallback(() => {
    setFailed(false);
    api.get("/billets/senders").then(({ data }) => setList(data.senders)).catch(() => setFailed(true));
  }, []);
  useEffect(() => { load(); }, [load]);
  if (failed) return <ErrorState title="Não foi possível carregar os números dos tutores." onRetry={load} compact />;
  if (!list || !list.length) return null;
  const resume = async (s) => {
    const note = await promptDialog({ title: `Retomar os boletos no número de ${s.tutor || s.name}?`, message: s.numberChanged ? "O número lido do aparelho mudou. Retomar confirma o número novo: só conta conversa recebida depois do novo pareamento." : `Pausado por: ${s.reasonText || "-"}.`, label: "Motivo (mínimo 5 letras)", required: true, confirmText: "Retomar" });
    if (note === null) return;
    setBusy(true);
    try { const { data } = await api.post(`/billets/senders/${s.whatsappId}/resume`, { note }); setList(data.senders); toast.success("Envio retomado."); } catch (e) { toastError(e); } finally { setBusy(false); }
  };
  return (
    <Paper variant="outlined" className={classes.card} data-testid="billet-senders">
      <div className={classes.h}>Números dos tutores</div>
      <AreaHint clean={clean} area="Números dos tutores" className={classes.hint}>A pausa vale só para os boletos; o atendimento do número continua. A retomada é sempre manual, com motivo, mesmo depois de reconectar.</AreaHint>
      {list.map((s) => (
        <div key={s.whatsappId} className={classes.row}>
          <Chip size="small" label={STATE_LABEL[s.state] || s.state} color={s.state === "pausado" ? "secondary" : "default"} />
          <span>{s.tutor || s.name || `número ${s.whatsappId}`}</span>
          <span className={classes.hint}>{s.waiting} na fila{s.lastSentAt ? ` · último envio ${when(s.lastSentAt)}` : ""}{s.reasonText ? ` · ${s.reasonText}` : ""}{s.numberChanged ? " · número do aparelho mudou" : ""}</span>
          {s.state === "pausado" && <Button size="small" color="primary" disabled={busy} onClick={() => resume(s)}>Retomar</Button>}
        </div>
      ))}
    </Paper>
  );
};

// the tutor's screen: only their own students and the state of the send (C-07)
export const MyBillets = () => {
  const classes = useStyles();
  const [d, setD] = useState(null);
  const [failed, setFailed] = useState(false);
  const load = useCallback(() => {
    setFailed(false);
    api.get("/billets/mine").then(({ data }) => setD(data)).catch((e) => {
      const st = e && e.response && e.response.status;
      setFailed(st === 403 || st === 404 ? "denied" : true);
    });
  }, []);
  useEffect(() => { load(); }, [load]);
  if (failed === "denied") return <EmptyState title="Os boletos são da administração." text="A coordenação vê os do próprio polo; quem aprova os lotes também entra aqui. O tutor vê o envio dos próprios alunos." />;
  if (failed) return <ErrorState title="Não foi possível carregar os seus alunos." onRetry={load} />;
  if (!d) return <BrandLoader size={28} />;
  return (
    <div style={{ display: "grid", gap: 12 }}>
      <Paper variant="outlined" className={classes.card}>
        <div className={classes.h}>Seu número</div>
        {d.number ? <div>{STATE_LABEL[d.number.state] || d.number.state}{d.number.reasonText && <span className={classes.hint}> · {d.number.reasonText}</span>}</div> : <div className={classes.hint}>Você não tem um número QR próprio conectado: seus alunos ficam "sem canal" no WhatsApp.</div>}
        <div className={classes.hint}>O sistema envia os boletos pelo seu número, com intervalo entre um e outro. O PDF fica só no sistema. Desligue o salvamento automático de mídia no WhatsApp do celular.</div>
      </Paper>
      {!d.students.length ? <EmptyState title="Nenhum boleto dos seus alunos." text="Quando um lote for aprovado, os seus alunos aparecem aqui com o estado do envio." /> : (
        <Paper variant="outlined" className={classes.card}>
          <div className={classes.h}>Seus alunos ({d.students.length})</div>
          <div className={classes.tableWrap}>
            <table className={`${classes.table} pk-stack`}>
              <thead><tr><th className={classes.cell}>Aluno</th><th className={classes.cell}>Mês</th><th className={classes.cell}>Envio</th></tr></thead>
              <tbody>{d.students.map((s) => (
                <tr key={`${s.batchId}-${s.studentId}`}>
                  <td className={classes.cell} data-main="1">{s.name || "-"}</td>
                  <td className={classes.cell} data-label="Mês">{s.monthName || s.month}{s.polo ? <div className={classes.hint}>{s.polo}</div> : null}</td>
                  <td className={classes.cell} data-label="Envio">{SEND_STATE[s.state] || s.state}{s.reason && <div className={classes.hint}>{s.reason}</div>}</td>
                </tr>
              ))}</tbody>
            </table>
          </div>
        </Paper>
      )}
    </div>
  );
};
