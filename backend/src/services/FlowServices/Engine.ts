import { isEmail } from "../../helpers/Email";
import { Outcome, codeOfBlock, httpStatus } from "../../helpers/FlowErrors";
import { cleanLinkButtons } from "../../helpers/LinkButtons";
import { FlowNode, Graph, handleOf, nextNodeId } from "./Graph";
import { cleanStage } from "./StageSpec";
import { doneSteps, lockExit, markSteps, pendingSteps, pendingText, stepsKey } from "./StepLock";
import { FlowMedia, LOOP_MAX, customCode, delayResumeAt, isUntilDelay, listItems, mediaOf, windowResumeAt } from "./BlockRules";
import { getAppTz } from "../../helpers/AppTime";

export { DELAY_MAX_SECONDS, DELAY_MIN_SECONDS, MEDIA_KINDS, delayResumeAt, delaySeconds, mediaOf, rawDelaySeconds } from "./BlockRules";
export type { FlowMedia } from "./BlockRules";

// The engine walks a flow. It knows nothing about WhatsApp or the database: everything it does to the outside world goes
// through `Effects`. The same engine runs a real conversation (effects that send and save) and the simulator on screen
// (effects that only record what would happen).

export interface Effects {
  // the text is what the history shows; `choices` lets channels with buttons send them natively
  // `links`: up to 3 buttons that open a page (Instagram and Messenger show them as a card; other channels get the links in the text)
  // returns nothing when it went out; "skipped" when it was not sent on purpose (a person was attending); { failed } when the channel refused it
  say(text: string, choices?: { question: string; options: Array<{ id: string; label: string }> }, links?: Array<{ label: string; url: string }>): Promise<void | SayResult>;
  // what the AI wrote: sent as short bubbles, one after the other, like a person
  sayBlocks?(text: string, max?: number): Promise<void>;
  // the block "Mensagem" with a file (image, audio, video or document): the text goes as its caption; same returns as `say`
  sayMedia?(media: FlowMedia, caption: string): Promise<void | SayResult>;
  // the value a condition looks at ("lead.course", "tag", "hours", "channel", "message"...)
  readField(field: string): Promise<string>;
  // an answer to a question: saved on the lead when the field is one of its own
  saveField(field: string, value: string): Promise<void>;
  crm(node: FlowNode, vars: Record<string, any>): Promise<string>;
  transfer(node: FlowNode, vars: Record<string, any>): Promise<void>;
  handToAi(node: FlowNode): Promise<void>;
  close(): Promise<void>;
  // the block "API": the request is already rendered (body undefined = the default body with what the person answered)
  webhook(req: ApiRequest, vars: Record<string, any>): Promise<ApiResponse>;
  // first name and full name of the person, for {{primeiro_nome}} and {{nome}}
  who(): { name: string; first: string };
  // the active polos the person can choose from, and the choice (lead polo + the sales queue of that polo); returns its name
  listPolos(): Promise<PoloOption[]>;
  setPolo(poloId: number): Promise<string>;
  // one turn of an AI stage: what the AI says, the fields it found out and the exit it chose (null: the stage goes on)
  aiTurn(args: StageTurnArgs): Promise<StageTurn>;
  // an exit of a stage that is not connected to anything: the conversation goes to the team (with the reason)
  humanHandoff(node: FlowNode, exit: string, vars: Record<string, any>): Promise<void>;
  // starts another published flow on this conversation (the block "Chamar fluxo"); false when it is not published
  startFlow(flowId: number): Promise<boolean>;
  // the block "Estado comercial": a step of the commercial journey (find the lead, a column of the CRM, a task, the handoff brief...)
  commercial(node: FlowNode, vars: Record<string, any>): Promise<void>;
  // the block "Modelo aprovado": an approved template of the official number (the only message that reaches someone outside the 24 h)
  sendTemplate?(tpl: { name: string; language: string; params: string[]; body: string }): Promise<{ ok: true } | { ok: false; reason: string }>;
  // the block "Mensagem" with the file at an address (already filled): downloaded with the guards of RemoteMedia and sent; same returns as `say`
  sayRemote?(url: string, kind: string, caption: string): Promise<void | SayResult>;
  // read-only values of the conversation for the texts: {{responsavel}}, {{telefone}}, {{email}}, {{data_hoje}} (never kept in the run)
  context?(): Promise<Record<string, string>>;
}

// the values `context` gives, by name; an answer of the person with the same name wins
export const CONTEXT_KEYS = ["responsavel", "telefone", "email", "data_hoje"];

export interface ApiRequest {
  url: string;
  method: string;
  headers: Record<string, string>;
  body?: any;
}
export interface ApiResponse {
  ok: boolean;
  status: number;
  data?: any;
}

export interface StageTurnArgs {
  node: FlowNode;
  vars: Record<string, any>;
  // what the person wrote (null: the stage is starting and the AI speaks first)
  input: string | null;
  // turns the AI already had in this stage
  turns: number;
}
export interface StageTurn {
  text: string;
  // the most bubbles this answer may take (an answer to a question is short); empty = the usual limit
  blocks?: number;
  // done | human | off | limit | the id of an exit by intention; null/undefined = keep talking
  exit?: string | null;
  collected?: Record<string, string>;
  // why the conversation goes to a person, when the turn decided it ("qualified", "loop"...)
  why?: string;
  // the steps of the checklist of the stage that are done (1-based): the lock lets the stage end only when all are
  stepsDone?: number[];
  // what the turn did, for the simulator (tools, CRM before/after, tokens...)
  trace?: any;
  // the agent is set to answer in one message (no short bubbles)
  single?: boolean;
}

export interface PoloOption {
  id: number;
  name: string;
  city: string;
}

export interface RunState {
  // what the person wrote when the run was started by a message: an AI stage answers it right away
  pending?: string | null;
  // the block waiting for the person (buttons, ask) or the delay block that is counting time
  nodeId: string | null;
  vars: Record<string, any>;
  tries: number;
}

export type SayResult = "skipped" | { failed: true; status?: number | null };

// what a message block made of the send (A1): ok, a warning (not sent on purpose) or an error (the channel refused it)
export const sayOutcome = (node: string, r: void | SayResult): Outcome =>
  r === "skipped" ? { node, kind: "warn", code: "WARN_HUMAN_ATTENDING" } : r && typeof r === "object" && r.failed ? { node, kind: "error", code: "ERR_SEND_FAILED", status: httpStatus(r.status) } : { node, kind: "ok" };

export interface StepResult {
  status: "waiting" | "delayed" | "done" | "handoff";
  // A1: the blocks of this step that warned or failed (the others of `path` went fine)
  outcomes?: Outcome[];
  state: RunState;
  resumeAt?: Date;
  // every block the person went through in this step (for the counters and the path on screen)
  path: string[];
}

const MAX_STEPS = 80;
// each turn of a repetition ("Repetir para cada item") allows this many more blocks, so 50 items with a small body still finish
const LOOP_STEPS = 20;
const loopKey = (nodeId: string): string => `__loop_${nodeId}`;
// a parameter of a template: one line, at most 200 letters, never empty (the Meta refuses an empty one)
const templateParam = (v: string): string => String(v || "").replace(/[\r\n\t]+/g, " ").replace(/ {2,}/g, " ").trim().slice(0, 200) || "-";
const MAX_TRIES = 2;

export const normalize = (s: string): string =>
  String(s || "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .trim();

export const render = (text: string, vars: Record<string, any>, who: { name: string; first: string }, ctx: Record<string, string> = {}): string =>
  String(text || "").replace(/\{\{\s*([\w.]+)\s*\}\}/g, (_m, key: string) => {
    if (key === "nome") return who.name;
    if (key === "primeiro_nome") return who.first;
    const k = key.replace(/^vars\./, "");
    const v = vars[k] !== undefined && vars[k] !== null ? vars[k] : ctx[k];
    return v === undefined || v === null ? "" : String(v);
  });

// the context of the conversation, read only when a text uses one of its names
const usesContext = (texts: string[]): boolean => texts.some(t => CONTEXT_KEYS.some(k => new RegExp(`\\{\\{\\s*${k}\\s*\\}\\}`).test(String(t || ""))));
const contextFor = async (texts: string[], vars: Record<string, any>, fx: Effects): Promise<Record<string, string>> =>
  fx.context && usesContext(texts) && CONTEXT_KEYS.some(k => vars[k] === undefined) ? fx.context() : {};

const menuText = (text: string, options: any[]): string => `${text}\n\n${options.map((o, i) => `*${i + 1}* - ${o.label}`).join("\n")}`;

// what a person typed, matched to one of the options: the number, the name, or a keyword of the option
export const pickOption = (options: any[], answer: string): any | null => {
  // a title that was cut shows "…" at the end, and two that looked the same come with their number in front ("2. Curso de…")
  let a = normalize(answer).replace(/…$/, "").trim();
  const numbered = a.match(/^(\d+)[.)]\s+\S/);
  if (numbered && options[Number(numbered[1]) - 1]) return options[Number(numbered[1]) - 1];
  a = a.replace(/^\d+[.)]\s+/, "").trim();
  if (/^\d+$/.test(a)) return options[Number(a) - 1] || null;
  const exact = options.find(o => normalize(o.label) === a);
  if (exact) return exact;
  // buttons cut long names (20 to 24 characters): the beginning of one option is enough when it is unambiguous
  if (a.length >= 3) {
    const starts = options.filter(o => normalize(o.label).startsWith(a));
    if (starts.length === 1) return starts[0];
  }
  return (
    options.find(o =>
      String(o.keywords || "")
        .split(",")
        .map(k => normalize(k))
        .filter(Boolean)
        .includes(a)
    ) || null
  );
};

// letters and digits only, without accents: "Ji-Paraná" and "ji parana" are the same thing
const plain = (s: string): string =>
  normalize(s)
    .replace(/[^a-z0-9]+/g, " ")
    .trim();

const distance = (a: string, b: string): number => {
  const dp = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j += 1) dp[0][j] = j;
  for (let i = 1; i <= a.length; i += 1) {
    for (let j = 1; j <= b.length; j += 1) {
      dp[i][j] = Math.min(dp[i - 1][j] + 1, dp[i][j - 1] + 1, dp[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
  }
  return dp[a.length][b.length];
};

// What the person wrote, matched to a polo: the number, the exact name or city, a phrase that contains it ("moro em ji
// parana") or something close to it ("ji parna"). Several polos fit equally: the answer is returned as `ambiguous`.
export const matchPolo = (polos: PoloOption[], answer: string): { polo?: PoloOption; ambiguous?: PoloOption[] } => {
  const a = plain(answer);
  if (!a) return {};
  if (/^\d+$/.test(a)) return polos[Number(a) - 1] ? { polo: polos[Number(a) - 1] } : {};
  const keys = (p: PoloOption): string[] => [plain(p.city), plain(p.name), plain(p.name).replace(/^polo /, "")].filter(k => k.length >= 3);
  const words = a.split(" ");
  const score = (p: PoloOption): number => {
    let best = 0;
    for (const k of keys(p)) {
      if (k === a) best = Math.max(best, 100);
      else if (` ${a} `.includes(` ${k} `)) best = Math.max(best, 80 + Math.min(k.length, 15));
      else if (a.length >= 3 && ` ${k} `.includes(` ${a} `)) best = Math.max(best, 50 + a.length);
      else {
        // close spellings: compare with every stretch of the answer that has as many words as the key
        const n = k.split(" ").length;
        const tolerance = k.length >= 8 ? 2 : k.length >= 5 ? 1 : 0;
        for (let i = 0; i + n <= words.length; i += 1) {
          const d = distance(words.slice(i, i + n).join(" "), k);
          if (d <= tolerance) best = Math.max(best, 40 - d * 5);
        }
      }
    }
    return best;
  };
  const scored = polos.map(p => ({ p, s: score(p) })).filter(x => x.s > 0).sort((x, y) => y.s - x.s);
  if (!scored.length) return {};
  const top = scored.filter(x => x.s === scored[0].s);
  return top.length === 1 ? { polo: top[0].p } : { ambiguous: top.map(x => x.p) };
};

const validators: Record<string, (v: string) => string | null> = {
  text: v => (v.trim() ? v.trim().slice(0, 200) : null),
  email: v => (isEmail(v) ? v.trim().toLowerCase().slice(0, 120) : null),
  phone: v => (v.replace(/\D/g, "").length >= 10 ? v.replace(/\D/g, "").slice(0, 15) : null),
  number: v => (/\d/.test(v) ? v.replace(/\D/g, "").slice(0, 12) : null)
};
const invalidText: Record<string, string> = {
  email: "Não consegui entender o e-mail. Pode digitar de novo?",
  phone: "Não consegui entender o telefone. Digite com DDD, por exemplo 69 99999-0000.",
  number: "Preciso de um número. Pode digitar de novo?",
  text: "Não consegui entender. Pode escrever de novo?"
};

const number = (s: string): number => Number(String(s).replace(/\./g, "").replace(",", ".").replace(/[^0-9.-]/g, ""));

const conditionHolds = async (c: any, vars: Record<string, any>, fx: Effects): Promise<boolean> => {
  const field = String(c.field || "");
  // "Última mensagem da pessoa": what the person wrote in this run (the message that started it or the last answer), else the last
  // message of the conversation (a run started by a trigger)
  const raw = field.startsWith("var:") ? String(vars[field.slice(4)] ?? "") : field === "message" && typeof vars.__last === "string" && vars.__last !== "" ? vars.__last : await fx.readField(field);
  const left = normalize(raw);
  const right = normalize(String(c.value ?? ""));
  switch (c.op) {
    case "eq": return left === right;
    case "neq": return left !== right;
    case "contains": return left.includes(right);
    case "notcontains": return !left.includes(right);
    case "starts": return right !== "" && left.startsWith(right);
    case "in": return String(c.value ?? "").split(",").map(v => normalize(v)).filter(Boolean).includes(left);
    case "empty": return left === "";
    case "notempty": return left !== "";
    case "gt": case "lt": {
      const a = number(left);
      const b = number(right);
      if (left === "" || right === "" || Number.isNaN(a) || Number.isNaN(b)) return false;
      return c.op === "gt" ? a > b : a < b;
    }
    default: return false;
  }
};

// a rule holds when all of its conditions hold ("all", the default) or when any one of them does ("any")
export const ruleHolds = async (rule: any, vars: Record<string, any>, fx: Effects): Promise<boolean> => {
  const conditions = rule.all || [];
  if (!conditions.length) return false;
  const any = rule.match === "any";
  for (const c of conditions) {
    // eslint-disable-next-line no-await-in-loop
    const ok = await conditionHolds(c, vars, fx);
    if (any && ok) return true;
    if (!any && !ok) return false;
  }
  return !any;
};

// The fields of the lead a template can show ({{lead.course}}, {{lead.city}}...), read once before the text is built.
const leadFieldsIn = async (texts: string[], fx: Effects): Promise<Record<string, string>> => {
  const keys = new Set<string>();
  texts.forEach(t => String(t || "").replace(/\{\{\s*(lead\.\w+)\s*\}\}/g, (_m, k: string) => { keys.add(k); return ""; }));
  const out: Record<string, string> = {};
  for (const k of keys) out[k] = await fx.readField(k); // eslint-disable-line no-await-in-loop
  // {{responsavel}}, {{telefone}}... come along with the fields of the lead (an answer of the person with the same name wins in `fill`)
  return { ...(await contextFor(texts, {}, fx)), ...out };
};

// {{nome}}, {{primeiro_nome}}, {{lead.x}} and the answers ({{curso}}, {{var:curso}}), each value made safe for where it goes
const fill = (text: string, vars: Record<string, any>, who: { name: string; first: string }, lead: Record<string, string>, escape: (v: string) => string): string =>
  String(text || "").replace(/\{\{\s*([\w.:]+)\s*\}\}/g, (_m, raw: string) => {
    const key = raw.replace(/^(vars\.|var:)/, "");
    let v: any;
    if (key === "nome") v = who.name;
    else if (key === "primeiro_nome") v = who.first;
    else if (key.startsWith("lead.")) v = lead[key];
    else v = vars[key] !== undefined && vars[key] !== null ? vars[key] : lead[key];
    return escape(v === undefined || v === null ? "" : String(v));
  });

const jsonString = (v: string): string => JSON.stringify(v).slice(1, -1);
const MAX_HEADERS = 10;
const BLOCKED_HEADERS = ["host", "content-length", "transfer-encoding", "connection", "cookie", "proxy-authorization"];
export const API_METHODS = ["GET", "POST", "PUT", "PATCH", "DELETE"];

// the request of the block "API", built from what the person answered (the values are encoded: a name with quotes or "&" does not break it)
export const buildApiRequest = async (d: any, vars: Record<string, any>, fx: Effects): Promise<ApiRequest | null> => {
  const who = fx.who();
  const method = API_METHODS.includes(String(d.method || "").toUpperCase()) ? String(d.method).toUpperCase() : "POST";
  const bodyText = String(d.body || "").trim();
  const lead = await leadFieldsIn([d.url, bodyText], fx);
  const url = fill(String(d.url || "").trim(), vars, who, lead, encodeURIComponent);
  const headers: Record<string, string> = {};
  (Array.isArray(d.headers) ? d.headers : []).slice(0, MAX_HEADERS).forEach((h: any) => {
    const name = String(h?.name || "").replace(/[^A-Za-z0-9-]/g, "").slice(0, 60);
    const value = String(h?.value ?? "").replace(/[\r\n]/g, "").slice(0, 500);
    if (name && value && !BLOCKED_HEADERS.includes(name.toLowerCase())) headers[name] = value;
  });
  if (!bodyText || method === "GET" || method === "DELETE") return { url, method, headers };
  try {
    return { url, method, headers, body: JSON.parse(fill(bodyText, vars, who, lead, jsonString)) };
  } catch (e) {
    return null;
  }
};

// a value inside the answer: "status", "dados.situacao", "itens.0.nome"
export const pickPath = (data: any, path: string): any => {
  let cur = data;
  for (const part of String(path || "").split(".").map(p => p.trim()).filter(Boolean)) {
    if (cur === null || cur === undefined || typeof cur !== "object") return undefined;
    cur = Array.isArray(cur) && /^\d+$/.test(part) ? cur[Number(part)] : cur[part];
  }
  return cur;
};

const asText = (v: any): string => (v === undefined || v === null ? "" : typeof v === "object" ? JSON.stringify(v) : String(v)).slice(0, 500);

// a variable of the flow; the answers that are fields of the lead are saved on it too (as the block "Pergunta" does)
const keep = async (key: string, value: string, vars: Record<string, any>, fx: Effects): Promise<void> => {
  vars[key] = value;
  if (value !== "") await fx.saveField(key, value);
};

export const fieldKey = (raw: unknown): string => String(raw || "").replace(/^var:/, "").trim().replace(/[^\w]/g, "").slice(0, 40);

// the block "Atualizar campo": set, clear, add (numbers) and append (text), in order
export const applyFieldOps = async (ops: any[], vars: Record<string, any>, fx: Effects): Promise<void> => {
  const who = fx.who();
  for (const op of Array.isArray(ops) ? ops : []) {
    const key = fieldKey(op?.field);
    if (!key || key.startsWith("__")) continue; // eslint-disable-line no-continue
    // eslint-disable-next-line no-await-in-loop
    const lead = await leadFieldsIn([op.value], fx);
    const value = fill(String(op.value ?? ""), vars, who, lead, v => v).slice(0, 500);
    // a custom field of the lead ("cf_<code>") starts from what the lead has, and every change goes to the lead
    const custom = !!customCode(key);
    // eslint-disable-next-line no-await-in-loop
    const before = String(vars[key] ?? (custom ? await fx.readField(`lead.${key}`) : ""));
    switch (op.action) {
      case "clear":
        vars[key] = "";
        // eslint-disable-next-line no-await-in-loop
        if (custom) await fx.saveField(key, "");
        break;
      case "add": {
        const total = (Number(before.replace(",", ".")) || 0) + (Number(value.replace(",", ".")) || 0);
        vars[key] = String(Math.round(total * 100) / 100);
        // eslint-disable-next-line no-await-in-loop
        if (custom) await fx.saveField(key, vars[key]);
        break;
      }
      // eslint-disable-next-line no-await-in-loop
      case "append": await keep(key, before ? `${before} ${value}`.trim() : value, vars, fx); break;
      // eslint-disable-next-line no-await-in-loop
      default: await keep(key, value, vars, fx);
    }
  }
};

const turnsKey = (nodeId: string): string => `__turns_${nodeId}`;

// One step of an AI stage: the AI talks (or the fixed opening goes out), the fields it found are kept, and an exit moves the flow on.
const stageStep = async (graph: Graph, node: FlowNode, state: RunState, fx: Effects, input: string | null): Promise<StepResult> => {
  const st = cleanStage(node.data);
  const who = fx.who();
  const turns = Number(state.vars[turnsKey(node.id)] || 0);
  state.nodeId = node.id;
  state.tries = 0;
  let turn: StageTurn;
  if (turns >= st.maxTurns) turn = { text: "", exit: "limit" };
  else if (input === null && st.quiet) turn = { text: "", exit: null };
  else if (input === null && st.opening) turn = { text: st.opening, exit: null };
  else {
    state.vars[turnsKey(node.id)] = turns + 1;
    turn = await fx.aiTurn({ node, vars: state.vars, input, turns });
    // a turn that said nothing and decided nothing (a sticker, a message already answered) does not count against the limit
    if (!turn.text && !turn.exit && !Object.keys(turn.collected || {}).length) state.vars[turnsKey(node.id)] = turns;
  }
  for (const [key, value] of Object.entries(turn.collected || {})) {
    if (value === undefined || value === null || String(value) === "") continue;
    state.vars[key] = value;
    // eslint-disable-next-line no-await-in-loop
    await fx.saveField(key, String(value));
  }
  // the checklist of the stage: what the AI marked as done is kept in the run, and the stage cannot end on the happy path while a step is pending
  if (turn.stepsDone) state.vars[stepsKey(node.id)] = markSteps(st, doneSteps(state.vars, node.id), turn.stepsDone);
  if (turn.exit) {
    const lock = lockExit(st, doneSteps(state.vars, node.id), turn.exit, turn.why);
    if (lock.held) {
      // the end is refused: the stage goes on, and the next turn is told what is missing
      state.vars.__stepsHeld = pendingText(st, lock.pending);
      turn = { ...turn, exit: null };
    }
  }
  if (turn.exit && st.steps && st.steps.length) {
    // a way out that is not the happy path (limit of turns, a person asked, no interest...) with steps still pending: the team is told what was left
    const pending = pendingSteps(st, doneSteps(state.vars, node.id));
    if (pending.length) state.vars.__stepsMissing = pendingText(st, pending);
  }
  if (turn.text) {
    const out = render(turn.text, state.vars, who);
    // "uma mensagem só" holds for a normal answer; a long one (the presentation of the course) still goes in short bubbles, never as a wall
    const long = out.length > 300 && out.includes("\n\n");
    await (fx.sayBlocks && (!turn.single || long) ? fx.sayBlocks(out, turn.blocks) : fx.say(out));
  }
  if (!turn.exit) return { status: "waiting", state, path: [] };

  const exit = String(turn.exit);
  state.vars.__exit = exit;
  const target = nextNodeId(graph, node.id, exit);
  if (target) {
    const step = await advance(graph, target, state, fx);
    return { ...step, path: [node.id, ...step.path] };
  }
  state.nodeId = null;
  if (exit === "done") return { status: "done", state, path: [node.id] };
  // an exit that leads nowhere: the team takes the conversation (and knows why). The person is always told (a limit of turns says nothing by itself).
  if (!turn.text) await fx.say("Vou chamar um consultor para continuar com você. Um momento, por favor.");
  await fx.humanHandoff(node, exit, state.vars);
  return { status: "handoff", state, path: [node.id] };
};

// Runs from a block until the flow has to wait (for an answer or for time) or ends.
export const advance = async (graph: Graph, startId: string | null, state: RunState, fx: Effects): Promise<StepResult> => {
  const byId = new Map(graph.nodes.map(n => [n.id, n]));
  const path: string[] = [];
  const outcomes: Outcome[] = [];
  let current = startId;
  // the message that started the run is "the last message of the person" for the conditions
  if (state.pending && state.vars.__last === undefined) state.vars.__last = state.pending;
  const done = (status: StepResult["status"], resumeAt?: Date): StepResult => ({ status, state, path, resumeAt, outcomes });
  // a block that threw: counted as an error (by its type, never the message of the exception); the step goes on by "se der erro" when the
  // block has that exit connected, else the error goes up as before (the run stops)
  const failed = (node: FlowNode, err: unknown, alt: string | null): string | null => {
    outcomes.push({ node: node.id, kind: "error", code: codeOfBlock(node.type) });
    if (alt) return alt;
    if (err && typeof err === "object") (err as any).flowStep = { path: [...path], outcomes: [...outcomes] };
    throw err;
  };

  let budget = MAX_STEPS;
  let ctx: Record<string, string> | null = null;
  // the context of the conversation ({{responsavel}}...), read at most once per step and only when a text uses it
  const textOf = async (text: string): Promise<string> => {
    if (ctx === null && usesContext([text])) ctx = await contextFor([text], state.vars, fx);
    return render(text, state.vars, fx.who(), ctx || {});
  };
  for (let steps = 0; steps < budget; steps += 1) {
    if (!current) return done("done");
    const node = byId.get(current);
    if (!node) return done("done");
    path.push(node.id);
    const d = node.data || {};
    const go = (handle = "out") => nextNodeId(graph, node.id, handle);
    const who = fx.who();
    switch (node.type) {
      case "start":
        current = go();
        break;
      case "comment":
        current = go();
        break;
      case "message": {
        const media = mediaOf(d.media);
        // eslint-disable-next-line no-await-in-loop
        const caption = await textOf(d.text);
        const remote = String(d.mediaUrl || "").trim();
        let o: Outcome;
        if (!media && remote && fx.sayRemote) {
          // the address of the file may carry variables ({{codigo}}): each value is encoded, the host stays what the flow wrote
          // eslint-disable-next-line no-await-in-loop
          const url = fill(remote, state.vars, who, await leadFieldsIn([remote], fx), encodeURIComponent);
          // eslint-disable-next-line no-await-in-loop
          o = sayOutcome(node.id, await fx.sayRemote(url, String(d.mediaKind || "file"), caption));
        } else {
          // eslint-disable-next-line no-await-in-loop
          o = sayOutcome(node.id, media && fx.sayMedia ? await fx.sayMedia(media, caption) : await fx.say(caption));
        }
        outcomes.push(o);
        current = o.kind === "error" ? go("error") || go() : go();
        break;
      }
      case "links": {
        // the variables of the person may go in the text and in the address; a button whose address became invalid is left out
        const buttons = (Array.isArray(d.buttons) ? d.buttons : [])
          .map((b: any) => cleanLinkButtons([{ label: render(String(b?.label || ""), state.vars, who), url: render(String(b?.url || ""), state.vars, who) }]))
          .filter((b: any) => b && b.length)
          .map((b: any) => b[0]);
        // eslint-disable-next-line no-await-in-loop
        const o = sayOutcome(node.id, await fx.say(await textOf(d.text), undefined, buttons));
        outcomes.push(o);
        current = o.kind === "error" ? go("error") || go() : go();
        break;
      }
      case "buttons": {
        state.nodeId = node.id;
        state.tries = 0;
        // eslint-disable-next-line no-await-in-loop
        // (over 10 options a channel cannot show buttons: only the numbered text goes)
        await fx.say(menuText(await textOf(d.text), d.options || []), (d.options || []).length <= 10 ? { question: await textOf(d.text), options: (d.options || []).map((o: any) => ({ id: String(o.id), label: String(o.label) })) } : undefined);
        return done("waiting");
      }
      case "ask":
        state.nodeId = node.id;
        state.tries = 0;
        // eslint-disable-next-line no-await-in-loop
        await fx.say(await textOf(d.text));
        return done("waiting");
      case "polo": {
        // eslint-disable-next-line no-await-in-loop
        const polos = await fx.listPolos();
        if (!polos.length) {
          // nothing to choose from: go on instead of asking a question nobody can answer
          current = go("other") || go();
          break;
        }
        state.nodeId = node.id;
        state.tries = 0;
        const question = await textOf(d.text);
        const options = polos.map(p => ({ id: String(p.id), label: p.name }));
        // eslint-disable-next-line no-await-in-loop
        await fx.say(menuText(question, options), polos.length <= 10 ? { question, options } : undefined);
        return done("waiting");
      }
      case "condition": {
        let handle = "else";
        for (const rule of d.rules || []) {
          // eslint-disable-next-line no-await-in-loop
          if (await ruleHolds(rule, state.vars, fx)) {
            handle = String(rule.id);
            break;
          }
        }
        current = go(handle);
        break;
      }
      case "crm": {
        try {
          // eslint-disable-next-line no-await-in-loop
          const label = await fx.crm(node, state.vars);
          if (d.action === "send_to_crm") state.vars.__crm = label || true;
          current = go();
        } catch (err) {
          current = failed(node, err, null);
        }
        break;
      }
      case "delay": {
        // a time to count, or a date and time in the company's timezone (one that already passed goes on at once)
        const at = delayResumeAt(d, new Date(), getAppTz());
        if (!at) {
          current = go();
          break;
        }
        state.nodeId = node.id;
        // with a window ("das 9h às 11h", company's timezone) a counted wait resumes inside it, spread inside it
        return done("delayed", isUntilDelay(d) ? at : windowResumeAt(at, d.window, getAppTz()));
      }
      case "template": {
        const raw: any[] = Array.isArray(d.params) ? d.params.slice(0, 10) : [];
        // eslint-disable-next-line no-await-in-loop
        const lead = await leadFieldsIn(raw.map(p => String(p ?? "")), fx);
        const params = raw.map(p => templateParam(fill(String(p ?? ""), state.vars, who, lead, v => v)));
        const res = fx.sendTemplate
          ? // eslint-disable-next-line no-await-in-loop
            await fx.sendTemplate({ name: String(d.name || ""), language: String(d.language || "pt_BR"), params, body: String(d.body || "") })
          : { ok: false as const, reason: "Este canal não envia modelos." };
        // why it failed, for a message or a condition after it ({{modelo_motivo}}); empty when it went out
        state.vars.modelo_motivo = res.ok ? "" : res.reason;
        outcomes.push(res.ok ? { node: node.id, kind: "ok" } : { node: node.id, kind: "error", code: "ERR_TEMPLATE_FAILED" });
        current = res.ok ? go("sent") : go("failed");
        break;
      }
      case "loop": {
        // the list is read when the repetition starts; each turn puts the next item in the variable and goes through "para cada item"
        const key = loopKey(node.id);
        if (!state.vars[key]) state.vars[key] = { items: listItems(state.vars[String(d.list || "").replace(/^var:/, "")]).slice(0, LOOP_MAX), i: 0 };
        const loop = state.vars[key];
        const target = String(d.saveTo || "item").replace(/^var:/, "").replace(/[^\w]/g, "") || "item";
        if (loop.i < loop.items.length) {
          state.vars[target] = loop.items[loop.i];
          state.vars[`${target}_numero`] = String(loop.i + 1);
          loop.i += 1;
          budget += LOOP_STEPS;
          current = go("each");
        } else {
          delete state.vars[key];
          current = go("done");
        }
        break;
      }
      case "ai":
        try {
          // eslint-disable-next-line no-await-in-loop
          if (d.text) await fx.say(await textOf(d.text));
          // eslint-disable-next-line no-await-in-loop
          await fx.handToAi(node);
        } catch (err) {
          current = failed(node, err, go("error"));
          break;
        }
        return done("handoff");
      case "stage": {
        // the message that started the run is answered by the stage (if a block before it did not consume it)
        const input = state.pending ?? null;
        state.pending = null;
        // eslint-disable-next-line no-await-in-loop
        const step = await stageStep(graph, node, state, fx, input);
        // the outcomes of the blocks before the stage stay (a message that failed before the AI still counts as an error)
        return { ...step, path: [...path, ...step.path.filter(id => id !== node.id)], outcomes: [...outcomes, ...(step.outcomes || [])] };
      }
      case "commercial":
        try {
          // eslint-disable-next-line no-await-in-loop
          await fx.commercial(node, state.vars);
          current = go();
        } catch (err) {
          current = failed(node, err, null);
        }
        break;
      case "flow": {
        // eslint-disable-next-line no-await-in-loop
        const started = await fx.startFlow(Number(d.flowId));
        // the flow is not published: the team takes it instead of leaving the person without an answer
        // eslint-disable-next-line no-await-in-loop
        if (!started) { await fx.humanHandoff(node, "off", state.vars); return done("handoff"); }
        return done("done");
      }
      case "transfer":
        try {
          // eslint-disable-next-line no-await-in-loop
          if (d.text) await fx.say(await textOf(d.text));
          // eslint-disable-next-line no-await-in-loop
          await fx.transfer(node, state.vars);
        } catch (err) {
          current = failed(node, err, null);
          break;
        }
        return done("handoff");
      case "webhook": {
        // eslint-disable-next-line no-await-in-loop
        const req = await buildApiRequest(d, state.vars, fx);
        // eslint-disable-next-line no-await-in-loop
        const res: ApiResponse = req ? await fx.webhook(req, state.vars) : { ok: false, status: 0 };
        state.vars.api_status = String(res.status || 0);
        outcomes.push(res.ok ? { node: node.id, kind: "ok" } : { node: node.id, kind: "error", code: res.status ? "ERR_API_FAILED" : "ERR_API_UNREACHABLE", status: httpStatus(res.status) });
        if (res.ok) {
          for (const m of Array.isArray(d.map) ? d.map : []) {
            const key = fieldKey(m?.field);
            // eslint-disable-next-line no-await-in-loop
            if (key && !key.startsWith("__") && String(m?.path || "").trim()) await keep(key, asText(pickPath(res.data, m.path)), state.vars, fx);
          }
        }
        current = res.ok ? go() : go("error") || go();
        break;
      }
      case "setfield":
        // eslint-disable-next-line no-await-in-loop
        await applyFieldOps(d.ops, state.vars, fx);
        current = go();
        break;
      case "random": {
        const branches = d.branches || [];
        const total = branches.reduce((t: number, b: any) => t + (Number(b.weight) || 1), 0) || 1;
        let roll = Math.random() * total;
        let chosen = branches[branches.length - 1];
        for (const b of branches) {
          roll -= Number(b.weight) || 1;
          if (roll <= 0) {
            chosen = b;
            break;
          }
        }
        current = chosen ? go(String(chosen.id)) : null;
        break;
      }
      case "goto":
        current = d.target ? String(d.target) : null;
        break;
      case "end":
        // eslint-disable-next-line no-await-in-loop
        if (d.text) await fx.say(await textOf(d.text));
        // eslint-disable-next-line no-await-in-loop
        if (d.close) await fx.close();
        return done("done");
      default:
        return done("done");
    }
  }
  return done("done");
};

// The person answered the block the flow was waiting at (or the delay finished).
export const resume = async (graph: Graph, state: RunState, input: string, fx: Effects): Promise<StepResult> => {
  const node = graph.nodes.find(n => n.id === state.nodeId);
  if (!node) return { status: "done", state, path: [] };
  const d = node.data || {};
  const who = fx.who();
  // the end of a wait is not a message of the person: the last one stays for the conditions
  if (node.type !== "delay") state.vars.__last = input;

  if (node.type === "delay") return advance(graph, nextNodeId(graph, node.id), state, fx);

  if (node.type === "stage") {
    const step = await stageStep(graph, node, state, fx, input);
    return { ...step, path: [node.id, ...step.path.filter(id => id !== node.id)] };
  }

  if (node.type === "buttons") {
    const options = d.options || [];
    const chosen = pickOption(options, input);
    if (chosen) {
      if (d.saveTo) {
        state.vars[d.saveTo] = chosen.label;
        await fx.saveField(String(d.saveTo), chosen.label);
      }
      state.vars.__choice = chosen.label;
      const target = nextNodeId(graph, node.id, String(chosen.id));
      const step = await advance(graph, target, state, fx);
      return { ...step, path: [node.id, ...step.path] };
    }
    state.tries += 1;
    const other = nextNodeId(graph, node.id, "other");
    if (state.tries >= MAX_TRIES && other) {
      const step = await advance(graph, other, state, fx);
      return { ...step, path: [node.id, ...step.path] };
    }
    await fx.say(`Não entendi. Responda com o número de uma das opções:\n\n${options.map((o: any, i: number) => `*${i + 1}* - ${o.label}`).join("\n")}`);
    return { status: "waiting", state, path: [] };
  }

  if (node.type === "polo") {
    const polos = await fx.listPolos();
    const found = matchPolo(polos, input);
    if (found.polo) {
      state.vars.polo = found.polo.name;
      state.vars.poloId = found.polo.id;
      await fx.setPolo(found.polo.id);
      const step = await advance(graph, nextNodeId(graph, node.id), state, fx);
      return { ...step, path: [node.id, ...step.path] };
    }
    state.tries += 1;
    const other = nextNodeId(graph, node.id, "other");
    if (state.tries >= MAX_TRIES && other) {
      const step = await advance(graph, other, state, fx);
      return { ...step, path: [node.id, ...step.path] };
    }
    const list = (found.ambiguous || polos).map(p => `*${polos.indexOf(p) + 1}* - ${p.name}`).join("\n");
    await fx.say(found.ambiguous ? `Encontrei mais de um polo. Qual deles?\n\n${list}` : `Não encontrei esse polo. Responda com o número, o nome ou a cidade:\n\n${list}`);
    return { status: "waiting", state, path: [] };
  }

  if (node.type === "ask") {
    const kind = d.validate && validators[d.validate] ? d.validate : "text";
    const value = validators[kind](input);
    if (value === null) {
      state.tries += 1;
      await fx.say(invalidText[kind]);
      return { status: "waiting", state, path: [] };
    }
    const field = String(d.field);
    state.vars[field] = value;
    await fx.saveField(field, value);
    const step = await advance(graph, nextNodeId(graph, node.id), state, fx);
    return { ...step, path: [node.id, ...step.path] };
  }
  void who;
  return { status: "done", state, path: [] };
};

export const firstNode = (graph: Graph): FlowNode | undefined => graph.nodes.find(n => n.type === "start");
export { handleOf };
