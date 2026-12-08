import { describe, expect, it } from "vitest";

import { OFFENSE_RULE, handleOffense, isOffensive } from "../../src/services/AiServices/Offense";
import { normalizeOptions, offenseLimitOf } from "../../src/services/AiServices/AgentOptions";

// Limite de ofensas: conta as mensagens ofensivas da pessoa na conversa (só o número) e passa para a equipe no limite.
const ticketOf = (aiOffenses: number | null = null) => {
  const t: any = { id: 1, aiOffenses, update: async (d: any) => Object.assign(t, d) };
  return t;
};

describe("ofensas", () => {
  it("reconhece palavrão e insulto por palavra inteira, sem acento e sem diferença de maiúsculas", () => {
    expect(isOffensive("Você é um IDIOTA")).toBe(true);
    expect(isOffensive("seu estúpido")).toBe(true);
    expect(isOffensive("vai tomar no cu")).toBe(true);
    expect(isOffensive("foda-se esse atendimento")).toBe(true);
    // palavra que só contém o termo não conta
    expect(isOffensive("Qual o valor do curso de Burocracia?")).toBe(false);
    expect(isOffensive("Moro em Curitiba e quero estudar")).toBe(false);
    expect(isOffensive("Quero computação")).toBe(false);
    expect(isOffensive("")).toBe(false);
  });

  it("limite padrão 2; 0 desliga; fica entre 0 e 10", () => {
    expect(offenseLimitOf({})).toBe(2);
    expect(offenseLimitOf({ offenseLimit: 0 })).toBe(0);
    expect(offenseLimitOf({ offenseLimit: 40 })).toBe(10);
    expect(offenseLimitOf({ offenseLimit: "abc" })).toBe(2);
    expect(normalizeOptions({}).offenseLimit).toBe(2);
  });

  it("abaixo do limite: conta, não passa para a equipe e pede a regra de respeito no prompt", async () => {
    const t = ticketOf();
    const r = await handleOffense(t, {}, "seu idiota");
    expect(r).toEqual({ offended: true, reached: false, rule: OFFENSE_RULE });
    expect(t.aiOffenses).toBe(1);
    expect(OFFENSE_RULE).toMatch(/respeit/i);
  });

  it("no limite: passa para a equipe", async () => {
    const t = ticketOf(1);
    expect((await handleOffense(t, {}, "imbecil")).reached).toBe(true);
    expect(t.aiOffenses).toBe(2);
  });

  it("mensagem sem ofensa não conta nem muda o prompt", async () => {
    const t = ticketOf(1);
    expect(await handleOffense(t, {}, "quero saber do curso")).toEqual({ offended: false, reached: false, rule: null });
    expect(t.aiOffenses).toBe(1);
  });

  it("limite 0: conta e responde com respeito, mas nunca passa para a equipe por isso", async () => {
    const t = ticketOf(5);
    expect(await handleOffense(t, { offenseLimit: 0 }, "otário")).toEqual({ offended: true, reached: false, rule: OFFENSE_RULE });
  });

  it("nunca guarda o texto da mensagem", async () => {
    const t = ticketOf();
    await handleOffense(t, {}, "seu idiota");
    expect(JSON.stringify(t)).not.toMatch(/idiota/);
  });
});
