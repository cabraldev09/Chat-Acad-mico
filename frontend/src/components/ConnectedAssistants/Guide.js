import React from "react";
import { Button, Typography, makeStyles } from "@material-ui/core";
import { toast } from "react-toastify";

import { getBackendUrl } from "../../config";
import { publicApiBase } from "../../utils/publicApiBase";
import { CONNECT_STEPS, MCP_EXAMPLES, mcpOAuthCommand, mcpUrl } from "../../utils/mcpConfig";

// "Conectar um assistente de IA" com a própria conta: o endereço para colar no assistente, o passo a passo de cada um e exemplos de pedidos.
const useStyles = makeStyles((theme) => ({
  code: {
    fontFamily: "monospace",
    fontSize: 12,
    background: theme.palette.action.hover,
    padding: theme.spacing(1),
    borderRadius: 6,
    whiteSpace: "pre-wrap",
    wordBreak: "break-all",
    flex: 1,
    minWidth: 0,
  },
  copyRow: { display: "flex", gap: theme.spacing(1), alignItems: "flex-start", marginTop: 4, minWidth: 0 },
  copyButton: { flexShrink: 0, height: 34 },
  steps: { margin: "4px 0 0", paddingLeft: 20, display: "grid", gap: 6 },
  label: { marginTop: theme.spacing(1.5) },
}));

export const copyText = async (text) => {
  try {
    await navigator.clipboard.writeText(text);
    toast.success("Copiado");
  } catch (err) {
    toast.error("Não foi possível copiar. Selecione o texto e copie.");
  }
};

export const CopyLine = ({ text }) => {
  const classes = useStyles();
  return (
    <div className={classes.copyRow}>
      <div className={classes.code}>{text}</div>
      <Button variant="outlined" size="small" className={classes.copyButton} onClick={() => copyText(text)}>Copiar</Button>
    </div>
  );
};

const AssistantGuide = () => {
  const classes = useStyles();
  const base = publicApiBase(getBackendUrl());
  return (
    <div>
      <Typography variant="body2" color="textSecondary">
        Conecte o Claude, o ChatGPT ou o Cursor com a sua própria conta. O assistente vê e faz só o que o seu perfil permite, nos seus polos.
        Ele não matricula, não apaga e não envia mensagem a lead; mover um lead de etapa pode disparar automações já configuradas pela
        equipe. Antes de mudar algo importante, ele pede a sua confirmação. Sair do sistema não desconecta o assistente: use Desconectar em
        Assistentes conectados.
      </Typography>
      <Typography variant="subtitle2" className={classes.label}>Endereço do servidor</Typography>
      <CopyLine text={mcpUrl(base)} />
      <Typography variant="subtitle2" className={classes.label}>Como conectar</Typography>
      <ul className={classes.steps}>
        {CONNECT_STEPS.map((s) => (
          <li key={s.app}><Typography variant="body2"><b>{s.app}:</b> {s.steps}</Typography></li>
        ))}
      </ul>
      <Typography variant="subtitle2" className={classes.label}>Comando do Claude Code</Typography>
      <CopyLine text={mcpOAuthCommand(base)} />
      <Typography variant="subtitle2" className={classes.label}>Exemplos de pedidos</Typography>
      <ul className={classes.steps}>
        {MCP_EXAMPLES.map((e) => (
          <li key={e}><Typography variant="body2">{e}</Typography></li>
        ))}
      </ul>
    </div>
  );
};

export default AssistantGuide;
