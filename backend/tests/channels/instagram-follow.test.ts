import { beforeEach, describe, expect, it, vi } from "vitest";

// the Instagram messaging API (user profile) is simulated
const get = vi.fn();
vi.mock("axios", () => ({ default: { get: (...a: any[]) => get(...a), post: vi.fn() } }));
vi.mock("../../src/database", () => ({ default: { query: vi.fn(), getDialect: () => "postgres", transaction: vi.fn() } }));
vi.mock("../../src/utils/logger", () => ({ logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() } }));
const findOne = vi.fn();
const updateAction = vi.fn();
vi.mock("../../src/models/InstagramCommentAction", () => ({ default: { findOne: (...a: any[]) => findOne(...a), update: (...a: any[]) => updateAction(...a), create: vi.fn(), findAll: vi.fn() } }));
const triggerConfig = { value: "{}" };
vi.mock("../../src/models/AutomationTrigger", () => ({ default: { findByPk: async () => ({ id: 9, config: triggerConfig.value }), findAll: vi.fn() } }));
vi.mock("../../src/models/ChatFlow", () => ({ default: { findByPk: async () => ({ id: 3, status: "published" }) } }));
vi.mock("../../src/models/Whatsapp", () => ({ default: { findByPk: async () => ({ id: 1, session: "@escola", config: JSON.stringify({ accessToken: "tok", mode: "oauth", username: "escola" }) }) } }));
const sendMessage = vi.fn();
vi.mock("../../src/services/WbotServices/SendWhatsAppMessage", () => ({ default: (...a: any[]) => sendMessage(...a) }));
vi.mock("../../src/services/TicketServices/ShowTicketService", () => ({ default: async (id: number) => ({ id }) }));
const startFlow = vi.fn();
vi.mock("../../src/services/FlowServices/Runner", () => ({ startFlowForTicket: (...a: any[]) => startFlow(...a) }));

import { DEFAULT_FOLLOW_TEXT, FOLLOW_PAYLOAD, NOT_FOLLOWING_YET, hasKeyword, keywordsOf, pickCommentTrigger, runCommentFlow } from "../../src/services/ChannelServices/InstagramComments";

describe("palavra-chave: contém, começa com, frase exata", () => {
  const k = keywordsOf("quero bolsa");
  it("palavra inteira continua o padrão", () => {
    expect(hasKeyword("eu QUERO BOLSA!", k)).toBe(true);
    expect(hasKeyword("queroBolsa", k)).toBe(false);
  });
  it("contém: vale dentro de outra palavra", () => {
    expect(hasKeyword("rematrícula", keywordsOf("matricula"), "contains")).toBe(true);
    expect(hasKeyword("rematrícula", keywordsOf("matricula"), "word")).toBe(false);
  });
  it("começa com: só o começo do comentário", () => {
    expect(hasKeyword("Quero bolsa de estudo", k, "starts")).toBe(true);
    expect(hasKeyword("eu quero bolsa", k, "starts")).toBe(false);
  });
  it("frase exata: o comentário inteiro, sem contar pontuação e espaços", () => {
    expect(hasKeyword("  Quero   bolsa!! ", k, "exact")).toBe(true);
    expect(hasKeyword("quero bolsa agora", k, "exact")).toBe(false);
  });
  it("o gatilho usa o modo dele", () => {
    const t = (id: number, config: any) => ({ id, config: JSON.stringify(config) });
    expect(pickCommentTrigger([t(1, { keywords: "bolsa", matchMode: "exact" })], { whatsappId: 1, mediaId: "", text: "quero bolsa" })).toBeNull();
    expect(pickCommentTrigger([t(1, { keywords: "quero", matchMode: "starts" })], { whatsappId: 1, mediaId: "", text: "quero bolsa" })?.id).toBe(1);
  });
});

describe("exigir seguir o perfil (API de perfil simulada)", () => {
  const ticket = { id: 40, whatsappId: 1, contact: { number: "ig_77" } };
  const base = { id: 5, triggerId: 9, flowId: null, flowStartedAt: null, followAskedAt: null };
  beforeEach(() => {
    get.mockReset(); findOne.mockReset(); updateAction.mockReset(); sendMessage.mockReset(); startFlow.mockReset();
    updateAction.mockResolvedValue([1]);
    sendMessage.mockResolvedValue({ id: "x" });
    triggerConfig.value = JSON.stringify({ dmText: "Te chamei", requireFollow: "yes", dmLinks: { text: "Aqui está", buttons: [{ label: "Edital", url: "https://a.com/e" }] } });
  });

  it("não segue: pede uma vez, com Abrir o perfil e Já sigo, e não entrega", async () => {
    findOne.mockResolvedValue({ ...base });
    get.mockResolvedValue({ data: { is_user_follow_business: false } });
    expect(await runCommentFlow(ticket as any, "oi")).toBe(true);
    expect(get.mock.calls[0][0]).toMatch(/graph\.instagram\.com.*\/77$/);
    expect(get.mock.calls[0][1].params.fields).toBe("is_user_follow_business");
    expect(updateAction.mock.calls[0][1]).toEqual({ where: { id: 5, flowStartedAt: null, followAskedAt: null } });
    const sent = sendMessage.mock.calls[0][0];
    expect(sent.body).toBe(DEFAULT_FOLLOW_TEXT);
    expect(sent.links).toEqual([{ label: "Abrir o perfil", url: "https://www.instagram.com/escola" }, { label: "Já sigo", payload: FOLLOW_PAYLOAD }]);
  });

  it("webhook repetido no primeiro pedido: pede uma vez só", async () => {
    findOne.mockResolvedValue({ ...base });
    get.mockResolvedValue({ data: { is_user_follow_business: false } });
    updateAction.mockResolvedValue([0]);
    expect(await runCommentFlow(ticket as any, "oi")).toBe(true);
    expect(sendMessage).not.toHaveBeenCalled();
  });

  it("já pediu e a pessoa escreveu outra coisa: a conversa segue com o agente", async () => {
    findOne.mockResolvedValue({ ...base, followAskedAt: new Date() });
    get.mockResolvedValue({ data: { is_user_follow_business: false } });
    expect(await runCommentFlow(ticket as any, "qual o valor?")).toBe(false);
    expect(sendMessage).not.toHaveBeenCalled();
  });

  it("tocou Já sigo sem seguir: avisa que ainda não encontrou", async () => {
    findOne.mockResolvedValue({ ...base, followAskedAt: new Date() });
    get.mockResolvedValue({ data: { is_user_follow_business: false } });
    expect(await runCommentFlow(ticket as any, "Já sigo")).toBe(true);
    expect(sendMessage.mock.calls[0][0].body).toBe(NOT_FOLLOWING_YET);
  });

  it("tocou Já sigo e agora segue: entrega os botões uma vez", async () => {
    findOne.mockResolvedValue({ ...base, followAskedAt: new Date() });
    get.mockResolvedValue({ data: { is_user_follow_business: true } });
    expect(await runCommentFlow(ticket as any, "Já sigo")).toBe(true);
    expect(sendMessage).toHaveBeenCalledTimes(1);
    expect(sendMessage.mock.calls[0][0]).toMatchObject({ body: "Aqui está", links: [{ label: "Edital", url: "https://a.com/e" }] });
    expect(updateAction.mock.calls[0][0]).toHaveProperty("flowStartedAt");
  });

  it("a Meta não respondeu: entrega mesmo assim (o lead não fica preso)", async () => {
    findOne.mockResolvedValue({ ...base });
    get.mockRejectedValue({ response: { data: { error: { message: "fora do ar" } } } });
    expect(await runCommentFlow(ticket as any, "oi")).toBe(true);
    expect(sendMessage.mock.calls[0][0].body).toBe("Aqui está");
  });

  it("desligado por padrão: não consulta o perfil", async () => {
    triggerConfig.value = JSON.stringify({ dmText: "Te chamei", dmLinks: { text: "Aqui está", buttons: [{ label: "Edital", url: "https://a.com/e" }] } });
    findOne.mockResolvedValue({ ...base });
    expect(await runCommentFlow(ticket as any, "oi")).toBe(true);
    expect(get).not.toHaveBeenCalled();
  });
});
