import { isLinkUrl } from "../../helpers/LinkButtons";
import { isMasked, maskSecret, unmaskPasted } from "../../helpers/Secrets";
// The shape of a flow and the rules a flow must obey before it can talk to people.
import { FIXED_EXITS, cleanStage } from "./StageSpec";
import { DELAY_MAX_SECONDS, DELAY_MIN_SECONDS, isUntilDelay, mediaOf, mediaUrlProblem, rawDelaySeconds, untilProblem, validWindow } from "./BlockRules";

export interface FlowNode {
  id: string;
  type: string;
  x?: number;
  y?: number;
  data: any;
}
export interface FlowEdge {
  id: string;
  source: string;
  sourceHandle?: string | null;
  target: string;
}
export interface Graph {
  nodes: FlowNode[];
  edges: FlowEdge[];
}
export interface Issue {
  level: "error" | "warning";
  nodeId?: string;
  text: string;
}

// blocks that stop and wait for the person (or for time)
export const WAITING = ["buttons", "ask", "delay", "polo", "stage"];
// blocks that end the conversation inside the flow
export const TERMINAL = ["end", "ai", "transfer", "flow"];
export const NODE_TYPES = ["start", "message", "links", "buttons", "ask", "polo", "condition", "crm", "delay", "ai", "stage", "flow", "commercial", "transfer", "webhook", "setfield", "random", "goto", "end", "comment", "template", "loop"];
// what the block "Estado comercial" can do (see CommercialServices)
export const COMMERCIAL_OPS = ["ensure_lead", "sync_stage", "task", "note", "handoff_brief", "start_analysis"] as const;

export const TITLE: Record<string, string> = {
  start: "Início",
  message: "Mensagem",
  links: "Mensagem com botões de link",
  buttons: "Pergunta com botões",
  ask: "Pergunta aberta",
  polo: "Escolher polo",
  condition: "Condição",
  crm: "Ação no CRM",
  delay: "Espera",
  ai: "Agente de IA",
  stage: "Etapa com IA",
  flow: "Chamar fluxo",
  commercial: "Estado comercial",
  transfer: "Transferir",
  webhook: "Requisição de API",
  setfield: "Atualizar campo",
  random: "Teste A/B",
  goto: "Ir para",
  end: "Fim",
  comment: "Comentário",
  template: "Modelo aprovado",
  loop: "Repetir para cada item"
};

export const parseGraph = (raw: any): Graph => {
  try {
    const g = typeof raw === "string" ? JSON.parse(raw) : raw;
    return {
      nodes: Array.isArray(g?.nodes) ? g.nodes.filter((n: any) => n && n.id && NODE_TYPES.includes(n.type)).map((n: any) => ({ ...n, id: String(n.id), data: n.data || {} })) : [],
      edges: Array.isArray(g?.edges) ? g.edges.filter((e: any) => e && e.source && e.target).map((e: any) => ({ ...e, source: String(e.source), target: String(e.target) })) : []
    };
  } catch (e) {
    return { nodes: [], edges: [] };
  }
};

// The key of an external tool (a header with a password) lives in the block, but the browser never receives it whole: it shows ••••1234
// and, when it comes back unchanged, the saved value stays.
const hostOf = (url: unknown): string => {
  try {
    return new URL(String(url || "")).host.toLowerCase();
  } catch (e) {
    return "";
  }
};

// Where a flow sends data out of the CRM: the address of each "webhook" block and of each external tool of an AI stage. Only the
// administrator points a flow at a new one (C-02: the coordination would send what people typed to a server of its own).
export const outboundTargets = (g: Graph): string[] => {
  const out = new Set<string>();
  g.nodes.forEach(n => {
    if (n.type === "webhook") out.add(String(n.data?.url || "").trim());
    if (n.type === "stage" && Array.isArray(n.data?.http)) n.data.http.forEach((t: any) => out.add(String(t?.url || "").trim()));
  });
  out.delete("");
  return [...out];
};

const isApi = (n: FlowNode): boolean => n.type === "webhook" && Array.isArray(n.data?.headers);
const hasTools = (n: FlowNode): boolean => n.type === "stage" && Array.isArray(n.data?.http);

// a copy of a flow does not carry the keys of the original
export const stripGraphSecrets = (g: Graph): Graph => ({
  ...g,
  nodes: g.nodes.map(n => {
    if (hasTools(n)) return { ...n, data: { ...n.data, http: n.data.http.map((t: any) => (t ? { ...t, headerValue: "" } : t)) } };
    if (isApi(n)) return { ...n, data: { ...n.data, headers: n.data.headers.map((h: any) => (h ? { ...h, value: "" } : h)) } };
    return n;
  })
});

export const maskGraphSecrets = (g: Graph): Graph => ({
  ...g,
  nodes: g.nodes.map(n => {
    if (hasTools(n)) return { ...n, data: { ...n.data, http: n.data.http.map((t: any) => (t && t.headerValue ? { ...t, headerValue: maskSecret(String(t.headerValue)) } : t)) } };
    if (isApi(n)) return { ...n, data: { ...n.data, headers: n.data.headers.map((h: any) => (h && h.value ? { ...h, value: maskSecret(String(h.value)) } : h)) } };
    return n;
  })
});

export const restoreGraphSecrets = (incoming: Graph, stored: Graph): Graph => ({
  ...incoming,
  nodes: incoming.nodes.map(n => {
    const before = stored.nodes.find(x => x.id === n.id);
    if (isApi(n)) {
      return {
        ...n,
        data: {
          ...n.data,
          headers: n.data.headers.map((raw: any) => {
            const h = raw ? { ...raw, value: unmaskPasted(raw.value) } : raw;
            if (!h || !isMasked(h.value)) return h;
            const old = before && before.type === "webhook" && Array.isArray(before.data?.headers) ? before.data.headers.find((o: any) => o && o.name === h.name) : null;
            // the same rule as the tools: a key does not follow the block to another host
            return old && old.value && hostOf(before?.data?.url) === hostOf(n.data.url) ? { ...h, value: old.value } : { ...h, value: "" };
          })
        }
      };
    }
    if (!hasTools(n)) return n;
    return {
      ...n,
      data: {
        ...n.data,
        http: n.data.http.map((t: any) => {
          if (!t || !isMasked(t.headerValue)) return t;
          const old = before && Array.isArray(before.data?.http) ? before.data.http.find((o: any) => o && o.name === t.name) : null;
          // the old value stays only for the same address: a key must not follow the tool to another host. A mask is not a password.
          return old && old.headerValue && hostOf(old.url) === hostOf(t.url) ? { ...t, headerValue: old.headerValue } : { ...t, headerValue: "" };
        })
      }
    };
  })
});

// The first block that talks to the person, looking past the blocks that say nothing and lead to one next block: when it is the approved
// template, the flow can reach a person outside the 24 hours of the official API (the template opens the conversation).
const SILENT = ["start", "comment", "crm", "setfield"];
export const firstActionIsTemplate = (graph: Graph): boolean => {
  const byId = new Map(graph.nodes.map(n => [n.id, n]));
  const start = graph.nodes.find(n => n.type === "start");
  let id: string | null = start ? start.id : null;
  const seen = new Set<string>();
  while (id && !seen.has(id)) {
    seen.add(id);
    const node = byId.get(id);
    if (!node) return false;
    if (node.type === "template") return true;
    if (!SILENT.includes(node.type)) return false;
    const edge = graph.edges.find(e => e.source === node.id && (e.sourceHandle || "out") === "out");
    id = edge ? edge.target : null;
  }
  return false;
};

export const handleOf = (e: FlowEdge): string => e.sourceHandle || "out";

export const nextNodeId = (graph: Graph, nodeId: string, handle = "out"): string | null => {
  const edge = graph.edges.find(e => e.source === nodeId && handleOf(e) === handle);
  return edge ? edge.target : null;
};

// the exits a block must have connected
export const exitsOf = (node: FlowNode): Array<{ handle: string; required: boolean; label: string }> => {
  const d = node.data || {};
  switch (node.type) {
    // A1: a message (or links) that the channel refused may go on by its own exit "se der erro"; without it, the flow goes on as before
    case "message":
    case "links":
      return [
        { handle: "out", required: true, label: "saída" },
        { handle: "error", required: false, label: "saída se der erro" }
      ];
    case "ai":
      return [{ handle: "error", required: false, label: "saída se der erro" }];
    case "start":
    case "ask":
    case "crm":
    case "commercial":
    case "setfield":
    case "delay":
      return [{ handle: "out", required: true, label: "saída" }];
    case "webhook":
      return [
        { handle: "out", required: true, label: "saída" },
        { handle: "error", required: false, label: "saída se der erro" }
      ];
    case "polo":
      return [
        { handle: "out", required: true, label: "saída (polo escolhido)" },
        { handle: "other", required: false, label: "resposta que não é um polo" }
      ];
    case "buttons":
      return [
        ...(d.options || []).map((o: any) => ({ handle: String(o.id), required: true, label: `opção “${o.label || "?"}”` })),
        { handle: "other", required: false, label: "resposta inesperada" }
      ];
    case "condition":
      return [
        ...(d.rules || []).map((r: any) => ({ handle: String(r.id), required: true, label: `condição “${r.label || "?"}”` })),
        { handle: "else", required: false, label: "saída “senão”" }
      ];
    case "stage": {
      const clean = cleanStage(d);
      return [
        { handle: "done", required: true, label: "saída “objetivo cumprido”" },
        { handle: "human", required: false, label: "saída “pediu uma pessoa”" },
        { handle: "off", required: false, label: "saída “fora do escopo”" },
        { handle: "limit", required: false, label: "saída “limite de turnos”" },
        ...clean.outcomes.map(o => ({ handle: o.id, required: true, label: `saída “${o.label || o.id}”` }))
      ];
    }
    // the approved template: "enviado" goes on; "falhou" (not the official number, opted out, no consent, refused by the Meta) is optional
    case "template":
      return [
        { handle: "sent", required: true, label: "saída “enviado”" },
        { handle: "failed", required: false, label: "saída “falhou”" }
      ];
    // the body runs once per item and comes back to the block; "terminou" goes on after the last one
    case "loop":
      return [
        { handle: "each", required: true, label: "saída “para cada item”" },
        { handle: "done", required: true, label: "saída “terminou”" }
      ];
    case "random":
      return (d.branches || []).map((b: any) => ({ handle: String(b.id), required: true, label: `ramo “${b.label || "?"}”` }));
    default:
      return [];
  }
};

const API_METHODS = ["GET", "POST", "PUT", "PATCH", "DELETE"];
const FIELD_ACTIONS = ["set", "clear", "add", "append"];
const KEY = /^[A-Za-z_][\w]{0,39}$/;
const keyOf = (raw: unknown): string => String(raw || "").replace(/^var:/, "").trim();

// what is wrong in a block "Requisição de API" (texts for the person who builds the flow)
export const apiIssues = (d: any): string[] => {
  const out: string[] = [];
  const url = String(d.url || "").trim();
  // the variables go only after the address of the server: the host is what the administrator approved
  if (!/^https?:\/\/[^/{}\s?#]+([/?#]|$)/i.test(url)) out.push("informe o endereço (http ou https), com as variáveis só depois do domínio.");
  if (d.method && !API_METHODS.includes(String(d.method).toUpperCase())) out.push("escolha um método válido.");
  const headers = Array.isArray(d.headers) ? d.headers : [];
  if (headers.length > 10) out.push("no máximo 10 cabeçalhos.");
  if (headers.some((h: any) => h && String(h.name || "").trim() && !/^[A-Za-z0-9-]{1,60}$/.test(String(h.name).trim()))) out.push("o nome de um cabeçalho só pode ter letras, números e hífen.");
  const body = String(d.body || "").trim();
  if (body) {
    try {
      JSON.parse(body.replace(/\{\{\s*[\w.:]+\s*\}\}/g, "x"));
    } catch (e) {
      out.push("o corpo precisa ser um JSON válido (as variáveis vão entre aspas, como \"{{nome}}\").");
    }
  }
  const map = Array.isArray(d.map) ? d.map : [];
  if (map.length > 10) out.push("guarde no máximo 10 valores da resposta.");
  if (map.some((m: any) => m && (String(m.path || "").trim() || keyOf(m.field)) && (!String(m.path || "").trim() || !KEY.test(keyOf(m.field)))))
    out.push("cada valor guardado precisa do caminho na resposta e de um campo (letras, números e _).");
  return out;
};

export const fieldOpIssues = (d: any): string[] => {
  const ops = Array.isArray(d.ops) ? d.ops : [];
  if (!ops.length) return ["adicione pelo menos uma alteração."];
  if (ops.length > 10) return ["no máximo 10 alterações."];
  const out: string[] = [];
  if (ops.some((o: any) => !KEY.test(keyOf(o?.field)) || keyOf(o?.field).startsWith("__"))) out.push("escolha o campo de cada alteração (letras, números e _).");
  if (ops.some((o: any) => !FIELD_ACTIONS.includes(String(o?.action || "set")))) out.push("escolha o que fazer em cada campo.");
  if (ops.some((o: any) => o?.action === "add" && !/^-?\d+([.,]\d+)?$|\{\{/.test(String(o.value ?? "").trim()))) out.push("para somar, informe um número.");
  return out;
};

export const validateGraph = (graph: Graph, ctx: { hasAiAgent?: boolean; kind?: string } = {}): Issue[] => {
  const issues: Issue[] = [];
  const err = (text: string, nodeId?: string) => issues.push({ level: "error", text, nodeId });
  const warn = (text: string, nodeId?: string) => issues.push({ level: "warning", text, nodeId });
  const byId = new Map(graph.nodes.map(n => [n.id, n]));
  const starts = graph.nodes.filter(n => n.type === "start");
  if (starts.length === 0) err("Falta o bloco de início.");
  if (starts.length > 1) err("Há mais de um bloco de início. Deixe só um.");

  graph.edges.forEach(e => {
    if (!byId.has(e.source) || !byId.has(e.target)) err("Há uma ligação que aponta para um bloco que não existe.");
  });

  graph.nodes.forEach(n => {
    const d = n.data || {};
    const title = TITLE[n.type] || n.type;
    // a message with a file may go without text (the text is its caption)
    if (["message", "buttons", "ask", "polo"].includes(n.type) && !String(d.text || "").trim() && !(n.type === "message" && mediaOf(d.media))) err(`${title}: escreva o texto da mensagem.`, n.id);
    if (n.type === "message" && d.media && !mediaOf(d.media)) err(`${title}: o anexo não é válido. Envie o arquivo de novo.`, n.id);
    if (n.type === "message" && String(d.mediaUrl || "").trim()) {
      const problem = mediaUrlProblem(d.mediaUrl, d.mediaKind);
      if (problem) err(`${title}: ${problem}`, n.id);
    }
    if (n.type === "template") {
      if (!String(d.name || "").trim()) err(`${title}: escolha o modelo aprovado.`, n.id);
      if (Array.isArray(d.params) && d.params.length > 10) err(`${title}: no máximo 10 variáveis.`, n.id);
    }
    if (n.type === "loop") {
      if (!KEY.test(keyOf(d.list))) err(`${title}: informe a variável com a lista.`, n.id);
      if (!KEY.test(keyOf(d.saveTo || "item")) || keyOf(d.saveTo).startsWith("__")) err(`${title}: informe onde guardar cada item (letras, números e _).`, n.id);
    }
    if (n.type === "links") {
      if (!String(d.text || "").trim()) err(`${title}: escreva o texto da mensagem.`, n.id);
      const buttons = (Array.isArray(d.buttons) ? d.buttons : []).filter((b: any) => b && (String(b.label || "").trim() || String(b.url || "").trim()));
      if (!buttons.length) err(`${title}: crie pelo menos um botão.`, n.id);
      if (buttons.length > 3) err(`${title}: no máximo 3 botões.`, n.id);
      // an address with a variable ({{...}}) is checked when it is sent
      if (buttons.some((b: any) => !String(b.label || "").trim() || String(b.label).trim().length > 20)) err(`${title}: todo botão precisa de um nome de até 20 letras.`, n.id);
      if (buttons.some((b: any) => !/\{\{/.test(String(b.url || "")) && !isLinkUrl(b.url))) err(`${title}: o endereço de cada botão precisa começar com http:// ou https://.`, n.id);
    }
    if (n.type === "buttons") {
      const options = d.options || [];
      if (options.length < 2) err(`${title}: precisa de pelo menos 2 opções.`, n.id);
      if (options.length > 10) err(`${title}: no máximo 10 opções.`, n.id);
      if (options.some((o: any) => !String(o.label || "").trim())) err(`${title}: toda opção precisa de um nome.`, n.id);
    }
    if (n.type === "ask" && !String(d.field || "").trim()) err(`${title}: escolha onde guardar a resposta.`, n.id);
    if (n.type === "condition") {
      if (!(d.rules || []).length) err(`${title}: crie pelo menos uma condição.`, n.id);
      (d.rules || []).forEach((r: any) => {
        if (!(r.all || []).length) err(`${title}: a condição “${r.label || "?"}” está vazia.`, n.id);
      });
    }
    if (n.type === "crm") {
      if (!d.action) err(`${title}: escolha o que fazer no CRM.`, n.id);
      if (d.action === "move_stage" && !d.stageId) err(`${title}: escolha a etapa do funil.`, n.id);
      // "Colocar etiqueta" may name a tag to be created when it does not exist (never "Tirar etiqueta")
      const namedTag = d.action === "add_tag" && d.createTag === true && !!String(d.tagName || "").trim();
      if ((d.action === "add_tag" || d.action === "remove_tag") && !d.tagId && !namedTag) err(`${title}: escolha a etiqueta.`, n.id);
      if (d.action === "create_task" && !String(d.title || "").trim()) err(`${title}: escreva o título da tarefa.`, n.id);
      if (d.action === "create_task" && d.assignee === "user" && !(Number(d.userId) > 0)) err(`${title}: escolha quem faz a tarefa.`, n.id);
      if (d.action === "add_note" && !String(d.text || "").trim()) err(`${title}: escreva a nota.`, n.id);
      if (d.action === "set_institution" && !(Number(d.institutionId) > 0)) err(`${title}: escolha a universidade.`, n.id);
      if (d.action === "notify_team" && d.audience === "user" && !(Number(d.userId) > 0)) err(`${title}: escolha quem recebe o aviso.`, n.id);
      if (d.action === "send_to_crm" && d.ownerMode === "queue" && !(Number(d.queueId) > 0)) err(`${title}: escolha a fila do rodízio.`, n.id);
    }
    if (n.type === "transfer") {
      if (!d.to) err(`${title}: escolha para onde levar a conversa.`, n.id);
      if (d.to === "queue" && !d.queueId) err(`${title}: escolha a fila.`, n.id);
      if (d.to === "user" && !d.userId) err(`${title}: escolha o atendente.`, n.id);
    }
    if (n.type === "webhook") apiIssues(d).forEach(t => err(`${title}: ${t}`, n.id));
    if (n.type === "setfield") fieldOpIssues(d).forEach(t => err(`${title}: ${t}`, n.id));
    if (n.type === "delay" && isUntilDelay(d)) {
      const problem = untilProblem(d);
      if (problem === "date") err(`${title}: escolha a data.`, n.id);
      if (problem === "time") err(`${title}: escolha o horário.`, n.id);
    } else if (n.type === "delay") {
      const seconds = rawDelaySeconds(d);
      if (!(seconds > 0)) err(`${title}: informe quanto tempo esperar.`, n.id);
      else if (seconds < DELAY_MIN_SECONDS) err(`${title}: espere pelo menos 5 segundos.`, n.id);
      else if (seconds > DELAY_MAX_SECONDS) err(`${title}: espere no máximo 30 dias.`, n.id);
      if (d.window && (d.window.from || d.window.to) && !validWindow(d.window)) err(`${title}: a janela de horário precisa de início e fim, com o início antes do fim.`, n.id);
    }
    if (n.type === "goto" && !byId.has(String(d.target || ""))) err(`${title}: escolha para qual bloco voltar.`, n.id);
    if (n.type === "random" && (d.branches || []).length < 2) err(`${title}: precisa de pelo menos 2 ramos.`, n.id);
    if (n.type === "stage") {
      const raw = d || {};
      const st = cleanStage(raw);
      if (!st.objective) err(`${title}: escreva o objetivo da etapa (o que a IA precisa conseguir).`, n.id);
      const keys = (raw.fields || []).map((f: any) => String(f?.key || f?.label || ""));
      if ((raw.fields || []).length !== st.fields.length) err(`${title}: cada campo precisa de um nome diferente.`, n.id);
      st.fields.forEach(f => {
        if (f.type === "choice" && !(f.options || []).length) err(`${title}: o campo “${f.label}” é de escolha e precisa de opções.`, n.id);
      });
      void keys;
      if ((raw.outcomes || []).length !== st.outcomes.length) err(`${title}: cada saída por intenção precisa de um nome diferente (e não pode ser “done”, “human”, “off” ou “limit”).`, n.id);
      st.outcomes.forEach(o => {
        if (!o.label || !o.when) err(`${title}: a saída “${o.label || o.id}” precisa de um nome e de uma descrição de quando usar.`, n.id);
      });
      if ((raw.http || []).length !== st.http.length) err(`${title}: cada ferramenta externa precisa de um nome diferente.`, n.id);
      st.http.forEach(t => {
        if (!/^https?:\/\//i.test(t.url)) err(`${title}: a ferramenta “${t.name}” precisa de um endereço http ou https.`, n.id);
        if (!t.description) err(`${title}: explique à IA quando usar a ferramenta “${t.name}”.`, n.id);
      });
      if (!ctx.hasAiAgent) warn(`${title}: nenhum agente de IA ativo foi encontrado; a conversa vai para a equipe.`, n.id);
    }
    if (n.type === "commercial") {
      if (!(COMMERCIAL_OPS as readonly string[]).includes(d.op)) err(`${title}: escolha o que fazer.`, n.id);
      if (d.op === "sync_stage" && !String(d.stageKey || "").trim()) err(`${title}: escolha a coluna do funil.`, n.id);
      if (d.op === "sync_stage" && String(d.stageKey) === "enrolled") err(`${title}: a coluna Matriculado só muda com a matrícula confirmada pelo sistema; o agente não pode movê-la.`, n.id);
      if (d.op === "task" && !String(d.title || "").trim()) err(`${title}: escreva o título da tarefa.`, n.id);
    }
    if (n.type === "flow" && !Number(d.flowId)) err(`${title}: escolha o fluxo que deve começar.`, n.id);
    if (n.type === "ai" && !ctx.hasAiAgent) warn("Agente de IA: nenhum agente ativo foi encontrado; a conversa vai para a equipe.", n.id);
    exitsOf(n).forEach(x => {
      if (!graph.edges.some(e => e.source === n.id && handleOf(e) === x.handle)) {
        if (x.required) err(`${title}: ligue a ${x.label} a um próximo passo.`, n.id);
        else if (x.handle === "other" || x.handle === "else") warn(`${title}: a ${x.label} não está ligada; a conversa termina ali.`, n.id);
        else if (n.type === "stage" && (FIXED_EXITS as readonly string[]).includes(x.handle) && !cleanStage(d).hooks.includes("commercial")) warn(`${title}: a ${x.label} não está ligada; a conversa vai para a equipe.`, n.id);
      }
    });
  });

  // reachable from the start
  if (ctx.kind === "agent" && !graph.nodes.some(n => n.type === "stage")) err("O agente precisa de pelo menos uma Etapa com IA.");
  if (starts.length === 1) {
    const seen = new Set<string>();
    const walk = (id: string) => {
      if (seen.has(id)) return;
      seen.add(id);
      graph.edges.filter(e => e.source === id).forEach(e => walk(e.target));
      const node = byId.get(id);
      if (node?.type === "goto" && node.data?.target) walk(String(node.data.target));
    };
    walk(starts[0].id);
    graph.nodes.filter(n => n.type !== "comment" && !seen.has(n.id)).forEach(n => warn("Este bloco não está ligado ao início e nunca será usado.", n.id));
  }

  // a loop made only of blocks that never wait would spin forever
  const state = new Map<string, number>();
  let loop = false;
  const dfs = (id: string) => {
    const node = byId.get(id);
    // a repetition goes around at most 50 times by itself: its body coming back to it is not an endless cycle
    if (!node || WAITING.includes(node.type) || TERMINAL.includes(node.type) || node.type === "loop") return;
    if (state.get(id) === 1) {
      loop = true;
      return;
    }
    if (state.get(id) === 2) return;
    state.set(id, 1);
    graph.edges.filter(e => e.source === id).forEach(e => dfs(e.target));
    if (node.type === "goto" && node.data?.target) dfs(String(node.data.target));
    state.set(id, 2);
  };
  graph.nodes.forEach(n => dfs(n.id));
  if (loop) err("Há um ciclo de blocos que nunca espera a pessoa responder. Coloque uma pergunta ou uma espera no meio dele.");
  return issues;
};
