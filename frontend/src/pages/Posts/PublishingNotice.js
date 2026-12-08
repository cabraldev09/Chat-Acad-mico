import React, { useMemo, useState } from "react";
import { Link as RouterLink } from "react-router-dom";
import { Button, IconButton, makeStyles } from "@material-ui/core";
import { AlertTriangle, ChevronDown, X } from "lucide-react";

import api from "../../services/api";
import toastError from "../../errors/toastError";
import { confirmDialog } from "../../components/ConfirmDialog";
import NetworkIcon from "./NetworkIcon";
import { PUBLISHING, noticeItems, noticeSignature } from "./publication";

// Um aviso só para o que impede os posts de saírem (antes eram três faixas, uma por rede): a linha diz em quais redes a publicação está
// desligada; aberta, mostra o que falta em cada uma, com o botão de ligar (administração) e os caminhos para Conexões e Contas. Fechado,
// ele só volta quando o que falta muda.
const KEY = "posts.notice.closed";
const readClosed = () => { try { return localStorage.getItem(KEY) || ""; } catch (e) { return ""; } };
const writeClosed = (v) => { try { localStorage.setItem(KEY, v); } catch (e) { /* sem armazenamento: o aviso volta na próxima visita */ } };

const useStyles = makeStyles((theme) => ({
  box: { borderRadius: 12, marginBottom: 14, background: "var(--note-warn-bg)", border: "1px solid var(--note-warn-line)", color: "var(--note-warn-text)", fontSize: 13.5, minWidth: 0 },
  head: { display: "flex", alignItems: "center", gap: 10, padding: "6px 6px 6px 12px", flexWrap: "wrap" },
  text: { flex: "1 1 240px", minWidth: 0, overflowWrap: "anywhere", display: "flex", gap: 8, alignItems: "center" },
  btn: { color: "inherit", height: 36, [theme.breakpoints.down("xs")]: { height: 44 } },
  close: { color: "inherit", padding: 10 },
  list: { listStyle: "none", margin: 0, padding: "0 12px 12px", display: "grid", gap: 8 },
  item: { display: "grid", gridTemplateColumns: "20px minmax(0, 1fr) auto", gap: 10, alignItems: "center", paddingTop: 8, borderTop: "1px solid var(--note-warn-line)" },
  links: { display: "flex", gap: 8, flexWrap: "wrap", padding: "0 12px 12px" },
}));

const joinNames = (names) => (names.length < 2 ? names.join("") : `${names.slice(0, -1).join(", ")} e ${names[names.length - 1]}`);

export const usePublishingToggle = (onChanged) => {
  const [busy, setBusy] = useState(false);
  const toggle = async (network, value) => {
    const info = PUBLISHING[network];
    const ok = await confirmDialog(value
      ? { title: `Ligar a publicação ${info.name}?`, message: `Os posts agendados passam a sair no horário. Só ligue quando estiver pronto: ${info.need} Agendados que passaram mais de 24 h do horário não saem sozinhos.`, confirmText: "Ligar" }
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
  return { busy, toggle };
};

const PublishingNotice = ({ overview, onChanged, onOpenAccounts }) => {
  const classes = useStyles();
  const items = useMemo(() => noticeItems(overview), [overview]);
  const signature = noticeSignature(items);
  const [closed, setClosed] = useState(readClosed);
  const [open, setOpen] = useState(false);
  const { busy, toggle } = usePublishingToggle(onChanged);
  if (!overview || !overview.loaded || !items.length || closed === signature) return null;

  const off = items.filter((i) => i.kind === "off").map((i) => PUBLISHING[i.network].name);
  const others = items.length - off.length;
  const where = off.length === 3 ? "nas três redes" : joinNames(off);
  const summary = off.length
    ? `A publicação está desligada ${where}. Dá para criar e agendar; nada sai até ligar.${others ? ` Há mais ${others} ${others === 1 ? "ponto" : "pontos"} para ver.` : ""}`
    : `${others} ${others === 1 ? "ponto impede" : "pontos impedem"} posts de sair.`;

  return (
    <div className={classes.box} role="status">
      <div className={classes.head}>
        <span className={classes.text}><AlertTriangle size={16} style={{ flex: "none" }} aria-hidden="true" />{summary}</span>
        <Button size="small" className={classes.btn} onClick={() => setOpen((v) => !v)} aria-expanded={open} endIcon={<ChevronDown size={15} style={{ transform: open ? "rotate(180deg)" : "none" }} />}>
          {open ? "Esconder" : "Ver o que falta"}
        </Button>
        <IconButton className={classes.close} aria-label="Fechar o aviso" onClick={() => { writeClosed(signature); setClosed(signature); }}><X size={16} /></IconButton>
      </div>
      {open && (
        <>
          <ul className={classes.list}>
            {items.map((i, n) => (
              <li key={n} className={classes.item}>
                <span>{i.network ? <NetworkIcon network={i.network} size={16} /> : <AlertTriangle size={16} aria-hidden="true" />}</span>
                <span style={{ minWidth: 0, overflowWrap: "anywhere" }}>{i.kind === "off" ? <b>Desligada {PUBLISHING[i.network].name}. </b> : null}{i.text}</span>
                {i.kind === "off" && overview.isAdmin ? (
                  <Button size="small" variant="contained" color="primary" className={classes.btn} disabled={busy} onClick={() => toggle(i.network, true)} aria-label={`Ligar a publicação ${PUBLISHING[i.network].name}`}>Ligar</Button>
                ) : <span />}
              </li>
            ))}
          </ul>
          <div className={classes.links}>
            <Button size="small" variant="outlined" className={classes.btn} component={RouterLink} to="/connections">Abrir Conexões</Button>
            {onOpenAccounts ? <Button size="small" variant="outlined" className={classes.btn} onClick={onOpenAccounts}>Ver as contas</Button> : null}
          </div>
        </>
      )}
    </div>
  );
};

export default PublishingNotice;
