import React, { useCallback, useEffect, useState } from "react";
import { toast } from "react-toastify";
import { Button, FormControlLabel, InputAdornment, Switch, TextField, Typography, makeStyles } from "@material-ui/core";
import { Copy, ExternalLink } from "lucide-react";

import api from "../../services/api";
import toastError from "../../errors/toastError";
import { ErrorState } from "../../components/ui";
import { SetCard, Fields, SaveBar } from "./ui";

// Configurações > Captação, the administrator's part: the Meta Conversions API (built switched off) and the public page
// "Descubra quantas matérias você aproveita" (/aproveitamento, also off until the owner turns it on).
const useStyles = makeStyles((theme) => ({
  hint: { fontSize: 12.5, color: theme.palette.text.secondary, lineHeight: 1.5 },
  row: { display: "flex", gap: theme.spacing(1), alignItems: "center", flexWrap: "wrap" },
  status: { display: "inline-flex", alignItems: "center", gap: 6, fontSize: 13, fontWeight: 600 },
  dot: { width: 9, height: 9, borderRadius: "50%", flex: "none" },
  list: { display: "grid", gap: 0, minWidth: 0 },
  event: { display: "flex", gap: 10, alignItems: "flex-start", padding: "8px 0", borderTop: theme.border ? theme.border.divider : "1px solid rgba(0,0,0,.08)", flexWrap: "wrap", minWidth: 0 },
  mono: { fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace", fontSize: 12.5, wordBreak: "break-all" },
  err: { fontSize: 12.5, color: "#dc2626", wordBreak: "break-word", flexBasis: "100%" },
  link: { fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace", fontSize: 12.5, background: theme.palette.action.hover, borderRadius: 8, padding: "8px 10px", wordBreak: "break-all", flex: "1 1 240px", minWidth: 0 },
}));

const STATUS = {
  sent: { label: "Enviado", color: "#16a34a" },
  pending: { label: "Na fila", color: "#f59e0b" },
  sending: { label: "Enviando", color: "#0693e3" },
  failed: { label: "Falhou", color: "#dc2626" },
  expired: { label: "Expirou", color: "#6b7280" },
};
const when = (d) => (d ? new Date(d).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }) : "");
const brl = (v) => (v === null || v === undefined ? "" : Number(v).toLocaleString("pt-BR", { style: "currency", currency: "BRL" }));
const copy = (text) => { try { navigator.clipboard.writeText(text); toast.success("Link copiado."); } catch (e) { toast.error("Não foi possível copiar."); } };

// loads one admin endpoint with its loading and error states
const useLoad = (url) => {
  const [data, setData] = useState(null);
  const [failed, setFailed] = useState(false);
  const load = useCallback(() => {
    setFailed(false);
    api.get(url).then(({ data: d }) => setData(d)).catch((e) => { toastError(e); setFailed(true); });
  }, [url]);
  useEffect(() => { load(); }, [load]);
  return { data, setData, failed, load };
};

const MetaConversions = () => {
  const c = useStyles();
  const { data, setData, failed, load } = useLoad("/capture/meta-capi");
  const [dataset, setDataset] = useState(null);
  const [token, setToken] = useState("");
  const [show, setShow] = useState(false);
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);

  if (failed && !data) return <SetCard title="Avisar a Meta das matrículas"><ErrorState compact title="Não foi possível carregar." onRetry={load} /></SetCard>;
  if (!data) return <SetCard title="Avisar a Meta das matrículas"><Typography className={c.hint}>Carregando...</Typography></SetCard>;
  const datasetValue = dataset === null ? data.datasetId || "" : dataset;
  const dirty = datasetValue.trim() !== (data.datasetId || "") || !!token.trim();
  const put = async (body, ok) => {
    setBusy(true);
    try {
      const { data: d } = await api.put("/capture/meta-capi", body);
      setData(d);
      setDataset(null);
      setToken("");
      toast.success(ok);
    } catch (e) { toastError(e); }
    setBusy(false);
  };
  const save = () => put({ datasetId: datasetValue.trim(), ...(token.trim() ? { token: token.trim() } : {}) }, "Salvo.");
  const toggle = (e) => { const checked = e.target.checked; put({ enabled: checked }, checked ? "Envio para a Meta ligado." : "Envio para a Meta desligado."); };
  const test = async () => {
    setBusy(true);
    try {
      const { data: ev } = await api.post("/capture/meta-capi/test", { testEventCode: code.trim() });
      if (ev.status === "sent") toast.success("Evento de teste enviado. Confira na aba Testar eventos da Meta.");
      else toast.error(`A Meta recusou o teste: ${ev.lastError || "sem motivo informado"}`);
      load();
    } catch (e) { toastError(e); }
    setBusy(false);
  };
  const state = data.ready ? { label: "Ligado: as matrículas vão para a Meta", color: "#16a34a" }
    : data.enabled ? { label: "Ligado, mas falta o código ou o token: nada é enviado", color: "#f59e0b" }
    : { label: "Desligado: nada é enviado", color: "#6b7280" };
  return (
    <SetCard
      title="Avisar a Meta das matrículas"
      sub="Quando alguém que chegou por um anúncio de clique para o WhatsApp se matricula, a Meta recebe o evento Purchase com o valor da taxa (e o evento Lead quando a pessoa chega). Assim os anúncios aprendem quem matricula."
      right={<span className={c.status}><span className={c.dot} style={{ background: state.color }} />{state.label}</span>}
    >
      <div className={c.hint}>
        Vai para a Meta só o código do clique do anúncio e, quando a pessoa deu consentimento, o telefone e o e-mail embaralhados (hash SHA-256), nunca o nome, o CPF ou o número aberto. Cada matrícula é enviada uma vez só.
      </div>
      <Fields>
        <TextField size="small" variant="outlined" label="Código do conjunto de dados" value={datasetValue} onChange={(e) => { const v = e.target.value; setDataset(v); }}
          inputProps={{ inputMode: "numeric", maxLength: 25 }} placeholder="Ex.: 123456789012345" InputLabelProps={{ shrink: true }} helperText="No Gerenciador de Eventos da Meta, em Configurações do conjunto de dados." />
        <TextField size="small" variant="outlined" label={data.hasToken ? "Token (já salvo; cole só para trocar)" : "Token de acesso"} type={show ? "text" : "password"} value={token}
          onChange={(e) => { const v = e.target.value; setToken(v); }} autoComplete="new-password" placeholder={data.hasToken ? "••••••••" : "EAAB..."} InputLabelProps={{ shrink: true }}
          helperText="Gerado em Configurações > API de Conversões. Fica guardado protegido."
          InputProps={{ endAdornment: <InputAdornment position="end"><Button size="small" onClick={() => setShow((v) => !v)}>{show ? "Ocultar" : "Mostrar"}</Button></InputAdornment> }} />
      </Fields>
      <SaveBar dirty={dirty} busy={busy} onSave={save} onDiscard={() => { setDataset(null); setToken(""); }} />
      <FormControlLabel
        control={<Switch color="primary" checked={!!data.enabled} disabled={busy} onChange={toggle} />}
        label="Enviar as matrículas para a Meta"
      />
      <div className={c.row}>
        <TextField size="small" variant="outlined" label="Código de teste" value={code} onChange={(e) => { const v = e.target.value; setCode(v); }}
          placeholder="TEST12345" InputLabelProps={{ shrink: true }} style={{ flex: "1 1 200px", minWidth: 0 }} />
        <Button variant="outlined" onClick={test} disabled={busy || !code.trim() || !data.datasetId || !data.hasToken} style={{ height: 40 }}>Enviar evento de teste</Button>
      </div>
      <div className={c.hint}>O código de teste fica na aba Testar eventos do Gerenciador de Eventos. O teste não precisa do envio ligado e não entra nos relatórios.</div>
      <Typography style={{ fontWeight: 700, fontSize: 14, marginTop: 4 }}>Últimos eventos</Typography>
      {data.events.length === 0 ? (
        <div className={c.hint}>Nenhum evento ainda. Eles aparecem aqui quando um lead de anúncio se matricula com o envio ligado.</div>
      ) : (
        <div className={c.list}>
          {data.events.map((e) => {
            const s = STATUS[e.status] || { label: e.status, color: "#6b7280" };
            return (
              <div key={e.id} className={c.event}>
                <span className={c.status} style={{ minWidth: 92 }}><span className={c.dot} style={{ background: s.color }} />{s.label}</span>
                <span style={{ flex: "1 1 180px", minWidth: 0 }}>
                  <b>{e.eventName === "Purchase" ? "Matrícula" : "Lead"}</b>{e.test ? " (teste)" : ""} · <span className={c.mono}>{e.eventId}</span>
                  {e.value !== null && e.eventName === "Purchase" ? ` · ${brl(e.value)}` : ""}
                </span>
                <span className={c.hint}>{when(e.sentAt || e.createdAt)}{e.attempts > 1 ? ` · ${e.attempts} tentativas` : ""}</span>
                {e.lastError && e.status !== "sent" && <span className={c.err}>{e.lastError}</span>}
              </div>
            );
          })}
        </div>
      )}
    </SetCard>
  );
};

const Aproveitamento = () => {
  const c = useStyles();
  const { data, setData, failed, load } = useLoad("/capture/aproveitamento");
  const [form, setForm] = useState(null);
  const [busy, setBusy] = useState(false);

  if (failed && !data) return <SetCard title="Página de aproveitamento de disciplinas"><ErrorState compact title="Não foi possível carregar." onRetry={load} /></SetCard>;
  if (!data) return <SetCard title="Página de aproveitamento de disciplinas"><Typography className={c.hint}>Carregando...</Typography></SetCard>;
  const f = form || { dailyCap: String(data.dailyCap), template: data.template || "", templateLanguage: data.templateLanguage || "pt_BR" };
  const dirty = f.dailyCap !== String(data.dailyCap) || f.template !== (data.template || "") || f.templateLanguage !== (data.templateLanguage || "pt_BR");
  const set = (k) => (e) => { const v = e.target.value; setForm((cur) => ({ ...(cur || f), [k]: v })); };
  const put = async (body, ok) => {
    setBusy(true);
    try { const { data: d } = await api.put("/capture/aproveitamento", body); setData(d); setForm(null); toast.success(ok); } catch (e) { toastError(e); }
    setBusy(false);
  };
  const url = `${window.location.origin}/aproveitamento`;
  return (
    <SetCard
      title="Página de aproveitamento de disciplinas"
      sub="“Descubra quantas matérias você aproveita”: quem já tem uma graduação ou quer transferir envia o histórico em PDF, vira lead com a origem Análise de aproveitamento, a análise curricular é feita na hora e o consultor recebe uma tarefa para enviar o resultado."
    >
      <FormControlLabel
        control={<Switch color="primary" checked={!!data.enabled} disabled={busy} onChange={(e) => { const checked = e.target.checked; put({ enabled: checked }, checked ? "Página publicada." : "Página fora do ar."); }} />}
        label={data.enabled ? "Página no ar" : "Página fora do ar (ninguém consegue abrir)"}
      />
      <div className={c.row}>
        <span className={c.link}>{url}</span>
        <Button size="small" variant="outlined" startIcon={<Copy size={14} />} onClick={() => copy(url)} style={{ height: 34 }}>Copiar link</Button>
        <Button size="small" startIcon={<ExternalLink size={14} />} component="a" href={url} target="_blank" rel="noopener noreferrer" style={{ height: 34 }}>Abrir</Button>
      </div>
      <div className={c.hint}>
        Hoje: {data.today} {data.today === 1 ? "envio" : "envios"}. Limites: {data.phoneDailyMax} por WhatsApp por dia, poucos por endereço de internet por hora, arquivo só em PDF de até {data.maxFileMb} MB.
        A pessoa aceita o uso dos dados (LGPD) antes de enviar.
      </div>
      <Fields>
        <TextField size="small" variant="outlined" label="Máximo de envios por dia (todos)" type="number" value={f.dailyCap} onChange={set("dailyCap")} inputProps={{ min: 1, max: 1000 }} InputLabelProps={{ shrink: true }} />
        <TextField size="small" variant="outlined" label="Modelo de confirmação (opcional)" value={f.template} onChange={set("template")} placeholder="nome_do_modelo" InputLabelProps={{ shrink: true }}
          helperText="Modelo aprovado do número oficial, com no máximo {{1}} = primeiro nome. Sem ele, ninguém recebe mensagem automática." />
      </Fields>
      <SaveBar dirty={dirty} busy={busy} onSave={() => put({ dailyCap: Number(f.dailyCap), template: f.template.trim(), templateLanguage: f.templateLanguage }, "Salvo.")} onDiscard={() => setForm(null)} />
    </SetCard>
  );
};

const Captacao = () => (
  <>
    <Aproveitamento />
    <MetaConversions />
  </>
);

export default Captacao;
