import React, { useEffect, useState } from "react";
import { toast } from "react-toastify";
import {
  Button,
  Paper,
  Typography,
  makeStyles,
  IconButton,
  TextField,
  Dialog,
  DialogTitle,
  DialogContent,
  DialogActions,
  TableBody,
  TableCell,
  TableHead,
  TableRow,
  Divider,
  Checkbox,
  Chip,
  FormControlLabel,
  MenuItem,
  Switch,
} from "@material-ui/core";
import { DeleteOutline } from "@material-ui/icons";
import PlayArrow from "@material-ui/icons/PlayArrow";
import { format, parseISO } from "date-fns";

import CrudPage from "../../components/CrudPage";
import ResponsiveTable from "../../components/ResponsiveTable";
import MainContainer from "../../components/MainContainer";
import MainHeader from "../../components/MainHeader";
import Title from "../../components/Title";
import api from "../../services/api";
import { getBackendUrl } from "../../config";
import { publicApiBase } from "../../utils/publicApiBase";
import { MCP_TOOLS, mcpCommand, mcpJson, mcpUrl } from "../../utils/mcpConfig";
import toastError from "../../errors/toastError";
import BrandLoader from "../../components/BrandLoader";

const useStyles = makeStyles((theme) => ({
  wrap: { display: "flex", flexDirection: "column", flex: 1, overflowY: "auto", overflowX: "hidden", gap: theme.spacing(2) },
  paper: { padding: theme.spacing(2) },
  code: {
    fontFamily: "monospace",
    fontSize: 12,
    background: theme.palette.action.hover,
    padding: theme.spacing(1),
    borderRadius: 6,
    whiteSpace: "pre-wrap",
    wordBreak: "break-all",
  },
  copyRow: { display: "flex", gap: theme.spacing(1), alignItems: "flex-start", marginTop: 4, minWidth: 0 },
  copyButton: { flexShrink: 0 },
}));

// API v1 tokens (docs/API-V1.md): each one with the scopes it needs, optionally limited to some polos, with a validity. The token is shown
// what a token was used for (the routes it called, most used first): which integration depends on it, before replacing an old one
export const usageText = (usage) => {
  const routes = usage && usage.routes ? Object.entries(usage.routes) : [];
  return routes.sort((a, b) => b[1].count - a[1].count).slice(0, 4).map(([route, u]) => `${route} (${u.count}×)`).join(", ");
};

// once, when created; afterwards only its first characters. The ones made before the scopes existed keep full access and say "antigo".
const EXPIRY_OPTIONS = [30, 90, 180, 365];
const day = (d) => (d ? format(parseISO(d), "dd/MM/yy") : "—");

export const ApiTokens = () => {
  const classes = useStyles();
  const [tokens, setTokens] = useState(null);
  const [failed, setFailed] = useState(false);
  const [scopes, setScopes] = useState([]);
  const [polos, setPolos] = useState([]);
  const [name, setName] = useState("");
  const [chosen, setChosen] = useState([]);
  const [poloIds, setPoloIds] = useState([]);
  const [days, setDays] = useState(90);
  const [created, setCreated] = useState(null);

  const load = async () => {
    setFailed(false);
    try {
      const { data } = await api.get("/api-tokens");
      setTokens(Array.isArray(data) ? data : []);
    } catch (err) {
      setFailed(true);
      toastError(err);
    }
  };
  useEffect(() => {
    load();
    api.get("/api-tokens/scopes").then(({ data }) => setScopes(Array.isArray(data) ? data : [])).catch(() => setScopes([]));
    api.get("/polos").then(({ data }) => setPolos(Array.isArray(data) ? data : [])).catch(() => setPolos([]));
  }, []);

  const toggle = (key) => setChosen((list) => (list.includes(key) ? list.filter((k) => k !== key) : [...list, key]));
  const labelOf = (key) => (key === "*" ? "Acesso total" : (scopes.find((x) => x.key === key) || {}).label || key);
  const poloName = (id) => (polos.find((p) => p.id === id) || {}).name || `Polo ${id}`;

  const create = async () => {
    if (!name.trim()) return toast.error("Dê um nome ao token");
    if (!chosen.length) return toast.error("Escolha o que o token pode fazer");
    try {
      const { data } = await api.post("/api-tokens", { name, scopes: chosen, poloIds, expiresInDays: days });
      setCreated(data);
      setName("");
      setChosen([]);
      setPoloIds([]);
      load();
    } catch (err) {
      toastError(err);
    }
  };

  const remove = async (id) => {
    try {
      await api.delete(`/api-tokens/${id}`);
      load();
    } catch (err) {
      toastError(err);
    }
  };

  // the public domain of the API, never the address of the server (utils/publicApiBase)
  const base = publicApiBase(getBackendUrl());

  return (
    <Paper className={classes.paper} variant="outlined">
      <Typography variant="h6">Tokens de API</Typography>
      <Typography variant="body2" color="textSecondary" gutterBottom>
        Use um token no cabeçalho <b>Authorization: Bearer &lt;token&gt;</b>. Dê a cada integração só o que ela precisa. O token completo só
        aparece uma vez, na criação; o sistema guarda apenas uma assinatura dele.
      </Typography>
      <div style={{ display: "flex", gap: 8, margin: "8px 0", flexWrap: "wrap", alignItems: "flex-start" }}>
        <TextField size="small" variant="outlined" label="Nome (ex: CRM)" value={name} onChange={(e) => setName(e.target.value)} style={{ flex: "1 1 200px", maxWidth: 320 }} />
        <TextField size="small" variant="outlined" select label="Validade" value={days} onChange={(e) => setDays(Number(e.target.value))} style={{ width: 140 }}>
          {EXPIRY_OPTIONS.map((d) => <MenuItem key={d} value={d}>{d} dias</MenuItem>)}
        </TextField>
        <TextField size="small" variant="outlined" select label="Polos" value={poloIds} style={{ flex: "1 1 200px", maxWidth: 320 }}
          SelectProps={{ multiple: true, renderValue: (v) => (v.length ? v.map(poloName).join(", ") : "Todos os polos"), displayEmpty: true }}
          InputLabelProps={{ shrink: true }}
          onChange={(e) => { const v = e.target.value; setPoloIds(Array.isArray(v) ? v : []); }}>
          {polos.map((p) => <MenuItem key={p.id} value={p.id}>{p.name}</MenuItem>)}
        </TextField>
      </div>
      <div style={{ display: "flex", flexWrap: "wrap", gap: "0 16px" }}>
        {scopes.map((sc) => (
          <FormControlLabel key={sc.key} control={<Checkbox size="small" color="primary" checked={chosen.includes(sc.key)} onChange={() => toggle(sc.key)} />} label={sc.label} />
        ))}
      </div>
      <Button variant="contained" color="primary" onClick={create} style={{ marginTop: 4 }}>Gerar token</Button>
      {failed ? (
        <Typography variant="body2" color="error" style={{ marginTop: 12 }}>
          Não foi possível carregar os tokens. <Button size="small" onClick={load}>Tentar de novo</Button>
        </Typography>
      ) : tokens === null ? (
        <BrandLoader size={28} />
      ) : !tokens.length ? (
        <Typography variant="body2" color="textSecondary" style={{ marginTop: 12 }}>Nenhum token criado.</Typography>
      ) : (
      <div style={{ overflowX: "auto" }}><ResponsiveTable>
        <TableHead>
          <TableRow>
            <TableCell>Nome</TableCell>
            <TableCell>Token</TableCell>
            <TableCell>Pode</TableCell>
            <TableCell>Polos</TableCell>
            <TableCell>Validade</TableCell>
            <TableCell>Último uso</TableCell>
            <TableCell />
          </TableRow>
        </TableHead>
        <TableBody>
          {tokens.map((t) => (
            <TableRow key={t.id}>
              <TableCell>
                {t.name}
                {t.legacy && <Chip size="small" label="antigo" style={{ marginLeft: 6 }} title="Criado antes das permissões: tem acesso total. Recomendado trocar por um token com só o que a integração usa." />}
              </TableCell>
              <TableCell data-label="Token" style={{ fontFamily: "monospace" }}>{t.tokenPrefix ? `${t.tokenPrefix}…` : "—"}</TableCell>
              <TableCell data-label="Pode">{(t.scopes || []).map(labelOf).join(", ") || "—"}</TableCell>
              <TableCell data-label="Polos">{Array.isArray(t.poloIds) ? t.poloIds.map(poloName).join(", ") : "Todos"}</TableCell>
              <TableCell data-label="Validade">{t.expiresAt ? (t.expired ? <span style={{ color: "var(--c-lost)" }}>Venceu em {day(t.expiresAt)}</span> : day(t.expiresAt)) : "Sem validade"}</TableCell>
              <TableCell data-label="Último uso">
                {t.lastUsedAt ? format(parseISO(t.lastUsedAt), "dd/MM/yy HH:mm") : "—"}
                {usageText(t.usage) && <div style={{ fontSize: 12, opacity: 0.75, maxWidth: 260, overflowWrap: "anywhere" }} title="As rotas que este token chamou: mostram qual integração depende dele.">Usado em: {usageText(t.usage)}</div>}
              </TableCell>
              <TableCell align="right">
                <IconButton aria-label="Excluir" size="small" onClick={() => remove(t.id)}><DeleteOutline /></IconButton>
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </ResponsiveTable></div>
      )}
      <Divider style={{ margin: "16px 0" }} />
      <Typography variant="subtitle2">Endpoints</Typography>
      <div className={classes.code}>
{`POST ${base}/api/v1/messages/send   {"number":"5511999999999","body":"Olá {{name}}","whatsappId":1}
GET  ${base}/api/v1/tickets?status=open
GET  ${base}/api/v1/contacts?search=maria
POST ${base}/api/v1/contacts          {"name":"Maria","number":"5511999999999","email":"m@x.com"}
GET  ${base}/api/v1/connections`}
      </div>
      <Dialog open={!!created} onClose={() => setCreated(null)} maxWidth="sm" fullWidth>
        <DialogTitle>Token criado</DialogTitle>
        <DialogContent>
          <Typography variant="body2" gutterBottom>Copie agora: ele não será mostrado de novo.</Typography>
          <div className={classes.code}>{created?.token}</div>
        </DialogContent>
        <DialogActions>
          <Button
            onClick={() => {
              navigator.clipboard?.writeText(created.token);
              toast.success("Copiado");
            }}
          >
            Copiar
          </Button>
          <Button color="primary" variant="contained" onClick={() => setCreated(null)}>Fechar</Button>
        </DialogActions>
      </Dialog>
    </Paper>
  );
};

// "Operar pelo Claude": the MCP server over the API v1 (docs/API-V1.md). The address and the configuration to copy; the token is the
// person's own (created above): the screen never shows one.
export const OperateByClaude = () => {
  const classes = useStyles();
  const [scopes, setScopes] = useState([]);
  useEffect(() => {
    api.get("/api-tokens/scopes").then(({ data }) => setScopes(Array.isArray(data) ? data : [])).catch(() => setScopes([]));
  }, []);
  const base = publicApiBase(getBackendUrl());
  const labelOf = (key) => (scopes.find((x) => x.key === key) || {}).label || key;
  const copy = async (text) => {
    try {
      await navigator.clipboard.writeText(text);
      toast.success("Copiado");
    } catch (err) {
      toast.error("Não foi possível copiar. Selecione o texto e copie.");
    }
  };
  const blocks = [
    { title: "Claude Code (terminal)", text: mcpCommand(base) },
    { title: "Arquivo .mcp.json do projeto", text: mcpJson(base) },
  ];
  return (
    <Paper className={classes.paper} variant="outlined">
      <Typography variant="h6">Operar pelo Claude</Typography>
      <Typography variant="body2" color="textSecondary" gutterBottom>
        Conecte o Claude ao CRM para buscar leads, mover etapas, criar tarefas, ver o funil e as metas e ler conversas com os dados
        pessoais escondidos. O Claude usa um token desta tela, com os mesmos escopos e polos. Nenhuma ferramenta matricula: a matrícula é
        confirmada só no sistema.
      </Typography>
      <Typography variant="subtitle2" style={{ marginTop: 8 }}>Endereço do servidor</Typography>
      <div className={classes.copyRow}>
        <div className={classes.code} style={{ flex: 1, minWidth: 0 }}>{mcpUrl(base)}</div>
        <Button variant="outlined" size="small" className={classes.copyButton} onClick={() => copy(mcpUrl(base))}>Copiar</Button>
      </div>
      <Typography variant="subtitle2" style={{ marginTop: 12 }}>Ferramentas e o que o token precisa</Typography>
      <ul style={{ margin: "4px 0 8px", paddingLeft: 20 }}>
        {MCP_TOOLS.map((t) => (
          <li key={t.name}><Typography variant="body2">{t.label}: <i>{labelOf(t.scope)}</i></Typography></li>
        ))}
      </ul>
      <Typography variant="body2" color="textSecondary">
        Gere um token acima só com o que o Claude vai usar e troque <b>COLE_SEU_TOKEN_AQUI</b> pelo token. Não cole o token em conversas.
      </Typography>
      {blocks.map((b) => (
        <div key={b.title} style={{ marginTop: 12 }}>
          <Typography variant="subtitle2">{b.title}</Typography>
          <div className={classes.copyRow}>
            <div className={classes.code} style={{ flex: 1, minWidth: 0 }}>{b.text}</div>
            <Button variant="outlined" size="small" className={classes.copyButton} onClick={() => copy(b.text)}>Copiar</Button>
          </div>
        </div>
      ))}
    </Paper>
  );
};

// The old single token (before the tokens per integration) has full access to the API, of every polo. It stays accepted while an
// integration may use it; "Usado em" says where, so it can be replaced by a token per integration and then turned off.
const LegacyToken = () => {
  const classes = useStyles();
  const [state, setState] = useState(null);
  const [token, setToken] = useState("");
  const [show, setShow] = useState(false);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    api.get("/api-tokens/legacy").then(({ data }) => setState(data)).catch(() => setFailed(true));
    api.get("/settings").then(({ data }) => { const row = (data || []).find((x) => x.key === "userApiToken"); setToken((row && row.value) || ""); }).catch(() => undefined);
  }, []);
  const change = async (enabled) => {
    try { const { data } = await api.put("/api-tokens/legacy", { enabled }); setState(data); toast.success(enabled ? "Token antigo ligado." : "Token antigo desligado."); } catch (err) { toastError(err); }
  };
  if (failed) return <Paper className={classes.paper} variant="outlined"><Typography variant="body2" color="error">Não foi possível ler o token antigo.</Typography></Paper>;
  if (!state) return null;
  const routes = state.usage && state.usage.routes ? Object.entries(state.usage.routes).sort((a, b) => b[1].count - a[1].count).slice(0, 4) : [];
  return (
    <Paper className={classes.paper} variant="outlined">
      <Typography variant="h6">Token antigo</Typography>
      <Typography variant="body2" color="textSecondary" gutterBottom>
        Acesso total, a todos os polos. Troque por um token por integração (acima) e depois desligue este. Último uso: {state.lastUsedAt ? new Date(state.lastUsedAt).toLocaleString("pt-BR") : "nunca registrado"}.
        {routes.length > 0 && <> Usado em: {routes.map(([route, u]) => `${route} (${u.count}×)`).join(", ")}.</>}
      </Typography>
      {token && (
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center", margin: "8px 0" }}>
          <TextField size="small" variant="outlined" label="Token" value={token} type={show ? "text" : "password"} InputProps={{ readOnly: true }} style={{ flex: "1 1 260px" }} />
          <Button variant="outlined" style={{ height: 40 }} onClick={() => setShow((v) => !v)}>{show ? "Ocultar" : "Mostrar"}</Button>
          <Button variant="outlined" style={{ height: 40 }} onClick={() => { navigator.clipboard.writeText(token).then(() => toast.success("Token copiado."), () => toast.error("Não foi possível copiar.")); }}>Copiar</Button>
        </div>
      )}
      <FormControlLabel control={<Switch color="primary" checked={!!state.enabled} onChange={(e) => { const v = e.target.checked; change(v); }} />} label={state.enabled ? "Aceito pela API" : "Desligado: a API recusa este token"} />
    </Paper>
  );
};

// WHO READS THE CONVERSATIONS (services/ReadingServices): the system's own AI, or OpenBot through the API (GET /api/v1/leituras) with the
// system's AI reading only what it leaves waiting. The counts show how much each one read and the tokens OpenBot saved.
const ReadingsCard = () => {
  const classes = useStyles();
  const [cfg, setCfg] = useState(null);
  const [failed, setFailed] = useState(false);
  const [saving, setSaving] = useState(false);
  const load = () => api.get("/readings/settings").then(({ data }) => { setCfg(data); setFailed(false); }).catch(() => setFailed(true));
  useEffect(() => { load(); }, []);
  const save = async (patch) => {
    setSaving(true);
    try {
      const { data } = await api.put("/readings/settings", patch);
      setCfg(data);
      toast.success("Configuração salva.");
    } catch (err) {
      toastError(err);
    } finally {
      setSaving(false);
    }
  };
  if (failed) return (<Paper className={classes.paper}><Typography>Não foi possível carregar as leituras.</Typography><Button size="small" onClick={load}>Tentar de novo</Button></Paper>);
  if (!cfg) return <Paper className={classes.paper}><Typography variant="body2">Carregando as leituras…</Typography></Paper>;
  const s = cfg.summary || { byWho: {} };
  return (
    <Paper className={classes.paper}>
      <Typography variant="h6">Leituras das conversas</Typography>
      <Typography variant="body2" color="textSecondary" style={{ margin: "4px 0 12px" }}>
        A leitura das conversas copiadas do WhatsApp, do resultado de cada venda e a revisão diária dos consultores. Com o OpenBot, ele pega as
        conversas pela API (escopo "Fazer as leituras de conversas"), com o texto pseudonimizado (nome, telefone, CPF, e-mail e números trocados por marcadores), e a IA do sistema lê só o que ficar esperando. A leitura nunca matricula ninguém: a matrícula encontrada vai para "Matrícula a confirmar", para uma pessoa confirmar.
      </Typography>
      <FormControlLabel
        control={<Switch color="primary" checked={cfg.enabled !== false} disabled={saving} onChange={(e) => { const on = e.target.checked; save({ enabled: on }); }} />}
        label={cfg.enabled !== false ? "Leituras ligadas" : "Leituras desligadas: nenhuma conversa é lida"}
        style={{ marginBottom: 8 }}
      />
      <div style={{ display: "flex", flexWrap: "wrap", gap: 12, alignItems: "flex-start" }}>
        <TextField select size="small" variant="outlined" label="Quem faz as leituras" value={cfg.provider} disabled={saving} onChange={(e) => save({ provider: e.target.value })} style={{ minWidth: 260 }}>
          <MenuItem value="sistema">IA do sistema (modelo mais barato)</MenuItem>
          <MenuItem value="openbot">OpenBot pela API</MenuItem>
        </TextField>
        {cfg.provider === "openbot" && (
          <TextField select size="small" variant="outlined" label="IA do sistema lê o que esperar mais de" value={cfg.waitHours} disabled={saving} onChange={(e) => save({ waitHours: Number(e.target.value) })} style={{ minWidth: 260 }}>
            {[1, 3, 6, 12, 24].map((h) => <MenuItem key={h} value={h}>{h} {h === 1 ? "hora" : "horas"}</MenuItem>)}
          </TextField>
        )}
        <TextField select size="small" variant="outlined" label="Limite por dia da IA do sistema" value={cfg.maxPerDay} disabled={saving} onChange={(e) => save({ maxPerDay: Number(e.target.value) })} style={{ minWidth: 220 }}>
          {[0, 50, 100, 300, 600, 1000].map((n) => <MenuItem key={n} value={n}>{n === 0 ? "Desligada" : `${n} leituras`}</MenuItem>)}
        </TextField>
      </div>
      <Typography variant="body2" style={{ marginTop: 12 }}>
        Na fila: {s.pending || 0} · feitas pela IA do sistema: {s.byWho.sistema || 0} · pelo OpenBot: {s.byWho.openbot || 0}
        {s.tokensSaved ? ` · cerca de ${Number(s.tokensSaved).toLocaleString("pt-BR")} tokens economizados` : ""}
      </Typography>
    </Paper>
  );
};

const Webhooks = () => {
  const classes = useStyles();
  const [events, setEvents] = useState([]);

  useEffect(() => {
    api.get("/webhooks-config/events").then(({ data }) => setEvents(data));
  }, []);

  return (
    <MainContainer>
      <MainHeader>
        <Title>API & Webhooks</Title>
      </MainHeader>
      <div className={classes.wrap}>
        <ApiTokens />
        <OperateByClaude />
        <LegacyToken />
        <ReadingsCard />
        <div style={{ minHeight: 360, display: "flex", flexDirection: "column" }}>
          <CrudPage
            embedded
            title="Webhooks de saída"
            endpoint="/webhooks-config"
            addLabel="Novo webhook"
            emptyText="Nenhum webhook. Cadastre uma URL para receber eventos em tempo real (integração com CRM, n8n, Zapier…)."
            mapIn={(r) => { let events = []; try { events = JSON.parse(r.events || "[]"); } catch (e) { /* a value saved in another shape */ } return { ...r, events: Array.isArray(events) ? events : [] }; }}
            fields={[
              { name: "name", label: "Nome", required: true },
              { name: "url", label: "URL (https://…)", required: true },
              { name: "secret", label: "Segredo (assina o payload com HMAC SHA-256)", type: "password" },
              {
                name: "events",
                label: "Eventos",
                type: "multiselect",
                default: ["*"],
                options: [{ value: "*", label: "Todos os eventos (menos note.created, que se marca à parte)" }, ...events.map((e) => ({ value: e, label: e }))],
              },
              { name: "active", label: "Ativo", type: "switch", default: true },
            ]}
            columns={[
              { header: "Nome", field: "name" },
              { header: "URL", render: (r) => <span style={{ wordBreak: "break-all" }}>{r.url}</span> },
              {
                header: "Último envio",
                render: (r) =>
                  r.lastAt
                    ? `${format(parseISO(r.lastAt), "dd/MM HH:mm")} · ${r.lastError ? `erro (${r.lastError})` : `HTTP ${r.lastStatus}`}`
                    : "—",
              },
              {
                header: "Ativo",
                render: (r) => (r.active && r.pausedUntil && new Date(r.pausedUntil) > new Date()
                  ? <span style={{ color: "#b45309", fontWeight: 600 }} title={`Falhou ${r.failStreak} vezes seguidas: as entregas esperam e ele volta sozinho.`}>Pausado até {format(parseISO(r.pausedUntil), "HH:mm")}</span>
                  : r.active ? "Sim" : "Não"),
              },
            ]}
            rowActions={(r, reload) => (
              <>
              {r.pausedUntil && new Date(r.pausedUntil) > new Date() && (
                <Button size="small" style={{ textTransform: "none" }} onClick={async () => {
                  try { await api.post(`/webhooks-config/${r.id}/resume`); toast.success("Webhook retomado: as entregas que esperavam saem agora."); } catch (err) { toastError(err); }
                  reload();
                }}>Retomar agora</Button>
              )}
              <IconButton
                size="small"
                title="Enviar evento de teste"
                onClick={async () => {
                  try {
                    const { data } = await api.post(`/webhooks-config/${r.id}/test`);
                    toast.success(`Resposta HTTP ${data.status}`);
                  } catch (err) {
                    toastError(err);
                  }
                  reload();
                }}
              >
                <PlayArrow />
              </IconButton>
              </>
            )}
          />
        </div>
      </div>
    </MainContainer>
  );
};

export default Webhooks;
