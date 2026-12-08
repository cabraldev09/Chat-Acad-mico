import React, { useContext, useState } from "react";
import { Button, MenuItem, Paper, TextField, makeStyles } from "@material-ui/core";

import UserModal from "../../components/UserModal";
import ConnectedAssistants from "../../components/ConnectedAssistants";
import AssistantGuide from "../../components/ConnectedAssistants/Guide";
import { AuthContext } from "../../context/Auth/AuthContext";
import { useThemeContext } from "../../context/DarkMode";
import { roleLabel } from "../../utils/access";

// "Meu perfil", na moldura nova das Configurações: os dados da pessoa e a aparência. Nome, telefone e senha são editados na mesma janela de
// sempre (a do menu da conta): nenhum formulário novo. "Assistentes conectados": os assistentes de IA que a pessoa conectou com a conta.
const useStyles = makeStyles((theme) => ({
  card: { borderRadius: 14, padding: theme.spacing(2.25), display: "grid", gap: theme.spacing(1.5), background: theme.palette.cards.background },
  title: { fontWeight: 700, fontSize: 15 },
  facts: { display: "grid", gap: "8px 16px", gridTemplateColumns: "repeat(auto-fill, minmax(200px, 1fr))", fontSize: 14, minWidth: 0 },
  label: { fontSize: 12, color: theme.palette.text.secondary },
  value: { overflowWrap: "anywhere" },
  button: { height: 40, justifySelf: "start" },
}));

const MyProfile = () => {
  const classes = useStyles();
  const { user } = useContext(AuthContext);
  const { mode, chooseTheme } = useThemeContext();
  const [editing, setEditing] = useState(false);
  return (
    <>
      <Paper variant="outlined" className={classes.card}>
        <div className={classes.title}>Meus dados</div>
        <div className={classes.facts}>
          <div><div className={classes.label}>Nome</div><div className={classes.value}>{(user && user.name) || "-"}</div></div>
          <div><div className={classes.label}>E-mail</div><div className={classes.value}>{(user && user.email) || "-"}</div></div>
          <div><div className={classes.label}>Perfil de acesso</div><div className={classes.value}>{user ? roleLabel(user) : "-"}</div></div>
        </div>
        <Button variant="outlined" className={classes.button} onClick={() => setEditing(true)}>Editar meus dados e senha</Button>
      </Paper>
      <Paper variant="outlined" className={classes.card}>
        <div className={classes.title}>Aparência</div>
        <TextField select variant="outlined" size="small" label="Tema" value={mode || "auto"} onChange={(e) => { const v = e.target.value; chooseTheme(v); }} style={{ maxWidth: 320 }}>
          <MenuItem value="auto">Automático (segue o computador)</MenuItem>
          <MenuItem value="light">Claro</MenuItem>
          <MenuItem value="dark">Escuro</MenuItem>
        </TextField>
      </Paper>
      <Paper variant="outlined" className={classes.card}>
        <div className={classes.title}>Assistentes conectados</div>
        <ConnectedAssistants />
        <details>
          <summary style={{ cursor: "pointer", fontSize: 14 }}>Conectar um assistente de IA</summary>
          <div style={{ marginTop: 8 }}><AssistantGuide /></div>
        </details>
      </Paper>
      <UserModal open={editing} onClose={() => setEditing(false)} userId={user && user.id} />
    </>
  );
};

export default MyProfile;
