import React, { useCallback, useEffect, useState } from "react";
import { Button, Typography, makeStyles } from "@material-ui/core";
import { toast } from "react-toastify";
import { format, parseISO } from "date-fns";

import api from "../../services/api";
import toastError from "../../errors/toastError";
import { confirmDialog } from "../ConfirmDialog";

// "Assistentes conectados": os assistentes de IA (Claude, ChatGPT, Cursor...) que a pessoa conectou com a própria conta. Cada um age como
// a pessoa, com o perfil e os polos dela; desconectar corta o acesso na hora. Com `all`, o administrador vê e desconecta os de todos.
const useStyles = makeStyles((theme) => ({
  list: { display: "grid", gap: theme.spacing(1), margin: 0, padding: 0, listStyle: "none" },
  item: {
    display: "flex",
    gap: theme.spacing(1),
    alignItems: "center",
    justifyContent: "space-between",
    flexWrap: "wrap",
    padding: theme.spacing(1, 1.5),
    border: `1px solid ${theme.palette.divider}`,
    borderRadius: 10,
    minWidth: 0,
  },
  info: { minWidth: 0, flex: "1 1 220px" },
  name: { fontWeight: 600, overflowWrap: "anywhere" },
  meta: { fontSize: 12, color: theme.palette.text.secondary, overflowWrap: "anywhere" },
  button: { height: 36, flexShrink: 0 },
}));

const when = (v) => {
  if (!v) return "";
  try { return format(typeof v === "string" ? parseISO(v) : new Date(v), "dd/MM/yyyy HH:mm"); } catch (e) { return ""; }
};

export const connectionLine = (c, all) => {
  const parts = [];
  if (all && c.usuario) parts.push(`de ${c.usuario}`);
  if (c.endereco) parts.push(`volta para ${c.endereco}`);
  parts.push((c.permissoes || []).includes("mcp:write") ? "consulta e age" : "só consulta");
  if (c.conectadoEm) parts.push(`conectado em ${when(c.conectadoEm)}`);
  parts.push(c.ultimoUso ? `último uso ${when(c.ultimoUso)}` : "ainda não usado");
  return parts.join(" · ");
};

const ConnectedAssistants = ({ all = false }) => {
  const classes = useStyles();
  const [rows, setRows] = useState(null);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(0);

  const load = useCallback(() => {
    setFailed(false);
    api
      .get("/oauth/connections", { params: all ? { todos: "1" } : {} })
      .then(({ data }) => setRows(Array.isArray(data && data.conexoes) ? data.conexoes : []))
      .catch(() => setFailed(true));
  }, [all]);
  useEffect(() => { load(); }, [load]);

  const revoke = async (c) => {
    const ok = await confirmDialog({
      title: `Desconectar ${c.assistente}?`,
      message: "O assistente perde o acesso na hora. Para usar de novo, é preciso conectar outra vez.",
      confirmText: "Desconectar",
      tone: "danger",
    });
    if (!ok) return;
    setBusy(c.id);
    try {
      await api.post(`/oauth/connections/${c.id}/revoke`);
      toast.success("Assistente desconectado.");
      setRows((list) => (list || []).filter((x) => x.id !== c.id));
    } catch (err) {
      toastError(err);
    } finally {
      setBusy(0);
    }
  };

  if (failed) {
    return (
      <div>
        <Typography variant="body2" color="error">Não foi possível carregar os assistentes conectados.</Typography>
        <Button size="small" onClick={load}>Tentar de novo</Button>
      </div>
    );
  }
  if (rows === null) return <Typography variant="body2" color="textSecondary">Carregando...</Typography>;
  if (!rows.length) {
    return <Typography variant="body2" color="textSecondary">{all ? "Ninguém conectou um assistente ainda." : "Nenhum assistente conectado."}</Typography>;
  }
  return (
    <ul className={classes.list}>
      {rows.map((c) => (
        <li key={c.id} className={classes.item}>
          <div className={classes.info}>
            <div className={classes.name}>{c.assistente}</div>
            <div className={classes.meta}>{connectionLine(c, all)}</div>
          </div>
          <Button variant="outlined" size="small" className={classes.button} disabled={busy === c.id} onClick={() => revoke(c)}>
            Desconectar
          </Button>
        </li>
      ))}
    </ul>
  );
};

export default ConnectedAssistants;
