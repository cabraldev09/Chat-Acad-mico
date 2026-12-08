import { describe, expect, it } from "vitest";

import { MODEL_CHOICES, SECTIONS, idleCloseOf, offenseLimitOf, providerOptions, sectionOf, stageAllowed, stepsOf, withFollowUp, withIdleClose } from "../pages/AiAgents/AgentStudio";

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
    expect(SECTIONS.map((s) => s.key)).toEqual(["agente", "configuracoes", "comportamentos", "ferramentas", "interacoes", "conhecimento", "instrucoes", "analises"]);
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
  it("abre as seções antigas onde o conteúdo está agora", () => {
    expect(sectionOf("descobrir")).toBe("comportamentos");
    expect(sectionOf("modelo")).toBe("configuracoes");
    expect(sectionOf("uso")).toBe("analises");
    expect(sectionOf("2")).toBe("ferramentas");
    expect(sectionOf("interacoes")).toBe("interacoes");
    expect(sectionOf("qualquer")).toBe("agente");
    expect(sectionOf(null)).toBe("agente");
  });
  it("só oferece etapas abertas que não sejam de matrícula", () => {
    expect(stageAllowed({ name: "Qualificado", type: "open" })).toBe(true);
    expect(stageAllowed({ name: "Contato" })).toBe(true);
    expect(stageAllowed({ name: "Matriculado", type: "open" })).toBe(false);
    expect(stageAllowed({ name: "Matrícula feita", type: "open" })).toBe(false);
    expect(stageAllowed({ name: "Ganho", type: "won" })).toBe(false);
    expect(stageAllowed(null)).toBe(false);
  });
  it("limite de ofensas: 2 por padrão, 0 desliga, até 10", () => {
    expect(offenseLimitOf({})).toBe(2);
    expect(offenseLimitOf({ offenseLimit: 0 })).toBe(0);
    expect(offenseLimitOf({ offenseLimit: 25 })).toBe(10);
    expect(offenseLimitOf({ offenseLimit: "" })).toBe(2);
  });
  it("encerrar quando a pessoa some: desligado por padrão, 10 e 30 minutos", () => {
    expect(idleCloseOf({})).toEqual({ enabled: false, askMinutes: 10, closeMinutes: 30 });
    expect(idleCloseOf({ idleClose: { enabled: true, askMinutes: 15, closeMinutes: 60 } })).toEqual({ enabled: true, askMinutes: 15, closeMinutes: 60 });
  });
  it("encerrar quando a pessoa some e a retomada automática não ficam ligados juntos", () => {
    const both = withIdleClose({ followUp: { enabled: true, steps: [{ minutes: 30, message: "Oi?" }] } }, { enabled: true });
    expect(both.idleClose.enabled).toBe(true);
    expect(both.followUp.enabled).toBe(false);
    // the cadence is kept for when it is turned on again
    expect(both.followUp.steps).toHaveLength(1);
    const back = withFollowUp(both, { enabled: true });
    expect(back.followUp.enabled).toBe(true);
    expect(back.idleClose.enabled).toBe(false);
    // changing the minutes never turns the other off
    expect(withIdleClose({ followUp: { enabled: true }, idleClose: { enabled: false } }, { askMinutes: 12 }).followUp.enabled).toBe(true);
  });
});
