import AiAgent from "../../models/AiAgent";
import AppError from "../../errors/AppError";
import { INSTRUCTIONS_MAX, normalizeOptions } from "./AgentOptions";
import { policyOf } from "./Policy";

// What a draft of the agent may change (never the key, the provider, the model, the connections nor on/off): the draft saved with
// "Rascunho" and the editor's screen sent to "Testar" (applied in memory only, never saved).
export const DRAFT_KEYS = ["name", "systemPrompt", "handoffMessage", "persona", "slots", "functions", "maxTokens", "handoffAfterTurns", "waitSeconds"];

export const draftPatchOf = (raw: any): Record<string, any> => {
  const draft: Record<string, any> = {};
  DRAFT_KEYS.forEach(k => { if (raw && raw[k] !== undefined) draft[k] = raw[k]; });
  if (draft.persona && typeof draft.persona === "object") { draft.persona = { ...draft.persona }; delete draft.persona.draft; }
  if (draft.systemPrompt !== undefined && draft.systemPrompt !== null && String(draft.systemPrompt).length > INSTRUCTIONS_MAX) throw new AppError("ERR_AI_INSTRUCTIONS_TOO_LONG");
  if (JSON.stringify(draft).length > 200000) throw new AppError("ERR_AI_PERSONA_INVALID");
  return draft;
};

// the agent as the draft would make it, only in memory
export const applyDraft = (agent: AiAgent, raw: any): AiAgent => {
  const patch = draftPatchOf(raw);
  if (patch.persona && typeof patch.persona === "object") patch.persona = { ...patch.persona, ...policyOf(patch.persona), ...normalizeOptions(patch.persona) };
  else delete patch.persona;
  agent.set(patch as any);
  return agent;
};
