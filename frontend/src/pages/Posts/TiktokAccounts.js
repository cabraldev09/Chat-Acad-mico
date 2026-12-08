import React, { useCallback, useEffect, useState } from "react";
import { toast } from "react-toastify";
import { Button, CircularProgress, FormControlLabel, IconButton, InputAdornment, Switch, TextField, makeStyles } from "@material-ui/core";
import { FileCopyOutlined } from "@material-ui/icons";

import api from "../../services/api";
import toastError from "../../errors/toastError";
import { confirmDialog } from "../../components/ConfirmDialog";
import { EmptyState, ErrorState } from "../../components/ui";
import { MISSING_ROUTE, routeMissing } from "./publication";

// Contas do TikTok (Publicações > Contas): a gestão conecta as contas por onde os posts saem (o login do TikTok); a administração cadastra
// o app do TikTok for Developers (client key e secret), escolhe como o vídeo chega e marca quando o TikTok auditou o app.
// Sem o app cadastrado é um estado normal da instalação, não um erro: a administração vê o formulário; os outros, quem liga.
const useStyles = makeStyles((theme) => ({
  wrap: { display: "grid", gap: 10, minWidth: 0 },
  tap: { minHeight: 36, [theme.breakpoints.down("xs")]: { minHeight: 44 } },
  list: { listStyle: "none", margin: 0, padding: 0, display: "grid", gap: 8 },
  item: { display: "flex", gap: 10, alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", border: "1px solid var(--line)", borderRadius: 10, padding: "8px 10px", background: "var(--surface)" },
  name: { fontWeight: 650, fontSize: 14, overflowWrap: "anywhere", minWidth: 0 },
  muted: { fontSize: 12.5, color: "var(--text-2)", overflowWrap: "anywhere" },
  warn: { fontSize: 12.5, color: "var(--c-lost)", overflowWrap: "anywhere" },
  note: { fontSize: 13, borderRadius: 10, padding: "8px 10px", background: "var(--surface-2)", border: "1px solid var(--line)", overflowWrap: "anywhere" },
  form: { display: "grid", gap: 10, marginTop: 6, paddingTop: 12, borderTop: "1px solid var(--line)" },
  title: { fontSize: 13.5, fontWeight: 700, margin: 0 },
  steps: { paddingLeft: 20, margin: 0, fontSize: 13.5, lineHeight: 1.55 },
}));

const copy = async (text) => {
  try {
    await navigator.clipboard.writeText(text);
    toast.success("Copiado.");
  } catch (e) {
    toast.info(text);
  }
};

// os nomes do painel do TikTok (não são traduzidos)
const PANEL = { login: "Login Kit", posting: "Content Posting API", direct: "Direct Post", portal: "developers.tiktok.com" };
const STEPS = [
  <>Em <b>{PANEL.portal}</b>, crie um app da empresa e adicione os produtos <b>{PANEL.login}</b> e <b>{PANEL.posting}</b>, com o <b>{PANEL.direct}</b> ligado.</>,
  <>No {PANEL.login}, cole o <b>endereço de retorno</b> abaixo (Redirect URI).</>,
  <>Copie a <b>client key</b> e o <b>client secret</b> do app para os campos abaixo.</>,
  <>Envie o app para revisão com as permissões listadas. Até a auditoria do TikTok, os vídeos só saem como privados e só contas privadas publicam.</>,
];

const TiktokAccounts = ({ onChanged }) => {
  const classes = useStyles();
  const [info, setInfo] = useState(null);
  const [failed, setFailed] = useState(null);
  const [app, setApp] = useState(null);
  const [appFailed, setAppFailed] = useState(false);
  const [clientKey, setClientKey] = useState("");
  const [clientSecret, setClientSecret] = useState("");
  const [busy, setBusy] = useState(false);

  const loadApp = useCallback(async () => {
    setAppFailed(false);
    try {
      const { data: a } = await api.get("/posts/tiktok/app");
      setApp(a);
      setClientKey(a.clientKey || "");
      setClientSecret(a.clientSecret || "");
    } catch (err) {
      setAppFailed(true);
    }
  }, []);
  const load = useCallback(async () => {
    setFailed(null);
    setInfo(null);
    try {
      const { data } = await api.get("/posts/tiktok/accounts");
      setInfo(data);
      // o formulário do app é carregado à parte: se ele falhar, as contas continuam na tela
      if (data.canConfigure) loadApp();
    } catch (err) {
      setFailed(routeMissing(err) ? "missing" : "error");
    }
  }, [loadApp]);
  useEffect(() => { load(); }, [load]);

  const connect = async () => {
    setBusy(true);
    try {
      const { data } = await api.get("/posts/tiktok/authorize");
      window.location.href = data.url;
    } catch (err) {
      toastError(err);
      setBusy(false);
    }
  };

  const remove = async (a) => {
    const ok = await confirmDialog({
      title: `Remover a conta ${a.name}?`,
      message: "O acesso ao TikTok é retirado. Os posts agendados por esta conta voltam a ser rascunhos; os já publicados continuam no TikTok.",
      confirmText: "Remover", tone: "danger",
    });
    if (!ok) return;
    try {
      await api.delete(`/posts/tiktok/accounts/${a.id}`);
      toast.success("Conta removida.");
      load();
      if (onChanged) onChanged();
    } catch (err) {
      toastError(err);
    }
  };

  const saveApp = async (patch) => {
    setBusy(true);
    try {
      const { data } = await api.put("/posts/tiktok/app", patch);
      setApp(data);
      setClientSecret(data.clientSecret || "");
      setInfo((i) => ({ ...(i || {}), configured: data.configured, audited: data.audited }));
      toast.success("Configuração do TikTok salva.");
      if (onChanged) onChanged();
    } catch (err) {
      toastError(err);
    }
    setBusy(false);
  };

  const toggleAudited = async (value) => {
    const ok = await confirmDialog(value
      ? { title: "O TikTok aprovou a auditoria do app?", message: "Marque só depois do e-mail de aprovação do TikTok. A tela passa a oferecer as outras privacidades (Todo mundo, Amigos, Seguidores).", confirmText: "Marcar como auditado" }
      : { title: "Voltar ao modo sem auditoria?", message: "Os posts passam a sair só como privados (Só eu).", confirmText: "Voltar" });
    if (ok) saveApp({ audited: value });
  };

  if (failed === "missing") return <ErrorState compact title={MISSING_ROUTE.title} text={MISSING_ROUTE.text} onRetry={load} />;
  if (failed) return <ErrorState compact title="Não foi possível carregar as contas do TikTok." onRetry={load} />;
  if (!info) return <div style={{ textAlign: "center", padding: 16 }}><CircularProgress size={24} aria-label="Carregando as contas do TikTok" /></div>;

  const accounts = info.accounts || [];
  const canConnect = !!(info.configured && info.enabled);

  return (
    <div className={classes.wrap}>
      {!info.configured && !info.canConfigure && (
        <EmptyState title="A administração ainda não ligou o TikTok" text="Quando o app do TikTok for cadastrado, as contas da escola podem ser conectadas aqui." />
      )}
      {!info.configured && info.canConfigure && <div className={classes.note}>O TikTok ainda não está ligado. Cadastre o app do TikTok abaixo para conectar as contas.</div>}
      {info.configured && !info.enabled && <div className={classes.muted}>A publicação no TikTok está desligada. A administração liga no aviso do alto de Publicações.</div>}
      {info.configured && !info.audited && <div className={classes.muted}>Antes da auditoria do TikTok, só contas privadas conseguem publicar, e os vídeos saem como privados (Só eu).</div>}
      {accounts.length ? (
        <ul className={classes.list}>
          {accounts.map((a) => (
            <li key={a.id} className={classes.item}>
              <span style={{ minWidth: 0 }}>
                <span className={classes.name}>{a.name}</span>
                {a.status !== "CONNECTED" ? <div className={classes.warn}>Desconectada: use Conectar conta do TikTok com ela de novo.</div> : null}
                {a.missing && a.missing.length ? <div className={classes.warn}>Faltou a permissão {a.missing.join(", ")}. Conecte de novo e marque tudo.</div> : null}
              </span>
              <Button size="small" variant="outlined" className={classes.tap} onClick={() => remove(a)} aria-label={`Remover a conta ${a.name}`}>Remover</Button>
            </li>
          ))}
        </ul>
      ) : (
        info.configured ? <EmptyState title="Nenhuma conta do TikTok conectada" text="Conecte a conta da escola para agendar vídeos no TikTok." /> : null
      )}
      {canConnect && (
        <div>
          <Button variant="contained" color="primary" className={classes.tap} onClick={connect} disabled={busy} startIcon={busy ? <CircularProgress size={14} /> : null}>Conectar conta do TikTok</Button>
        </div>
      )}

      {info.canConfigure && appFailed && <ErrorState compact title="Não foi possível carregar o app do TikTok." onRetry={loadApp} />}
      {info.canConfigure && !appFailed && !app && <div style={{ textAlign: "center", padding: 12 }}><CircularProgress size={20} aria-label="Carregando o app do TikTok" /></div>}
      {info.canConfigure && app && (
        <div className={classes.form}>
          <h4 className={classes.title}>App do TikTok (administração)</h4>
          <ol className={classes.steps}>{STEPS.map((s, i) => <li key={i}>{s}</li>)}</ol>
          {!app.publicUrlIsHttps && <div className={classes.warn}>O endereço público do sistema não é https. O TikTok só aceita https; ajuste o PUBLIC_URL do servidor.</div>}
          <TextField fullWidth variant="outlined" size="small" label="Endereço de retorno (Redirect URI)" value={app.redirectUri || ""} InputProps={{
            readOnly: true,
            endAdornment: <InputAdornment position="end"><IconButton aria-label="Copiar o endereço de retorno" onClick={() => copy(app.redirectUri)}><FileCopyOutlined fontSize="small" /></IconButton></InputAdornment>,
          }} />
          <div className={classes.muted}>Permissões pedidas: {(app.scopes || []).join(", ")}</div>
          <TextField fullWidth variant="outlined" size="small" id="tiktok-client-key" label="Client key" value={clientKey} onChange={(e) => setClientKey(e.target.value)} />
          <TextField fullWidth variant="outlined" size="small" id="tiktok-client-secret" label="Client secret" type="password" value={clientSecret} onChange={(e) => setClientSecret(e.target.value)} helperText="Guardado lacrado. Deixe como está para não trocar." />
          <TextField select fullWidth variant="outlined" size="small" id="tiktok-upload" label="Como o vídeo chega ao TikTok" value={app.uploadMode || "file"} SelectProps={{ native: true }} onChange={(e) => saveApp({ uploadMode: e.target.value })} disabled={busy}
            helperText="Pelo endereço exige o domínio do sistema verificado no painel do TikTok.">
            <option value="file">O sistema envia o arquivo</option>
            <option value="url">O TikTok baixa pelo endereço público</option>
          </TextField>
          <FormControlLabel control={<Switch color="primary" checked={!!app.audited} onChange={(e) => toggleAudited(e.target.checked)} disabled={busy || !app.configured} />} label="O TikTok já auditou o app" />
          <div>
            <Button variant="outlined" className={classes.tap} onClick={() => saveApp({ clientKey, clientSecret })} disabled={busy}>Salvar o app</Button>
          </div>
        </div>
      )}
    </div>
  );
};

export default TiktokAccounts;
