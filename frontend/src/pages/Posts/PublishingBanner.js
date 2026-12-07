import React, { useState } from "react";
import { Button, makeStyles } from "@material-ui/core";

import api from "../../services/api";
import toastError from "../../errors/toastError";
import { confirmDialog } from "../../components/ConfirmDialog";

// Whether the posts really go out, network by network: each one starts off (it needs a permission approved by the network). Off, the
// screen says scheduling works but nothing is published; the administrator turns each one on here.
const useStyles = makeStyles(() => ({
  box: { display: "flex", gap: 12, alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", borderRadius: 12, padding: "10px 14px", marginBottom: 12, fontSize: 13.5 },
  off: { background: "var(--note-warn-bg)", border: "1px solid var(--note-warn-line)", color: "var(--note-warn-text)" },
  on: { background: "var(--note-ok-bg)", border: "1px solid var(--note-ok-line)", color: "var(--note-ok-text)" },
  warn: { background: "var(--note-bad-bg)", border: "1px solid var(--note-bad-line)", color: "var(--note-bad-text)" },
  text: { flex: "1 1 320px", minWidth: 0, overflowWrap: "anywhere" },
}));

export const PUBLISHING = {
  instagram: {
    name: "no Instagram",
    need: "a Meta precisa aprovar a permissão instagram_business_content_publish e cada conta precisa usar Entrar de novo em Conexões.",
    missing: (c) => `A conta ${c.username || c.name} não deu a permissão de publicar. Use Entrar de novo nela em Conexões.`,
  },
  facebook: {
    name: "na Página do Facebook",
    need: "a Meta precisa aprovar a permissão pages_manage_posts e cada Página precisa usar Entrar de novo em Conexões > Conectar Página do Facebook.",
    missing: (c) => `A Página ${c.username || c.name} não deu a permissão de publicar (pages_manage_posts). Use Entrar de novo nela em Conexões.`,
  },
  tiktok: {
    name: "no TikTok",
    need: "o app do TikTok precisa estar cadastrado (Contas do TikTok) com o Direct Post aprovado. Até a auditoria do TikTok, os vídeos saem só como privados.",
    missing: (c) => `A conta ${c.name} do TikTok não deu a permissão de publicar (video.publish). Conecte de novo em Contas do TikTok.`,
  },
};

const PublishingBanner = ({ overview, onChanged, networks = Object.keys(PUBLISHING) }) => {
  const classes = useStyles();
  const [busy, setBusy] = useState(false);
  const publishing = overview.publishing || {};
  const anyOn = networks.some((n) => publishing[n]);

  const toggle = async (network, value) => {
    const info = PUBLISHING[network];
    const ok = await confirmDialog(value
      ? { title: `Ligar a publicação ${info.name}?`, message: `Os posts agendados passam a sair no horário. Só ligue depois que ${info.need} Agendados que passaram mais de 24 h do horário não saem sozinhos.`, confirmText: "Ligar" }
      : { title: `Desligar a publicação ${info.name}?`, message: "Nada mais é publicado nesta rede. Os posts agendados continuam na lista e esperam.", confirmText: "Desligar" });
    if (!ok) return;
    setBusy(true);
    try {
      await api.put("/posts/settings", { [network]: value });
      onChanged();
    } catch (err) {
      toastError(err);
    }
    setBusy(false);
  };

  return (
    <>
      {networks.map((network) => {
        const info = PUBLISHING[network];
        const on = !!publishing[network];
        return on ? (
          <div key={network} className={`${classes.box} ${classes.on}`} role="status">
            <span className={classes.text}>A publicação {info.name} está ligada: os posts agendados saem no horário.</span>
            {overview.isAdmin && <Button size="small" variant="outlined" onClick={() => toggle(network, false)} disabled={busy} style={{ height: 32 }} aria-label={`Desligar a publicação ${info.name}`}>Desligar</Button>}
          </div>
        ) : (
          <div key={network} className={`${classes.box} ${classes.off}`} role="status">
            <span className={classes.text}>
              A publicação {info.name} está desligada. Você pode criar rascunhos e agendar, mas nada é publicado até a administração ligar.
              {" "}Para ligar, {info.need}
            </span>
            {overview.isAdmin && <Button size="small" variant="contained" color="primary" onClick={() => toggle(network, true)} disabled={busy} style={{ height: 32 }} aria-label={`Ligar a publicação ${info.name}`}>Ligar a publicação</Button>}
          </div>
        );
      })}
      {anyOn && overview.publicUrlOk === false && (
        <div className={`${classes.box} ${classes.warn}`} role="alert">
          <span className={classes.text}>O endereço público do sistema não é https: as redes não conseguem buscar os arquivos. Peça ao suporte para ajustar o PUBLIC_URL do servidor.</span>
        </div>
      )}
      {[...(overview.connections || []), ...(overview.accounts || []).map((a) => ({ ...a, id: `acc-${a.id}` }))].filter((c) => c.canPublish === "missing" && publishing[c.network || "instagram"] && PUBLISHING[c.network || "instagram"]).map((c) => (
        <div key={c.id} className={`${classes.box} ${classes.warn}`} role="alert">
          <span className={classes.text}>{PUBLISHING[c.network || "instagram"].missing(c)}</span>
        </div>
      ))}
    </>
  );
};

export default PublishingBanner;
