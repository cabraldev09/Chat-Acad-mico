// The options of an agent that are kept in its persona (no column): the model's sampling, hearing voice notes, which internal tools it may use and
// the tags it may put on a lead. Read through these functions only, so a value saved by hand or by an older screen never reaches the provider as is.

export const INSTRUCTIONS_MAX = 15000;

// tools the administrator may turn off; salvar_lead is the agent's own job (qualifying) and stays always on. The actions that change
// something outside the conversation (a tag, a task with a date, the end of the attendance) start off: the administrator turns each one on.
export const OPTIONAL_TOOLS = ["buscar_curso", "listar_polos", "colocar_etiqueta", "agendar_horario", "encerrar_atendimento"] as const;
export type OptionalTool = typeof OPTIONAL_TOOLS[number];
const OFF_BY_DEFAULT: OptionalTool[] = ["colocar_etiqueta", "agendar_horario", "encerrar_atendimento"];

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
  return set === undefined ? !OFF_BY_DEFAULT.includes(name) : set === true;
};

export const toolTagsOf = (persona: any): ToolTag[] =>
  (Array.isArray(persona?.toolTags) ? persona.toolTags : [])
    .map((t: any) => ({ id: Number(t?.id), name: String(t?.name || "").trim().slice(0, 60) }))
    .filter((t: ToolTag) => Number.isInteger(t.id) && t.id > 0 && t.name)
    .slice(0, 20);

// the sampling part of a request: nothing when the administrator never set it, so each model keeps its own default
export const samplingOf = (persona: any): { temperature?: number } => {
  const t = temperatureOf(persona);
  return t === null ? {} : { temperature: t };
};

// what the controller keeps of these options when the agent is saved
export const normalizeOptions = (persona: any): Record<string, any> => {
  const tools: Record<string, boolean> = {};
  OPTIONAL_TOOLS.forEach(name => { tools[name] = toolEnabled(persona, name); });
  return { temperature: temperatureOf(persona), understandAudio: hearsAudio(persona), tools, toolTags: toolTagsOf(persona), mode: agentModeOf(persona) };
};
