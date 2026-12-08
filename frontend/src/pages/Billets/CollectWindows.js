import React, { useCallback, useEffect, useState } from "react";
import { Button, MenuItem, Paper, Switch, FormControlLabel, TextField, Typography, makeStyles } from "@material-ui/core";
import { toast } from "react-toastify";

import api from "../../services/api";
import toastError from "../../errors/toastError";
import { confirmDialog } from "../../components/ConfirmDialog";
import { appTz } from "../../utils/appTime";
import { AreaHint } from "./AreaHint";

// ESP-024 part E: the windows of collection in the SIAA and the alert of the second factor. The administrator creates the window (agreed with the
// owner) and turns the alerts on; the approver and the administrator see who created it and every alert sent. The CRM approves nothing: the
// approver approves in the authenticator of the phone. Nothing here shows a student, an amount or a code.
const useStyles = makeStyles((theme) => ({
  card: { padding: theme.spacing(2), display: "grid", gap: theme.spacing(1.25), minWidth: 0 },
  h: { fontWeight: 700, fontSize: 15 },
  hint: { fontSize: 12.5, color: theme.palette.text.secondary },
  row: { display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" },
  warn: { fontSize: 13, color: "#b45309" },
  item: { border: "1px solid rgba(127,140,160,.3)", borderRadius: 12, padding: theme.spacing(1.25), display: "grid", gap: 6, minWidth: 0 },
  tableWrap: { overflowX: "auto", minWidth: 0 },
  table: { width: "100%", borderCollapse: "collapse", fontSize: 13 },
  cell: { padding: "4px 8px", borderTop: "1px solid rgba(127,140,160,.25)", textAlign: "left" },
}));

const STATUS = { agendada: "Agendada", aguardando_aprovacao: "Aguardando a aprovação", aprovada: "Aprovada", concluida: "Concluída", adiada: "Adiada", expirada: "Expirada", cancelada: "Cancelada" };
const KIND = { janela_proxima: "Janela próxima", sessao_caiu: "Sessão caiu ou 2º fator pedido", reenvio: "Reenvio" };
const RESULT = { entregue: "entregue", falhou: "não saiu", sem_conta: "sem conta no CRM" };
const when = (v) => (v ? new Date(v).toLocaleString("pt-BR", { timeZone: appTz(), dateStyle: "short", timeStyle: "short" }) : "-");
const today = () => new Date().toLocaleDateString("sv-SE", { timeZone: appTz() });

const Detail = ({ id, onClose }) => {
  const classes = useStyles();
  const [w, setW] = useState(null);
  useEffect(() => { api.get(`/billets/windows/${id}`).then(({ data }) => setW(data)).catch(toastError); }, [id]);
  if (!w) return null;
  return (
    <div className={classes.item} data-testid={`janela-${id}`}>
      <div className={classes.row}><b>Janela {w.id}</b><span>{w.polo}</span><Button size="small" onClick={onClose}>Fechar</Button></div>
      <div className={classes.hint} data-testid="janela-criador">Criada por {w.createdBy.name || "-"} (usuário {w.createdBy.id || "-"})</div>
      <div className={classes.hint}>Avisos enviados: {w.alertCount}. {w.emailFailed ? "Aviso por e-mail não saiu para alguém: confira o e-mail do sistema." : ""}</div>
      {w.log.length === 0 ? <div className={classes.hint}>Nenhum aviso enviado ainda.</div> : (
        <div className={classes.tableWrap}>
          <table className={`${classes.table} pk-stack`}>
            <thead><tr><th className={classes.cell}>Quando</th><th className={classes.cell}>Motivo</th><th className={classes.cell}>Por onde</th><th className={classes.cell}>Para</th><th className={classes.cell}>Resultado</th></tr></thead>
            <tbody>{w.log.map((l) => <tr key={l.id}><td className={classes.cell} data-label="Quando">{when(l.sentAt)}</td><td className={classes.cell} data-label="Motivo">{KIND[l.kind] || l.kind}</td><td className={classes.cell} data-label="Por onde">{l.channel === "sino" ? "Sino" : "E-mail"}</td><td className={classes.cell} data-label="Para">{l.recipient}</td><td className={classes.cell} data-label="Resultado">{RESULT[l.result] || l.result}</td></tr>)}</tbody>
          </table>
        </div>
      )}
    </div>
  );
};

const CollectWindows = ({ admin = false, polos = [], focusId = null, clean = false }) => {
  const classes = useStyles();
  const [data, setData] = useState(null);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [open, setOpen] = useState(focusId || null);
  const [form, setForm] = useState({ poloId: "", day: today(), from: "10:00", to: "11:30" });
  const load = useCallback(() => {
    setFailed(false);
    api.get("/billets/windows").then(({ data: d }) => setData(d)).catch((e) => { setFailed(true); toastError(e); });
  }, []);
  useEffect(() => { load(); }, [load]);
  const act = async (fn, ok) => {
    setBusy(true);
    try { await fn(); if (ok) toast.success(ok); load(); } catch (e) { toastError(e); } finally { setBusy(false); }
  };
  if (failed) return <Paper variant="outlined" className={classes.card}><Typography className={classes.warn}>Não foi possível carregar as janelas.</Typography><Button size="small" onClick={load}>Tentar de novo</Button></Paper>;
  if (!data) return <Typography className={classes.hint}>Carregando as janelas de coleta...</Typography>;
  const s = data.settings || {};
  const ready = form.poloId && form.day && form.from && form.to;
  return (
    <Paper variant="outlined" className={classes.card} data-testid="collect-windows">
      <div className={classes.h}>Janelas de coleta no SIAA e aviso do 2º fator</div>
      <AreaHint clean={clean} area="Janelas do SIAA" line="O CRM não aprova o acesso ao SIAA." className={classes.hint}>
        Perto do começo da janela, ou quando o agente avisa que a sessão caiu, os aprovadores recebem um aviso no sino e por e-mail pedindo para aprovar o acesso ao SIAA no autenticador do celular.
        O CRM não aprova nada por ninguém e nunca pede nem mostra o código. No máximo {s.max} avisos por janela, das 7h às 21h.
      </AreaHint>
      {admin && (
        <div className={classes.row}>
          <FormControlLabel control={<Switch color="primary" checked={!!s.enabled} disabled={busy} onChange={(e) => { const on = e.target.checked; act(() => api.put("/billets/windows/settings", { enabled: on }), on ? "Avisos ligados." : "Avisos desligados."); }} />} label={s.enabled ? "Avisos ligados" : "Avisos desligados"} />
        </div>
      )}
      {admin && (
        <div className={classes.row}>
          <TextField select size="small" variant="outlined" label="Polo da janela" value={form.poloId} onChange={(e) => { const x = e.target.value; setForm((f) => ({ ...f, poloId: x })); }} style={{ minWidth: 190 }}>
            {polos.map((p) => <MenuItem key={p.id} value={p.id}>{p.name}</MenuItem>)}
          </TextField>
          <TextField size="small" variant="outlined" type="date" label="Dia" InputLabelProps={{ shrink: true }} value={form.day} onChange={(e) => { const x = e.target.value; setForm((f) => ({ ...f, day: x })); }} />
          <TextField size="small" variant="outlined" type="time" label="Das" InputLabelProps={{ shrink: true }} value={form.from} onChange={(e) => { const x = e.target.value; setForm((f) => ({ ...f, from: x })); }} />
          <TextField size="small" variant="outlined" type="time" label="Até" InputLabelProps={{ shrink: true }} value={form.to} onChange={(e) => { const x = e.target.value; setForm((f) => ({ ...f, to: x })); }} />
          <Button variant="contained" color="primary" disabled={busy || !ready} onClick={() => act(() => api.post("/billets/windows", { poloId: Number(form.poloId), day: form.day, from: form.from, to: form.to }), "Janela criada.")}>Criar janela</Button>
        </div>
      )}
      {data.windows.length === 0 ? <Typography className={classes.hint}>Nenhuma janela de coleta.</Typography> : data.windows.map((w) => (
        <div key={w.id} className={classes.item}>
          <div className={classes.row}>
            <b>{w.polo}</b>
            <span>{when(w.startsAt)} até {when(w.endsAt)}</span>
            <span>{STATUS[w.status] || w.status}{w.statusNote ? `: ${w.statusNote}` : ""}</span>
          </div>
          <div className={classes.hint}>Criada por {w.createdBy.name || "-"} · {w.alertCount} aviso(s){w.emailFailed ? " · aviso por e-mail não saiu" : ""}</div>
          <div className={classes.row}>
            <Button size="small" onClick={() => setOpen(open === w.id ? null : w.id)}>{open === w.id ? "Esconder os avisos" : "Ver os avisos"}</Button>
            {admin && ["agendada", "aguardando_aprovacao"].includes(w.status) && (
              <Button size="small" disabled={busy} onClick={async () => { if (await confirmDialog({ title: "Marcar a sessão como iniciada?", message: "Use só depois de aprovar o acesso ao SIAA no autenticador. Os avisos param.", confirmText: "Sessão iniciada" })) act(() => api.post(`/billets/windows/${w.id}/started`), "Sessão marcada como iniciada."); }}>Sessão iniciada</Button>
            )}
            {admin && ["agendada", "aguardando_aprovacao", "aprovada"].includes(w.status) && (
              <Button size="small" disabled={busy} onClick={async () => { if (await confirmDialog({ title: "Cancelar a janela?", message: "Nenhum aviso sai mais para ela.", confirmText: "Cancelar a janela", cancelText: "Voltar" })) act(() => api.post(`/billets/windows/${w.id}/cancel`), "Janela cancelada."); }}>Cancelar</Button>
            )}
          </div>
          {open === w.id && <Detail id={w.id} onClose={() => setOpen(null)} />}
        </div>
      ))}
    </Paper>
  );
};

export default CollectWindows;
