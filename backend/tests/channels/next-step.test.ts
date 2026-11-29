import { describe, expect, it } from "vitest";
import { splitNextStep } from "../../src/services/CopilotServices/NextStep";

describe("the next step the copilot decided, apart from the message", () => {
  it("takes the PASSO line out of the message", () => {
    expect(splitNextStep("PASSO: enviar a simulação da bolsa\nPerfeito, Ana. Vou preparar a sua simulação agora. Qual o melhor dia de vencimento para você?"))
      .toEqual({ step: "enviar a simulação da bolsa", text: "Perfeito, Ana. Vou preparar a sua simulação agora. Qual o melhor dia de vencimento para você?" });
  });
  it("accepts the ways a model writes it", () => {
    expect(splitNextStep("**Próximo passo:** confirmar o polo.\n\nMensagem: Você prefere o polo do centro?").step).toBe("confirmar o polo");
    expect(splitNextStep("**Próximo passo:** confirmar o polo.\n\nMensagem: Você prefere o polo do centro?").text).toBe("Você prefere o polo do centro?");
    expect(splitNextStep("passo - pedir o histórico\nPode me enviar o seu histórico?").step).toBe("pedir o histórico");
  });
  it("a reply without the step stays whole", () => {
    expect(splitNextStep("Claro! O curso tem duração de 4 anos. Qual o seu objetivo com ele?")).toEqual({ step: null, text: "Claro! O curso tem duração de 4 anos. Qual o seu objetivo com ele?" });
    expect(splitNextStep("")).toEqual({ step: null, text: "" });
  });
  it("a word 'passo' inside the message is not the step", () => {
    expect(splitNextStep("O próximo passo é a matrícula, tudo bem?").step).toBe(null);
  });
});
