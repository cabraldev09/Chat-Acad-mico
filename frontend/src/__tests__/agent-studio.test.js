import { describe, expect, it } from "vitest";

import { MODEL_CHOICES, SECTIONS, providerOptions, stepsOf } from "../pages/AiAgents/AgentStudio";

describe("editor do agente", () => {
  it("lê a retomada única salva antes da cadência", () => {
    expect(stepsOf({ enabled: true, minutes: 45, message: "Oi?" })).toEqual([{ minutes: 45, message: "Oi?" }]);
    expect(stepsOf(undefined)).toHaveLength(1);
  });
  it("mostra no máximo três retomadas", () => {
    const steps = stepsOf({ steps: [1, 2, 3, 4].map((n) => ({ minutes: n * 10, message: `m${n}` })) });
    expect(steps.map((s) => s.minutes)).toEqual([10, 20, 30]);
  });
  it("tem as seções na ordem do menu e um modelo padrão por provedor", () => {
    expect(SECTIONS.map((s) => s.key)).toEqual(["agente", "configuracoes", "comportamentos", "descobrir", "modelo", "ferramentas", "conhecimento", "instrucoes", "uso"]);
    expect(MODEL_CHOICES.anthropic[0].id).toBe("claude-haiku-5-5");
    expect(MODEL_CHOICES.openai[0].id).toBe("gpt-4o-mini");
  });
  it("lista os modelos Gemini só quando há chave do Gemini (ou o agente já usa o Gemini)", () => {
    expect(MODEL_CHOICES.gemini.map((m) => m.id)).toEqual(["gemini-2.5-flash-lite", "gemini-2.5-flash", "gemini-2.5-pro"]);
    expect(providerOptions({ gemini: false }, "anthropic").map((o) => o.id)).toEqual(["anthropic", "openai"]);
    expect(providerOptions(null, "openai").map((o) => o.id)).toEqual(["anthropic", "openai"]);
    expect(providerOptions({ gemini: true }, "anthropic").map((o) => o.id)).toEqual(["anthropic", "openai", "gemini"]);
    expect(providerOptions({ gemini: false }, "gemini").map((o) => o.id)).toEqual(["anthropic", "openai", "gemini"]);
  });
});
