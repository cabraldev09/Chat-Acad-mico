import { describe, expect, it } from "vitest";

import { MODEL_CHOICES, SECTIONS, stepsOf } from "../pages/AiAgents/AgentStudio";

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
});
