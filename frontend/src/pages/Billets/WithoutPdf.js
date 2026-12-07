import React, { useCallback, useEffect, useState } from "react";
import { Button, Paper, Typography, makeStyles } from "@material-ui/core";

import api from "../../services/api";
import toastError from "../../errors/toastError";

// ESP-024 PR 10: the active students of the polo without a valid PDF (the list the collection works from). The spreadsheet carries the RGM only, is
// the administrator's alone and is recorded (S-10).
const useStyles = makeStyles((theme) => ({
  card: { padding: theme.spacing(2), display: "grid", gap: theme.spacing(1), minWidth: 0 },
  h: { fontWeight: 700, fontSize: 15 },
  hint: { fontSize: 12.5, color: theme.palette.text.secondary },
  row: { display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" },
}));

const STATE = { sem_pdf: "sem PDF", conferir: "PDF para conferir", sem_boleto: "marcado sem boleto", pdf_apagado: "PDF apagado" };

const WithoutPdf = ({ month, poloId, admin = false, refreshKey = 0 }) => {
  const classes = useStyles();
  const [data, setData] = useState(null);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const base = `/billets/cycles/${month}/${poloId}/without-pdf`;
  const load = useCallback(() => {
    setFailed(false);
    api.get(base).then(({ data: d }) => setData(d)).catch((e) => { setFailed(true); toastError(e); });
  }, [base]);
  useEffect(() => { setData(null); load(); }, [load, refreshKey]);

  const exportCsv = async () => {
    setBusy(true);
    try {
      const { data: blob } = await api.get(`${base}.csv`, { responseType: "blob" });
      const url = URL.createObjectURL(new Blob([blob], { type: "text/csv;charset=utf-8" }));
      const a = document.createElement("a");
      a.href = url; a.download = `rgms-sem-pdf-${month}.csv`; a.click();
      setTimeout(() => URL.revokeObjectURL(url), 10000);
    } catch (e) { toastError(e); } finally { setBusy(false); }
  };

  if (failed) return <Paper variant="outlined" className={classes.card}><Typography className={classes.hint}>Não foi possível carregar a lista de RGMs sem PDF.</Typography><Button size="small" onClick={load}>Tentar de novo</Button></Paper>;
  if (!data) return <Typography className={classes.hint}>Carregando os RGMs sem PDF...</Typography>;
  return (
    <Paper variant="outlined" className={classes.card} data-testid="sem-pdf">
      <div className={classes.row}>
        <div className={classes.h}>RGMs ativos sem PDF ({data.count})</div>
        {admin && data.count > 0 && <Button size="small" disabled={busy} onClick={exportCsv}>Exportar os RGMs</Button>}
      </div>
      <div className={classes.hint}>Alunos ativos do polo que ainda não têm um boleto conferido com o PDF no mês. A planilha leva só o RGM e fica registrada.{data.withoutRgm ? ` ${data.withoutRgm} aluno(s) sem RGM não entram na planilha.` : ""}</div>
      {data.count === 0 ? <Typography className={classes.hint}>Todos os alunos ativos têm o PDF.</Typography> : data.students.slice(0, 200).map((s) => (
        <div key={s.id} className={classes.hint}>{s.rgm || "sem RGM"} · {s.name} · {STATE[s.state] || s.state}</div>
      ))}
      {data.count > 200 && <div className={classes.hint}>Mostrando 200 de {data.count}. A planilha traz todos.</div>}
    </Paper>
  );
};

export default WithoutPdf;
