import React, { useCallback, useContext, useEffect, useMemo, useState } from "react";
import { toast } from "react-toastify";
import { Button, IconButton, MenuItem, Switch, TextField, Typography } from "@material-ui/core";
import { Pencil, Plus, RefreshCw, Trash2 } from "lucide-react";

import api from "../../services/api";
import toastError from "../../errors/toastError";
import { confirmDialog } from "../../components/ConfirmDialog";
import { Skeleton } from "../../components/ui";
import { WhatsAppsContext } from "../../context/WhatsApp/WhatsAppsContext";
import useUiV2 from "../../hooks/useUiV2";
import { EventFilters, EventSelect, eventsFor, triggerSummary, useTriggerLists } from "./TriggerFields";

// The start block of an automation: when it begins. A message of the person (the first one, a keyword or any message while no flow is
// running), only by hand (a trigger, another flow, the test), or an event of the system. The events are the triggers of always (the same
// table, controller and checks), linked to this automation and edited here.
const MODES = [
  ["first_message", "Mensagem recebida: primeira mensagem da conversa"],
  ["keyword", "Mensagem recebida: palavra-chave"],
  ["any_message", "Mensagem recebida: qualquer mensagem sem fluxo em andamento"],
  ["manual", "Execução manual: só por gatilho, outro fluxo ou teste"],
  ["event", "Um acontecimento do sistema"],
];
const HELP = {
  first_message: "Começa na primeira mensagem de uma conversa nova. Uma palavra-chave de outra automação tem prioridade.",
  keyword: "Começa quando a mensagem contém uma das palavras. Tem prioridade sobre as outras entradas.",
  any_message: "Começa com qualquer mensagem quando nenhuma automação está em andamento na conversa, no máximo uma vez a cada 10 minutos por conversa. Palavra-chave e primeira mensagem de outras automações têm prioridade.",
  manual: "Não começa sozinha pela mensagem. Outra automação (bloco Chamar fluxo), um gatilho ou o botão Testar a começam.",
  event: "Começa quando o acontecimento escolhido acontece, na conversa aberta da pessoa. O mesmo gatilho não repete na mesma conversa em menos de 10 minutos.",
};

// "Quando: ..." on the start card, for the entry by message
export const entrySummary = (entry) => {
  const type = entry && entry.type === "any" ? "first_message" : entry && entry.type;
  if (type === "keyword") return `Quando: a mensagem tem ${(entry.keywords || []).join(", ") || "a palavra-chave"}`;
  if (type === "any_message") return "Quando: chega qualquer mensagem sem fluxo em andamento";
  if (type === "manual") return "Só por gatilho, outro fluxo ou teste";
  return "Quando: a primeira mensagem da conversa chega";
};

const entryMode = (entry) => (entry && entry.type === "any" ? "first_message" : (entry && entry.type) || "first_message");

// the whole summary: the entry by message and the active triggers of this automation
export const startSummaryOf = (entry, triggers, events, lists) => {
  const on = (triggers || []).filter((t) => t.active);
  const byEvent = on.length ? `${triggerSummary(on[0], events, lists)}${on.length > 1 ? ` e mais ${on.length - 1}` : ""}` : "";
  if (entryMode(entry) === "manual") return byEvent || entrySummary(entry);
  return byEvent ? `${entrySummary(entry)} · ${byEvent.replace(/^Quando: /, "ou ")}` : entrySummary(entry);
};

// The link for ads, Instagram and printed material: it opens the WhatsApp of the number with a message that has the keyword, so the
// person lands straight in this bot (the number is typed here: the official API does not tell the number in a readable form)
export const AdLink = ({ keyword }) => {
  const [phone, setPhone] = useState("");
  const digits = phone.replace(/\D/g, "");
  const full = digits.length === 10 || digits.length === 11 ? `55${digits}` : digits;
  const text = `Quero conhecer os cursos ${/sested/i.test(keyword) ? "da SESTED" : `(${keyword})`}`;
  const link = full.length >= 12 && keyword ? `https://wa.me/${full}?text=${encodeURIComponent(text)}` : "";
  return (
    <div style={{ marginTop: 10, padding: "10px 12px", borderRadius: 10, border: "1px solid var(--border)", minWidth: 0 }}>
      <div style={{ fontWeight: 600, fontSize: 13.5 }}>Link para anúncios</div>
      <TextField fullWidth size="small" variant="outlined" margin="dense" label="Número do WhatsApp do fluxo (com DDD)" value={phone} onChange={(ev) => { const { value } = ev.target; setPhone(value); }} placeholder="(69) 99999-0000" />
      {link ? (
        <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
          <code style={{ fontSize: 12, overflowWrap: "anywhere", flex: "1 1 180px", minWidth: 0 }}>{link}</code>
          <Button size="small" variant="outlined" onClick={() => (navigator.clipboard ? navigator.clipboard.writeText(link) : Promise.reject(new Error("x"))).then(() => toast.success("Link copiado.")).catch(() => toast.error("Não foi possível copiar. Selecione o link e copie."))}>Copiar</Button>
        </div>
      ) : <div style={{ fontSize: 12.5, opacity: 0.75 }}>A mensagem já leva a palavra-chave: quem tocar no link cai direto neste fluxo.</div>}
    </div>
  );
};

// "Webhook recebido": the secret address another system posts to. Only its hash is kept on the server, so the full address shows only
// right after it is made (when the trigger is saved, or with "Gerar novo endereço", which stops the old one)
export const HOOK_EVENT = "webhook.received";
export const HookAddress = ({ trigger, url, onNew }) => {
  const [busy, setBusy] = useState(false);
  const ready = trigger.hook && trigger.hook.ready;
  const made = ready && trigger.hook.createdAt ? new Date(trigger.hook.createdAt).toLocaleDateString("pt-BR") : "";
  const generate = async () => {
    if (ready && !(await confirmDialog({ title: "Gerar um novo endereço?", message: "O endereço atual para de funcionar na hora. Atualize o outro sistema com o novo.", confirmText: "Gerar novo endereço" }))) return;
    setBusy(true);
    try {
      const { data } = await api.post(`/automation-triggers/${trigger.id}/hook-token`);
      onNew(data && data.hookUrl);
      toast.success("Endereço novo gerado. Copie agora: ele não aparece de novo.");
    } catch (e) { toastError(e); }
    setBusy(false);
  };
  const copy = () => (navigator.clipboard ? navigator.clipboard.writeText(url) : Promise.reject(new Error("x")))
    .then(() => toast.success("Endereço copiado."))
    .catch(() => toast.error("Não foi possível copiar. Selecione o endereço e copie."));
  return (
    <div style={{ display: "grid", gap: 6, padding: "8px 10px", borderRadius: 10, border: "1px solid var(--border, rgba(127,140,160,.3))", minWidth: 0 }}>
      <div style={{ fontWeight: 600, fontSize: 13 }}>Endereço do webhook</div>
      {url ? (
        <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap", minWidth: 0 }}>
          <code style={{ fontSize: 12, overflowWrap: "anywhere", flex: "1 1 180px", minWidth: 0 }}>{url}</code>
          <Button size="small" variant="outlined" onClick={copy}>Copiar</Button>
        </div>
      ) : (
        <Typography variant="caption" color="textSecondary">
          {ready ? `Endereço gerado em ${made}. Por segurança, ele só aparece quando é gerado. Se perdeu, gere um novo.` : "Ainda sem endereço. Gere um para o outro sistema usar."}
        </Typography>
      )}
      <Typography variant="caption" color="textSecondary">
        Envie um POST com JSON: {"{"}"phone": "11999990000", "nome": "Ana", "baseLegal": "consentimento"{"}"}. Outros campos viram {"{{webhook.campo}}"}. Sem base legal, o lead é criado e nenhuma mensagem sai.
      </Typography>
      <div><Button size="small" variant="outlined" startIcon={<RefreshCw size={14} />} disabled={busy} onClick={generate}>Gerar novo endereço</Button></div>
    </div>
  );
};

// one trigger of this automation being created or edited: the event and its filters
const TriggerForm = ({ trigger, events, lists, busy, onSave, onCancel }) => {
  const [event, setEvent] = useState(trigger ? trigger.event : "");
  const [config, setConfig] = useState(trigger ? trigger.config || {} : {});
  const def = events.find((e) => e.key === event);
  return (
    <div style={{ border: "1px solid rgba(127,140,160,.35)", borderRadius: 12, padding: 10, marginTop: 6, minWidth: 0 }}>
      <EventSelect id="start-event" label="Acontecimento" events={events} value={event} onChange={(v) => { setEvent(v); setConfig({}); }} />
      <EventFilters event={def} config={config} onChange={setConfig} lists={lists} idPrefix="start" />
      <div style={{ display: "flex", gap: 8, justifyContent: "flex-end", flexWrap: "wrap", marginTop: 8 }}>
        <Button size="small" variant="outlined" color="secondary" onClick={onCancel}>Cancelar</Button>
        <Button size="small" variant="contained" color="primary" disabled={busy || !def} onClick={() => onSave(def, config)}>Salvar o gatilho</Button>
      </div>
    </div>
  );
};

const StartTrigger = ({ flow, onSaved, onSummary, autoNew = false }) => {
  const { whatsApps } = useContext(WhatsAppsContext) || {};
  const connections = (whatsApps || []).filter((w) => ["whatsapp", "whatsapp_cloud", undefined].includes(w.channel));
  const uiV2 = useUiV2("automacoes");
  const { events, lists, eventsFailed, reloadEvents } = useTriggerLists();
  const [mode, setMode] = useState(entryMode(flow.entry));
  const [touched, setTouched] = useState(false);
  const [keywords, setKeywords] = useState((flow.entry.keywords || []).join(", "));
  const [whatsappId, setWhatsappId] = useState(flow.whatsappId || "");
  const [triggers, setTriggers] = useState(null);
  const [failed, setFailed] = useState(false);
  const [editing, setEditing] = useState(autoNew ? {} : null); // null | {} (new) | trigger
  const [busy, setBusy] = useState(false);
  // the addresses of the webhook triggers made in this visit (the server shows each one once)
  const [hookUrls, setHookUrls] = useState({});

  const load = useCallback(() => {
    setFailed(false);
    return api.get("/automation-triggers")
      .then(({ data }) => setTriggers((Array.isArray(data) ? data : []).filter((t) => Number(t.flowId) === Number(flow.id))))
      .catch(() => setFailed(true));
  }, [flow.id]);
  useEffect(() => { load(); }, [load]);

  // a flow that starts only by hand and has triggers starts by "an event of the system"
  useEffect(() => {
    if (!touched && triggers && triggers.length && entryMode(flow.entry) === "manual") setMode("event");
  }, [triggers, touched, flow.entry]);
  useEffect(() => { if (autoNew) setMode("event"); }, [autoNew]);

  // the start card says when the automation begins
  const summary = useMemo(() => (triggers ? startSummaryOf(flow.entry, triggers, events, lists) : ""), [triggers, events, lists, flow.entry]);
  useEffect(() => { if (onSummary && summary) onSummary(summary); }, [summary, onSummary]);

  const wantedEntry = () => (["event", "manual"].includes(mode) ? { type: "manual", keywords: [] } : { type: mode, keywords: mode === "keyword" ? keywords.split(",").map((k) => k.trim()).filter(Boolean) : [] });
  const entryChanged = () => {
    const want = wantedEntry();
    const now = flow.entry || {};
    return want.type !== entryMode(now) || (want.type === "keyword" && want.keywords.join(",") !== (now.keywords || []).join(",")) || String(whatsappId || "") !== String(flow.whatsappId || "");
  };
  const saveEntry = async (quiet) => {
    const body = { entry: wantedEntry(), whatsappId: whatsappId || null };
    try {
      const { data } = await api.put(`/flows/${flow.id}`, body);
      onSaved({ ...(data || {}), entry: (data && data.entry) || body.entry, whatsappId: body.whatsappId });
      if (!quiet) toast.success("Início salvo.");
      return true;
    } catch (e) { toastError(e); return false; }
  };

  const saveTrigger = async (def, config) => {
    setBusy(true);
    try {
      const { data } = editing && editing.id
        ? await api.put(`/automation-triggers/${editing.id}`, { event: def.key, config })
        : await api.post("/automation-triggers", { name: def.label, event: def.key, flowId: flow.id, config });
      if (data && data.hookUrl) setHookUrls((cur) => ({ ...cur, [data.id]: data.hookUrl }));
      toast.success("Gatilho salvo.");
      setEditing(null);
      await load();
      // started by an event, the automation no longer starts by the message as well
      if (mode === "event" && entryMode(flow.entry) !== "manual") await saveEntry(true);
    } catch (e) { toastError(e); }
    setBusy(false);
  };
  const toggle = async (t) => { try { await api.put(`/automation-triggers/${t.id}`, { active: !t.active }); load(); } catch (e) { toastError(e); } };
  const remove = async (t) => {
    if (!(await confirmDialog({ title: `Excluir o gatilho “${t.name}”?`, message: "A automação não é apagada; só deixa de começar por este acontecimento.", confirmText: "Excluir", tone: "danger" }))) return;
    try { await api.delete(`/automation-triggers/${t.id}`); toast.success("Gatilho excluído."); load(); } catch (e) { toastError(e); }
  };

  const offered = eventsFor(events, uiV2, editing && editing.event).filter((e) => !e.noFlow);
  const pickMode = (v) => {
    setTouched(true);
    setMode(v);
    if (v === "event" && triggers && !triggers.length) setEditing({});
  };

  return (
    <div style={{ display: "grid", gap: 6, minWidth: 0 }}>
      <b style={{ fontSize: 14 }}>Quando esta automação começa</b>
      <TextField id="start-mode" select fullWidth size="small" variant="outlined" margin="dense" label="Começa quando" value={mode} onChange={(e) => pickMode(e.target.value)} InputLabelProps={{ shrink: true }}>
        {MODES.map(([k, l]) => <MenuItem key={k} value={k}>{l}</MenuItem>)}
      </TextField>
      <Typography variant="caption" color="textSecondary">{HELP[mode]}</Typography>
      {mode === "keyword" && (
        <>
          <TextField id="start-keywords" fullWidth size="small" variant="outlined" margin="dense" label="Palavras-chave" value={keywords} onChange={(e) => { const { value } = e.target; setTouched(true); setKeywords(value); }} placeholder="bolsa, desconto, valor" helperText="Separe por vírgula. Vale quando a mensagem contém uma delas." InputLabelProps={{ shrink: true }} />
          {keywords.trim() && <AdLink keyword={keywords.split(",")[0].trim()} />}
        </>
      )}
      {["first_message", "keyword", "any_message"].includes(mode) && (
        <TextField id="start-connection" select fullWidth size="small" variant="outlined" margin="dense" label="Conexão" value={whatsappId} onChange={(e) => { const { value } = e.target; setTouched(true); setWhatsappId(value); }} InputLabelProps={{ shrink: true }}>
          <MenuItem value="">Todas as conexões</MenuItem>
          {connections.map((c) => <MenuItem key={c.id} value={c.id}>{c.name}</MenuItem>)}
        </TextField>
      )}
      {mode !== "event" && entryChanged() && (
        <div style={{ display: "flex", justifyContent: "flex-end" }}>
          <Button size="small" variant="contained" color="primary" onClick={() => saveEntry(false)}>Salvar o início</Button>
        </div>
      )}
      {mode === "event" && !editing && entryChanged() && triggers && triggers.length > 0 && (
        <div style={{ display: "flex", justifyContent: "flex-end" }}>
          <Button size="small" variant="contained" color="primary" onClick={() => saveEntry(false)}>Salvar o início</Button>
        </div>
      )}

      <b style={{ fontSize: 13, marginTop: 10 }}>Gatilhos desta automação</b>
      {failed && (
        <div role="alert" style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap", fontSize: 13 }}>
          Não foi possível carregar os gatilhos.
          <Button size="small" startIcon={<RefreshCw size={14} />} onClick={load}>Tentar de novo</Button>
        </div>
      )}
      {eventsFailed && (
        <div role="alert" style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap", fontSize: 13 }}>
          Não foi possível carregar os acontecimentos.
          <Button size="small" startIcon={<RefreshCw size={14} />} onClick={reloadEvents}>Tentar de novo</Button>
        </div>
      )}
      {!triggers && !failed && <div aria-busy="true" aria-label="Carregando os gatilhos" style={{ display: "grid", gap: 6 }}><Skeleton height={36} /><Skeleton height={36} /></div>}
      {triggers && !triggers.length && !editing && <Typography variant="caption" color="textSecondary">Nenhum gatilho. Escolha “Um acontecimento do sistema” para a automação começar sozinha quando algo acontecer no sistema.</Typography>}
      {(triggers || []).map((t) => (editing && editing.id === t.id ? (
        <TriggerForm key={t.id} trigger={t} events={offered} lists={lists} busy={busy} onSave={saveTrigger} onCancel={() => setEditing(null)} />
      ) : (
        <div key={t.id} style={{ display: "grid", gap: 6, minWidth: 0 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 4, border: "1px solid rgba(127,140,160,.3)", borderRadius: 10, padding: "4px 6px", minWidth: 0 }}>
          <Switch size="small" color="primary" checked={!!t.active} onChange={() => toggle(t)} inputProps={{ "aria-label": `${t.active ? "Pausar" : "Ligar"} o gatilho ${t.name}` }} />
          <span style={{ flex: 1, minWidth: 0, fontSize: 13, overflowWrap: "anywhere", opacity: t.active ? 1 : 0.6 }}>{triggerSummary(t, events, lists)}</span>
          <IconButton size="small" aria-label={`Editar o gatilho ${t.name}`} onClick={() => setEditing(t)}><Pencil size={15} /></IconButton>
          <IconButton size="small" aria-label={`Excluir o gatilho ${t.name}`} onClick={() => remove(t)}><Trash2 size={15} /></IconButton>
        </div>
        {t.event === HOOK_EVENT && <HookAddress trigger={t} url={hookUrls[t.id]} onNew={(u) => { setHookUrls((cur) => ({ ...cur, [t.id]: u })); load(); }} />}
        </div>
      )))}
      {editing && !editing.id && <TriggerForm events={offered} lists={lists} busy={busy} onSave={saveTrigger} onCancel={() => setEditing(null)} />}
      {!editing && triggers && <Button size="small" variant="outlined" startIcon={<Plus size={15} />} onClick={() => { setEditing({}); setTouched(true); if (!["first_message", "keyword", "any_message"].includes(mode)) setMode("event"); }} style={{ justifySelf: "start" }}>Adicionar acontecimento</Button>}
    </div>
  );
};

export default StartTrigger;
