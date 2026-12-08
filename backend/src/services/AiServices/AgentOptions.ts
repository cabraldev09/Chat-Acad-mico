// The options of an agent that are kept in its persona (no column): the model's sampling, hearing voice notes, which internal tools it may use and
// the tags it may put on a lead. Read through these functions only, so a value saved by hand or by an older screen never reaches the provider as is.

export const INSTRUCTIONS_MAX = 15000;

// tools the administrator may turn off; salvar_lead is the agent's own job (qualifying) and stays always on. The actions that change
// something outside the conversation (a lead, a column, a tag, a task, a note, the end of the attendance) start off: the administrator turns
// each one on. No tool deletes anything.
export const OPTIONAL_TOOLS = [
  "buscar_curso", "listar_polos", "colocar_etiqueta", "tirar_etiqueta", "agendar_horario", "encerrar_atendimento",
  "criar_lead", "atualizar_lead", "mover_etapa", "criar_tarefa", "adicionar_nota"
] as const;
export type OptionalTool = typeof OPTIONAL_TOOLS[number];
const ON_BY_DEFAULT: OptionalTool[] = ["buscar_curso", "listar_polos"];

// the fields of the lead atualizar_lead may overwrite (only the ones the administrator chose; salvar_lead keeps filling only empty fields)
export const LEAD_FIELDS: Record<string, { label: string; column: string }> = {
  nome: { label: "Nome", column: "name" },
  email: { label: "E-mail", column: "email" },
  cidade: { label: "Cidade", column: "city" },
  estado: { label: "Estado", column: "state" },
  curso: { label: "Curso de interesse", column: "courseId" },
  modalidade: { label: "Modalidade", column: "modality" },
  forma_ingresso: { label: "Forma de ingresso", column: "admissionType" },
  turno: { label: "Turno", column: "shift" }
};

// "responde": the agent talks to the people of its connections (the default). "acompanha": it only reads the conversations and leaves a
// note with a suggestion for the team; it never sends anything to the lead, books nothing, ends nothing and starts no flow.
export type AgentMode = "responde" | "acompanha";
export const agentModeOf = (persona: any): AgentMode => (persona?.mode === "acompanha" ? "acompanha" : "responde");
export const observesOnly = (persona: any): boolean => agentModeOf(persona) === "acompanha";

export interface ToolTag { id: number; name: string }

export const temperatureOf = (persona: any): number | null => {
  const raw = persona?.temperature;
  if (raw === undefined || raw === null || raw === "") return null;
  const n = Number(raw);
  return Number.isFinite(n) ? Math.round(Math.min(1, Math.max(0, n)) * 100) / 100 : null;
};

// voice notes are written down before the answer unless the administrator turned it off
export const hearsAudio = (persona: any): boolean => persona?.understandAudio !== false;

export const toolEnabled = (persona: any, name: OptionalTool): boolean => {
  const set = persona?.tools && typeof persona.tools === "object" ? persona.tools[name] : undefined;
  return set === undefined ? ON_BY_DEFAULT.includes(name) : set === true;
};

export const toolTagsOf = (persona: any): ToolTag[] =>
  (Array.isArray(persona?.toolTags) ? persona.toolTags : [])
    .map((t: any) => ({ id: Number(t?.id), name: String(t?.name || "").trim().slice(0, 60) }))
    .filter((t: ToolTag) => Number.isInteger(t.id) && t.id > 0 && t.name)
    .slice(0, 20);

// the columns mover_etapa may put the lead in (the controller keeps only open columns that exist, with their current name)
export const toolStagesOf = (persona: any): ToolTag[] =>
  (Array.isArray(persona?.toolStages) ? persona.toolStages : [])
    .map((t: any) => ({ id: Number(t?.id), name: String(t?.name || "").trim().slice(0, 60) }))
    .filter((t: ToolTag) => Number.isInteger(t.id) && t.id > 0 && t.name)
    .slice(0, 30);

export const leadFieldsOf = (persona: any): string[] =>
  [...new Set<string>((Array.isArray(persona?.leadFields) ? persona.leadFields : []).map((f: any) => String(f)))]
    .filter(f => Object.prototype.hasOwnProperty.call(LEAD_FIELDS, f));

// "Apenas atendimento atual": the agent reads only the messages of the attendance that is open now (never the summary of the ones before)
export const currentOnly = (persona: any): boolean => persona?.currentOnly === true;

// the first message of each attendance, sent by the agent before its answer (simple mode); turned on only with a text
export const GREETING_MAX = 300;
export const greetingOf = (persona: any): { enabled: boolean; text: string } => {
  const text = String(persona?.greeting?.text || "").trim().slice(0, GREETING_MAX);
  return { enabled: persona?.greeting?.enabled === true && !!text, text: persona?.greeting?.enabled === true && !text ? "" : text };
};

// what happens when the agent reaches its limit of answers: the team takes it (the default) or the attendance ends
export const turnLimitActionOf = (persona: any): "equipe" | "encerrar" => (persona?.turnLimitAction === "encerrar" ? "encerrar" : "equipe");

// who takes the conversation when the agent hands it over: the polo's team (the default), a queue, or one of some attendants
export interface HandoffTarget { kind: "polo" | "fila" | "atendentes"; queueId: number | null; userIds: number[] }
export const handoffTargetOf = (persona: any): HandoffTarget => {
  const t = persona?.handoffTarget || {};
  const queueId = Number(t.queueId);
  const userIds = [...new Set((Array.isArray(t.userIds) ? t.userIds : []).map(Number).filter((n: number) => Number.isInteger(n) && n > 0))].slice(0, 50) as number[];
  if (t.kind === "fila" && Number.isInteger(queueId) && queueId > 0) return { kind: "fila", queueId, userIds: [] };
  if (t.kind === "atendentes" && userIds.length) return { kind: "atendentes", queueId: null, userIds };
  return { kind: "polo", queueId: null, userIds: [] };
};

// "Só acompanha" + "Gravar no CRM o que perceber": the empty fields of the lead and the allowed tags are written; nothing is ever sent
export const observeWritesOf = (persona: any): boolean => persona?.observeWrites === true;

// the sampling part of a request: nothing when the administrator never set it, so each model keeps its own default
export const samplingOf = (persona: any): { temperature?: number } => {
  const t = temperatureOf(persona);
  return t === null ? {} : { temperature: t };
};

// "Passar para a equipe depois de N ofensas" (Comportamentos): 2 by default, 0 turns the handoff off (the agent still answers with respect)
export const OFFENSE_LIMIT_DEFAULT = 2;
export const offenseLimitOf = (persona: any): number => {
  const raw = persona?.offenseLimit;
  const n = Number(raw);
  if (raw === undefined || raw === null || raw === "" || !Number.isFinite(n)) return OFFENSE_LIMIT_DEFAULT;
  return Math.min(10, Math.max(0, Math.floor(n)));
};

// "Encerrar quando a pessoa some" (Configurações): off by default. X minutes after the last message of the agent with no answer it asks once
// "Posso ajudar em mais alguma coisa?" and Y minutes later ends the attendance (workers/AiIdleClose). Never together with the retakes
// ("Retomada automática"): with them on, this stays off.
export const idleCloseOf = (persona: any): { enabled: boolean; askMinutes: number; closeMinutes: number } => {
  const i = persona?.idleClose || {};
  const minutes = (value: unknown, fallback: number, min: number): number => {
    const n = Number(value);
    return value === undefined || value === null || value === "" || !Number.isFinite(n) ? fallback : Math.min(1380, Math.max(min, Math.floor(n)));
  };
  return { enabled: i.enabled === true && persona?.followUp?.enabled !== true, askMinutes: minutes(i.askMinutes, 10, 3), closeMinutes: minutes(i.closeMinutes, 30, 3) };
};

// what the controller keeps of these options when the agent is saved
export const normalizeOptions = (persona: any): Record<string, any> => {
  const tools: Record<string, boolean> = {};
  OPTIONAL_TOOLS.forEach(name => { tools[name] = toolEnabled(persona, name); });
  return {
    temperature: temperatureOf(persona), understandAudio: hearsAudio(persona), tools, toolTags: toolTagsOf(persona), mode: agentModeOf(persona),
    toolStages: toolStagesOf(persona), leadFields: leadFieldsOf(persona), currentOnly: currentOnly(persona), greeting: greetingOf(persona),
    turnLimitAction: turnLimitActionOf(persona), handoffTarget: handoffTargetOf(persona), observeWrites: observeWritesOf(persona),
    offenseLimit: offenseLimitOf(persona), idleClose: idleCloseOf(persona)
  };
};
