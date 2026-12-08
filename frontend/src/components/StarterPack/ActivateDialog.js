import React, { useEffect, useState } from "react";
import { toast } from "react-toastify";
import { Button, Checkbox, CircularProgress, Dialog, DialogActions, DialogContent, DialogTitle, FormControlLabel, Radio, makeStyles } from "@material-ui/core";

import api from "../../services/api";
import toastError from "../../errors/toastError";

const useStyles = makeStyles((theme) => ({
  hint: { fontSize: 13, color: theme.palette.text.secondary, margin: theme.spacing(0, 0, 1.5) },
  list: { display: "flex", flexDirection: "column", gap: 2, maxHeight: 320, overflowY: "auto" },
  option: { margin: 0, borderRadius: 10, padding: theme.spacing(0.25, 1), "&:hover": { background: theme.palette.action.hover } },
  label: { minWidth: 0, overflowWrap: "anywhere" },
  muted: { fontSize: 12, color: theme.palette.text.secondary },
  issues: { margin: theme.spacing(1.5, 0, 0), paddingLeft: theme.spacing(2.5), color: theme.palette.error.main, fontSize: 13 },
  state: { padding: theme.spacing(2, 0), color: theme.palette.text.secondary, fontSize: 14 },
}));

// "Ativar" in one step (the ready pack): asks only the number. An agent may answer on more than one; an automation runs on one.
// The server writes the number, publishes the script and turns everything on, or says what to fix (nothing is written then).
const ActivateDialog = ({ item, onClose, onDone }) => {
  const classes = useStyles();
  const open = !!item;
  const agent = !!item && item.kind === "agent";
  const [connections, setConnections] = useState(null);
  const [failed, setFailed] = useState(false);
  const [chosen, setChosen] = useState([]);
  const [busy, setBusy] = useState(false);
  const [issues, setIssues] = useState([]);

  const load = () => {
    setConnections(null); setFailed(false);
    api.get("/whatsapp").then(({ data }) => setConnections(Array.isArray(data) ? data : (data && data.whatsapps) || [])).catch(() => { setFailed(true); setConnections([]); });
  };
  useEffect(() => {
    if (!open) return;
    setChosen([]); setIssues([]); setBusy(false);
    load();
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps

  const pick = (id) => setChosen((list) => (agent ? (list.includes(id) ? list.filter((x) => x !== id) : [...list, id]) : [id]));
  const submit = async () => {
    setBusy(true); setIssues([]);
    try {
      if (agent) await api.post(`/ai-agents/${item.id}/activate`, { whatsappIds: chosen });
      else await api.post(`/flows/${item.id}/activate`, { whatsappId: chosen[0] });
      toast.success(`${item.name} está ativo.`);
      onDone();
    } catch (err) {
      const found = err && err.response && err.response.data && Array.isArray(err.response.data.issues) ? err.response.data.issues.filter((i) => i.level === "error") : [];
      setIssues(found);
      toastError(err);
    }
    setBusy(false);
  };

  return (
    <Dialog open={open} onClose={busy ? undefined : onClose} maxWidth="xs" fullWidth aria-labelledby="ativar-titulo">
      <DialogTitle id="ativar-titulo">Ativar {item ? item.name : ""}</DialogTitle>
      <DialogContent>
        <p className={classes.hint}>{agent ? "Escolha os números em que o agente vai atender." : "Escolha o número em que a automação vai rodar."} O roteiro é publicado e tudo é ligado em seguida.</p>
        {!connections && <div className={classes.state} role="status"><CircularProgress size={20} /></div>}
        {connections && failed && (
          <div className={classes.state}>Não foi possível carregar os números. <Button size="small" onClick={load}>Tentar de novo</Button></div>
        )}
        {connections && !failed && connections.length === 0 && <div className={classes.state}>Nenhum número conectado ainda. Conecte um em Conexões e volte aqui.</div>}
        {connections && !failed && connections.length > 0 && (
          <div className={classes.list} role={agent ? "group" : "radiogroup"} aria-label="Números">
            {connections.map((w) => (
              <FormControlLabel key={w.id} className={classes.option}
                control={agent
                  ? <Checkbox color="primary" checked={chosen.includes(w.id)} onChange={() => pick(w.id)} />
                  : <Radio color="primary" checked={chosen[0] === w.id} onChange={() => pick(w.id)} />}
                label={<span className={classes.label}>{w.name}<br /><span className={classes.muted}>{w.status === "CONNECTED" ? "conectado" : "não conectado agora"}</span></span>} />
            ))}
          </div>
        )}
        {issues.length > 0 && (
          <ul className={classes.issues}>{issues.map((i, n) => <li key={n}>{i.text}</li>)}</ul>
        )}
      </DialogContent>
      <DialogActions>
        <Button variant="outlined" onClick={onClose} disabled={busy}>Cancelar</Button>
        <Button variant="contained" color="primary" disableElevation onClick={submit} disabled={busy || !chosen.length}>{busy ? "Ativando..." : "Ativar"}</Button>
      </DialogActions>
    </Dialog>
  );
};

export default ActivateDialog;
