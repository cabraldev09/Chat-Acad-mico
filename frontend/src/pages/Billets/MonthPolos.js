import React, { useCallback, useEffect, useState } from "react";
import { Button, Checkbox, Paper, Typography, makeStyles } from "@material-ui/core";
import { toast } from "react-toastify";

import api from "../../services/api";
import toastError from "../../errors/toastError";
import { promptDialog } from "../../components/ConfirmDialog";
import { ChannelSelect } from "./Qr";
import { AreaHint } from "./AreaHint";

// ESP-021 2B (owner, 03/12: "deve ler quantos polos tem e selecionar quais irao enviar"): the polos of the client, with the code of the SIAA
// of each one, and which of them enter the sending of the month. Nothing is selected at first; a polo without the code stays out (with the
// notice); a polo not selected imports nothing and makes no batch. Only the administrator sees this card. The server keeps the choice.
const useStyles = makeStyles((theme) => ({
  card: { padding: theme.spacing(2), marginBottom: theme.spacing(2) },
  h: { fontWeight: 600, marginBottom: theme.spacing(1) },
  hint: { color: theme.palette.text.secondary, fontSize: 13 },
  line: { display: "flex", alignItems: "center", gap: theme.spacing(1), flexWrap: "wrap" },
  warn: { color: theme.palette.warning ? theme.palette.warning.dark : "#8a5a00", fontSize: 13 },
}));

const MonthPolos = ({ month, onSaved, clean = false }) => {
  const classes = useStyles();
  const [data, setData] = useState(null);
  const [chosen, setChosen] = useState([]);
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => {
    if (!/^\d{4}-\d{2}$/.test(month)) return;
    api.get(`/billets/months/${month}/polos`).then(({ data: d }) => {
      setData(d);
      setChosen(d.polos.filter((p) => p.selected).map((p) => p.id));
    }).catch(toastError);
  }, [month]);
  useEffect(() => { setData(null); load(); }, [load]);

  if (!data) return null;
  const changed = data.polos.some((p) => p.selected !== chosen.includes(p.id));
  const toggle = (id) => setChosen((cur) => (cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id]));
  const save = async () => {
    // the polos that leave the sending with a draft batch: the draft stays, stopped (the server refuses to submit it while the polo is out)
    const leaving = data.polos.filter((p) => p.selected && !chosen.includes(p.id));
    setBusy(true);
    try {
      const { data: d } = await api.put(`/billets/months/${month}/selection`, { poloIds: chosen });
      setData(d);
      setChosen(d.polos.filter((p) => p.selected).map((p) => p.id));
      toast.success("Seleção salva.");
      const stopped = d.polos.filter((p) => !p.selected && p.draftBatches > 0 && leaving.some((x) => x.id === p.id));
      if (stopped.length) toast.warn(`${stopped.map((p) => p.name).join(", ")}: o polo saiu do envio; o rascunho do lote fica parado até o polo ser marcado de novo.`);
      if (onSaved) onSaved();
    } catch (e) { toastError(e); } finally { setBusy(false); }
  };

  // the semester comes from the month (a default): adjusted while no relation of the cycle was imported
  const adjustTerm = async (p) => {
    const term = await promptDialog({ title: `Semestre do ciclo de ${p.name}`, message: "O semestre da relação do SIAA (ex.: 2026/2). Vale até a relação deste mês ser importada.", defaultValue: p.term, confirmText: "Salvar" });
    if (!term) return;
    setBusy(true);
    try {
      const { data: d } = await api.put(`/billets/cycles/${month}/${p.id}/term`, { term: String(term).trim() });
      setData(d);
      if (onSaved) onSaved();
    } catch (e) { toastError(e); } finally { setBusy(false); }
  };

  return (
    <Paper variant="outlined" className={classes.card} data-testid="month-polos">
      <div className={classes.h}>Polos que entram no envio de {month} (semestre {data.term})</div>
      <AreaHint clean={clean} area="Polos do envio" line="Polo não marcado não recebe nada." className={classes.hint}>Polo não marcado não importa planilha nem PDFs e não gera nenhuma mensagem nem link. O WhatsApp sai pelo número QR do tutor de cada aluno (padrão) ou pelo número oficial do polo, quando ele tem.</AreaHint>
      {data.polos.map((p) => (
        <div key={p.id} className={classes.line}>
          <Checkbox size="small" checked={chosen.includes(p.id)} disabled={busy || !p.siaaCode} onChange={() => toggle(p.id)} inputProps={{ "aria-label": `Enviar o polo ${p.name}` }} />
          <span>{p.name}</span>
          {p.siaaCode ? <span className={classes.hint}>SIAA {p.siaaCode}</span> : <span className={classes.warn}>sem código do SIAA: fica fora do ciclo (preencha em Configurações › Boletos)</span>}
          {p.imported ? <span className={classes.hint}>planilha {p.imported.term} carregada</span> : <span className={classes.hint}>sem planilha</span>}
          {!p.selected && p.draftBatches > 0 && <span className={classes.warn}>rascunho de lote parado: o polo está fora do envio</span>}
          {p.selected && <span className={classes.hint}>semestre {p.term}</span>}
          {p.selected && !p.termLocked && <Button size="small" disabled={busy} onClick={() => adjustTerm(p)}>Ajustar semestre</Button>}
          {p.selected && <ChannelSelect month={month} polo={p} disabled={busy} onSaved={() => { load(); if (onSaved) onSaved(); }} />}
        </div>
      ))}
      <Typography component="div" className={classes.line}>
        <Button size="small" color="primary" variant="contained" disabled={busy || !changed} onClick={save}>Salvar seleção</Button>
      </Typography>
    </Paper>
  );
};

export default MonthPolos;
