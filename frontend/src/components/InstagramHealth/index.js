import React, { useEffect, useState } from "react";
import { Button, Dialog, DialogActions, DialogContent, DialogTitle, makeStyles } from "@material-ui/core";
import { AlertTriangle, CheckCircle2, HelpCircle, RefreshCw } from "lucide-react";

import api from "../../services/api";

// The health of an Instagram connection, item by item, each with what to do when it is not right (backend: InstagramComments.instagramHealth)
const useStyles = makeStyles((theme) => ({
  list: { display: "grid", gap: 8 },
  item: { display: "grid", gridTemplateColumns: "22px minmax(0, 1fr)", gap: 10, alignItems: "start", border: theme.border ? theme.border.divider : `1px solid ${theme.palette.divider}`, borderRadius: 12, padding: "10px 12px" },
  title: { fontWeight: 600, fontSize: 14 },
  text: { fontSize: 13, color: theme.palette.text.secondary, marginTop: 2, overflowWrap: "anywhere" },
  ok: { color: "#16a34a" },
  bad: { color: "#d97706" },
  unknown: { color: theme.palette.text.secondary },
  center: { textAlign: "center", color: theme.palette.text.secondary, padding: theme.spacing(4, 1) },
}));

const when = (iso) => (iso ? new Date(iso).toLocaleString("pt-BR") : null);

export const itemsOf = (h) => [
  {
    key: "account", state: h.account.ok ? "ok" : "bad", title: "Conta",
    text: h.account.ok ? `Respondendo como ${h.account.username}.` : "O Instagram recusou o acesso. Use Entrar de novo nesta conexão.",
  },
  {
    key: "token", state: h.daysLeft === null ? "unknown" : h.daysLeft > 15 ? "ok" : "bad", title: "Acesso",
    text: h.daysLeft === null ? "Validade não informada (conexão por chave colada)." : h.daysLeft > 15 ? `Válido por mais ${h.daysLeft} dias; o sistema renova sozinho.` : `Vence em ${Math.max(h.daysLeft, 0)} dias. Se não renovar sozinho, use Entrar de novo.`,
  },
  {
    key: "comments", state: h.comments, title: "Permissão de comentários",
    text: h.comments === "ok" ? "Liberada: os gatilhos de comentário podem responder." : h.comments === "missing" ? "Não foi liberada no login. Use Entrar de novo e permita os comentários." : "Não sabemos ainda. Se os comentários não forem respondidos, use Entrar de novo.",
  },
  {
    key: "webhook", state: h.webhookComments, title: "Aviso de comentários",
    text: h.webhookComments === "ok" ? "O Instagram avisa o sistema de cada comentário." : h.webhookComments === "missing" ? "O Instagram não está avisando os comentários. Use Entrar de novo." : "Não sabemos ainda. Use Entrar de novo para conferir.",
  },
  {
    key: "activity", state: h.lastMessageAt || h.lastCommentAt ? "ok" : "unknown", title: "Atividade",
    text: `Última mensagem: ${when(h.lastMessageAt) || "nenhuma ainda"}. Último comentário respondido: ${when(h.lastCommentAt) || "nenhum ainda"}.`,
  },
];

const ICON = { ok: CheckCircle2, bad: AlertTriangle, missing: AlertTriangle, unknown: HelpCircle };

const InstagramHealth = ({ whatsApp, onClose }) => {
  const classes = useStyles();
  const [health, setHealth] = useState(null);
  const [error, setError] = useState(false);
  const load = () => {
    if (!whatsApp) return;
    setHealth(null); setError(false);
    api.get(`/channels/${whatsApp.id}/instagram/health`).then(({ data }) => setHealth(data)).catch(() => setError(true));
  };
  useEffect(load, [whatsApp]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <Dialog open={!!whatsApp} onClose={onClose} maxWidth="xs" fullWidth>
      <DialogTitle>Saúde da conexão{whatsApp ? `: ${whatsApp.name}` : ""}</DialogTitle>
      <DialogContent>
        {!health && !error && <div className={classes.center}>Conferindo...</div>}
        {error && <div className={classes.center}>Não foi possível conferir agora. Tente de novo em instantes.</div>}
        {health && (
          <div className={classes.list}>
            {itemsOf(health).map((it) => {
              const state = it.state === "missing" ? "bad" : it.state;
              const Icon = ICON[it.state] || HelpCircle;
              return (
                <div key={it.key} className={classes.item}>
                  <Icon size={20} className={classes[state]} aria-hidden="true" />
                  <div><div className={classes.title}>{it.title}</div><div className={classes.text}>{it.text}</div></div>
                </div>
              );
            })}
          </div>
        )}
      </DialogContent>
      <DialogActions>
        <Button variant="outlined" color="primary" startIcon={<RefreshCw size={15} />} onClick={load}>Conferir de novo</Button>
        <Button variant="contained" color="primary" onClick={onClose}>Fechar</Button>
      </DialogActions>
    </Dialog>
  );
};

export default InstagramHealth;
