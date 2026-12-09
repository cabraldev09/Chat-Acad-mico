import React, { useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { toast } from "react-toastify";
import { Link } from "react-router-dom";
import { Button, Checkbox, CircularProgress, FormControlLabel, MenuItem, TextField } from "@material-ui/core";
import { RefreshCw, Send, Plus, Trash2, X } from "lucide-react";

import api from "../../services/api";
import openSocket from "../../services/socket-io";
import toastError from "../../errors/toastError";
import IconAction from "../../components/IconAction";
import { confirmDialog } from "../../components/ConfirmDialog";
import { AuthContext } from "../../context/Auth/AuthContext";
import { isStrictAdmin } from "../../utils/access";
import { SectionCard } from "../../components/ui";

// Configurações → Modelos da Meta: the templates of the official WhatsApp account by department, with their status (updated live), the
// recommended pack (written as notices for Utility, the cheapest paid category; the Meta may still move one to Marketing), and a form to create a new one with its
// department, where it is used and up to 3 quick-reply buttons.
const card = { border: "1px solid var(--line)", borderRadius: "var(--radius-card)", background: "var(--surface)", padding: 20, minWidth: 0 };
// the ink of each state (styles/ui.css): never colour alone, the label is always written
const INK = { won: "var(--ink-won)", warn: "var(--ink-warn)", lost: "var(--ink-lost)", info: "var(--ink-info)", violet: "var(--c-violet)" };
const groupTitle = { margin: 0, fontSize: 13.5, fontWeight: 600, color: "var(--text-2)" };
const hint = { fontSize: 13, color: "var(--text-2)", lineHeight: 1.5 };

const STATUS = {
  APPROVED: ["Aprovado", INK.won],
  PENDING: ["Em análise", INK.warn],
  IN_APPEAL: ["Em recurso", INK.warn],
  REJECTED: ["Recusado", INK.lost],
  PAUSED: ["Pausado", INK.lost],
  DISABLED: ["Desativado", INK.lost],
};
// the category the Meta gave each template (it decides, even when the template is sent as Utility): it sets the price of each send
const CATEGORY = {
  UTILITY: ["Utilidade", INK.info, "Categoria de aviso: a mais barata das pagas, e grátis dentro das 24 h."],
  MARKETING: ["Marketing", INK.warn, "A Meta classificou como Marketing: cada envio custa mais que Utilidade."],
  AUTHENTICATION: ["Autenticação", INK.violet, "Categoria de códigos de acesso."],
};
const CategoryBadge = ({ category }) => {
  if (!category) return null;
  const [label, color, title] = CATEGORY[category] || [category, "var(--text-2)", ""];
  return <span title={title} style={{ display: "inline-block", fontSize: 12, fontWeight: 700, color, background: `color-mix(in srgb, ${color} 9%, transparent)`, borderRadius: 999, padding: "2px 9px", whiteSpace: "nowrap" }}>{label}</span>;
};
const USE = { abertura: "Abertura do departamento (fora das 24 h)", aviso: "Aviso do sistema", campanha: "Campanhas" };
const DEPT_ORDER = ["atendimento", "tutoria", "relacionamento", "financeiro"];

const Badge = ({ status }) => {
  const [label, color] = STATUS[status] || [status || "Não enviado", "var(--text-2)"];
  return <span style={{ display: "inline-block", fontSize: 12, fontWeight: 700, color, border: `1px solid ${color}`, borderRadius: 999, padding: "1px 8px", whiteSpace: "nowrap" }}>{label}</span>;
};

// how the person sees it on WhatsApp: the text with the examples filled in and the buttons under it
const Bubble = ({ body, examples = [], buttons = [] }) => {
  const text = String(body || "").replace(/\{\{(\d+)\}\}/g, (m, n) => examples[Number(n) - 1] || m);
  return (
    <div style={{ background: "var(--surface-2)", borderRadius: 10, padding: 10, display: "grid", gap: 4, maxWidth: 520 }}>
      <div style={{ background: "var(--surface)", borderRadius: "10px 10px 10px 2px", padding: "8px 10px", fontSize: 13.5, whiteSpace: "pre-wrap", overflowWrap: "anywhere", border: "1px solid var(--line)" }}>{text || <i style={{ opacity: .6 }}>Texto do modelo</i>}</div>
      {buttons.filter(Boolean).map((b, i) => <div key={i} style={{ background: "var(--surface)", borderRadius: 10, padding: "6px 10px", textAlign: "center", fontSize: 13, fontWeight: 600, color: "var(--accent)" }}>{b}</div>)}
    </div>
  );
};

const Row = ({ t, onRemove }) => (
  <div style={{ border: "1px solid var(--line)", borderRadius: 10, padding: "10px 12px", minWidth: 0, display: "grid", gap: 4 }}>
    <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
      <span style={{ fontFamily: "ui-monospace, monospace", fontSize: 12.5, fontWeight: 600, wordBreak: "break-all", flex: "1 1 160px" }}>{t.name}</span>
      <Badge status={t.status} />
      <CategoryBadge category={t.category} />
      {onRemove && <IconAction title="Remover da conta da Meta" onClick={() => onRemove(t.name)}><Trash2 size={15} /></IconAction>}
    </div>
    {(t.purpose || t.use) && <div style={{ fontSize: 13 }}>{t.purpose}{t.use ? <span style={{ color: "var(--text-2)" }}>{t.purpose ? " · " : ""}{USE[t.use] || t.use}</span> : null}</div>}
    {t.category === "MARKETING" && <div style={{ fontSize: 12.5, color: INK.warn }}>A Meta enquadrou como Marketing: cada envio custa mais. Para voltar a Utilidade, reescreva como aviso (sem convite nem oferta) e envie com outro nome.</div>}
    {t.result && <div style={{ fontSize: 12.5, color: /^enviado|^já existe/.test(t.result) ? INK.won : INK.lost }}>Envio: {t.result}</div>}
    {t.reason && <div style={{ fontSize: 13, color: INK.lost }}>Motivo da Meta: {t.reason}</div>}
    {t.body && <div style={{ ...hint, overflowWrap: "anywhere" }}>{t.body}</div>}
    {t.buttons && t.buttons.length > 0 && <div style={hint}>Botões: {t.buttons.join(" · ")}</div>}
  </div>
);

const paramsIn = (body) => {
  const nums = (String(body || "").match(/\{\{(\d+)\}\}/g) || []).map((m) => Number(m.replace(/\D/g, "")));
  return nums.length ? Math.max(...nums) : 0;
};
const EMPTY = { name: "", body: "", examples: [], department: "atendimento", use: "campanha", purpose: "", buttons: [], billet: false, footer: "", approvedText: "", approvedBy: "", approvedAt: "" };
// ESP-021: the templates of the slips (MODELOS.md v2, Comercial). Only a draft to start from: it is submitted with the text the owner approved.
const BILLET_KINDS = [["mensal", "Boleto do mês"], ["lembrete", "Vence hoje"], ["cobranca", "Mensalidade em aberto"], ["confirmacao", "Confirmação do número (sem PDF)"]];

// where each approved template is used by the system (filled by itself when a pack template is approved; can be changed here)
const IN_USE = [
  ["atendimento_template_name", "Atendimento: retomar a conversa (fora das 24 h)", "{{1}} = nome do lead, {{2}} = quem escreve"],
  ["tutoria_template_name", "Tutoria: retomar a conversa (fora das 24 h)", "{{1}} = nome do aluno, {{2}} = quem escreve"],
  ["boas_vindas_template_name", "Matrícula confirmada: contato da tutoria", "{{1}} = nome, {{2}} = curso, {{3}} = tutor, {{4}} = número"],
  ["relacionamento_template_name", "Retenção: retomar a conversa (fora das 24 h)", "{{1}} = nome do aluno, {{2}} = quem escreve"],
  ["rematricula_template_name", "Retenção: prazo de rematrícula", "{{1}} = nome, {{2}} = curso, {{3}} = fim do prazo"],
];

export default function MetaTemplates({ values, save }) {
  const { user } = useContext(AuthContext) || {};
  // ESP-021, 3C: only the administrator creates, submits and removes templates on the official account; the coordination reads the list
  const admin = isStrictAdmin(user);
  const [billetDrafts, setBilletDrafts] = useState(null);
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  // an automatic refresh that failed: the list on screen may be old (said, with "try again")
  const [stale, setStale] = useState(false);
  const [busy, setBusy] = useState(false);
  const [sending, setSending] = useState(false);
  const [draft, setDraft] = useState(EMPTY);
  // the answer of the last pack send, shown on each template (what was sent, what already existed, what the Meta refused)
  const [packResults, setPackResults] = useState({});
  const quiet = useRef(false);
  const [checkedAt, setCheckedAt] = useState(null);

  // manual: the "Atualizar" button says it worked (or why not) and keeps the list on screen when it fails
  const load = useCallback(async (silent, manual) => {
    if (!silent) setBusy(true);
    try {
      const { data: d } = await api.get("/meta/templates");
      setData(d);
      setError("");
      setStale(false);
      setCheckedAt(new Date());
      if (manual) toast.success("Lista atualizada com a Meta.");
      if (d.linked && d.linked.length) toast.success(`Aprovado e já em uso: ${d.linked.join(", ")}.`);
    } catch (err) {
      if (manual) { toastError(err); setStale(true); } else if (!silent) setError(err?.response?.data?.error || err?.response?.data?.message || "Não foi possível ler os modelos na Meta.");
      else setStale(true);
    }
    if (!silent) setBusy(false);
  }, []);
  useEffect(() => { load(); }, [load]);
  // live: the server tells when a template was created, removed, approved or refused; while one is under review, ask again every 30 s
  useEffect(() => {
    const socket = openSocket();
    socket.on("metaTemplates", () => { if (!quiet.current) load(true); });
    return () => socket.disconnect();
  }, [load]);
  const reviewing = (data?.templates || []).some((t) => t.status === "PENDING" || t.status === "IN_APPEAL");
  useEffect(() => {
    if (!reviewing) return undefined;
    const t = setInterval(() => { if (document.visibilityState === "visible") load(true); }, 30000);
    return () => clearInterval(t);
  }, [reviewing, load]);

  const missing = (data?.pack || []).filter((p) => !p.created);
  const sendPack = async () => {
    setSending(true);
    quiet.current = true;
    try {
      const { data: d } = await api.post("/meta/templates/pack", {}, { timeout: 180000 });
      setPackResults(Object.fromEntries((d.results || []).map((r) => [r.name, r.result])));
      const failed = (d.results || []).filter((r) => !/^enviado|^já existe/.test(r.result));
      if (failed.length) toast.warn(`Alguns modelos não foram aceitos: ${failed.map((f) => f.name).join(", ")}. Veja o motivo na lista.`);
      else toast.success("Modelos enviados. A Meta costuma responder em minutos; o status muda aqui sozinho.");
      await load(true);
    } catch (err) {
      toastError(err);
      // the Meta may have taken some before the error: the list says what really is there
      await load(true);
    }
    quiet.current = false;
    setSending(false);
  };

  const n = paramsIn(draft.body);
  // the Meta refuses a text that starts or ends with a variable (the same rule the server checks)
  const edge = /^[\s\p{P}]*\{\{\d+\}\}/u.test(draft.body.trim()) || /\{\{\d+\}\}[\s\p{P}]*$/u.test(draft.body.trim());
  const examples = useMemo(() => Array.from({ length: n }, (_, i) => draft.examples[i] || ""), [n, draft.examples]);
  const create = async () => {
    setSending(true);
    quiet.current = true;
    try {
      const { billet, footer, approvedText, approvedBy, approvedAt, ...rest } = draft;
      await api.post("/meta/templates", { ...rest, examples, buttons: draft.buttons.filter((b) => b.trim()), ...(billet ? { billet: true, footer, approvedText, approvedBy, approvedAt, header: draft.header || null, buttons: [] } : {}) });
      toast.success("Modelo enviado para análise da Meta, na categoria Utilidade.");
      setDraft(EMPTY);
      await load(true);
    } catch (err) { toastError(err); }
    quiet.current = false;
    setSending(false);
  };
  const remove = async (name) => {
    if (!(await confirmDialog({ title: "Remover o modelo da Meta?", message: `${name} sai da conta da Meta. Isso não pode ser desfeito.`, confirmText: "Remover", tone: "danger" }))) return;
    try { await api.delete(`/meta/templates/${name}`); toast.success("Modelo removido."); await load(true); } catch (err) { toastError(err); }
  };

  if (error) {
    return <SectionCard title="Modelos da Meta" error={error} errorText="Confira em Conexões se há um número da API oficial com o token salvo e a conta do WhatsApp (WABA) informada." onRetry={() => load()} />;
  }
  if (!data) return <SectionCard title="Modelos da Meta" description="Lendo os modelos na Meta." loading />;

  const departments = data.departments || {};
  const packNames = new Set((data.pack || []).map((p) => p.name));
  const byDept = DEPT_ORDER.map((d) => [d, (data.templates || []).filter((t) => t.department === d)]);
  const others = (data.templates || []).filter((t) => !t.department);

  return (
    <div style={{ display: "grid", gap: 16, minWidth: 0 }}>
      {stale && (
        <div role="alert" style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", padding: "8px 12px", borderRadius: 10, border: "1px solid var(--note-warn-line)", background: "var(--note-warn-bg)", color: "var(--note-warn-text)", fontSize: 13 }}>
          <span style={{ flex: "1 1 220px" }}>Não foi possível atualizar agora: a lista pode estar desatualizada.</span>
          <Button size="small" variant="outlined" onClick={() => load()}>Tentar de novo</Button>
        </div>
      )}
      <div style={card}>
        <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", marginBottom: 8 }}>
          <h3 style={{ margin: 0, fontWeight: 600, fontSize: 15, flex: "1 1 220px" }}>Pacote recomendado</h3>
          {checkedAt && <span style={{ fontSize: 12, color: "var(--text-2)" }}>Conferido às {checkedAt.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}</span>}
          <Button size="small" variant="outlined" onClick={() => load(false, true)} disabled={busy || sending} startIcon={<RefreshCw size={14} className={busy ? "ui-spin" : undefined} />}>{busy ? "Atualizando..." : "Atualizar"}</Button>
          {admin && (
            <Button size="small" variant="contained" color="primary" onClick={sendPack} disabled={sending || !missing.length} startIcon={sending ? <CircularProgress size={14} color="inherit" /> : <Send size={14} />}>
              {sending ? `Enviando ${missing.length}...` : missing.length ? `Enviar ${missing.length} para a Meta` : "Todos enviados"}
            </Button>
          )}
        </div>
        {sending && <div role="status" style={{ ...hint, marginBottom: 8, color: "var(--accent)" }}>Enviando para a Meta. Leva alguns segundos; o resultado de cada modelo aparece abaixo.</div>}
        <div style={hint}>
          Modelos por departamento, escritos como aviso para a categoria <b>Utilidade</b> (a mais barata). A Meta pode mudar a categoria por conta própria: quando ela passa um modelo para Marketing, ele aparece marcado aqui, porque cada envio fica mais caro. Quem já está conversando com a equipe não recebe "Olá" de novo: o modelo começa pelo nome e diz o que continua. Os de abertura têm botões de resposta, que reabrem a conversa gratuita de 24 horas. Ao ser aprovado, cada um passa a ser usado sozinho no lugar certo.
        </div>
        <div style={{ display: "grid", gap: 14, marginTop: 12 }}>
          {DEPT_ORDER.map((d) => {
            const items = (data.pack || []).filter((p) => p.department === d);
            if (!items.length) return null;
            return (
              <div key={d} style={{ display: "grid", gap: 8 }}>
                <h4 style={groupTitle}>{departments[d] || d}</h4>
                {items.map((p) => {
                  const t = (data.templates || []).find((x) => x.name === p.name);
                  return <Row key={p.name} t={{ ...p, status: t?.status, reason: t?.reason, category: t?.category || p.category, result: packResults[p.name] }} />;
                })}
              </div>
            );
          })}
        </div>
      </div>

      {values && save && (
        <div style={card}>
          <h3 style={{ margin: "0 0 4px", fontWeight: 600, fontSize: 15 }}>Em uso</h3>
          <div style={hint}>Qual modelo aprovado o sistema usa em cada momento. Os do pacote entram aqui sozinhos quando a Meta aprova.</div>
          <div style={{ display: "grid", gap: 10, marginTop: 12 }}>
            {IN_USE.map(([key, label, params]) => {
              const current = values[key] || "";
              const approved = (data.templates || []).filter((t) => t.status === "APPROVED").map((t) => t.name);
              const options = Array.from(new Set([...approved, ...(current ? [current] : [])]));
              return (
                <div key={key} style={{ display: "flex", gap: 10, alignItems: "flex-start", flexWrap: "wrap" }}>
                  <div style={{ flex: "1 1 240px", minWidth: 0 }}>
                    <div style={{ fontSize: 13.5, fontWeight: 600 }}>{label}</div>
                    <div style={hint}>{params}</div>
                  </div>
                  <TextField select size="small" variant="outlined" label="Modelo" value={current} onChange={(e) => save(key, e.target.value)} style={{ flex: "1 1 220px", maxWidth: 320 }}>
                    <MenuItem value="">Nenhum (não envia fora das 24 h)</MenuItem>
                    {options.map((o) => <MenuItem key={o} value={o}>{o}{approved.includes(o) ? "" : " (não aprovado)"}</MenuItem>)}
                  </TextField>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {!admin && <div style={{ ...card, ...hint }}>Só o administrador cria, envia e remove modelos na conta oficial. Aqui você acompanha a lista e o status de cada um.</div>}
      {admin && <div style={card}>
        <h3 style={{ margin: "0 0 4px", fontWeight: 600, fontSize: 15 }}>Criar modelo</h3>
        <div style={hint}>Um aviso sobre algo que a pessoa já tem com a instituição (matrícula, solicitação, documento, boleto, prazo), sem oferta nem desconto: é o que a Meta aceita como Utilidade. Use {"{{1}}"}, {"{{2}}"}... para o que muda de pessoa para pessoa e dê um exemplo de cada.</div>
        <div style={{ display: "grid", gap: 12, gridTemplateColumns: "repeat(auto-fit, minmax(280px, 1fr))", marginTop: 12, alignItems: "start" }}>
          <div style={{ display: "grid", gap: 10, minWidth: 0 }}>
            <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
              <TextField select size="small" variant="outlined" label="Departamento" value={draft.department} onChange={(e) => setDraft({ ...draft, department: e.target.value })} style={{ flex: "1 1 180px" }}>
                {DEPT_ORDER.map((d) => <MenuItem key={d} value={d}>{departments[d] || d}</MenuItem>)}
              </TextField>
              <TextField select size="small" variant="outlined" label="Usar em" value={draft.use} onChange={(e) => setDraft({ ...draft, use: e.target.value })} style={{ flex: "1 1 180px" }}>
                {Object.entries(USE).map(([k, l]) => <MenuItem key={k} value={k}>{l}</MenuItem>)}
              </TextField>
            </div>
            <FormControlLabel style={{ margin: 0 }} control={<Checkbox color="primary" size="small" checked={!!draft.billet} onChange={async (e) => {
              const on = e.target.checked;
              setDraft({ ...draft, billet: on, buttons: on ? [] : draft.buttons });
              if (on && !billetDrafts) { try { const { data: d } = await api.get("/billet-settings"); setBilletDrafts(d.templateDrafts || {}); } catch (err) { setBilletDrafts({}); } }
            }} />} label="Modelo de boleto (área Boletos): com o texto aprovado pelo dono" />
            {draft.billet && (
              <div style={{ display: "grid", gap: 8, padding: 10, border: "1px dashed var(--line-strong)", borderRadius: 10 }}>
                <div style={hint}>Comece de um rascunho do setor de boletos. A Meta pede um PDF de exemplo no cabeçalho: o CRM manda um boleto <b>fictício</b>, nunca o de um aluno.</div>
                <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                  {BILLET_KINDS.map(([k, label]) => {
                    const d = billetDrafts && billetDrafts[k];
                    return <Button key={k} size="small" variant="outlined" disabled={!d} onClick={() => setDraft({ ...draft, name: { mensal: "boleto_mensalidade_v1", lembrete: "boleto_vence_hoje_v1", cobranca: "mensalidade_em_aberto_v1", confirmacao: "confirmacao_contato_financeiro_v1" }[k], body: d.body, examples: d.examples, footer: d.footer || "", header: k === "confirmacao" ? null : "DOCUMENT", department: "atendimento", use: "aviso", purpose: `Boletos: ${label}` })}>{label}</Button>;
                  })}
                </div>
                <div style={hint}>Cabeçalho: {draft.header === "DOCUMENT" ? "documento (PDF do boleto)" : "nenhum"}</div>
                <TextField size="small" variant="outlined" label="Rodapé (até 60 letras)" value={draft.footer} inputProps={{ maxLength: 60 }} onChange={(e) => setDraft({ ...draft, footer: e.target.value })} />
                <TextField multiline minRows={3} variant="outlined" label="Texto aprovado pelo dono (igual ao texto do modelo)" value={draft.approvedText} onChange={(e) => setDraft({ ...draft, approvedText: e.target.value })} />
                <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                  <TextField size="small" variant="outlined" label="Aprovado por" value={draft.approvedBy} onChange={(e) => setDraft({ ...draft, approvedBy: e.target.value.slice(0, 120) })} style={{ flex: "1 1 180px" }} />
                  <TextField size="small" variant="outlined" type="date" label="Aprovado em" InputLabelProps={{ shrink: true }} value={draft.approvedAt} onChange={(e) => setDraft({ ...draft, approvedAt: e.target.value })} style={{ flex: "1 1 160px" }} />
                </div>
                {draft.approvedText.trim() && draft.approvedText.replace(/\s+/g, " ").trim() !== draft.body.replace(/\s+/g, " ").trim() && <div style={{ ...hint, color: INK.lost }}>O texto do modelo precisa ser exatamente o texto aprovado pelo dono.</div>}
              </div>
            )}
            <TextField size="small" variant="outlined" label="Nome (letras minúsculas e _)" value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, "_") })} />
            <TextField size="small" variant="outlined" label="Para que serve (só para a equipe)" value={draft.purpose} onChange={(e) => setDraft({ ...draft, purpose: e.target.value.slice(0, 120) })} />
            <TextField multiline minRows={3} variant="outlined" label="Texto" value={draft.body} onChange={(e) => setDraft({ ...draft, body: e.target.value })} placeholder="Sobre a sua solicitação, {{1}}: o curso {{2}} continua em aberto. Para seguir, é só responder." />
            {examples.length > 0 && (
              <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                {examples.map((ex, i) => (
                  <TextField key={i} size="small" variant="outlined" label={`Exemplo de {{${i + 1}}}`} value={ex} style={{ flex: "1 1 140px" }}
                    onChange={(e) => { const next = [...examples]; next[i] = e.target.value; setDraft({ ...draft, examples: next }); }} />
                ))}
              </div>
            )}
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
              {draft.buttons.map((b, i) => (
                <span key={i} style={{ display: "inline-flex", alignItems: "center" }}>
                  <TextField size="small" variant="outlined" label={`Botão ${i + 1}`} value={b} inputProps={{ maxLength: 25 }} style={{ width: 170 }}
                    onChange={(e) => setDraft({ ...draft, buttons: draft.buttons.map((x, k) => (k === i ? e.target.value : x)) })} />
                  <IconAction title="Remover botão" onClick={() => setDraft({ ...draft, buttons: draft.buttons.filter((_, k) => k !== i) })}><X size={15} /></IconAction>
                </span>
              ))}
              {!draft.billet && draft.buttons.length < 3 && <Button size="small" variant="text" color="primary" startIcon={<Plus size={14} />} onClick={() => setDraft({ ...draft, buttons: [...draft.buttons, ""] })}>{draft.buttons.length ? "Outro botão" : "Adicionar botões de resposta"}</Button>}
            </div>
            <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
              <span style={hint}>Utilidade · português (Brasil)</span>
              <span style={{ flex: 1 }} />
              <Button size="small" variant="contained" color="primary" startIcon={<Send size={14} />} onClick={create}
                disabled={sending || edge || !draft.name.trim() || !draft.body.trim() || examples.some((x) => !x.trim()) || (draft.billet && (!draft.approvedText.trim() || !draft.approvedBy.trim() || !draft.approvedAt || draft.approvedText.replace(/\s+/g, " ").trim() !== draft.body.replace(/\s+/g, " ").trim()))}>{sending ? "Enviando..." : "Enviar para análise"}</Button>
            </div>
          </div>
          <div style={{ display: "grid", gap: 6, minWidth: 0 }}>
            <div style={{ fontSize: 13, fontWeight: 700 }}>Como a pessoa vê</div>
            <Bubble body={draft.body} examples={examples} buttons={draft.buttons} />
            {edge && <div style={{ ...hint, color: INK.lost }}>A Meta não aceita variável no começo nem no fim do texto. Comece e termine com palavras, por exemplo: "Matrícula confirmada, {"{{1}}"}: ...".</div>}
            {/^\s*(ol[áa]|oi)\b/i.test(draft.body) && draft.use !== "campanha" && <div style={{ ...hint, color: INK.warn }}>Quem já conversa com a equipe estranha um "Olá" no meio do processo: comece pelo nome ({"{{1}}"}, ...).</div>}
            {/(desconto|promo|oferta|gr[áa]tis|imperd[íi]vel|últimas vagas)/i.test(draft.body) && <div style={{ ...hint, color: INK.lost }}>Palavras de oferta fazem a Meta recusar como Utilidade.</div>}
          </div>
        </div>
      </div>}

      <div style={card}>
        <h3 style={{ margin: "0 0 10px", fontWeight: 600, fontSize: 15 }}>Todos os modelos da conta</h3>
        <div style={{ display: "grid", gap: 14 }}>
          {byDept.map(([d, items]) => items.length > 0 && (
            <div key={d} style={{ display: "grid", gap: 8 }}>
              <h4 style={groupTitle}>{departments[d] || d}</h4>
              {items.map((t) => <Row key={`${t.name}-${t.language}`} t={t} onRemove={!admin || packNames.has(t.name) ? null : remove} />)}
            </div>
          ))}
          {others.length > 0 && (
            <div style={{ display: "grid", gap: 8 }}>
              <h4 style={groupTitle}>Sem departamento (modelos antigos)</h4>
              {others.map((t) => <Row key={`${t.name}-${t.language}`} t={t} onRemove={admin ? remove : null} />)}
            </div>
          )}
          {!(data.templates || []).length && <div style={hint}>Nenhum modelo na conta ainda.</div>}
        </div>
        <div style={{ ...hint, marginTop: 8 }}>Para os modelos saírem nas campanhas e na abertura de conversas, o envio precisa estar autorizado em <Link to="/configuracoes?secao=envio" style={{ color: "var(--brand)", fontWeight: 600 }}>Envio fora das 24 horas</Link>.</div>
      </div>
    </div>
  );
}
