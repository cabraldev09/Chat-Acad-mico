import { describe, expect, it } from "vitest";

import { conversationFacts, factsHeader, mediaLine, nearestStageKey, reconcileAnswer, stageFloor } from "../../src/services/ReadingServices/Evidence";
import { parseImportAnswer } from "../../src/services/ReadingServices/Kinds";

// what the code sees in a copied conversation (who wrote last, how long ago, what the consultant sent) corrects what the model answers:
// the model reads text with no dates and no files, and a cheap model makes mistakes the facts can catch
const NOW = new Date("2026-11-30T12:00:00Z");
const ago = (days: number, minutes = 0) => new Date(NOW.getTime() - days * 864e5 + minutes * 60000);
const msg = (fromMe: boolean, body: string, at: Date, extra: Record<string, any> = {}) => ({ fromMe, body, createdAt: at, mediaType: "chat", ...extra });
const answer = (p: Record<string, any>) => parseImportAnswer(JSON.stringify({ e_lead: true, contato_tipo: "lead", ...p }));

describe("fatos da conversa copiada", () => {
  it("quem escreveu por último e há quantos dias", () => {
    const f = conversationFacts([msg(false, "Quero Pedagogia", ago(12)), msg(true, "Te mando a grade", ago(11))], NOW);
    expect(f.lastFrom).toBe("team");
    expect(f.quietDays).toBe(11);
    expect(f.teamWrote).toBe(true);
  });
  it("mensagem automática (marca do robô ou autor 0) não é a equipe escrevendo", () => {
    const f = conversationFacts([msg(false, "Oi", ago(3)), msg(true, "‎Olá! Em instantes um consultor te atende.", ago(3, 1)), msg(true, "Mensagem do sistema", ago(3, 2), { authorUserId: 0 })], NOW);
    expect(f.teamWrote).toBe(false);
  });
  it("o que o consultor enviou: grade, proposta em PDF, ficha e taxa; o comprovante do interessado", () => {
    const f = conversationFacts([
      msg(false, "Quero Pedagogia", ago(9)),
      msg(true, "Matriz curricular Pedagogia.pdf", ago(9, 5), { mediaType: "document" }),
      msg(true, "Proposta Maria.pdf", ago(8), { mediaType: "document" }),
      msg(true, "Segue a ficha de matrícula para preencher", ago(7)),
      msg(true, "A taxa de matrícula é pelo Pix copia e cola", ago(7, 3)),
      msg(false, "", ago(6), { mediaType: "image" })
    ], NOW);
    expect(f).toMatchObject({ gradeSent: true, proposalSent: true, fichaSent: true, paymentAsked: true, proofSent: true });
  });
  it("a frase \"vou te mandar a proposta\" sozinha não é proposta enviada; foto antes da taxa não é comprovante", () => {
    const f = conversationFacts([msg(false, "", ago(5), { mediaType: "image" }), msg(true, "Vou te mandar a proposta amanhã", ago(4))], NOW);
    expect(f.proposalSent).toBe(false);
    expect(f.proofSent).toBe(false);
  });
});

describe("etapa mínima pelos fatos", () => {
  const base = conversationFacts([msg(false, "Oi", ago(2)), msg(true, "Oi, tudo bem?", ago(2, 1))], NOW);
  it("o que foi feito de verdade define a etapa mínima", () => {
    expect(stageFloor({ ...base, gradeSent: true })).toBe("qualified");
    expect(stageFloor({ ...base, proposalSent: true })).toBe("proposal");
    expect(stageFloor(base, { proposalSent: true })).toBe("proposal");
    expect(stageFloor({ ...base, fichaSent: true })).toBe("enrollment_in_progress");
    expect(stageFloor({ ...base, proofSent: true })).toBe("enrollment_in_progress");
    expect(stageFloor({ ...base, paymentAsked: true })).toBe("proposal");
    expect(stageFloor(base, { formSubmitted: true })).toBe("enrollment_in_progress");
    expect(stageFloor(base)).toBe("contact_started");
  });
  it("a equipe nunca escreveu: nenhuma etapa", () => {
    expect(stageFloor(conversationFacts([msg(false, "Quero Pedagogia", ago(1))], NOW))).toBe(null);
  });
});

describe("a resposta do modelo corrigida pelos fatos", () => {
  it("proposta enviada em PDF: o modelo disse em atendimento, fica em proposta", () => {
    const f = conversationFacts([msg(false, "Quero Pedagogia", ago(3)), msg(true, "Proposta.pdf", ago(3, 2), { mediaType: "document" }), msg(false, "Vou ver", ago(2))], NOW);
    const a = reconcileAnswer(answer({ situacao: "em_andamento", etapa: "in_service" }), f, stageFloor(f));
    expect(a.stage).toBe("proposal");
  });
  it("a etapa do modelo acima da mínima é mantida", () => {
    const f = conversationFacts([msg(false, "Quero Pedagogia", ago(3)), msg(true, "Claro", ago(3, 2))], NOW);
    expect(reconcileAnswer(answer({ situacao: "em_andamento", etapa: "ready_for_proposal" }), f, stageFloor(f)).stage).toBe("ready_for_proposal");
  });
  it("\"sem resposta\" com o interessado por último é quem espera a equipe: em andamento", () => {
    const f = conversationFacts([msg(true, "Oi, tudo bem?", ago(20)), msg(false, "Quanto fica a mensalidade?", ago(19))], NOW);
    const a = reconcileAnswer(answer({ situacao: "sem_resposta" }), f, stageFloor(f));
    expect(a.situation).toBe("em_andamento");
    expect(a.stage).toBe("contact_started");
  });
  it("\"sem resposta\" com o consultor por último há menos de 7 dias: ainda em andamento", () => {
    const f = conversationFacts([msg(false, "Quero Pedagogia", ago(3)), msg(true, "Te mandei a grade", ago(2))], NOW);
    expect(reconcileAnswer(answer({ situacao: "sem_resposta" }), f, stageFloor(f)).situation).toBe("em_andamento");
  });
  it("\"sem resposta\" com o consultor por último há 7 dias ou mais: fica", () => {
    const f = conversationFacts([msg(false, "Quero Pedagogia", ago(12)), msg(true, "Conseguiu ver?", ago(8))], NOW);
    const a = reconcileAnswer(answer({ situacao: "sem_resposta" }), f, stageFloor(f));
    expect(a.situation).toBe("sem_resposta");
    expect(a.stage).toBe(null);
  });
  it("a equipe nunca respondeu: o lead não sai da primeira coluna nem vai para \"sem resposta\"", () => {
    const f = conversationFacts([msg(false, "Quero Pedagogia", ago(15))], NOW);
    const a = reconcileAnswer(answer({ situacao: "sem_resposta" }), f, stageFloor(f));
    expect(a.situation).toBe("em_andamento");
    expect(a.stage).toBe(null);
    expect(reconcileAnswer(answer({ situacao: "em_andamento", etapa: "qualified" }), f, stageFloor(f)).stage).toBe(null);
  });
  it("desistiu e matriculado não mudam", () => {
    const f = conversationFacts([msg(false, "Achei caro", ago(3)), msg(true, "Entendo", ago(3, 1))], NOW);
    expect(reconcileAnswer(answer({ situacao: "desistiu", objecao: "preco" }), f, stageFloor(f)).situation).toBe("desistiu");
    expect(reconcileAnswer(answer({ situacao: "matriculado" }), f, stageFloor(f)).situation).toBe("matriculado");
  });
  it("quem não é lead não muda", () => {
    const f = conversationFacts([msg(false, "oi", ago(3))], NOW);
    const notLead = parseImportAnswer(JSON.stringify({ e_lead: false, contato_tipo: "outro", situacao: "em_andamento" }));
    expect(reconcileAnswer(notLead, f, null)).toEqual(notLead);
  });
});

describe("arquivos na conversa para o modelo, sem o nome do arquivo", () => {
  it("o tipo do documento pelo nome, nunca o nome", () => {
    expect(mediaLine({ fromMe: true, mediaType: "document", body: "Proposta - Maria da Silva.pdf" })).toBe("[enviou um PDF: proposta]");
    expect(mediaLine({ fromMe: true, mediaType: "document", body: "Matriz Curricular Pedagogia.pdf" })).toBe("[enviou um PDF: grade do curso]");
    expect(mediaLine({ fromMe: false, mediaType: "document", body: "RG frente e verso.pdf" })).toBe("[enviou um documento]");
    expect(mediaLine({ fromMe: false, mediaType: "image", body: "" })).toBe("[enviou uma imagem]");
    expect(mediaLine({ fromMe: false, mediaType: "chat", body: "oi" })).toBe(null);
  });
});

describe("o cabeçalho com os fatos, sem dado pessoal", () => {
  it("diz as datas, quem falou por último e o que foi enviado", () => {
    const f = conversationFacts([msg(false, "Quero Pedagogia", ago(12)), msg(true, "Proposta.pdf", ago(11), { mediaType: "document" })], NOW);
    const h = factsHeader(f);
    expect(h).toMatch(/18\/11\/2026 a 19\/11\/2026/);
    expect(h).toMatch(/última mensagem é do consultor, há 11 dias/);
    expect(h).toMatch(/proposta em PDF/);
  });
});

describe("a coluna da etapa quando o funil não tem a coluna pedida", () => {
  it("cai na coluna anterior que existe, nunca numa depois", () => {
    const has = (k: string) => ["contact_started", "in_service", "proposal"].includes(k);
    expect(nearestStageKey("qualified", has)).toBe("in_service");
    expect(nearestStageKey("ready_for_proposal", has)).toBe("in_service");
    expect(nearestStageKey("proposal", has)).toBe("proposal");
    expect(nearestStageKey("enrollment_in_progress", has)).toBe("proposal");
    expect(nearestStageKey("contact_started", () => false)).toBe(null);
  });
});

describe("a resposta do modelo lida com tolerância (um modelo barato escreve \"true\" entre aspas ou com maiúscula)", () => {
  it("\"true\", \"sim\", \"Lead\" e \"Em_andamento\" contam como os códigos certos", () => {
    const a = parseImportAnswer(JSON.stringify({ e_lead: "true", contato_tipo: "Lead", situacao: "Em_andamento", etapa: "Proposal" }));
    expect(a.isLead).toBe(true);
    expect(a.situation).toBe("em_andamento");
    expect(a.stage).toBe("proposal");
    expect(parseImportAnswer(JSON.stringify({ e_lead: "sim", contato_tipo: " lead ", situacao: "sem resposta" })).situation).toBe("sem_resposta");
  });
  it("\"false\" continua não sendo lead", () => {
    expect(parseImportAnswer(JSON.stringify({ e_lead: "false", contato_tipo: "lead" })).isLead).toBe(false);
  });
});
