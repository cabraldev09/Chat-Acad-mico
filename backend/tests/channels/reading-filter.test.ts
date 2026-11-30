import { describe, expect, it } from "vitest";

import { categoryOf, hasSalesSignal } from "../../src/services/ReadingServices/Kinds";

describe("leitura das conversas copiadas: filtro local antes da IA", () => {
  it("conversa de venda passa para a IA, com ou sem acento", () => {
    expect(hasSalesSignal(["Oi", "Quanto fica a mensalidade?"])).toBe(true);
    expect(hasSalesSignal(["Quero fazer a matrícula"])).toBe(true);
    expect(hasSalesSignal(["tem pós em EAD?"])).toBe(true);
    expect(hasSalesSignal(["oi", "Te mando a proposta e a grade"])).toBe(true);
  });
  it("quem pede informação, vem do anúncio ou pergunta da turma também passa (antes ficava de fora e o lead nunca era lido)", () => {
    expect(hasSalesSignal(["Oi, vi o anúncio e queria mais informações"])).toBe(true);
    expect(hasSalesSignal(["Boa tarde, tenho interesse"])).toBe(true);
    expect(hasSalesSignal(["Ainda tem vaga na turma de fevereiro?"])).toBe(true);
    expect(hasSalesSignal(["É semipresencial?"])).toBe(true);
  });
  it("o nome de um curso do catálogo conta como sinal", () => {
    expect(hasSalesSignal(["Oi, quero saber de Pedagogia"], ["Pedagogia", "Administração"])).toBe(true);
    expect(hasSalesSignal(["oi, e a administracao?"], ["Administração"])).toBe(true);
    expect(hasSalesSignal(["Oi, quero saber de Pedagogia"], [])).toBe(false);
  });
  it("conversa pessoal fica de fora e não custa nada", () => {
    expect(hasSalesSignal(["oi amigo, churrasco sábado?", "Bora!"], ["Pedagogia"])).toBe(false);
    expect(hasSalesSignal(["", " "])).toBe(false);
    // parte de outra palavra não conta: "cursor", "polonês", "posto"
    expect(hasSalesSignal(["mexe o cursor", "comida polonesa", "passa no posto"])).toBe(false);
  });
});

describe("as quatro situações da leitura", () => {
  const lead = (situation: any, stage: any = null) => ({ isLead: true, situation, stage });
  it("desistiu é perdido, mesmo com o cliente por último", () => {
    expect(categoryOf(lead("desistiu"), false)).toBe("perdido");
  });
  it("o cliente falou por último e ninguém respondeu: esquecido", () => {
    expect(categoryOf(lead("em_andamento", "proposal"), false)).toBe("esquecido");
    expect(categoryOf(lead("sem_resposta"), false)).toBe("esquecido");
  });
  it("em andamento e já qualificado, com o consultor por último: qualificado", () => {
    expect(categoryOf(lead("em_andamento", "qualified"), true)).toBe("qualificado");
    expect(categoryOf(lead("em_andamento", "proposal"), true)).toBe("qualificado");
  });
  it("no começo ou parado, com o consultor por último: pronto para follow-up", () => {
    expect(categoryOf(lead("em_andamento", "in_service"), true)).toBe("follow_up");
    expect(categoryOf(lead("sem_resposta"), true)).toBe("follow_up");
  });
  it("matrícula a confirmar e quem não é lead não têm situação", () => {
    expect(categoryOf(lead("matriculado"), true)).toBe(null);
    expect(categoryOf({ isLead: false, situation: "em_andamento", stage: null }, false)).toBe(null);
  });
});

describe("o texto das situações no aviso", () => {
  it("singular e plural", async () => {
    const { categoryCount } = await import("../../src/services/ReadingServices/Kinds");
    expect(categoryCount("esquecido", 1)).toBe("1 esquecido");
    expect(categoryCount("follow_up", 3)).toBe("3 prontos para follow-up");
  });
});
