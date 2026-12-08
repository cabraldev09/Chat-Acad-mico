import React, { useCallback, useEffect, useState } from "react";
import { toast } from "react-toastify";
import { Button, CircularProgress, Dialog, DialogActions, DialogContent, DialogTitle, FormControlLabel, IconButton, InputAdornment, Switch, TextField, Typography } from "@material-ui/core";
import { FileCopyOutlined } from "@material-ui/icons";

import api from "../../services/api";
import toastError from "../../errors/toastError";
import ChannelIcon from "../../components/ChannelIcon";
import { confirmDialog } from "../../components/ConfirmDialog";
import { FACEBOOK_TEXT, facebookState } from "./facebookState";

const copy = async (text) => {
  try {
    await navigator.clipboard.writeText(text);
    toast.success("Copiado.");
  } catch (e) {
    toast.info(text);
  }
};

const CopyField = ({ label, value }) => (
  <TextField fullWidth variant="outlined" margin="dense" label={label} value={value || ""} InputProps={{
    readOnly: true,
    endAdornment: (
      <InputAdornment position="end">
        <IconButton size="small" aria-label={`Copiar ${label}`} onClick={() => copy(value)}><FileCopyOutlined fontSize="small" /></IconButton>
      </InputAdornment>
    ),
  }} />
);

// the names of the Meta panel (not translated)
const PANEL = { object: "Page", fields: ["messages", "messaging_postbacks"], feed: "feed", whatsappField: "messages" };

const STEPS = [
  <>Em <b>developers.facebook.com</b>, abra o app da empresa (o mesmo do Instagram serve) e adicione o produto <b>Login do Facebook para Empresas</b>.</>,
  <>Em <b>Configurações do app → Básico</b>, copie o <b>ID do app</b> e a <b>Chave secreta do app</b> para os campos abaixo (não são os do Instagram).</>,
  <>Em <b>Login do Facebook → Configurações</b>, cole a <b>URL de redirecionamento OAuth</b> abaixo.</>,
  <>Em <b>Webhooks</b>, escolha o objeto <b>{PANEL.object}</b>, cole a <b>URL de callback</b> e o <b>Token de verificação</b> abaixo e assine os campos <b>{PANEL.fields.join(", ")}</b> e, se os comentários estiverem ligados, <b>{PANEL.feed}</b>.</>,
  <>Peça à Meta (Revisão do app) as permissões listadas abaixo. Até a aprovação, só quem tem função no app consegue entrar.</>,
];

// the WhatsApp Embedded Signup ("Cadastro Incorporado") of the same app (docs/WHATSAPP-NUMEROS.md)
const WHATSAPP_STEPS = [
  <>No mesmo app, adicione os produtos <b>WhatsApp</b> e <b>Login do Facebook para Empresas</b>.</>,
  <>Em <b>Login do Facebook para Empresas → Configurações</b>, crie uma configuração do tipo <b>WhatsApp Embedded Signup</b> e copie o <b>ID da configuração</b> para o campo abaixo.</>,
  <>Em <b>Login do Facebook para Empresas → Configurações</b>, adicione o domínio do sistema aos <b>domínios permitidos</b> do SDK para JavaScript.</>,
  <>Em <b>WhatsApp → Configuração → Webhook</b>, cole a <b>URL de callback</b> e o <b>Token de verificação</b> acima e assine o campo <b>{PANEL.whatsappField}</b>. Cada número conectado pelo botão já recebe sozinho o endereço deste sistema.</>,
  <>Peça à Meta (Revisão do app) o acesso avançado a <b>whatsapp_business_management</b> e <b>whatsapp_business_messaging</b>. Para números de outras empresas, o app precisa ser um Provedor de Tecnologia aprovado.</>,
];

// "Entrar com o Facebook": the management connects Pages (each becomes a Messenger connection); the administrator registers the app and
// turns the login on. The Messenger by pasted token (Outros canais) keeps working.
const FacebookDialog = ({ open, onClose, canConfigure, whatsApp }) => {
  const [info, setInfo] = useState(null);
  const [failed, setFailed] = useState(false);
  const [app, setApp] = useState(null);
  const [appId, setAppId] = useState("");
  const [appSecret, setAppSecret] = useState("");
  const [configId, setConfigId] = useState("");
  const [busy, setBusy] = useState(false);
  // the reseller's app (one Meta app for every client of the resale): read-only until the administrator chooses an app of their own
  const [ownApp, setOwnApp] = useState(false);

  const load = useCallback(async () => {
    setFailed(false);
    try {
      const { data } = await api.get("/channels/facebook/status");
      setInfo(data);
      if (canConfigure) {
        const { data: a } = await api.get("/channels/facebook/app");
        setApp(a);
        setAppId(a.appId || "");
        setAppSecret(a.appSecret || "");
        setConfigId(a.embeddedConfigId || "");
        setOwnApp(false);
      }
    } catch (err) {
      setFailed(true);
    }
  }, [canConfigure]);

  useEffect(() => {
    if (open) {
      setInfo(null);
      load();
    }
  }, [open, load]);

  const login = async () => {
    setBusy(true);
    try {
      const { data } = await api.get("/channels/facebook/authorize", { params: whatsApp ? { whatsappId: whatsApp.id } : {} });
      window.location.href = data.url;
    } catch (err) {
      toastError(err);
      setBusy(false);
    }
  };

  const saveApp = async (patch) => {
    setBusy(true);
    try {
      const { data } = await api.put("/channels/facebook/app", patch);
      setApp(data);
      setAppId(data.appId || "");
      setAppSecret(data.appSecret || "");
      setConfigId(data.embeddedConfigId || "");
      setOwnApp(false);
      setInfo((i) => ({ ...(i || {}), configured: data.configured, enabled: data.loginEnabled }));
      toast.success("Configuração do Facebook salva.");
    } catch (err) {
      toastError(err);
    }
    setBusy(false);
  };

  const toggleComments = async (value) => {
    const ok = await confirmDialog(value
      ? { title: "Ligar os comentários da Página?", message: "Os gatilhos de Comentário na Página passam a responder. O login passa a pedir pages_read_engagement e pages_manage_engagement e a Página manda os comentários (campo feed): cada Página precisa usar Entrar de novo. Só ligue depois que a Meta aprovar essas permissões.", confirmText: "Ligar" }
      : { title: "Desligar os comentários da Página?", message: "Os gatilhos de Comentário na Página param de responder.", confirmText: "Desligar" });
    if (ok) saveApp({ commentsEnabled: value });
  };

  const toggleLogin = async (value) => {
    const ok = await confirmDialog(value
      ? { title: "Ligar o login do Facebook?", message: "Só ligue depois que a Meta aprovar as permissões das Páginas. Antes disso, só quem tem função no app consegue entrar.", confirmText: "Ligar" }
      : { title: "Desligar o login do Facebook?", message: "As Páginas já conectadas continuam funcionando. Ninguém mais consegue conectar uma Página pelo login.", confirmText: "Desligar" });
    if (ok) saveApp({ loginEnabled: value });
  };

  const useOwnApp = () => {
    setOwnApp(true);
    setAppId("");
    setAppSecret("");
    setConfigId("");
  };

  const backToReseller = async () => {
    const ok = await confirmDialog({ title: "Voltar ao app da revenda?", message: "O app próprio e o ID da configuração cadastrados aqui são apagados. As conexões já feitas continuam como estão.", confirmText: "Voltar" });
    if (ok) saveApp({ useReseller: true });
  };

  const state = facebookState(info);
  const admin = !!canConfigure;
  const byReseller = !!app && app.source === "reseller" && !ownApp;

  return (
    <Dialog open={open} onClose={busy ? undefined : onClose} maxWidth="sm" fullWidth>
      <DialogTitle>
        <span style={{ display: "inline-flex", alignItems: "center", gap: 8 }}><ChannelIcon channel="messenger" size={22} />{whatsApp ? "Entrar de novo no Facebook" : "Conectar Página do Facebook"}</span>
      </DialogTitle>
      <DialogContent>
        {failed && (
          <div role="alert">
            <Typography variant="body2" color="error" gutterBottom>Não foi possível carregar a configuração do Facebook.</Typography>
            <Button size="small" variant="outlined" onClick={load}>Tentar de novo</Button>
          </div>
        )}
        {!failed && state === "loading" && <div style={{ textAlign: "center", padding: 24 }}><CircularProgress size={28} aria-label="Carregando" /></div>}
        {!failed && state !== "loading" && (
          <Typography variant="body2" color="textSecondary" gutterBottom data-testid="facebook-state">{FACEBOOK_TEXT[state](admin)}</Typography>
        )}

        {!failed && admin && app && (
          <div style={{ marginTop: 8 }}>
            <FormControlLabel
              control={<Switch color="primary" checked={!!app.loginEnabled} onChange={(e) => toggleLogin(e.target.checked)} disabled={busy || !app.configured} />}
              label="Login do Facebook ligado"
            />
            <FormControlLabel
              control={<Switch color="primary" checked={!!app.commentsEnabled} onChange={(e) => toggleComments(e.target.checked)} disabled={busy || !app.configured} />}
              label="Comentários da Página viram conversa no Messenger"
            />
            {byReseller && (
              <div role="status" style={{ margin: "8px 0", padding: "8px 12px", border: "1px solid rgba(0,0,0,0.15)", borderRadius: 6 }}>
                <Typography variant="subtitle2">Configurado pela revenda</Typography>
                <Typography variant="body2" color="textSecondary">O app da Meta é o da revenda: nada a cadastrar aqui. A chave secreta fica só com a revenda.</Typography>
              </div>
            )}
            {!byReseller && (
              <ol style={{ paddingLeft: 20, margin: "8px 0 12px", fontSize: 13.5, lineHeight: 1.55 }}>
                {STEPS.map((s, i) => <li key={i} style={{ marginBottom: 4 }}>{s}</li>)}
              </ol>
            )}
            {!app.publicUrlIsHttps && (
              <Typography variant="body2" color="error" gutterBottom>Atenção: o endereço público do sistema não é https. A Meta só aceita https; defina PUBLIC_URL com o endereço do servidor.</Typography>
            )}
            <Typography variant="body2" gutterBottom style={{ overflowWrap: "anywhere" }}>Permissões que o login pede agora: <b>{(app.scopes || []).join(", ")}</b></Typography>
            {!byReseller && <CopyField label="URL de callback do webhook" value={app.webhookUrl} />}
            {!byReseller && <CopyField label="Token de verificação" value={app.verifyToken} />}
            <CopyField label="URL de redirecionamento OAuth" value={app.redirectUri} />
            <TextField fullWidth variant="outlined" margin="dense" id="fb-app-id" label="ID do app (Facebook)" value={appId} InputProps={{ readOnly: byReseller }} onChange={(e) => setAppId(e.target.value)} />
            {byReseller ? (
              <Button variant="outlined" color="primary" onClick={useOwnApp} disabled={busy}>Usar um app próprio</Button>
            ) : (
              <>
                <TextField fullWidth variant="outlined" margin="dense" id="fb-app-secret" label="Chave secreta do app (Facebook)" type="password" value={appSecret} onChange={(e) => setAppSecret(e.target.value)} helperText="Guardada criptografada. Deixe como está para manter a atual." />
                <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
                  <Button variant="outlined" color="primary" onClick={() => saveApp({ appId, appSecret })} disabled={busy || !appId || !appSecret}>Salvar app do Facebook</Button>
                  {ownApp && <Button variant="outlined" onClick={() => { setOwnApp(false); setAppId(app.appId || ""); setConfigId(app.embeddedConfigId || ""); }} disabled={busy}>Cancelar</Button>}
                  {app.resellerAvailable && app.source === "own" && <Button variant="outlined" onClick={backToReseller} disabled={busy}>Voltar ao app da revenda</Button>}
                </div>
              </>
            )}

            <Typography variant="subtitle2" style={{ marginTop: 16 }}>WhatsApp oficial em um clique (Cadastro Incorporado)</Typography>
            {byReseller ? (
              <Typography variant="body2" color="textSecondary" gutterBottom>A revenda já configurou o Cadastro Incorporado. O webhook de cada número é configurado sozinho ao conectar.</Typography>
            ) : (
              <ol style={{ paddingLeft: 20, margin: "8px 0 12px", fontSize: 13.5, lineHeight: 1.55 }}>
                {WHATSAPP_STEPS.map((s, i) => <li key={i} style={{ marginBottom: 4 }}>{s}</li>)}
              </ol>
            )}
            <TextField fullWidth variant="outlined" margin="dense" id="fb-es-config" label="ID da configuração do Cadastro Incorporado" value={configId} InputProps={{ readOnly: byReseller }} inputProps={{ inputMode: "numeric" }} onChange={(e) => { const v = e.target.value; setConfigId(v); }} helperText={byReseller ? "Da revenda." : "Só números. Em branco, o botão Entrar com o Facebook do WhatsApp oficial some e fica só o formulário com token."} />
            {!byReseller && <Button variant="outlined" color="primary" onClick={() => saveApp({ embeddedConfigId: configId.trim() })} disabled={busy || (!!configId.trim() && !/^\d{6,25}$/.test(configId.trim()))}>Salvar ID da configuração</Button>}
          </div>
        )}
      </DialogContent>
      <DialogActions>
        <Button variant="outlined" color="secondary" onClick={onClose} disabled={busy}>Fechar</Button>
        <Button variant="contained" color="primary" onClick={login} disabled={busy || state !== "ready"}>
          {busy ? <CircularProgress size={18} /> : "Entrar com o Facebook"}
        </Button>
      </DialogActions>
    </Dialog>
  );
};

export default FacebookDialog;
