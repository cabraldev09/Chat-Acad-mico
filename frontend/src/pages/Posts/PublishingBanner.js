import React, { useState } from "react";
import { Button, makeStyles } from "@material-ui/core";

import api from "../../services/api";
import toastError from "../../errors/toastError";
import { confirmDialog } from "../../components/ConfirmDialog";

// Whether the posts really go out: the publishing on Instagram starts off (it needs the permission instagram_business_content_publish
// approved by the Meta). Off, the screen says scheduling works but nothing is published; the administrator turns it on here.
const useStyles = makeStyles(() => ({
  box: { display: "flex", gap: 12, alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", borderRadius: 12, padding: "10px 14px", marginBottom: 12, fontSize: 13.5 },
  off: { background: "#fffbeb", border: "1px solid #fcd34d", color: "#78350f" },
  on: { background: "#f0fdf4", border: "1px solid #86efac", color: "#14532d" },
  warn: { background: "#fef2f2", border: "1px solid #fca5a5", color: "#7f1d1d" },
  text: { flex: "1 1 320px", minWidth: 0, overflowWrap: "anywhere" },
}));

const PublishingBanner = ({ overview, onChanged }) => {
  const classes = useStyles();
  const [busy, setBusy] = useState(false);
  const on = !!(overview.publishing && overview.publishing.instagram);
  const missing = (overview.connections || []).filter((c) => c.canPublish === "missing");

  const toggle = async (value) => {
    const ok = await confirmDialog(value
      ? { title: "Ligar a publicação no Instagram?", message: "Os posts agendados passam a sair no horário. Só ligue depois que a Meta aprovar a permissão instagram_business_content_publish e cada conta usar Entrar de novo em Conexões. Agendados que passaram mais de 24 h do horário não saem sozinhos.", confirmText: "Ligar" }
      : { title: "Desligar a publicação no Instagram?", message: "Nada mais é publicado. Os posts agendados continuam na lista e esperam.", confirmText: "Desligar" });
    if (!ok) return;
    setBusy(true);
    try {
      await api.put("/posts/settings", { instagram: value });
      onChanged();
    } catch (err) {
      toastError(err);
    }
    setBusy(false);
  };

  return (
    <>
      {on ? (
        <div className={`${classes.box} ${classes.on}`} role="status">
          <span className={classes.text}>A publicação no Instagram está ligada: os posts agendados saem no horário.</span>
          {overview.isAdmin && <Button size="small" variant="outlined" onClick={() => toggle(false)} disabled={busy} style={{ height: 32 }}>Desligar</Button>}
        </div>
      ) : (
        <div className={`${classes.box} ${classes.off}`} role="status">
          <span className={classes.text}>
            A publicação no Instagram está desligada. Você pode criar rascunhos e agendar, mas nada é publicado até a administração ligar.
            {" "}Para ligar, a Meta precisa aprovar a permissão instagram_business_content_publish e cada conta precisa usar Entrar de novo em Conexões.
          </span>
          {overview.isAdmin && <Button size="small" variant="contained" color="primary" onClick={() => toggle(true)} disabled={busy} style={{ height: 32 }}>Ligar a publicação</Button>}
        </div>
      )}
      {on && overview.publicUrlOk === false && (
        <div className={`${classes.box} ${classes.warn}`} role="alert">
          <span className={classes.text}>O endereço público do sistema não é https: o Instagram não consegue buscar os arquivos. Peça ao suporte para ajustar o PUBLIC_URL do servidor.</span>
        </div>
      )}
      {on && missing.map((c) => (
        <div key={c.id} className={`${classes.box} ${classes.warn}`} role="alert">
          <span className={classes.text}>A conta {c.username || c.name} não deu a permissão de publicar. Use Entrar de novo nela em Conexões.</span>
        </div>
      ))}
    </>
  );
};

export default PublishingBanner;
