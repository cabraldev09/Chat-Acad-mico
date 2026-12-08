import { describe, expect, it } from "vitest";

import { applyDraft, draftPatchOf } from "../../src/services/AiServices/Draft";

// "Testar" no editor do agente: a conversa de teste usa o que está na tela (sem salvar). Dados fictícios.
describe("rascunho do agente usado no teste", () => {
  it("só os campos do rascunho entram; a chave, o provedor e o modelo ficam como estão", () => {
    const patch = draftPatchOf({ name: "Novo", apiKey: "segredo", provider: "openai", model: "x", persona: { tone: "leve", draft: { velho: true }, emoji: true }, maxTokens: 500 });
    expect(Object.keys(patch).sort()).toEqual(["maxTokens", "name", "persona"]);
    expect(patch.persona.draft).toBeUndefined();
  });
  it("recusa instruções longas demais e rascunho grande demais", () => {
    expect(() => draftPatchOf({ systemPrompt: "a".repeat(15001) })).toThrow("ERR_AI_INSTRUCTIONS_TOO_LONG");
    expect(() => draftPatchOf({ systemPrompt: "a".repeat(10000), slots: Array.from({ length: 40 }, () => "b".repeat(6000)) })).toThrow("ERR_AI_PERSONA_INVALID");
  });
  it("aplica na memória com as opções normalizadas, sem gravar", () => {
    const set: any[] = [];
    const agent: any = { persona: { tone: "a" }, set: (p: any) => set.push(p) };
    applyDraft(agent, { persona: { tools: { criar_lead: true }, greeting: { enabled: true, text: " Oi " } } });
    expect(set).toHaveLength(1);
    expect(set[0].persona.tools.criar_lead).toBe(true);
    expect(set[0].persona.tools.mover_etapa).toBe(false);
    expect(set[0].persona.greeting).toEqual({ enabled: true, text: "Oi" });
  });
});
