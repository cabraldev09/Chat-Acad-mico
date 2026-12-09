import { beforeEach, describe, expect, it, vi } from "vitest";

// Ação da pergunta frequente respondida sem IA: responder (como hoje), passar para a equipe (com o setor, se houver fila dele na
// conexão) ou encerrar. Dados fictícios, sem banco.
const links: Array<{ whatsappId: number; queueId: number }> = [];
const queues: Array<{ id: number; name: string }> = [];
vi.mock("../../src/models/WhatsappQueue", () => ({ default: { findAll: async ({ where }: any) => links.filter(l => l.whatsappId === where.whatsappId) } }));
vi.mock("../../src/models/Queue", () => ({ default: { findAll: async ({ where }: any) => queues.filter(q => (where.id as number[]).includes(q.id)) } }));

import { FAQ_ACTIONS, FAQ_SECTORS, faqActionOf, faqFieldsOf, faqReplyText, faqSectorOf, runFaqAction, sectorQueueFor } from "../../src/services/AiServices/FaqAction";

const ticket = { id: 7, whatsappId: 3 } as any;
const agent = { id: 1, name: "Agente Teste", persona: {} } as any;
const handoff = vi.fn(async () => undefined);
const end = vi.fn(async () => undefined);

beforeEach(() => {
  links.length = 0;
  queues.length = 0;
  handoff.mockClear();
  end.mockClear();
});

describe("ação ao responder da pergunta frequente", () => {
  it("vale responder quando nada foi escolhido ou o valor é desconhecido", () => {
    expect(FAQ_ACTIONS).toEqual(["responder", "transferir", "encerrar"]);
    expect(FAQ_SECTORS).toEqual(["Secretaria", "Financeiro", "Comercial", "Tutoria"]);
    expect(faqActionOf(undefined)).toBe("responder");
    expect(faqActionOf("apagar")).toBe("responder");
    expect(faqActionOf("encerrar")).toBe("encerrar");
    expect(faqSectorOf("Financeiro")).toBe("Financeiro");
    expect(faqSectorOf("Diretoria")).toBeNull();
  });

  it("responder: nada acontece depois da resposta", async () => {
    expect(await runFaqAction(ticket, agent, { title: "Endereço", faqAction: "responder" } as any, { handoff, end })).toBe("respondido");
    expect(await runFaqAction(ticket, agent, { title: "Endereço" } as any, { handoff, end })).toBe("respondido");
    expect(handoff).not.toHaveBeenCalled();
    expect(end).not.toHaveBeenCalled();
  });

  it("transferir sem setor: passa para a equipe pelo destino de sempre, motivo faq", async () => {
    expect(await runFaqAction(ticket, agent, { title: "Boleto", faqAction: "transferir" } as any, { handoff, end })).toBe("transferido");
    expect(handoff).toHaveBeenCalledWith(7, agent, "faq", undefined, undefined, undefined);
    expect(end).not.toHaveBeenCalled();
  });

  it("transferir com setor: usa a fila do setor ligada à conexão", async () => {
    queues.push({ id: 11, name: "Financeiro e cobrança" }, { id: 12, name: "Secretaria Acadêmica" }, { id: 13, name: "Financeiro (outra conexão)" });
    links.push({ whatsappId: 3, queueId: 11 }, { whatsappId: 3, queueId: 12 }, { whatsappId: 9, queueId: 13 });
    await runFaqAction(ticket, agent, { title: "Boleto", faqAction: "transferir", faqSector: "Financeiro" } as any, { handoff, end });
    expect(handoff).toHaveBeenCalledWith(7, agent, "faq", undefined, undefined, { queueId: 11 });
    expect(await sectorQueueFor(3, "Secretaria")).toBe(12);
  });

  it("transferir com setor sem fila na conexão: destino de sempre", async () => {
    queues.push({ id: 13, name: "Tutoria" });
    links.push({ whatsappId: 9, queueId: 13 });
    await runFaqAction(ticket, agent, { title: "Prova", faqAction: "transferir", faqSector: "Tutoria" } as any, { handoff, end });
    expect(handoff).toHaveBeenCalledWith(7, agent, "faq", undefined, undefined, undefined);
    expect(await sectorQueueFor(null, "Tutoria")).toBeNull();
  });

  it("encerrar: encerra pelo agente (que nunca fecha a conversa de um atendente)", async () => {
    expect(await runFaqAction(ticket, agent, { title: "Horário", faqAction: "encerrar" } as any, { handoff, end })).toBe("encerrado");
    expect(end).toHaveBeenCalledWith(7, agent, "resposta pronta: Horário");
    expect(handoff).not.toHaveBeenCalled();
  });

  it("ao salvar: responder fica vazio, setor só com transferir, valor desconhecido vira responder", () => {
    expect(faqFieldsOf("responder", "Financeiro")).toEqual({ faqAction: null, faqSector: null });
    expect(faqFieldsOf("transferir", "Financeiro")).toEqual({ faqAction: "transferir", faqSector: "Financeiro" });
    expect(faqFieldsOf("transferir", "Diretoria")).toEqual({ faqAction: "transferir", faqSector: null });
    expect(faqFieldsOf("encerrar", "Tutoria")).toEqual({ faqAction: "encerrar", faqSector: null });
    expect(faqFieldsOf("apagar", "")).toEqual({ faqAction: null, faqSector: null });
  });

  it("só a ação responder ganha o próximo passo da venda", () => {
    const next = (text: string) => `${text}\n\nPróximo?`;
    expect(faqReplyText({ content: "Fica na rua A." } as any, next)).toBe("Fica na rua A.\n\nPróximo?");
    expect(faqReplyText({ content: "Vou passar para o financeiro.", faqAction: "transferir" } as any, next)).toBe("Vou passar para o financeiro.");
    expect(faqReplyText({ content: "Até logo.", faqAction: "encerrar" } as any, next)).toBe("Até logo.");
  });
});
