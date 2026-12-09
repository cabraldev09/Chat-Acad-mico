import React, { useContext, useEffect, useState } from "react";
import { toast } from "react-toastify";
import useUiV2 from "../../hooks/useUiV2";
import { Button, Checkbox, CircularProgress, FormControlLabel, IconButton, MenuItem, Switch, TextField, Typography } from "@material-ui/core";
import { Paperclip, Plus, Trash2, X } from "lucide-react";

import NumberField from "../../components/NumberField";
import api from "../../services/api";
import toastError from "../../errors/toastError";
import { AuthContext } from "../../context/Auth/AuthContext";
import { isManager } from "../../utils/access";
import { ACTION_LABEL, ACTIONS_V2, BLOCKS, DELAY_MAX, DELAY_MIN, DELAY_UNITS, FIELD_ACTIONS, MEDIA_ACCEPT, MEDIA_RULES, TRANSFER_LABEL, delayParts, delayPatch, delaySecondsOf, mediaKindOf, mediaProblem, newId } from "./nodes";
import StageInspector, { CommercialInspector } from "./StageInspector";
import { stageOptions } from "./stageOptions";
import { LinkButtonsFields, linkButtonsProblem } from "../../components/LinkButtonsEditor";

const FIELDS = [
  ["nome", "Nome (vai para o cadastro do lead)"], ["email", "E-mail (vai para o cadastro)"], ["cidade", "Cidade (vai para o cadastro)"],
  ["curso", "Curso de interesse (vai para o cadastro)"], ["modalidade", "Modalidade (vai para o cadastro)"], ["forma_ingresso", "Forma de ingresso (vai para o cadastro)"],
  ["semestre_transferencia", "Semestre da transferência (vai para o cadastro)"],
  ["tipo_curso", "Tipo de curso: graduação, técnico, técnico por competência ou pós (vai para o cadastro)"],
  ["escolaridade", "Formação (vai para o cadastro)"], ["primeira_graduacao", "É a primeira graduação: Sim ou Não (vai para o cadastro)"],
];
const CONDITION_FIELDS = [
  ["hours", "Horário de atendimento"], ["tag", "Etiquetas do lead"], ["lead.course", "Curso do lead"], ["lead.polo", "Polo do lead"], ["lead.stage", "Etapa do funil"],
  ["var:polo", "Polo escolhido neste fluxo"], ["lead.city", "Cidade do lead"], ["lead.source", "Origem do lead"], ["channel", "Canal da conversa"], ["message", "Última mensagem da pessoa"],
];
// A3 (ui_v2_automacoes): conditions on the conversation and its lead, each with its fixed answers
const CONDITION_FIELDS_V2 = [
  ["ticket.window", "Janela de 24 h da conversa (API oficial)"], ["ticket.attendant", "A conversa tem atendente"], ["ticket.status", "Situação da conversa"],
  ["ticket.queue", "Fila da conversa"], ["lead.owner", "O lead tem responsável"],
];
// conditions with fixed answers shown to everyone (not only with the key ui_v2_automacoes)
const CONDITION_FIELDS_MORE = [["message.media", "A última mensagem tem anexo"], ["lead.exists", "O lead existe no CRM"]];
const ALWAYS_CHOICES = ["message.media", "lead.exists"];
const CONDITION_CHOICES = {
  "message.media": [["yes", "Sim"], ["no", "Não"]],
  "lead.exists": [["yes", "Sim"], ["no", "Não"]],
  "ticket.window": [["open", "Aberta"], ["closed", "Fechada"]],
  "ticket.attendant": [["yes", "Sim"], ["no", "Não"]],
  "ticket.status": [["open", "Em atendimento"], ["pending", "Aguardando"], ["closed", "Finalizada"]],
  "lead.owner": [["yes", "Sim"], ["no", "Não"]],
};
const OPS = [
  ["eq", "é igual a"], ["neq", "é diferente de"], ["contains", "contém"], ["notcontains", "não contém"], ["starts", "começa com"], ["in", "é um de (separe por vírgula)"],
  ["gt", "é maior que (número)"], ["lt", "é menor que (número)"], ["empty", "está vazio"], ["notempty", "não está vazio"],
];
const METHODS = ["GET", "POST", "PUT", "PATCH", "DELETE"];
const MAX_ROWS = 10;
const keyOnly = (v) => String(v || "").replace(/[^\w]/g, "").slice(0, 40);
const VALIDATE = [["text", "Texto livre"], ["email", "E-mail"], ["phone", "Telefone"], ["number", "Número"]];

// every field gets its own id, so its label is tied to it (screen readers read the name of the field)
let fieldSeq = 0;
const T = (props) => {
  const [id] = useState(() => { fieldSeq += 1; return `insp-${fieldSeq}`; });
  return <TextField id={id} fullWidth size="small" variant="outlined" margin="dense" InputLabelProps={{ shrink: true }} {...props} />;
};

const Section = ({ children }) => <div style={{ display: "grid", gap: 4 }}>{children}</div>;

// the vocabulary of the text blocks
const VarsHint = () => (
  <Typography variant="caption" color="textSecondary">
    Variáveis: {"{{primeiro_nome}}"}, {"{{nome}}"}, {"{{responsavel}}"}, {"{{telefone}}"}, {"{{email}}"}, {"{{data_hoje}}"} e o nome de qualquer resposta guardada, como {"{{curso}}"}. Campo personalizado do lead: {"{{lead.cf_codigo}}"}.
  </Typography>
);

// the custom fields of the lead (Configurações do CRM) as variables of the flow: "cf_<code>"
const customFieldsOf = (lists) => ((lists && lists.leadFields) || []).filter((f) => f.active !== false && f.code);
const TASK_TYPES = [["outro", "Outro"], ["ligar", "Ligação"], ["whatsapp", "WhatsApp"], ["email", "E-mail"], ["visita", "Visita"], ["proposta", "Proposta"], ["documentos", "Documentos"], ["matricula", "Matrícula"]];
const PRIORITIES = [["normal", "Normal"], ["high", "Alta"], ["low", "Baixa"]];
const HM = /^([01]\d|2[0-3]):[0-5]\d$/;
// the address of a file of the block "Mensagem" (the same rule as the server)
export const mediaUrlProblem = (url) => (/^https:\/\/[^/{}\s?#@]+([/?#]|$)/i.test(String(url || "").trim()) ? "" : "O endereço precisa começar com https://, com as variáveis só depois do domínio.");

// the block "Modelo aprovado": an official connection, one of its approved templates and a text (with variables) for each {{n}}
export const TemplateInspector = ({ d, set, connections }) => {
  const official = (connections || []).filter((w) => w.channel === "whatsapp_cloud");
  const whatsappId = d.whatsappId || (official[0] ? official[0].id : null);
  const [list, setList] = useState(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (!whatsappId) return undefined;
    let alive = true;
    setList(null);
    setFailed(false);
    api.get("/campaigns/templates", { params: { whatsappId } })
      .then(({ data }) => { if (alive) setList((data && data.templates) || []); })
      .catch(() => { if (alive) { setList([]); setFailed(true); } });
    return () => { alive = false; };
  }, [whatsappId]);
  const params = rowsOf(d.params);
  const choose = (key) => {
    const t = (list || []).find((x) => `${x.name}|${x.language}` === key);
    if (!t) return;
    set({ name: t.name, language: t.language, body: t.body, params: Array.from({ length: t.params }, (_, i) => params[i] || (i === 0 ? "{{primeiro_nome}}" : "")) });
  };
  return (
    <Section>
      {!official.length && <Typography variant="caption" color="error">Nenhuma conexão da API oficial. O modelo só sai por uma conexão oficial; em outra, o fluxo segue pela saída “Falhou”.</Typography>}
      {official.length > 0 && (
        <T select label="Conexão oficial" value={whatsappId || ""} onChange={(e) => set({ whatsappId: Number(e.target.value) })} helperText="Só para ler a lista de modelos. Na conversa, o modelo sai pelo número dela.">
          {official.map((w) => <MenuItem key={w.id} value={w.id}>{w.name}</MenuItem>)}
        </T>
      )}
      {whatsappId && list === null && <CircularProgress size={18} aria-label="Carregando os modelos" />}
      {failed && <Typography variant="caption" color="error">Não foi possível ler os modelos da Meta agora. Tente de novo mais tarde.</Typography>}
      {list && !failed && !list.length && <Typography variant="caption" color="textSecondary">Esta conexão ainda não tem modelos aprovados.</Typography>}
      {list && list.length > 0 && (
        <T select label="Modelo" value={d.name ? `${d.name}|${d.language || "pt_BR"}` : ""} onChange={(e) => choose(e.target.value)}>
          {list.map((t) => <MenuItem key={`${t.name}|${t.language}`} value={`${t.name}|${t.language}`}>{t.name} · {t.language}</MenuItem>)}
        </T>
      )}
      {d.name && !(list || []).some((t) => t.name === d.name) && list && <Typography variant="caption" color="textSecondary">Modelo escolhido: {d.name} ({d.language || "pt_BR"}).</Typography>}
      {d.body && <Typography variant="body2" style={{ whiteSpace: "pre-wrap", background: "var(--surface-2, transparent)", border: "1px solid var(--line, rgba(127,140,160,.3))", borderRadius: 10, padding: 8 }}>{d.body}</Typography>}
      {params.map((p, i) => (
        <T key={i} label={`Variável {{${i + 1}}}`} value={p} onChange={(e) => { const v = e.target.value; set({ params: params.map((x, k) => (k === i ? v : x)) }); }} placeholder="{{primeiro_nome}}" />
      ))}
      <Typography variant="caption" color="textSecondary">Cada variável aceita texto e campos do fluxo, como {"{{primeiro_nome}}"}, {"{{curso}}"} ou {"{{responsavel}}"}. Vazia, vai um traço. Segue as regras das campanhas: não sai para quem pediu para sair nem para quem não tem consentimento. Se não sair, o fluxo segue por “Falhou” e o motivo fica em {"{{modelo_motivo}}"}.</Typography>
    </Section>
  );
};

// the block "Repetir para cada item"
export const LoopInspector = ({ d, set }) => (
  <Section>
    <T label="Variável com a lista" value={d.list || ""} onChange={(e) => set({ list: keyOnly(e.target.value) })} placeholder="cursos" />
    <T label="Guardar cada item em" value={d.saveTo || ""} onChange={(e) => set({ saveTo: keyOnly(e.target.value) })} placeholder="item" />
    <Typography variant="caption" color="textSecondary">
      A lista é uma variável do fluxo (por exemplo, o que uma Requisição de API devolveu), em JSON ou separada por vírgula, ponto e vírgula ou linha. Lê até 50 itens. Ligue a saída “Para cada item” aos blocos que usam {`{{${d.saveTo || "item"}}}`} (e {`{{${d.saveTo || "item"}_numero}}`}) e volte para este bloco no fim. Depois do último item, segue por “Terminou”.
    </Typography>
  </Section>
);

// a list of rows (headers, values to keep, operations) with a button to add and one to remove each
const rowsOf = (list) => (Array.isArray(list) ? list : []);

// the block "Requisição de API": method, address, headers, body and what to keep from the answer
export const ApiInspector = ({ d, set }) => {
  const method = String(d.method || "POST").toUpperCase();
  const headers = rowsOf(d.headers);
  const map = rowsOf(d.map);
  const patch = (key, list, i, change) => set({ [key]: list.map((x, k) => (k === i ? { ...x, ...change } : x)) });
  return (
    <Section>
      <div style={{ display: "grid", gridTemplateColumns: "110px minmax(0, 1fr)", gap: 6 }}>
        <T select label="Método" value={method} onChange={(e) => set({ method: e.target.value })}>
          {METHODS.map((m) => <MenuItem key={m} value={m}>{m}</MenuItem>)}
        </T>
        <T label="Endereço (https://…)" value={d.url || ""} onChange={(e) => set({ url: e.target.value })} placeholder="https://api.exemplo.com/alunos/{{cpf}}" />
      </div>
      <Typography variant="caption" color="textSecondary">Só endereços públicos. Variáveis como {"{{curso}}"} podem ir no caminho ou na consulta, depois do domínio.</Typography>

      <b style={{ fontSize: 13, marginTop: 8 }}>Cabeçalhos</b>
      {headers.map((h, i) => (
        <div key={i} style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr) minmax(0, 1fr) 34px", gap: 6, alignItems: "start" }}>
          <T label="Nome" value={h.name || ""} onChange={(e) => patch("headers", headers, i, { name: e.target.value.replace(/[^A-Za-z0-9-]/g, "") })} placeholder="Authorization" />
          <T label="Valor" type="password" autoComplete="new-password" value={h.value || ""} onChange={(e) => patch("headers", headers, i, { value: e.target.value })} />
          <IconButton size="small" aria-label="Tirar o cabeçalho" style={{ marginTop: 10 }} onClick={() => set({ headers: headers.filter((_, k) => k !== i) })}><Trash2 size={16} /></IconButton>
        </div>
      ))}
      {headers.length < MAX_ROWS && <Button size="small" variant="outlined" startIcon={<Plus size={15} />} onClick={() => set({ headers: [...headers, { name: "", value: "" }] })}>Adicionar cabeçalho</Button>}
      {headers.length > 0 && <Typography variant="caption" color="textSecondary">Os valores ficam guardados e aparecem escondidos. Para trocar uma chave, apague o valor e digite a nova.</Typography>}

      {!["GET", "DELETE"].includes(method) && (
        <>
          <T label="Corpo em JSON (opcional)" multiline rows={4} value={d.body || ""} onChange={(e) => set({ body: e.target.value })} placeholder={'{ "nome": "{{nome}}", "curso": "{{curso}}" }'} />
          <Typography variant="caption" color="textSecondary">Vazio, o bloco envia as respostas guardadas no fluxo. As variáveis vão entre aspas.</Typography>
        </>
      )}

      <b style={{ fontSize: 13, marginTop: 8 }}>Guardar da resposta</b>
      {map.map((m, i) => (
        <div key={i} style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr) minmax(0, 1fr) 34px", gap: 6, alignItems: "start" }}>
          <T label="Caminho na resposta" value={m.path || ""} onChange={(e) => patch("map", map, i, { path: e.target.value.replace(/\s/g, "") })} placeholder="dados.situacao" />
          <T label="Guardar em" value={m.field || ""} onChange={(e) => patch("map", map, i, { field: keyOnly(e.target.value) })} placeholder="situacao" />
          <IconButton size="small" aria-label="Tirar o valor" style={{ marginTop: 10 }} onClick={() => set({ map: map.filter((_, k) => k !== i) })}><Trash2 size={16} /></IconButton>
        </div>
      ))}
      {map.length < MAX_ROWS && <Button size="small" variant="outlined" startIcon={<Plus size={15} />} onClick={() => set({ map: [...map, { path: "", field: "" }] })}>Adicionar valor</Button>}
      <Typography variant="caption" color="textSecondary">
        O valor vira uma variável (use {"{{situacao}}"} nas mensagens ou em uma Condição) e, se for um campo do lead (curso, cidade…), vai para o cadastro. O código da resposta fica em {"{{api_status}}"}. Se o sistema não responder ou devolver erro, o fluxo segue pela saída “Deu erro”.
      </Typography>
    </Section>
  );
};

// the file of a message block: image, audio, video or document, sent through the same upload as the campaigns
export const MediaField = ({ media, onChange }) => {
  const [busy, setBusy] = useState(false);
  const pick = async (file) => {
    if (!file) return;
    const problem = mediaProblem(file);
    if (problem) { toast.error(problem); return; }
    setBusy(true);
    try {
      const form = new FormData();
      form.append("file", file);
      const { data } = await api.post("/uploads", form);
      onChange({ url: data.filename, name: data.originalname || file.name, kind: mediaKindOf(file) });
    } catch (err) { toastError(err); }
    setBusy(false);
  };
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", marginTop: 4, minWidth: 0 }}>
      <Button size="small" variant="outlined" component="label" startIcon={<Paperclip size={15} />} disabled={busy}>
        {busy ? "Enviando..." : media ? "Trocar anexo" : "Anexar arquivo"}
        <input hidden type="file" accept={MEDIA_ACCEPT} data-testid="media-input" onChange={(e) => { const file = e.target.files && e.target.files[0]; e.target.value = ""; pick(file); }} />
      </Button>
      {media && (
        <>
          <span style={{ fontSize: 13, minWidth: 0, flex: "1 1 120px", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }} title={media.name}>{media.name || "anexo"}</span>
          <IconButton size="small" aria-label="Tirar o anexo" onClick={() => onChange(null)}><X size={15} /></IconButton>
        </>
      )}
    </div>
  );
};

// the block "Espera": a number and a unit (seconds, minutes, hours or days), or until a date and time (in the company's timezone)
const DelayField = ({ d, set }) => {
  const { value, unit } = delayParts(d);
  const seconds = delaySecondsOf(d);
  const until = d.mode === "until";
  const problem = until
    ? (!/^\d{4}-\d{2}-\d{2}$/.test(d.date || "") ? "Escolha a data." : !/^([01]\d|2[0-3]):[0-5]\d$/.test(d.time || "") ? "Escolha o horário." : "")
    : !seconds ? "Informe quanto tempo esperar." : seconds < DELAY_MIN ? "Espere pelo menos 5 segundos." : seconds > DELAY_MAX ? "Espere no máximo 30 dias." : "";
  return (
    <Section>
      <T select id="delay-mode" label="Como esperar" value={until ? "until" : "duration"} onChange={(e) => { const v = e.target.value; set(v === "until" ? { mode: "until", date: d.date || "", time: d.time || "09:00" } : { mode: "duration" }); }}>
        <MenuItem value="duration">Por um tempo</MenuItem>
        <MenuItem value="until">Até uma data e hora</MenuItem>
      </T>
      {until ? (
        <div style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr) minmax(0, 1fr)", gap: 6, alignItems: "start" }}>
          <T id="delay-date" type="date" label="Data" value={d.date || ""} onChange={(e) => { const v = e.target.value; set({ date: v }); }} />
          <T id="delay-time" type="time" label="Horário" value={d.time || ""} onChange={(e) => { const v = e.target.value; set({ time: v }); }} />
        </div>
      ) : (
        <div style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr) minmax(0, 1fr)", gap: 6, alignItems: "start" }}>
          <NumberField fullWidth size="small" variant="outlined" margin="dense" label="Esperar" InputLabelProps={{ shrink: true }} value={value || ""} onChange={(v) => set(delayPatch(v, unit))} />
          <T select label="Unidade" value={unit} onChange={(e) => set(delayPatch(value, e.target.value))}>
            {DELAY_UNITS.map(([k, l]) => <MenuItem key={k} value={k}>{l}</MenuItem>)}
          </T>
        </div>
      )}
      {problem && <Typography variant="caption" color="error">{problem}</Typography>}
      <Typography variant="caption" color="textSecondary">
        {until
          ? "A conversa continua sozinha na data e no horário escolhidos, no fuso da empresa. Se a data já passou, continua na hora. Se a pessoa escrever enquanto espera, o fluxo não responde."
          : "A conversa continua sozinha depois desse tempo (de 5 segundos a 30 dias, conferido a cada 5 segundos). Se a pessoa escrever enquanto espera, o fluxo não responde."}
      </Typography>
      {!until && <FormControlLabel control={<Checkbox color="primary" size="small" checked={!!d.window} onChange={(e) => set({ window: e.target.checked ? { from: "09:00", to: "11:00" } : null })} />} label="Continuar só dentro de um horário" />}
      {!until && d.window && (
        <>
          <div style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr) minmax(0, 1fr)", gap: 6, alignItems: "start" }}>
            <T type="time" label="Das" value={d.window.from || ""} onChange={(e) => { const v = e.target.value; set({ window: { ...d.window, from: v } }); }} />
            <T type="time" label="Às" value={d.window.to || ""} onChange={(e) => { const v = e.target.value; set({ window: { ...d.window, to: v } }); }} />
          </div>
          {!(HM.test(d.window.from || "") && HM.test(d.window.to || "") && d.window.from < d.window.to) && <Typography variant="caption" color="error">O início precisa ser antes do fim.</Typography>}
          <Typography variant="caption" color="textSecondary">No fuso da empresa. Se o tempo acabar fora do horário, a conversa continua no próximo horário, num momento sorteado dentro dele, para não escrever para todos no mesmo minuto.</Typography>
        </>
      )}
    </Section>
  );
};

// the block "Atualizar campo"
export const FieldOpsInspector = ({ d, set, customFields = [] }) => {
  const ops = rowsOf(d.ops);
  const patch = (i, change) => set({ ops: ops.map((x, k) => (k === i ? { ...x, ...change } : x)) });
  return (
    <Section>
      {ops.map((o, i) => (
        <div key={i} style={{ border: "1px solid rgba(127,140,160,.3)", borderRadius: 12, padding: 10, marginTop: 6 }}>
          <div style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr) minmax(0, 1fr) 34px", gap: 6, alignItems: "start" }}>
            <T select label="O que fazer" value={o.action || "set"} onChange={(e) => patch(i, { action: e.target.value })}>
              {Object.entries(FIELD_ACTIONS).map(([k, l]) => <MenuItem key={k} value={k}>{l}</MenuItem>)}
            </T>
            <T label="Campo" value={String(o.field || "").replace(/^var:/, "")} onChange={(e) => patch(i, { field: keyOnly(e.target.value) })} placeholder="tentativas" />
            <IconButton size="small" aria-label="Tirar a alteração" style={{ marginTop: 10 }} onClick={() => set({ ops: ops.filter((_, k) => k !== i) })}><Trash2 size={16} /></IconButton>
          </div>
          {customFields.length > 0 && (
            <T select label="Ou um campo personalizado do lead" value={customFields.some((f) => `cf_${f.code}` === o.field) ? o.field : ""} onChange={(e) => { const v = e.target.value; if (v) patch(i, { field: v }); }}>
              <MenuItem value="">Nenhum</MenuItem>
              {customFields.map((f) => <MenuItem key={f.code} value={`cf_${f.code}`}>{f.name}</MenuItem>)}
            </T>
          )}
          {o.action !== "clear" && (
            <T label={o.action === "add" ? "Número a somar" : "Valor"} value={o.value ?? ""} onChange={(e) => patch(i, { value: e.target.value })} placeholder={o.action === "add" ? "1" : "{{curso}}"} />
          )}
        </div>
      ))}
      {ops.length < MAX_ROWS && <Button size="small" variant="outlined" startIcon={<Plus size={15} />} onClick={() => set({ ops: [...ops, { field: "", action: "set", value: "" }] })}>Adicionar alteração</Button>}
      <Typography variant="caption" color="textSecondary">
        O campo é uma variável do fluxo, como {"{{tentativas}}"}. Com o nome de um campo do lead (curso, cidade, modalidade…), o valor vai para o cadastro. Um campo personalizado (cf_ e o código) vai para o campo do lead e precisa caber no tipo dele. “Somar” conta números (por exemplo, quantas vezes a pessoa passou aqui).
      </Typography>
    </Section>
  );
};

const Inspector = ({ node, update, remove, lists, nodes, flowId, kind, startPanel = null }) => {
  const uiV2 = useUiV2("automacoes");
  const { user } = useContext(AuthContext) || {};
  // only who may create tags (the management) sees "criar a etiqueta se não existir"
  const canCreateTags = isManager(user);
  const customFields = customFieldsOf(lists);
  const conditionFields = [...CONDITION_FIELDS, ...(uiV2 ? CONDITION_FIELDS_V2 : []), ...CONDITION_FIELDS_MORE, ...customFields.map((f) => [`lead.cf_${f.code}`, `Campo do lead: ${f.name}`])];
  const choicesOf = (field) => (CONDITION_CHOICES[field] && (uiV2 || ALWAYS_CHOICES.includes(field)) ? CONDITION_CHOICES[field] : null);
  const askFields = [...FIELDS, ...customFields.map((f) => [`cf_${f.code}`, `${f.name} (campo personalizado do lead)`])];
  if (!node) {
    return (
      <div style={{ padding: 16, opacity: 0.75, fontSize: 14, lineHeight: 1.5 }}>
        Clique em um bloco para editar. Arraste um bloco da lista para o quadro e ligue as bolinhas: cada opção de um botão leva para o seu próprio caminho.
      </div>
    );
  }
  const d = node.data || {};
  const set = (patch) => update(node.id, patch);
  const b = BLOCKS[node.type];
  const text = (label = "Texto", rows = 4) => <T label={label} multiline rows={rows} value={d.text || ""} onChange={(e) => set({ text: e.target.value })} />;

  return (
    <div style={{ padding: 16, display: "grid", gap: 6 }}>
      <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
        <b style={{ flex: 1, fontSize: 15 }}>{b.title}</b>
        {node.type !== "start" && <IconButton size="small" aria-label="Apagar o bloco" onClick={() => remove(node.id)}><Trash2 size={17} /></IconButton>}
      </div>
      <Typography variant="caption" color="textSecondary">{b.hint}</Typography>

      {node.type === "message" && (
        <Section>
          {text(d.media ? "Legenda (opcional)" : "Mensagem")}
          {!d.mediaUrl && <MediaField media={d.media || null} onChange={(media) => set({ media })} />}
          <Typography variant="caption" color="textSecondary">Imagem (até {MEDIA_RULES.image.max / 1048576} MB), áudio ou vídeo (até {MEDIA_RULES.video.max / 1048576} MB) ou documento (até {MEDIA_RULES.file.max / 1048576} MB). Com anexo, o texto vai como legenda.</Typography>
          {!d.media && (
            <>
              <FormControlLabel control={<Checkbox color="primary" size="small" checked={d.mediaUrl !== undefined && d.mediaUrl !== null} onChange={(e) => set(e.target.checked ? { mediaUrl: "", mediaKind: "file" } : { mediaUrl: null, mediaKind: null })} />} label="Anexo de um endereço (https)" />
              {d.mediaUrl !== undefined && d.mediaUrl !== null && (
                <>
                  <div style={{ display: "grid", gridTemplateColumns: "110px minmax(0, 1fr)", gap: 6, alignItems: "start" }}>
                    <T select label="Tipo" value={d.mediaKind || "file"} onChange={(e) => set({ mediaKind: e.target.value })}>
                      {Object.entries(MEDIA_RULES).map(([k, r]) => <MenuItem key={k} value={k}>{r.label}</MenuItem>)}
                    </T>
                    <T label="Endereço do arquivo" value={d.mediaUrl} onChange={(e) => set({ mediaUrl: e.target.value })} placeholder="https://arquivos.exemplo.com/{{codigo}}.pdf" />
                  </div>
                  {mediaUrlProblem(d.mediaUrl) && <Typography variant="caption" color="error">{mediaUrlProblem(d.mediaUrl)}</Typography>}
                  <Typography variant="caption" color="textSecondary">O arquivo é baixado na hora do envio. Só endereços públicos com https, do tipo e do tamanho escolhidos. Se não der, o bloco conta um erro e segue pela saída “se der erro”, quando ligada.</Typography>
                </>
              )}
            </>
          )}
          <VarsHint />
        </Section>
      )}
      {node.type === "links" && (
        <Section>
          {text("Mensagem")}
          <Typography variant="caption" color="textSecondary">Botões (até 3). No Instagram e no Messenger aparecem como botões; no WhatsApp os links vão escritos embaixo do texto.</Typography>
          <LinkButtonsFields idPrefix={`lb-${node.id}`} buttons={d.buttons || []} onChange={(buttons) => set({ buttons })} />
          {linkButtonsProblem(d.text, d.buttons, { allowVars: true }) && <Typography variant="caption" color="error">{linkButtonsProblem(d.text, d.buttons, { allowVars: true })}</Typography>}
          <VarsHint />
        </Section>
      )}

      {node.type === "buttons" && (
        <Section>
          {text("Pergunta")}
          <VarsHint />
          <b style={{ fontSize: 13, marginTop: 8 }}>Opções (até 10)</b>
          {(d.options || []).map((o, i) => (
            <div key={o.id} style={{ display: "flex", gap: 6, alignItems: "flex-start" }}>
              <div style={{ flex: 1 }}>
                <T label={`Opção ${i + 1}`} value={o.label} onChange={(e) => set({ options: d.options.map((x) => (x.id === o.id ? { ...x, label: e.target.value } : x)) })} />
                <T label="Palavras que também escolhem esta opção (opcional)" value={o.keywords || ""} onChange={(e) => set({ options: d.options.map((x) => (x.id === o.id ? { ...x, keywords: e.target.value } : x)) })} placeholder="bolsa, desconto" />
              </div>
              <IconButton size="small" aria-label="Tirar a opção" style={{ marginTop: 14 }} onClick={() => set({ options: d.options.filter((x) => x.id !== o.id) })}><Trash2 size={16} /></IconButton>
            </div>
          ))}
          {(d.options || []).length < 10 && (
            <Button size="small" variant="outlined" startIcon={<Plus size={15} />} onClick={() => set({ options: [...(d.options || []), { id: newId("o"), label: `Opção ${(d.options || []).length + 1}` }] })}>Adicionar opção</Button>
          )}
          <T label="Guardar a escolha em (opcional)" value={d.saveTo || ""} onChange={(e) => set({ saveTo: e.target.value.replace(/[^\w]/g, "") })} placeholder="modalidade" helperText="A escolha vira uma variável e, se for um campo do lead (modalidade, curso…), vai para o cadastro." />
          <Typography variant="caption" color="textSecondary">Na WhatsApp oficial (Cloud API) as opções viram botões (até 3) ou uma lista (4 a 10); no Telegram, Messenger e Instagram também são botões. No WhatsApp por QR Code aparecem numeradas e a pessoa responde com o número, o nome ou uma palavra da lista. A saída “Resposta inesperada” é usada depois de 2 tentativas.</Typography>
        </Section>
      )}

      {node.type === "polo" && (
        <Section>
          {text("Pergunta")}
          <VarsHint />
          <Typography variant="caption" color="textSecondary">
            O sistema mostra os polos ativos numerados. A pessoa pode responder com o número, o nome ou a cidade (“moro em Ji-Paraná”), mesmo com erro de digitação; se a resposta servir para mais de um polo, ele pergunta qual. O polo escolhido vai para o lead, a conversa vai para a fila comercial daquele polo, e {"{{polo}}"} fica disponível nas mensagens. Para levar a conversa ao comercial do polo, use “Transferir → Comercial do polo escolhido no fluxo”. A saída “Não entendi o polo” é usada depois de 2 tentativas. Com mais de 10 polos a lista vai como texto numerado.
          </Typography>
        </Section>
      )}

      {node.type === "ask" && (
        <Section>
          {text("Pergunta")}
          <VarsHint />
          <T select label="Onde guardar a resposta" value={askFields.some(([k]) => k === d.field) ? d.field : "__custom"} onChange={(e) => set({ field: e.target.value === "__custom" ? "resposta" : e.target.value })}>
            {askFields.map(([k, l]) => <MenuItem key={k} value={k}>{l}</MenuItem>)}
            <MenuItem value="__custom">Outra variável do fluxo</MenuItem>
          </T>
          {!askFields.some(([k]) => k === d.field) && <T label="Nome da variável" value={d.field || ""} onChange={(e) => set({ field: e.target.value.replace(/[^\w]/g, "") })} />}
          <T select label="Tipo de resposta" value={d.validate || "text"} onChange={(e) => set({ validate: e.target.value })}>
            {VALIDATE.map(([k, l]) => <MenuItem key={k} value={k}>{l}</MenuItem>)}
          </T>
        </Section>
      )}

      {node.type === "condition" && (
        <Section>
          {(d.rules || []).map((r) => (
            <div key={r.id} style={{ border: "1px solid rgba(127,140,160,.3)", borderRadius: 12, padding: 10, marginTop: 6 }}>
              <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
                <T label="Nome da condição" value={r.label} onChange={(e) => set({ rules: d.rules.map((x) => (x.id === r.id ? { ...x, label: e.target.value } : x)) })} />
                <IconButton size="small" aria-label="Tirar a condição" onClick={() => set({ rules: d.rules.filter((x) => x.id !== r.id) })}><Trash2 size={16} /></IconButton>
              </div>
              {(r.all || []).length > 1 && (
                <T select label="A condição vale quando" value={r.match === "any" ? "any" : "all"} onChange={(e) => set({ rules: d.rules.map((x) => (x.id === r.id ? { ...x, match: e.target.value } : x)) })}>
                  <MenuItem value="all">Todas as regras valem (E)</MenuItem>
                  <MenuItem value="any">Qualquer regra vale (OU)</MenuItem>
                </T>
              )}
              {(r.all || []).map((c, ci) => (
                <div key={ci} style={{ display: "grid", gap: 2, marginTop: 4 }}>
                  <T select label={ci === 0 ? "Quando" : r.match === "any" ? "Ou então" : "E também"} value={conditionFields.some(([k]) => k === c.field) ? c.field : "__var"} onChange={(e) => { const v = e.target.value; set({ rules: d.rules.map((x) => (x.id === r.id ? { ...x, all: x.all.map((y, k) => (k === ci ? { ...y, field: v === "__var" ? "var:" : v, ...(choicesOf(v) ? { op: "eq", value: choicesOf(v)[0][0] } : v === "ticket.queue" ? { op: "eq", value: lists.queues[0] ? String(lists.queues[0].id) : "" } : {}) } : y)) } : x)) }); }}>
                    {conditionFields.map(([k, l]) => <MenuItem key={k} value={k}>{l}</MenuItem>)}
                    <MenuItem value="__var">Uma resposta do fluxo</MenuItem>
                  </T>
                  {String(c.field).startsWith("var:") && <T label="Nome da variável" value={c.field.slice(4)} onChange={(e) => set({ rules: d.rules.map((x) => (x.id === r.id ? { ...x, all: x.all.map((y, k) => (k === ci ? { ...y, field: `var:${e.target.value.replace(/[^\w]/g, "")}` } : y)) } : x)) })} />}
                  <div style={{ display: "flex", gap: 6 }}>
                    <T select label="Condição" value={c.op} onChange={(e) => set({ rules: d.rules.map((x) => (x.id === r.id ? { ...x, all: x.all.map((y, k) => (k === ci ? { ...y, op: e.target.value } : y)) } : x)) })}>
                      {OPS.map(([k, l]) => <MenuItem key={k} value={k}>{l}</MenuItem>)}
                    </T>
                    {(choicesOf(c.field) || (uiV2 && c.field === "ticket.queue")) && !["empty", "notempty"].includes(c.op) && (
                      <T select label="Valor" value={c.value ?? ""} onChange={(e) => { const v = e.target.value; set({ rules: d.rules.map((x) => (x.id === r.id ? { ...x, all: x.all.map((y, k) => (k === ci ? { ...y, value: v } : y)) } : x)) }); }}>
                        {(choicesOf(c.field) || lists.queues.map((q) => [String(q.id), q.name])).map(([k, l]) => <MenuItem key={k} value={k}>{l}</MenuItem>)}
                      </T>
                    )}
                    {!["empty", "notempty"].includes(c.op) && !(choicesOf(c.field) || (uiV2 && c.field === "ticket.queue")) && (
                      <T label="Valor" value={c.value ?? ""} onChange={(e) => set({ rules: d.rules.map((x) => (x.id === r.id ? { ...x, all: x.all.map((y, k) => (k === ci ? { ...y, value: e.target.value } : y)) } : x)) })}
                        helperText={c.field === "hours" ? "open ou closed" : undefined} />
                    )}
                    {(r.all || []).length > 1 && (
                      <IconButton size="small" aria-label="Tirar a regra" style={{ marginTop: 10 }} onClick={() => set({ rules: d.rules.map((x) => (x.id === r.id ? { ...x, all: x.all.filter((_, k) => k !== ci) } : x)) })}><Trash2 size={15} /></IconButton>
                    )}
                  </div>
                </div>
              ))}
              <Button size="small" onClick={() => set({ rules: d.rules.map((x) => (x.id === r.id ? { ...x, all: [...(x.all || []), { field: "tag", op: "contains", value: "" }] } : x)) })}>+ outra regra</Button>
            </div>
          ))}
          <Button size="small" variant="outlined" startIcon={<Plus size={15} />} onClick={() => set({ rules: [...(d.rules || []), { id: newId("r"), label: `Condição ${(d.rules || []).length + 1}`, all: [{ field: "tag", op: "contains", value: "" }] }] })}>Adicionar condição</Button>
          <Typography variant="caption" color="textSecondary">As condições são testadas na ordem; a primeira que valer decide o caminho. Se nenhuma valer, segue a saída “Senão”.</Typography>
        </Section>
      )}

      {node.type === "crm" && (
        <Section>
          <T select label="O que fazer" value={d.action || ""} onChange={(e) => set({ action: e.target.value })}>
            {Object.entries(uiV2 || ACTIONS_V2[d.action] ? { ...ACTION_LABEL, ...ACTIONS_V2 } : ACTION_LABEL).map(([k, l]) => <MenuItem key={k} value={k}>{l}</MenuItem>)}
          </T>
          {d.action === "notify_team" && (
            <>
              <T select label="Quem recebe" value={d.audience || "managers"} onChange={(e) => set({ audience: e.target.value })}>
                <MenuItem value="managers">A gestão do polo da conversa</MenuItem>
                <MenuItem value="owner">O responsável pelo lead</MenuItem>
                <MenuItem value="user">Uma pessoa</MenuItem>
              </T>
              {d.audience === "user" && (
                <T select label="Pessoa" value={d.userId || ""} onChange={(e) => set({ userId: e.target.value })}>
                  {lists.users.map((u) => <MenuItem key={u.id} value={u.id}>{u.name}</MenuItem>)}
                </T>
              )}
              {text("Texto do aviso", 2)}
              <Typography variant="caption" color="textSecondary">Vai no sino com o nome do fluxo e o link da conversa. Sem dados da pessoa: variáveis entre chaves são tiradas. No máximo um aviso por conversa a cada 10 minutos.</Typography>
            </>
          )}
          {d.action === "pause_automations" && <Typography variant="caption" color="textSecondary">O agente de IA e o menu do chatbot param nesta conversa. Fica registrado na conversa.</Typography>}
          {d.action === "resume_automations" && <Typography variant="caption" color="textSecondary">Não retoma se uma pessoa estiver atendendo, se o contato pediu para não receber mensagens ou se a conversa já foi finalizada.</Typography>}
          {d.action === "close_ticket" && <Typography variant="caption" color="textSecondary">Finaliza como o botão Finalizar. Uma conversa com atendente não é finalizada pela automação.</Typography>}
          {d.action === "remove_owner" && <Typography variant="caption" color="textSecondary">Não vale para aluno matriculado nem lead ganho. Fica no histórico do lead.</Typography>}
          {d.action === "send_to_crm" && (
            <>
              <Typography variant="caption" color="textSecondary">Cria o lead (ou atualiza o que já existe) com tudo o que a pessoa respondeu e deixa o resumo no histórico.</Typography>
              <T select label="Etapa do funil (opcional)" value={d.stageId || ""} onChange={(e) => set({ stageId: e.target.value || null })}>
                <MenuItem value="">Manter a etapa atual</MenuItem>
                {stageOptions(lists.stages, d.stageId).map((s) => <MenuItem key={s.id} value={s.id} disabled={s.disabled}>{s.label}</MenuItem>)}
              </T>
              <T select label="Etiqueta (opcional)" value={d.tagId || ""} onChange={(e) => set({ tagId: e.target.value || null })}>
                <MenuItem value="">Nenhuma</MenuItem>
                {lists.tags.map((t) => <MenuItem key={t.id} value={t.id}>{t.name}</MenuItem>)}
              </T>
              <T select label="Responsável" value={d.userId ? "user" : d.ownerMode || "keep"} onChange={(e) => set(e.target.value === "user" ? { userId: lists.users[0] ? lists.users[0].id : null, ownerMode: null } : { userId: null, ownerMode: e.target.value })}>
                <MenuItem value="keep">Manter</MenuItem>
                <MenuItem value="roundrobin">Rodízio entre os consultores</MenuItem>
                <MenuItem value="queue">Rodízio entre os consultores de uma fila</MenuItem>
                <MenuItem value="user">Uma pessoa</MenuItem>
              </T>
              {d.ownerMode === "queue" && (
                <>
                  <T select label="Fila do rodízio" value={d.queueId || ""} onChange={(e) => set({ queueId: e.target.value })}>
                    {lists.queues.map((q) => <MenuItem key={q.id} value={q.id}>{q.name}</MenuItem>)}
                  </T>
                  <Typography variant="caption" color="textSecondary">O lead vai para o próximo da fila que aceita atendimentos (quem tem o próprio WhatsApp conectado vem primeiro). Ele recebe o aviso e a tarefa de chamar. Depois deste bloco, as mensagens podem usar {"{{consultor}}"} e {"{{consultor_whatsapp}}"}.</Typography>
                </>
              )}
              <T select label="Universidade do lead (opcional)" value={d.institutionId || ""} onChange={(e) => set({ institutionId: e.target.value || null })}>
                <MenuItem value="">A do número</MenuItem>
                {(lists.institutions || []).map((i) => <MenuItem key={i.id} value={i.id}>{i.shortName || i.name}</MenuItem>)}
              </T>
              {d.userId && (
                <T select label="Pessoa" value={d.userId} onChange={(e) => set({ userId: e.target.value })}>
                  {lists.users.map((u) => <MenuItem key={u.id} value={u.id}>{u.name}</MenuItem>)}
                </T>
              )}
            </>
          )}
          {d.action === "move_stage" && (
            <T select label="Etapa" value={d.stageId || ""} onChange={(e) => set({ stageId: e.target.value })}>
              {stageOptions(lists.stages, d.stageId).map((s) => <MenuItem key={s.id} value={s.id} disabled={s.disabled}>{s.label}</MenuItem>)}
            </T>
          )}
          {(d.action === "add_tag" || d.action === "remove_tag") && !(d.action === "add_tag" && d.createTag) && (
            <T select label="Etiqueta" value={d.tagId || ""} onChange={(e) => set({ tagId: e.target.value })}>
              {lists.tags.map((t) => <MenuItem key={t.id} value={t.id}>{t.name}</MenuItem>)}
            </T>
          )}
          {d.action === "add_tag" && (canCreateTags || d.createTag) && (
            <FormControlLabel control={<Checkbox color="primary" size="small" checked={!!d.createTag} disabled={!canCreateTags} onChange={(e) => set(e.target.checked ? { createTag: true, tagId: null } : { createTag: false, tagName: "" })} />} label="Criar a etiqueta se não existir" />
          )}
          {d.action === "add_tag" && d.createTag && (
            <>
              <T label="Nome da etiqueta" value={d.tagName || ""} onChange={(e) => set({ tagName: e.target.value.slice(0, 40) })} placeholder="Ex.: Bolsista" />
              <Typography variant="caption" color="textSecondary">Se já existir uma etiqueta com esse nome, ela é usada. Se não, é criada na primeira vez que o fluxo passar por aqui.</Typography>
            </>
          )}
          {d.action === "set_owner" && (
            <T select label="Responsável" value={d.userId || ""} onChange={(e) => set({ userId: e.target.value || null })}>
              <MenuItem value="">Rodízio entre os consultores</MenuItem>
              {lists.users.map((u) => <MenuItem key={u.id} value={u.id}>{u.name}</MenuItem>)}
            </T>
          )}
          {d.action === "set_institution" && (
            <>
              <T select label="Universidade" value={d.institutionId || ""} onChange={(e) => set({ institutionId: e.target.value })}>
                {(lists.institutions || []).map((i) => <MenuItem key={i.id} value={i.id}>{i.shortName || i.name}</MenuItem>)}
              </T>
              <Typography variant="caption" color="textSecondary">O lead passa a ser desta universidade (proposta, cursos e marca). Num número de outra universidade, as respostas não levam a conversa para as filas dos polos desse número.</Typography>
            </>
          )}
          {d.action === "set_polo" && (
            <T select label="Polo" value={d.poloId || ""} onChange={(e) => set({ poloId: e.target.value })}>
              {lists.polos.map((p) => <MenuItem key={p.id} value={p.id}>{p.name}</MenuItem>)}
            </T>
          )}
          {d.action === "create_task" && (
            <>
              <T label="Título da tarefa" value={d.title || ""} onChange={(e) => set({ title: e.target.value })} />
              <div style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr) minmax(0, 1fr)", gap: 6, alignItems: "start" }}>
                <T select label="Tipo da tarefa" value={d.taskType || "outro"} onChange={(e) => set({ taskType: e.target.value })}>
                  {TASK_TYPES.map(([k, l]) => <MenuItem key={k} value={k}>{l}</MenuItem>)}
                </T>
                <T select label="Prioridade" value={d.priority || "normal"} onChange={(e) => set({ priority: e.target.value })}>
                  {PRIORITIES.map(([k, l]) => <MenuItem key={k} value={k}>{l}</MenuItem>)}
                </T>
              </div>
              <T select label="Quem faz" value={d.assignee || "owner"} onChange={(e) => { const v = e.target.value; set(v === "user" ? { assignee: v, userId: d.userId || (lists.users[0] ? lists.users[0].id : null) } : { assignee: v, userId: null }); }}>
                <MenuItem value="owner">O responsável pelo lead</MenuItem>
                <MenuItem value="user">Uma pessoa</MenuItem>
                <MenuItem value="none">Ninguém (fica na lista de tarefas)</MenuItem>
              </T>
              {d.assignee === "user" && (
                <T select label="Pessoa" value={d.userId || ""} onChange={(e) => set({ userId: e.target.value })}>
                  {lists.users.map((u) => <MenuItem key={u.id} value={u.id}>{u.name}</MenuItem>)}
                </T>
              )}
              <NumberField fullWidth size="small" variant="outlined" margin="dense" label="Prazo (minutos)" InputLabelProps={{ shrink: true }} value={d.minutes || 60} onChange={(v) => set({ minutes: v || 60 })} />
            </>
          )}
          {d.action === "add_note" && text("Nota", 3)}
        </Section>
      )}

      {node.type === "delay" && <DelayField d={d} set={set} />}

      {node.type === "ai" && (
        <Section>
          {text("Mensagem antes de passar para a IA (opcional)", 3)}
          <Typography variant="caption" color="textSecondary">O agente de IA assume a conversa e este fluxo termina. Configure o agente em Agentes de IA.</Typography>
        </Section>
      )}

      {node.type === "transfer" && (
        <Section>
          <T select label="Levar para" value={d.to || ""} onChange={(e) => set({ to: e.target.value })}>
            {Object.entries(TRANSFER_LABEL).map(([k, l]) => <MenuItem key={k} value={k}>{l}</MenuItem>)}
          </T>
          {d.to === "queue" && (
            <T select label="Fila" value={d.queueId || ""} onChange={(e) => set({ queueId: e.target.value })}>
              {lists.queues.map((q) => <MenuItem key={q.id} value={q.id}>{q.name}</MenuItem>)}
            </T>
          )}
          {d.to === "lead_owner" && (
            <T select label="Fila (opcional)" value={d.queueId || ""} onChange={(e) => set({ queueId: e.target.value || null })}>
              <MenuItem value="">Manter a fila</MenuItem>
              {lists.queues.map((q) => <MenuItem key={q.id} value={q.id}>{q.name}</MenuItem>)}
            </T>
          )}
          {d.to === "user" && (
            <T select label="Atendente" value={d.userId || ""} onChange={(e) => set({ userId: e.target.value })}>
              {lists.users.map((u) => <MenuItem key={u.id} value={u.id}>{u.name}</MenuItem>)}
            </T>
          )}
          {text("Mensagem ao transferir (opcional)", 3)}
          <Typography variant="caption" color="textSecondary">Este é o último passo do fluxo: depois dele a equipe atende.</Typography>
        </Section>
      )}

      {node.type === "webhook" && <ApiInspector d={d} set={set} />}

      {node.type === "setfield" && <FieldOpsInspector d={d} set={set} customFields={customFields} />}
      {node.type === "template" && <TemplateInspector d={d} set={set} connections={lists.connections} />}
      {node.type === "loop" && <LoopInspector d={d} set={set} />}

      {node.type === "random" && (
        <Section>
          {(d.branches || []).map((x) => (
            <div key={x.id} style={{ display: "flex", gap: 6, alignItems: "flex-start" }}>
              <T label="Caminho" value={x.label} onChange={(e) => set({ branches: d.branches.map((y) => (y.id === x.id ? { ...y, label: e.target.value } : y)) })} />
              <NumberField size="small" variant="outlined" margin="dense" label="Peso" style={{ width: 80 }} InputLabelProps={{ shrink: true }} value={x.weight} onChange={(v) => set({ branches: d.branches.map((y) => (y.id === x.id ? { ...y, weight: v || 1 } : y)) })} />
              <IconButton size="small" aria-label="Tirar o caminho" style={{ marginTop: 14 }} onClick={() => set({ branches: d.branches.filter((y) => y.id !== x.id) })}><Trash2 size={16} /></IconButton>
            </div>
          ))}
          <Button size="small" variant="outlined" startIcon={<Plus size={15} />} onClick={() => set({ branches: [...(d.branches || []), { id: newId("b"), label: `Caminho ${(d.branches || []).length + 1}`, weight: 1 }] })}>Adicionar caminho</Button>
          <Typography variant="caption" color="textSecondary">Cada pessoa vai por um caminho, na proporção dos pesos. Compare os resultados nos números sobre os blocos.</Typography>
        </Section>
      )}

      {node.type === "goto" && (
        <T select label="Voltar para o bloco" value={d.target || ""} onChange={(e) => set({ target: e.target.value })}>
          {nodes.filter((n) => !["start", "comment"].includes(n.type) && n.id !== node.id).map((n) => <MenuItem key={n.id} value={n.id}>{BLOCKS[n.type].title}: {String(n.data.text || n.data.label || "").slice(0, 28) || n.id.slice(-4)}</MenuItem>)}
        </T>
      )}

      {node.type === "end" && (
        <Section>
          {text("Mensagem final (opcional)", 3)}
          <FormControlLabel control={<Switch color="primary" checked={!!d.close} onChange={(e) => set({ close: e.target.checked, ...(e.target.checked ? { resume: false } : {}) })} />} label="Finalizar a conversa" />
          {kind === "agent" && !d.close && (
            <>
              <FormControlLabel control={<Switch color="primary" checked={!!d.resume} onChange={(e) => set({ resume: e.target.checked })} />} label="Voltar a atender quando a pessoa escrever" />
              <Typography variant="caption" color="textSecondary">Ligado, o agente continua ligado nesta conversa: quando a pessoa voltar (amanhã, com o documento…), um novo atendimento começa de onde o lead parou. Desligado, o agente para aqui.</Typography>
            </>
          )}
        </Section>
      )}

      {node.type === "stage" && <StageInspector d={d} set={set} agents={lists.agents} commercialAgent={false} />}
      {node.type === "commercial" && <CommercialInspector d={d} set={set} lists={lists} />}
      {node.type === "flow" && (
        <Section>
          <T select label="Fluxo que começa" value={d.flowId || ""} onChange={(e) => set({ flowId: e.target.value ? Number(e.target.value) : null })}>
            {(lists.flows || []).filter((f) => String(f.id) !== String(flowId)).map((f) => <MenuItem key={f.id} value={f.id}>{f.name}{f.status === "published" ? "" : " (não publicado)"}</MenuItem>)}
          </T>
          <Typography variant="caption" color="textSecondary">O outro fluxo assume a conversa e este termina. Se o outro ainda não estiver publicado, a equipe atende a conversa.</Typography>
        </Section>
      )}

      {node.type === "comment" && <Section>{text("Anotação", 4)}</Section>}
      {node.type === "start" && (startPanel || <Typography variant="body2" color="textSecondary">O agente conversa a partir daqui.</Typography>)}
    </div>
  );
};

export default Inspector;
