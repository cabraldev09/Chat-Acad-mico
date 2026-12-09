import React, { useEffect, useState } from "react";
import { makeStyles } from "@material-ui/core/styles";
import CircularProgress from "@material-ui/core/CircularProgress";
import { RotateCcw } from "lucide-react";
import { toast } from "react-toastify";

import api from "../../services/api";
import toastError from "../../errors/toastError";

const useStyles = makeStyles((theme) => ({
  box: { display: "flex", flexWrap: "wrap", alignItems: "center", gap: 8, marginTop: 6, paddingTop: 6, borderTop: `1px solid ${theme.palette.divider}`, clear: "both" },
  why: { flex: "1 1 160px", minWidth: 0, fontSize: 12.5, lineHeight: 1.4, color: theme.palette.error.main, overflowWrap: "anywhere" },
  btn: {
    display: "inline-flex", alignItems: "center", gap: 6, minHeight: 32, padding: "0 12px", borderRadius: 8,
    border: `1px solid ${theme.palette.divider}`, background: "transparent", color: "inherit", font: "inherit", fontSize: 13, fontWeight: 600, cursor: "pointer",
    "&:disabled": { opacity: 0.6, cursor: "default" },
  },
}));

// Under a message of the team that did not reach the person: why (in Portuguese, when the Meta said it) and "Tentar de novo", which sends the
// same text or file again as a new message (POST /messages/:id/retry). The server decides who may and refuses outside the 24 hours.
const FailedRetry = ({ message }) => {
  const classes = useStyles();
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  useEffect(() => { setDone(false); }, [message && message.id]);
  if (!message || !message.fromMe || message.isDeleted || !(message.ack < 0)) return null;

  const retry = async () => {
    setBusy(true);
    try {
      const { status, data } = await api.post(`/messages/${message.id}/retry`);
      if (data && data.status === "failed") {
        toast.error(data.error || "A mensagem não foi enviada. Confira a conversa.");
      } else {
        setDone(true);
        toast.success(status === 200 ? "Mensagem enviada de novo." : "Mensagem na fila para envio.");
      }
    } catch (err) {
      const code = err && err.response && err.response.data && err.response.data.error;
      if (code === "ERR_RETRY_ALREADY_DONE") setDone(true);
      toastError(err);
    }
    setBusy(false);
  };

  return (
    <div className={classes.box} role="group" aria-label="Falha no envio">
      <span className={classes.why}>{message.failReason || "A mensagem não foi entregue."}</span>
      {!done && (
        <button type="button" className={classes.btn} onClick={retry} disabled={busy}>
          {busy ? <CircularProgress size={14} /> : <RotateCcw size={15} aria-hidden="true" />}
          Tentar de novo
        </button>
      )}
    </div>
  );
};

export default FailedRetry;
