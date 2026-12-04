import React, { useContext, useState } from "react";
import { Button, makeStyles } from "@material-ui/core";
import InsertDriveFile from "@material-ui/icons/InsertDriveFile";

import api from "../../services/api";
import toastError from "../../errors/toastError";
import { AuthContext } from "../../context/Auth/AuthContext";

// ESP-021 2C (C-04, R-01): a slip sent by the system in the conversation. The PDF is never a link of the message: whoever reads the conversation
// opens it by the authenticated route of the slip (D2), except the tutor, who sees only the text (amount and due date). After V+7 it is gone.
const useStyles = makeStyles((theme) => ({
  card: { display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", padding: "8px 10px", borderRadius: 10, background: "rgba(127,140,160,.12)", marginBottom: 4, minWidth: 0 },
  label: { fontSize: 13.5, fontWeight: 600 },
  hint: { fontSize: 12, color: theme.palette.text.secondary },
}));

const BilletCard = ({ message }) => {
  const classes = useStyles();
  const { user } = useContext(AuthContext);
  const [gone, setGone] = useState(false);
  const isTutor = user && user.role === "tutor";
  const open = async () => {
    // the window opens before the wait (a blocked popup otherwise); the PDF comes with the login, never by a public link
    const w = window.open("", "_blank");
    try {
      const { data } = await api.get(`/messages/${encodeURIComponent(message.id)}/billet-pdf`, { responseType: "blob" });
      const url = URL.createObjectURL(new Blob([data], { type: "application/pdf" }));
      if (w) w.location.href = url; else window.location.href = url;
      setTimeout(() => URL.revokeObjectURL(url), 60000);
    } catch (e) {
      if (w) w.close();
      if (e.response && e.response.status === 404) setGone(true); else toastError(e);
    }
  };
  return (
    <div className={classes.card} data-testid="billet-card">
      <InsertDriveFile style={{ fontSize: 18 }} aria-hidden="true" />
      <span className={classes.label}>Boleto enviado pelo sistema</span>
      {gone ? <span className={classes.hint}>PDF removido</span> : !isTutor && <Button size="small" onClick={open}>Abrir PDF</Button>}
    </div>
  );
};

export default BilletCard;
