import { describe, expect, it } from "vitest";

import { MAX_AI_INSTRUCTIONS, cleanAiInstructions } from "../../src/services/CampaignServices/AgentFlow";
import { campaignAgentUntil, campaignBrief, campaignMarkActive } from "../../src/services/CampaignServices/ReplyAgent";
import { REPLY_MOVED_NOTICE, replyFirstMessage, replyMoveNote } from "../../src/services/CampaignServices/ReplyNumber";
import { answeredOnCampaignNumber } from "../../src/services/FlowServices/CampaignFlow";

describe("campanha atendida por um agente de IA", () => {
  it("as instruções ficam curtas e limpas", () => {
    expect(cleanAiInstructions("  a\r\n\n\n\nb  ")).toBe("a\n\nb");
    expect(cleanAiInstructions("   ")).toBeNull();
    expect(cleanAiInstructions("x".repeat(900))!.length).toBe(MAX_AI_INSTRUCTIONS);
  });

  it("a conversa fica com o agente da campanha por 7 dias depois da resposta, e nunca depois", () => {
    const replied = new Date("2026-12-01T12:00:00Z");
    const until = campaignAgentUntil(replied);
    expect(until.toISOString()).toBe("2026-12-08T12:00:00.000Z");
    expect(campaignMarkActive({ campaignId: 3, campaignUntil: until }, new Date("2026-12-08T11:59:00Z"))).toBe(true);
    expect(campaignMarkActive({ campaignId: 3, campaignUntil: until }, new Date("2026-12-08T12:00:00Z"))).toBe(false);
    expect(campaignMarkActive({ campaignId: null, campaignUntil: until }, replied)).toBe(false);
    expect(campaignMarkActive({ campaignId: 3, campaignUntil: null }, replied)).toBe(false);
  });

  it("o prompt do agente recebe o objetivo e o que a campanha pediu, sem inventar quando falta", () => {
    const brief = campaignBrief({ objective: "Marcar uma demonstração com quem mantém polos", aiInstructions: "Confira se fala com quem decide." });
    expect(brief).toMatch(/resposta da pessoa a uma campanha/);
    expect(brief).toMatch(/Objetivo da campanha: Marcar uma demonstração com quem mantém polos/);
    expect(brief).toMatch(/Confira se fala com quem decide\./);
    const bare = campaignBrief({ objective: "", aiInstructions: null });
    expect(bare).not.toMatch(/Objetivo da campanha/);
    expect(bare).not.toMatch(/pediu/);
    expect(/\p{Extended_Pictographic}/u.test(brief)).toBe(false);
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
