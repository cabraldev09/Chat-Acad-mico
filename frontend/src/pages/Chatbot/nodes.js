import React, { useEffect } from "react";
import { Handle, Position, useUpdateNodeInternals } from "react-flow-renderer";
import { i18n } from "../../translate/i18n";
import { flowBlockColors } from "../../theme/palette";
import {
  AlertTriangle, BadgeCheck, Bot, CheckCircle2, CornerDownRight, Database, Flag, GitBranch, Link2, ListChecks, MapPin, MessageSquare, Pencil, Play, Repeat2, Shuffle, Target, StickyNote, TextCursorInput, Timer, TrendingUp, UserCog, Webhook, Workflow, XCircle,
} from "lucide-react";

// The blocks of a flow: what each one is called, how it looks and what it starts with.
export const BLOCKS = {
  start: { title: "Início", icon: Play, color: "#0B4279", hint: "Onde a conversa começa." },
  message: { title: "Mensagem", icon: MessageSquare, color: "#0693E3", hint: "Envia um texto, uma imagem, um áudio, um vídeo ou um arquivo." },
  links: { title: "Mensagem com botões de link", icon: Link2, color: "#3f51b5", hint: "Texto com até 3 botões que abrem uma página. No WhatsApp os links vão no texto." },
  buttons: { title: "Pergunta com botões", icon: ListChecks, color: "#7c3aed", hint: "A pessoa escolhe uma opção." },
  ask: { title: "Pergunta aberta", icon: TextCursorInput, color: "#0891b2", hint: "A pessoa responde com texto; a resposta é guardada." },
  polo: { title: "Escolher polo", icon: MapPin, color: "#0d9488", hint: "A pessoa escolhe o polo; o lead e a conversa vão para ele." },
  condition: { title: "Condição", icon: GitBranch, color: "#d97706", hint: "Muda o caminho conforme os dados." },
  crm: { title: "Ação no CRM", icon: Database, color: "#16a34a", hint: "Envia ao CRM, muda de etapa, etiqueta, tarefa…" },
  delay: { title: "Espera", icon: Timer, color: "#64748b", hint: "Espera um tempo e continua." },
  ai: { title: "Agente de IA", icon: Bot, color: "#db2777", hint: "Passa a conversa para o agente de IA." },
  stage: { title: "Etapa com IA", icon: Target, color: "#be185d", hint: "A IA conversa até cumprir um objetivo: pergunta o que falta, usa ferramentas e sai pelo caminho certo." },
  commercial: { title: "Estado comercial", icon: TrendingUp, color: "#0f766e", hint: "Um passo da jornada comercial: coluna do funil, tarefa, nota, resumo para o consultor ou análise curricular." },
  flow: { title: "Chamar fluxo", icon: Workflow, color: "#6d28d9", hint: "Começa outro fluxo publicado nesta mesma conversa." },
  transfer: { title: "Transferir", icon: UserCog, color: "#ea580c", hint: "Passa para uma fila, atendente ou tutoria." },
  webhook: { title: "Requisição de API", icon: Webhook, color: "#475569", hint: "Chama outro sistema (GET, POST…) e guarda o que ele responder." },
  setfield: { title: "Atualizar campo", icon: Pencil, color: "#0e7490", hint: "Define, limpa, soma ou acrescenta texto em um campo." },
  random: { title: "Teste A/B", icon: Shuffle, color: "#9333ea", hint: "Divide as pessoas entre caminhos." },
  goto: { title: "Ir para", icon: CornerDownRight, color: "#64748b", hint: "Volta para outro bloco." },
  end: { title: "Fim", icon: Flag, color: "#475569", hint: "Encerra o fluxo (e pode finalizar a conversa)." },
  comment: { title: "Comentário", icon: StickyNote, color: "#ca8a04", hint: "Anotação para a equipe. Não aparece para ninguém." },
  template: { title: "Modelo aprovado", icon: BadgeCheck, color: flowBlockColors.template, hint: "Envia um modelo aprovado pela Meta. É a única mensagem que chega a quem não escreveu nas últimas 24 horas." },
  loop: { title: "Repetir para cada item", icon: Repeat2, color: flowBlockColors.loop, hint: "Passa pelos itens de uma lista (até 50), um de cada vez." },
};

// the blocks offered on the board: the agents are drawn with the same blocks as the chatbot, plus the steps of the commercial journey
export const paletteFor = (kind) => [
  ["Conversa", ["message", "links", "buttons", "ask", "polo", "template"]],
  ["Inteligência artificial", kind === "agent" ? ["stage", "flow"] : ["stage", "ai", "flow"]],
  ["Lógica", ["condition", "setfield", "random", "delay", "loop", "goto"]],
  ["CRM e equipe", kind === "agent" ? ["commercial", "crm", "transfer"] : ["crm", "transfer"]],
  ["Integração", ["webhook", "end", "comment"]],
];
export const PALETTE = paletteFor("flow");
// there is no block that runs code written by the team: another system is called by the block "Requisição de API"
export const PALETTE_NOTE = "Para chamar outro sistema, use Requisição de API.";

// the block "Espera": stored in seconds (the old blocks have `minutes`), shown in the unit chosen
export const DELAY_UNITS = [["seconds", "Segundos", 1], ["minutes", "Minutos", 60], ["hours", "Horas", 3600], ["days", "Dias", 86400]];
export const DELAY_MIN = 5;
export const DELAY_MAX = 30 * 86400;
const factorOf = (unit) => (DELAY_UNITS.find((u) => u[0] === unit) || DELAY_UNITS[1])[2];
export const delaySecondsOf = (d) => {
  const s = Number(d && d.seconds);
  if (s > 0) return s;
  const m = Number(d && d.minutes);
  return m > 0 ? m * 60 : 0;
};
export const delayParts = (d) => {
  const seconds = delaySecondsOf(d);
  const unit = d && d.unit && DELAY_UNITS.some((u) => u[0] === d.unit) ? d.unit : d && Number(d.seconds) > 0 ? "seconds" : "minutes";
  return { value: seconds ? seconds / factorOf(unit) : 0, unit };
};
export const delayPatch = (value, unit) => ({ seconds: Math.round((Number(value) || 0) * factorOf(unit)), unit, minutes: undefined });
export const durationText = (seconds) => {
  const s = Math.round(Number(seconds) || 0);
  if (s >= 86400 && s % 86400 === 0) return `${s / 86400} ${s === 86400 ? "dia" : "dias"}`;
  if (s >= 3600 && s % 3600 === 0) return `${s / 3600} h`;
  if (s >= 60 && s % 60 === 0) return `${s / 60} min`;
  return `${s} s`;
};

// the files a message block may carry: what each kind accepts and its size (the limits of the WhatsApp API)
const MB = 1024 * 1024;
export const MEDIA_RULES = {
  image: { label: "Imagem", max: 5 * MB, ext: ["jpg", "jpeg", "png", "webp"] },
  audio: { label: "Áudio", max: 16 * MB, ext: ["mp3", "ogg", "oga", "opus", "m4a", "aac", "wav"] },
  video: { label: "Vídeo", max: 16 * MB, ext: ["mp4", "3gp", "mov", "webm"] },
  file: { label: "Arquivo", max: 30 * MB, ext: ["pdf", "doc", "docx", "xls", "xlsx", "txt", "csv"] },
};
export const MEDIA_ACCEPT = Object.values(MEDIA_RULES).flatMap((r) => r.ext.map((e) => `.${e}`)).join(",");
const extOf = (name) => String(name || "").toLowerCase().split(".").pop();
export const mediaKindOf = (file) => {
  const type = String((file && file.type) || "");
  const ext = extOf(file && file.name);
  if (/^image\//.test(type) || MEDIA_RULES.image.ext.includes(ext)) return "image";
  if (/^audio\//.test(type) || MEDIA_RULES.audio.ext.includes(ext)) return "audio";
  if (/^video\//.test(type) || MEDIA_RULES.video.ext.includes(ext)) return "video";
  return "file";
};
export const mediaProblem = (file) => {
  const kind = mediaKindOf(file);
  const rule = MEDIA_RULES[kind];
  if (!rule.ext.includes(extOf(file && file.name))) return "Esse tipo de arquivo não pode ser enviado. Use imagem (JPG, PNG), áudio, vídeo (MP4) ou documento (PDF, Word, Excel).";
  if (Number(file && file.size) > rule.max) return `${rule.label} de até ${Math.round(rule.max / MB)} MB.`;
  return "";
};

export const COMMERCIAL_OPS = {
  ensure_lead: "Receber o lead (achar ou criar, sem duplicar)",
  sync_stage: "Mover para uma coluna do funil",
  task: "Criar uma tarefa",
  note: "Registrar a nota do atendimento",
  handoff_brief: "Preparar o resumo para o consultor",
  start_analysis: "Iniciar a análise curricular com o histórico recebido",
};
// the steps of the journey the funnel of the agent knows (the agent can never put a lead in "Matriculado")
export const FUNNEL_KEYS = {
  new_lead: "Novo lead", contact_started: "Contato iniciado", in_service: "Em atendimento", qualified: "Qualificado", waiting_transcript: "Aguardando histórico",
  curricular_analysis: "Análise curricular", analysis_done: "Análise concluída", ready_for_proposal: "Pronto para proposta", proposal: "Proposta / negociação",
  enrollment_in_progress: "Matrícula em andamento", follow_up: "Follow-up", no_response: "Sem resposta", no_interest: "Sem interesse", human_service: "Atendimento humano",
};

let n = 0;
export const newId = (p = "n") => `${p}${Date.now().toString(36)}${(n += 1).toString(36)}`;

// what a new block starts with
export const defaultData = (type) => {
  switch (type) {
    case "message": return { text: "" };
    case "links": return { text: "", buttons: [{ label: "", url: "" }] };
    case "buttons": return { text: "", options: [{ id: newId("o"), label: "Opção 1" }, { id: newId("o"), label: "Opção 2" }] };
    case "ask": return { text: "", field: "nome", validate: "text" };
    case "polo": return { text: "Qual polo fica mais perto de você? Responda com o número, o nome ou a cidade." };
    case "condition": return { rules: [{ id: newId("r"), label: "Condição 1", all: [{ field: "hours", op: "eq", value: "closed" }] }] };
    case "crm": return { action: "send_to_crm", ownerMode: "roundrobin", source: "Chatbot" };
    case "delay": return { seconds: 300, unit: "minutes" };
    case "transfer": return { to: "polo_sales", text: "" };
    case "webhook": return { url: "", method: "POST", headers: [], body: "", map: [] };
    case "setfield": return { ops: [{ field: "", action: "set", value: "" }] };
    case "random": return { branches: [{ id: newId("b"), label: "Caminho A", weight: 1 }, { id: newId("b"), label: "Caminho B", weight: 1 }] };
    case "goto": return { target: "" };
    case "end": return { text: "", close: false };
    case "ai": return { text: "" };
    case "stage": return { title: "Nova etapa", objective: "", instructions: "", opening: "", fields: [], tools: [], http: [], outcomes: [], useKnowledge: true, maxTurns: 12, hooks: [], historyTurns: 6, quiet: false };
    case "commercial": return { op: "sync_stage", stageKey: "in_service", title: "", reason: "" };
    case "flow": return { flowId: null };
    case "comment": return { text: "" };
    case "template": return { whatsappId: null, name: "", language: "pt_BR", body: "", params: [] };
    case "loop": return { list: "", saveTo: "item" };
    default: return {};
  }
};

const ACTIONS = {
  send_to_crm: "Enviar a conversa ao CRM", move_stage: "Mover de etapa", add_tag: "Colocar etiqueta", remove_tag: "Tirar etiqueta",
  set_owner: "Definir o responsável", set_polo: "Definir o polo", create_task: "Criar tarefa", add_note: "Registrar nota",
  set_institution: "Definir a universidade",
};
const TRANSFER = { queue: "Para uma fila", user: "Para um atendente", polo_sales: "Comercial do polo do aluno", chosen_polo_sales: "Comercial do polo escolhido no fluxo", polo_tutoria: "Tutoria do polo do aluno", polo_coordenacao: "Coordenação do polo do aluno", lead_owner: "Consultor que recebeu o lead" };
export const ACTION_LABEL = ACTIONS;
// A4 (ui_v2_automacoes): actions on the conversation that never create a lead
export const ACTIONS_V2 = {
  notify_team: "Avisar a equipe",
  pause_automations: "Pausar as automações da conversa",
  resume_automations: "Retomar as automações da conversa",
  close_ticket: "Finalizar o atendimento",
  remove_owner: "Tirar o responsável do lead",
};
export const FIELD_ACTIONS = { set: "Definir", clear: "Limpar", add: "Somar", append: "Acrescentar" };
export const TRANSFER_LABEL = TRANSFER;

export const summaryOf = (type, d) => {
  switch (type) {
    case "message":
      if (d.mediaUrl && !(d.media && d.media.url)) return `${(MEDIA_RULES[d.mediaKind] || MEDIA_RULES.file).label} do endereço${d.text ? `\n${d.text}` : ""}`;
      if (d.media && d.media.url) return `${(MEDIA_RULES[d.media.kind] || MEDIA_RULES.file).label}: ${d.media.name || "anexo"}${d.text ? `\n${d.text}` : ""}`;
      return d.text || "Escreva a mensagem";
    case "ask": case "ai": case "end": case "comment":
      return d.text || (type === "ask" ? "Escreva a pergunta" : "");
    case "buttons": case "polo": return d.text || "Escreva a pergunta";
    case "links": {
      const named = (d.buttons || []).filter((b) => b.label).map((b) => b.label);
      return `${d.text || "Escreva a mensagem"}${named.length ? `\n${named.join(" · ")}` : ""}`;
    }
    case "crm": return ACTIONS[d.action] || ACTIONS_V2[d.action] || "Escolha a ação";
    case "delay":
      if (d.mode === "until") return d.date && d.time ? `Espera até ${d.date.split("-").reverse().join("/")} às ${d.time}` : "Escolha a data e o horário";
      return delaySecondsOf(d) ? `Espera ${durationText(delaySecondsOf(d))}${d.window && d.window.from && d.window.to ? `, das ${d.window.from} às ${d.window.to}` : ""}` : "Escolha quanto tempo esperar";
    case "template": return d.name ? `Modelo: ${d.name}` : "Escolha o modelo aprovado";
    case "loop": return d.list ? `Para cada item de {{${d.list}}}` : "Informe a lista";
    case "transfer": return TRANSFER[d.to] || "Escolha o destino";
    case "webhook": return d.url ? `${String(d.method || "POST").toUpperCase()} ${d.url}` : "Informe o endereço";
    case "setfield": {
      const ops = (d.ops || []).filter((o) => o.field);
      return ops.length ? ops.map((o) => `${FIELD_ACTIONS[o.action || "set"] || "Definir"} ${String(o.field).replace(/^var:/, "")}`).join("\n") : "Escolha o campo";
    }
    case "goto": return d.target ? "Volta para outro bloco" : "Escolha o bloco";
    case "condition": return `${(d.rules || []).length} condição(ões)`;
    case "random": return "Divide as pessoas entre os caminhos";
    case "stage": {
      const bits = [`${(d.fields || []).length} dado(s)`, `${(d.tools || []).length + (d.http || []).length} ferramenta(s)`];
      if ((d.hooks || []).includes("commercial")) bits.push("CRM automático");
      return `${d.objective || "Escreva o objetivo da etapa"}\n${bits.join(" · ")}`;
    }
    case "commercial": return `${COMMERCIAL_OPS[d.op] || "Escolha o que fazer"}${d.op === "sync_stage" && d.stageKey ? `: ${FUNNEL_KEYS[d.stageKey] || d.stageKey}` : ""}${d.op === "task" && d.title ? `: ${d.title}` : ""}`;
    case "flow": return d.flowId ? "Começa outro fluxo" : "Escolha o fluxo";
    case "start": return d.__summary || "A conversa começa aqui";
    default: return "";
  }
};

const rowStyle = { position: "relative", display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, padding: "6px 10px", borderTop: "1px solid var(--line, rgba(127,140,160,.22))", fontSize: 12.5, minHeight: 30, color: "var(--text-1, #1f2937)" };
const handleStyle = { width: 11, height: 11, background: "var(--surface, #fff)", border: "2px solid #0693E3", right: -6 };

// one output of a block: a row with its own handle (so every option can lead somewhere else)
const Exit = ({ id, label, muted, count }) => (
  <div style={{ ...rowStyle, color: muted ? "var(--text-2, #5b6472)" : rowStyle.color }}>
    <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{label}</span>
    {count ? <span style={{ fontSize: 11, color: "var(--text-2, #5b6472)" }}>{count}</span> : null}
    <Handle type="source" position={Position.Right} id={id} style={{ ...handleStyle, top: "50%" }} />
  </div>
);

// A1 (ui_v2_automacoes): successes, warnings and errors of the block, each with its icon and number (never color alone), and the last
// error as a fixed sentence of its code (the counters never keep the message of an error)
const at = (v) => { try { const d = new Date(v); return `${String(d.getDate()).padStart(2, "0")}/${String(d.getMonth() + 1).padStart(2, "0")} ${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`; } catch (e) { return ""; } };
export const lastErrorText = (e) => {
  if (!e) return "";
  const known = i18n.t(`automacoes.code.${e.code}`);
  const text = known && !known.startsWith("automacoes.") ? known : i18n.t("automacoes.code.ERR_DESCONHECIDO");
  return `${text}${e.status ? ` (HTTP ${e.status})` : ""}${e.at ? ` · ${at(e.at)}` : ""}`;
};
const Outcomes = ({ o }) => {
  const label = i18n.t("automacoes.counters", { ok: o.ok, warn: o.warn, error: o.error, interpolation: { escapeValue: false } });
  const chip = (Icon, n, tone) => (
    <span className="v2-chip" data-tone={tone} style={{ minHeight: 20 }}><Icon size={11} aria-hidden="true" />{n}</span>
  );
  return (
    <div style={{ padding: "6px 10px 0", display: "grid", gap: 4 }} role="group" aria-label={label} title={label}>
      <div style={{ display: "flex", gap: 4, flexWrap: "wrap" }}>
        {chip(CheckCircle2, o.ok, "won")}
        {chip(AlertTriangle, o.warn, o.warn ? "warn" : "muted")}
        {chip(XCircle, o.error, o.error ? "lost" : "muted")}
      </div>
      {o.error && o.lastError ? <div style={{ fontSize: 11, color: "var(--ink-lost)" }}>{i18n.t("automacoes.lastError")}: {lastErrorText(o.lastError)}</div> : null}
    </div>
  );
};

const FlowNode = ({ id, type, data, selected }) => {
  const b = BLOCKS[type];
  const Icon = b.icon;
  const update = useUpdateNodeInternals();
  const exitsKey = JSON.stringify([(data.options || []).map((o) => o.id), (data.rules || []).map((r) => r.id), (data.branches || []).map((x) => x.id), (data.outcomes || []).map((o) => o.id)]);
  useEffect(() => { update(id); }, [exitsKey, id, update]);
  const stat = data.__stat;
  const border = data.__active ? "#FEF84C" : data.__issue === "error" ? "#dc2626" : data.__issue === "warning" ? "#d97706" : selected ? b.color : "rgba(127,140,160,.35)";
  const comment = type === "comment";
  return (
    <div style={{
      width: ["buttons", "condition", "stage"].includes(type) ? 280 : 250, borderRadius: 14, overflow: "visible", background: comment ? "var(--flow-note-bg, #fff8c5)" : "var(--surface, #fff)", color: comment ? "var(--flow-note-text, #5c4b00)" : "var(--text-1, #1f2937)",
      border: `2px solid ${border}`, boxShadow: data.__active ? "0 0 0 4px rgba(254,248,76,.55)" : "0 4px 14px rgba(11,66,121,.12)", fontFamily: "inherit",
    }}>
      {type !== "start" && !comment && <Handle type="target" position={Position.Left} style={{ ...handleStyle, left: -6, right: "auto", top: 22 }} />}
      <div style={{ display: "flex", alignItems: "center", gap: 8, padding: "8px 10px", background: comment ? "transparent" : b.color, color: comment ? "inherit" : "#fff", borderRadius: "12px 12px 0 0", fontWeight: 700, fontSize: 13 }}>
        <Icon size={15} /> <span style={{ flex: 1 }}>{["stage", "commercial"].includes(type) && data.title ? data.title : b.title}</span>
        {stat !== undefined ? <span title="Pessoas que passaram por aqui" style={{ background: "rgba(0,0,0,.28)", color: "#fff", borderRadius: 999, padding: "1px 8px", fontSize: 11.5, fontWeight: 700, whiteSpace: "nowrap" }}>{stat === 1 ? "1 pessoa" : `${stat} pessoas`}</span> : null}
      </div>
      <div style={{ padding: "8px 10px", fontSize: 12.5, lineHeight: 1.4, color: comment ? "inherit" : summaryOf(type, data) && !data.text && ["message", "links", "ask", "buttons", "polo"].includes(type) ? "var(--text-3, #6b7280)" : "var(--text-2, #374151)", fontStyle: !comment && !data.text && ["message", "ask", "buttons", "polo"].includes(type) ? "italic" : "normal", display: "-webkit-box", WebkitLineClamp: 4, WebkitBoxOrient: "vertical", overflow: "hidden", whiteSpace: "pre-wrap" }}>
        {summaryOf(type, data)}
      </div>
      {data.__outcome && !comment && type !== "start" ? <Outcomes o={data.__outcome} /> : null}
      {type === "buttons" && (
        <>
          {(data.options || []).map((o) => <Exit key={o.id} id={String(o.id)} label={o.label || "Opção sem nome"} />)}
          <Exit id="other" label="Resposta inesperada" muted />
        </>
      )}
      {type === "polo" && (
        <>
          <Exit id="out" label="Polo escolhido" />
          <Exit id="other" label="Não entendi o polo" muted />
        </>
      )}
      {type === "condition" && (
        <>
          {(data.rules || []).map((r) => <Exit key={r.id} id={String(r.id)} label={r.label || "Condição"} />)}
          <Exit id="else" label="Senão" muted />
        </>
      )}
      {type === "random" && (data.branches || []).map((x) => <Exit key={x.id} id={String(x.id)} label={`${x.label || "Caminho"} · peso ${x.weight || 1}`} />)}
      {type === "stage" && (
        <>
          <Exit id="done" label="Objetivo cumprido" />
          {(data.outcomes || []).map((o) => <Exit key={o.id} id={String(o.id)} label={o.label || o.id} />)}
          <Exit id="human" label="Pediu uma pessoa" muted />
          {(data.hooks || []).includes("commercial") && !(data.outcomes || []).some((o) => o.id === "tutoria") && <Exit id="tutoria" label="Aluno: tutoria" muted />}
          {(data.hooks || []).includes("commercial") && !(data.outcomes || []).some((o) => o.id === "secretaria") && <Exit id="secretaria" label="Aluno: secretaria" muted />}
          <Exit id="off" label="Fora do escopo" muted />
          <Exit id="limit" label="Limite de turnos" muted />
        </>
      )}
      {type === "webhook" && (
        <>
          <Exit id="out" label="Deu certo" />
          <Exit id="error" label="Deu erro" muted />
        </>
      )}
      {["message", "links"].includes(type) && data.__errorExit && (
        <>
          <Exit id="out" label={i18n.t("automacoes.exitOk")} />
          <Exit id="error" label={i18n.t("automacoes.exitError")} muted />
        </>
      )}
      {type === "template" && (
        <>
          <Exit id="sent" label="Enviado" />
          <Exit id="failed" label="Falhou" muted />
        </>
      )}
      {type === "loop" && (
        <>
          <Exit id="each" label="Para cada item" />
          <Exit id="done" label="Terminou" muted />
        </>
      )}
      {type === "ai" && data.__errorExit && <Exit id="error" label={i18n.t("automacoes.exitError")} muted />}
      {(["start", "ask", "crm", "delay", "commercial", "setfield"].includes(type) || (["message", "links"].includes(type) && !data.__errorExit)) && (
        <Handle type="source" position={Position.Right} id="out" style={{ ...handleStyle, top: 22 }} />
      )}
    </div>
  );
};

export const nodeTypes = Object.keys(BLOCKS).reduce((o, t) => ({ ...o, [t]: (props) => <FlowNode {...props} type={t} /> }), {});
