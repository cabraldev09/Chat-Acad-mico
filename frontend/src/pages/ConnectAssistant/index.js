import React, { useContext, useEffect, useMemo, useState } from "react";
import { Button, CircularProgress, Paper, Typography, makeStyles } from "@material-ui/core";
import { Redirect, useLocation } from "react-router-dom";

import api from "../../services/api";
import { AuthContext } from "../../context/Auth/AuthContext";
import { i18n } from "../../translate/i18n";
import { roleLabel } from "../../utils/access";

// /conectar-assistente: a tela em que a pessoa autoriza um assistente de IA (Claude, ChatGPT, Cursor...) a usar o sistema com a conta
// dela (OAuth do servidor MCP, docs/API-V1.md). O assistente chega aqui pelo /oauth/authorize do servidor; Permitir e Cancelar vão ao
// servidor com o login normal (cabeçalho), que devolve para onde voltar. Dentro de uma moldura (iframe) a tela não aprova nada.
const KEYS = ["response_type", "client_id", "redirect_uri", "state", "code_challenge", "code_challenge_method", "scope", "resource"];

export const requestOf = (search) => {
  const q = new URLSearchParams(search || "");
  const out = {};
  KEYS.forEach((k) => { if (q.get(k) !== null) out[k] = q.get(k); });
  return out;
};

export const inFrame = () => {
  try { return window.top !== window.self; } catch (e) { return true; }
};

const useStyles = makeStyles((theme) => ({
  page: { minHeight: "100vh", display: "flex", alignItems: "center", justifyContent: "center", padding: 16, background: theme.palette.background.default, boxSizing: "border-box" },
  card: { width: "100%", maxWidth: 520, padding: theme.spacing(3), borderRadius: 14, display: "grid", gap: theme.spacing(1.5), boxSizing: "border-box", minWidth: 0 },
  title: { fontWeight: 700, fontSize: 20, overflowWrap: "anywhere" },
  list: { margin: 0, paddingLeft: 20, display: "grid", gap: 4 },
  muted: { color: theme.palette.text.secondary, fontSize: 13 },
  actions: { display: "flex", gap: theme.spacing(1), justifyContent: "flex-end", flexWrap: "wrap", marginTop: theme.spacing(1) },
  button: { height: 40, minWidth: 120 },
  host: {
    padding: theme.spacing(1, 1.5),
    borderRadius: 8,
    border: `2px solid ${theme.palette.primary.main}`,
    fontWeight: 700,
    fontSize: 18,
    overflowWrap: "anywhere",
    minWidth: 0,
  },
}));

const errorText = (err) => {
  const code = err && err.response && err.response.data && err.response.data.error;
  if (code && i18n.exists(`backendErrors.${code}`)) return i18n.t(`backendErrors.${code}`);
  if (!err || !err.response) return "Sem conexão com o servidor. Verifique a internet e tente de novo.";
  return "Não foi possível abrir o pedido de conexão. Volte ao assistente e tente de novo.";
};

const ConnectAssistant = () => {
  const classes = useStyles();
  const location = useLocation();
  const { user } = useContext(AuthContext);
  const params = useMemo(() => requestOf(location.search), [location.search]);
  const framed = useMemo(() => inFrame(), []);
  const [info, setInfo] = useState(null);
  const [error, setError] = useState(null);
  const [back, setBack] = useState("");
  const [sending, setSending] = useState(false);

  useEffect(() => {
    if (framed) return;
    let alive = true;
    api
      .get("/oauth/authorize/info", { params })
      .then(({ data }) => { if (alive) setInfo(data); })
      .catch((err) => {
        if (!alive) return;
        setError(errorText(err));
        const to = err && err.response && err.response.data && err.response.data.data && err.response.data.data.redirectTo;
        if (to) setBack(to);
      });
    return () => { alive = false; };
  }, [params, framed]);

  const answer = async (allow) => {
    setSending(true);
    try {
      const { data } = await api.post(allow ? "/oauth/authorize/approve" : "/oauth/authorize/deny", params);
      window.location.assign(data.redirectTo);
    } catch (err) {
      setSending(false);
      setError(errorText(err));
    }
  };

  let body;
  if (framed) {
    body = <Typography>Por segurança, esta tela não funciona dentro de outra página. Abra o endereço diretamente no navegador.</Typography>;
  } else if (error) {
    body = (
      <>
        <Typography className={classes.title} component="h1">Não foi possível conectar o assistente</Typography>
        <Typography variant="body2">{error}</Typography>
        {back ? (
          <div className={classes.actions}>
            <Button variant="outlined" className={classes.button} onClick={() => window.location.assign(back)}>Voltar ao assistente</Button>
          </div>
        ) : null}
      </>
    );
  } else if (!info) {
    body = (
      <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
        <CircularProgress size={22} />
        <Typography variant="body2">Carregando o pedido de conexão...</Typography>
      </div>
    );
  } else {
    const changes = (info.ferramentas || []).filter((t) => t.altera).length;
    body = (
      <>
        <Typography className={classes.title} component="h1">Conectar {info.assistente}?</Typography>
        <Typography variant="body2">
          O assistente <b>{info.assistente}</b> quer usar o sistema com a sua conta
          {user && user.name ? <> (<b>{user.name}</b>, {roleLabel(user)})</> : null}.
        </Typography>
        <Typography className={classes.muted}>
          O nome acima é informado pelo próprio assistente, não verificado. Confira o endereço para onde você volta depois de permitir:
        </Typography>
        <div className={classes.host}>
          <span data-testid="endereco-de-volta">{info.endereco}</span>
          {info.local ? <Typography component="span" className={classes.muted}> (neste computador)</Typography> : null}
        </div>
        <Typography variant="body2">
          Só permita se foi você quem pediu a conexão agora e se reconhece este endereço.
        </Typography>
        <Typography variant="subtitle2">O que ele poderá fazer</Typography>
        <ul className={classes.list}>
          {(info.permissoes || []).map((p) => <li key={p.key}><Typography variant="body2">{p.label}</Typography></li>)}
        </ul>
        <Typography className={classes.muted}>
          {(info.ferramentas || []).length} ferramentas pelo seu perfil, {changes} delas mudam dados. Ele vê e faz só o que você já vê e faz no
          sistema. Nunca matricula, nunca apaga e não envia mensagem a lead. Atenção: mover um lead de etapa pode disparar automações já
          configuradas pela equipe. Para desconectar, use Meu perfil &gt; Assistentes conectados (sair do sistema não desconecta).
        </Typography>
        <div className={classes.actions}>
          <Button variant="outlined" className={classes.button} disabled={sending} onClick={() => answer(false)}>Cancelar</Button>
          <Button variant="contained" color="primary" className={classes.button} disabled={sending} onClick={() => answer(true)}>Permitir</Button>
        </div>
      </>
    );
  }
  return (
    <div className={classes.page}>
      <Paper variant="outlined" className={classes.card}>{body}</Paper>
    </div>
  );
};

// the login is checked here and not by the private route: on opening the page the session is still being renewed, and the private route
// would send the person to the login (and from there to the home page) before knowing they are signed in
const ConnectAssistantPage = () => {
  const location = useLocation();
  const { isAuth, loading } = useContext(AuthContext);
  if (loading) {
    return (
      <div style={{ minHeight: "100vh", display: "flex", alignItems: "center", justifyContent: "center" }}>
        <CircularProgress size={28} />
      </div>
    );
  }
  if (!isAuth) return <Redirect to={{ pathname: "/login", state: { from: location } }} />;
  return <ConnectAssistant />;
};

export default ConnectAssistantPage;
