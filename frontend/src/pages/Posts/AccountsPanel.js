import React from "react";
import { Link as RouterLink } from "react-router-dom";
import { Button, Dialog, DialogActions, DialogContent, DialogTitle, FormControlLabel, Switch, makeStyles, useMediaQuery, useTheme } from "@material-ui/core";

import NetworkIcon from "./NetworkIcon";
import TiktokAccounts from "./TiktokAccounts";
import { usePublishingToggle } from "./PublishingNotice";
import { PUBLISHING } from "./publication";

// Contas (Publicações): por onde cada rede publica. Instagram e Página do Facebook são conexões (feitas em Conexões); o TikTok tem as
// contas dele aqui. Cada conta diz se pode publicar; a administração liga e desliga a publicação de cada rede.
const useStyles = makeStyles((theme) => ({
  section: { display: "grid", gap: 10, padding: "14px 0", borderBottom: "1px solid var(--line)", "&:last-child": { borderBottom: 0 }, minWidth: 0 },
  head: { display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" },
  title: { margin: 0, fontSize: 15, fontWeight: 700, display: "flex", alignItems: "center", gap: 8, flex: "1 1 auto", minWidth: 0 },
  list: { listStyle: "none", margin: 0, padding: 0, display: "grid", gap: 8 },
  item: { display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, flexWrap: "wrap", border: "1px solid var(--line)", borderRadius: 10, padding: "8px 10px", background: "var(--surface)" },
  name: { fontWeight: 650, fontSize: 14, overflowWrap: "anywhere", minWidth: 0 },
  muted: { fontSize: 12.5, color: "var(--text-2)", overflowWrap: "anywhere" },
  tap: { minHeight: 36, [theme.breakpoints.down("xs")]: { minHeight: 44 } },
}));

const TONE = { ok: "var(--c-won)", warn: "var(--c-warn)", bad: "var(--c-lost)", muted: "var(--c-muted)" };
export const StateChip = ({ tone = "muted", color, children }) => {
  const c = color || TONE[tone];
  return (
    <span style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: 12, fontWeight: 650, padding: "3px 9px", borderRadius: 999, whiteSpace: "nowrap", color: "var(--text-1)", background: `color-mix(in srgb, ${c} 14%, transparent)` }}>
      <span aria-hidden="true" style={{ width: 7, height: 7, borderRadius: 99, background: c, flex: "none" }} />{children}
    </span>
  );
};

// o que a tela diz de uma conta: desconectada, sem a permissão de publicar, ou pronta
export const accountState = (c) => {
  if (c.status && c.status !== "CONNECTED") return { tone: "bad", label: "Desconectada" };
  if (c.canPublish === "missing") return { tone: "bad", label: "Sem permissão de publicar" };
  if (c.canPublish === "unknown") return { tone: "warn", label: "Permissão não conferida" };
  return { tone: "ok", label: "Pode publicar" };
};

const NAMES = { instagram: "Instagram", facebook: "Páginas do Facebook", tiktok: "TikTok" };
const EMPTY = {
  instagram: "Nenhuma conta do Instagram conectada. A conexão é feita em Conexões.",
  facebook: "Nenhuma Página do Facebook conectada. A conexão é feita em Conexões, em Conectar Página do Facebook.",
};

const AccountsPanel = ({ open, onClose, overview, onChanged }) => {
  const classes = useStyles();
  const theme = useTheme();
  const narrow = useMediaQuery(theme.breakpoints.down("xs"));
  const { busy, toggle } = usePublishingToggle(onChanged);
  const publishing = (overview && overview.publishing) || {};
  const connections = (overview && overview.connections) || [];

  const header = (network) => (
    <div className={classes.head}>
      <h3 className={classes.title}><NetworkIcon network={network} size={18} />{NAMES[network]}</h3>
      {overview && overview.isAdmin ? (
        <FormControlLabel
          control={<Switch color="primary" checked={!!publishing[network]} disabled={busy} onChange={(e) => { const v = e.target.checked; toggle(network, v); }} />}
          label={publishing[network] ? "Publicação ligada" : "Publicação desligada"}
        />
      ) : <StateChip tone={publishing[network] ? "ok" : "muted"}>{publishing[network] ? "Publicação ligada" : "Publicação desligada"}</StateChip>}
    </div>
  );

  const connectionSection = (network) => {
    const list = connections.filter((c) => (c.network || "instagram") === network);
    return (
      <section className={classes.section} aria-label={NAMES[network]}>
        {header(network)}
        {list.length ? (
          <ul className={classes.list}>
            {list.map((c) => {
              const s = accountState(c);
              return (
                <li key={c.id} className={classes.item}>
                  <span style={{ minWidth: 0 }}>
                    <div className={classes.name}>{c.username || c.name}</div>
                    {c.username ? <div className={classes.muted}>{c.name}</div> : null}
                  </span>
                  <StateChip tone={s.tone}>{s.label}</StateChip>
                </li>
              );
            })}
          </ul>
        ) : <div className={classes.muted}>{EMPTY[network]}</div>}
        <div><Button size="small" variant="outlined" className={classes.tap} component={RouterLink} to="/connections">Abrir Conexões</Button></div>
      </section>
    );
  };

  return (
    <Dialog open={open} onClose={onClose} maxWidth="sm" fullWidth fullScreen={narrow} aria-labelledby="posts-accounts-title">
      <DialogTitle id="posts-accounts-title">Contas</DialogTitle>
      <DialogContent dividers style={{ paddingTop: 0, paddingBottom: 0 }}>
        {connectionSection("instagram")}
        {connectionSection("facebook")}
        <section className={classes.section} aria-label={NAMES.tiktok}>
          {header("tiktok")}
          <div className={classes.muted}>{PUBLISHING.tiktok.need}</div>
          {open ? <TiktokAccounts onChanged={onChanged} /> : null}
        </section>
      </DialogContent>
      <DialogActions><Button onClick={onClose} className={classes.tap}>Fechar</Button></DialogActions>
    </Dialog>
  );
};

export default AccountsPanel;
