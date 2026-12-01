import { describe, expect, it } from "vitest";

import { MAX_AI_INSTRUCTIONS, campaignAgentGraph, cleanAiInstructions } from "../../src/services/CampaignServices/AgentFlow";
import { REPLY_MOVED_NOTICE, replyFirstMessage, replyMoveNote } from "../../src/services/CampaignServices/ReplyNumber";
import { answeredOnCampaignNumber } from "../../src/services/FlowServices/CampaignFlow";
import { validateGraph } from "../../src/services/FlowServices/Graph";
import { cleanStage } from "../../src/services/FlowServices/StageSpec";

describe("campanha atendida por um agente de IA", () => {
  it("o fluxo interno tem o início, a etapa do agente (com o objetivo da campanha e o que ele deve fazer) e o fim, e não tem erros", () => {
    const graph = campaignAgentGraph({ agentId: 7, objective: "Lembrar quem não pagou a matrícula", instructions: "Pergunte se a pessoa ainda quer estudar." });
    expect(graph.nodes.map(n => n.type)).toEqual(["start", "stage", "end"]);
    expect(graph.edges).toHaveLength(2);
    const stage = cleanStage(graph.nodes[1].data);
    expect(stage.agentId).toBe(7);
    expect(stage.objective).toMatch(/Lembrar quem não pagou a matrícula/);
    expect(stage.instructions).toBe("Pergunte se a pessoa ainda quer estudar.");
    expect(validateGraph(graph, { hasAiAgent: true }).filter(i => i.level === "error")).toEqual([]);
  });

  it("sem objetivo a etapa ainda tem um objetivo, e as instruções ficam curtas e limpas", () => {
    const stage = cleanStage(campaignAgentGraph({ agentId: 1, objective: "", instructions: null }).nodes[1].data);
    expect(stage.objective.length).toBeGreaterThan(10);
    expect(stage.instructions).toBe("");
    expect(cleanAiInstructions("  a\r\n\n\n\nb  ")).toBe("a\n\nb");
    expect(cleanAiInstructions("   ")).toBeNull();
    expect(cleanAiInstructions("x".repeat(900))!.length).toBe(MAX_AI_INSTRUCTIONS);
  });
});

describe("campanha que atende as respostas em outro número", () => {
  it("o aviso no número de envio e a primeira mensagem do outro número são curtos e sem emojis", () => {
    expect(REPLY_MOVED_NOTICE).toBe("Vamos continuar a conversa pelo nosso outro número. Já te chamamos por lá.");
    expect(replyFirstMessage("MARIA clara souza")).toBe("Oi, Maria! Continuando por aqui.");
    expect(replyFirstMessage("5569999990000")).toBe("Oi! Continuando por aqui.");
    expect(replyFirstMessage(null)).toBe("Oi! Continuando por aqui.");
    expect(/\p{Extended_Pictographic}/u.test(REPLY_MOVED_NOTICE + replyFirstMessage("Ana"))).toBe(false);
  });

  it("a nota da troca diz a campanha, a conexão e o envio (uma vez por envio)", () => {
    expect(replyMoveNote("Matrícula", 42, "QR Respostas")).toBe('A pessoa respondeu à campanha "Matrícula" e a conversa passou para a conexão QR Respostas (envio nº 42).');
  });

  it("o bot da campanha vale no número de envio e no número das respostas, não em outro", () => {
    expect(answeredOnCampaignNumber({ whatsappId: 1, replyWhatsappId: 2 }, 1)).toBe(true);
    expect(answeredOnCampaignNumber({ whatsappId: 1, replyWhatsappId: 2 }, 2)).toBe(true);
    expect(answeredOnCampaignNumber({ whatsappId: 1, replyWhatsappId: null }, 2)).toBe(false);
    expect(answeredOnCampaignNumber({ whatsappId: 1 }, 3)).toBe(false);
    expect(answeredOnCampaignNumber({ whatsappId: null }, 3)).toBe(true);
  });
});
