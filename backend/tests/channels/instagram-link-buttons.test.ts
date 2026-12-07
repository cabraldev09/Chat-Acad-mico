import { beforeEach, describe, expect, it, vi } from "vitest";

// the Send API of the Meta is simulated: nothing leaves the machine
const post = vi.fn();
vi.mock("axios", () => ({ default: { post: (...a: any[]) => post(...a), get: vi.fn() } }));
vi.mock("../../src/database", () => ({ default: { query: vi.fn(), getDialect: () => "postgres", transaction: vi.fn() } }));
vi.mock("../../src/utils/logger", () => ({ logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() } }));

// the comment trigger: the stored action, the trigger and the send are simulated
const action: any = { id: 5, triggerId: 9, flowId: null, flowStartedAt: null };
const findOne = vi.fn();
const updateAction = vi.fn();
vi.mock("../../src/models/InstagramCommentAction", () => ({ default: { findOne: (...a: any[]) => findOne(...a), update: (...a: any[]) => updateAction(...a), create: vi.fn(), findAll: vi.fn() } }));
const triggerConfig = { value: "{}" };
vi.mock("../../src/models/AutomationTrigger", () => ({ default: { findByPk: async () => ({ id: 9, config: triggerConfig.value }), findAll: vi.fn() } }));
vi.mock("../../src/models/ChatFlow", () => ({ default: { findByPk: async () => ({ id: 3, status: "published" }) } }));
const sendMessage = vi.fn();
vi.mock("../../src/services/WbotServices/SendWhatsAppMessage", () => ({ default: (...a: any[]) => sendMessage(...a) }));
vi.mock("../../src/services/TicketServices/ShowTicketService", () => ({ default: async (id: number) => ({ id, whatsapp: { channel: "instagram" }, contact: { number: "ig_77" } }) }));
const startFlow = vi.fn();
vi.mock("../../src/services/FlowServices/Runner", () => ({ startFlowForTicket: (...a: any[]) => startFlow(...a) }));

import { cleanLinkButtons, isLinkUrl, linkMessages, linksFallbackText, DEFAULT_CARD_TITLE } from "../../src/helpers/LinkButtons";
import { instagram, messenger } from "../../src/channels/meta";
import { commentTriggerProblem, linksOfConfig, runCommentFlow } from "../../src/services/ChannelServices/InstagramComments";
import { advance, Effects } from "../../src/services/FlowServices/Engine";
import { validateGraph, Graph } from "../../src/services/FlowServices/Graph";

const conn = (channel: string) => ({ id: 1, channel, config: JSON.stringify({ accessToken: "tok", mode: channel === "instagram" ? "oauth" : undefined }) });
const contact = (number: string) => ({ id: 2, number });

describe("botões de link: regras", () => {
  it("só endereços http e https, de 1 a 3 botões com nome de até 20 letras", () => {
    expect(isLinkUrl("https://exemplo.com.br/inscricao?x=1")).toBe(true);
    expect(isLinkUrl("http://exemplo.com")).toBe(true);
    expect(isLinkUrl("javascript:alert(1)")).toBe(false);
    expect(isLinkUrl("exemplo.com")).toBe(false);
    expect(isLinkUrl("https://exem plo.com")).toBe(false);
    expect(cleanLinkButtons([{ label: " Inscrição ", url: "https://a.com" }, { label: "", url: "" }])).toEqual([{ label: "Inscrição", url: "https://a.com" }]);
    expect(cleanLinkButtons([{ label: "Um nome comprido demais", url: "https://a.com" }])).toBeNull();
    expect(cleanLinkButtons([{ label: "A", url: "ftp://a.com" }])).toBeNull();
    expect(cleanLinkButtons([1, 2, 3, 4].map(i => ({ label: `B${i}`, url: "https://a.com" })))).toBeNull();
    expect(cleanLinkButtons(undefined)).toEqual([]);
  });

  it("onde não há botão, os links vão escritos embaixo do texto", () => {
    expect(linksFallbackText("Veja as opções", [{ label: "Bolsas", url: "https://a.com/b" }, { label: "Cursos", url: "https://a.com/c" }]))
      .toBe("Veja as opções\n\nBolsas: https://a.com/b\nCursos: https://a.com/c");
  });

  it("texto curto vira o título do cartão; texto longo vai antes, numa mensagem própria", () => {
    const buttons = [{ label: "Abrir", url: "https://a.com" }];
    const short = linkMessages("Veja o edital", buttons);
    expect(short).toHaveLength(1);
    expect(short[0].attachment.payload).toEqual({ template_type: "generic", elements: [{ title: "Veja o edital", buttons: [{ type: "web_url", url: "https://a.com", title: "Abrir" }] }] });
    const long = linkMessages("x".repeat(81), buttons);
    expect(long).toHaveLength(2);
    expect(long[0]).toEqual({ text: "x".repeat(81) });
    expect(long[1].attachment.payload.elements[0].title).toBe(DEFAULT_CARD_TITLE);
  });
});

describe("botões de link no direct (Send API simulada)", () => {
  beforeEach(() => { post.mockReset(); post.mockResolvedValue({ data: { message_id: "mid.1" } }); });

  it("Instagram manda o modelo genérico com os botões web_url", async () => {
    const sent = await instagram.sendLinks!(conn("instagram") as any, contact("ig_77") as any, "Inscreva-se", [{ label: "Inscrição", url: "https://a.com/i" }]);
    expect(sent).toEqual({ id: "mid.1" });
    const [url, body, opts] = post.mock.calls[0];
    expect(url).toMatch(/graph\.instagram\.com.*\/me\/messages$/);
    expect(body.recipient).toEqual({ id: "77" });
    expect(body.message.attachment.payload.elements[0].buttons).toEqual([{ type: "web_url", url: "https://a.com/i", title: "Inscrição" }]);
    expect(opts.params.access_token).toBe("tok");
  });

  it("Messenger usa o mesmo formato; janela de 24 horas fechada vira o erro claro", async () => {
    post.mockRejectedValueOnce({ response: { data: { error: { message: "outside of allowed window", error_subcode: 2018278 } } } });
    await expect(messenger.sendLinks!(conn("messenger") as any, contact("fb_5") as any, "Oi", [{ label: "A", url: "https://a.com" }])).rejects.toThrow("ERR_REPLY_WINDOW_CLOSED");
  });
});

describe("bloco “Mensagem com botões de link” no fluxo", () => {
  const graph = (data: any): Graph => ({
    nodes: [{ id: "s", type: "start", data: {} }, { id: "l", type: "links", data }, { id: "e", type: "end", data: {} }],
    edges: [{ id: "a", source: "s", target: "l", sourceHandle: null }, { id: "b", source: "l", target: "e", sourceHandle: null }]
  } as any);

  it("envia o texto e os botões, com as variáveis da pessoa", async () => {
    const said: any[] = [];
    const fx = { say: async (t: string, c: any, links: any) => { said.push([t, links]); }, who: () => ({ name: "Ana Souza", first: "Ana" }), close: async () => undefined } as unknown as Effects;
    const step = await advance(graph({ text: "Oi {{primeiro_nome}}", buttons: [{ label: "Bolsas", url: "https://a.com/b?n={{primeiro_nome}}" }, { label: "Quebrado", url: "{{var:nada}}" }] }), "s", { nodeId: null, vars: {}, tries: 0 }, fx);
    expect(step.path).toEqual(["s", "l", "e"]);
    expect(said).toEqual([["Oi Ana", [{ label: "Bolsas", url: "https://a.com/b?n=Ana" }]]]);
  });

  it("o bloco precisa de texto e de 1 a 3 botões válidos", () => {
    const errors = (data: any) => validateGraph(graph(data)).filter(i => i.level === "error").map(i => i.text);
    expect(errors({ text: "Oi", buttons: [{ label: "A", url: "https://a.com" }] })).toEqual([]);
    expect(errors({ text: "", buttons: [] }).join(" ")).toMatch(/escreva o texto.*crie pelo menos um botão/);
    expect(errors({ text: "Oi", buttons: [{ label: "A", url: "a.com" }] }).join(" ")).toMatch(/http/);
    expect(errors({ text: "Oi", buttons: [{ label: "A", url: "https://a.com/{{var:x}}" }] })).toEqual([]);
  });
});

describe("gatilho de comentário: botões depois que a pessoa responde", () => {
  beforeEach(() => {
    findOne.mockReset(); updateAction.mockReset(); sendMessage.mockReset(); startFlow.mockReset();
    findOne.mockResolvedValue({ ...action });
    updateAction.mockResolvedValue([1]);
    sendMessage.mockResolvedValue({ id: "x" });
    triggerConfig.value = JSON.stringify({ dmText: "Te chamei", dmLinks: { text: "Aqui está", buttons: [{ label: "Edital", url: "https://a.com/e" }] } });
  });
  const ticket = { id: 40, whatsappId: 1, contact: { number: "ig_77" } };

  it("a resposta privada é só texto; os botões vão uma vez, quando a pessoa responde", async () => {
    expect(await runCommentFlow(ticket as any)).toBe(true);
    expect(sendMessage).toHaveBeenCalledTimes(1);
    expect(sendMessage.mock.calls[0][0]).toMatchObject({ body: "Aqui está", automated: true, links: [{ label: "Edital", url: "https://a.com/e" }] });
    // the claim: only the row still without flowStartedAt
    expect(updateAction.mock.calls[0][1]).toEqual({ where: { id: 5, flowStartedAt: null } });
    // a second answer (or the same webhook twice): the claim fails and nothing goes again
    updateAction.mockResolvedValue([0]);
    expect(await runCommentFlow(ticket as any)).toBe(false);
    expect(sendMessage).toHaveBeenCalledTimes(1);
  });

  it("com fluxo, os botões vão e o fluxo começa", async () => {
    findOne.mockResolvedValue({ ...action, flowId: 3 });
    startFlow.mockResolvedValue(true);
    expect(await runCommentFlow(ticket as any)).toBe(true);
    expect(sendMessage).toHaveBeenCalledTimes(1);
    expect(startFlow).toHaveBeenCalledWith(3, 40);
  });

  it("sem fluxo e sem botões, a conversa segue com o agente", async () => {
    triggerConfig.value = JSON.stringify({ dmText: "Te chamei" });
    expect(await runCommentFlow(ticket as any)).toBe(false);
    expect(updateAction).not.toHaveBeenCalled();
  });

  it("os botões precisam da mensagem privada", () => {
    expect(linksOfConfig({ dmLinks: { text: "x", buttons: [{ label: "A", url: "https://a.com" }] } })).not.toBeNull();
    expect(linksOfConfig({ dmLinks: { text: "", buttons: [{ label: "A", url: "https://a.com" }] } })).toBeNull();
    expect(commentTriggerProblem({ publicReplies: "Oi", dmLinks: { text: "x", buttons: [] } })).toBe("ERR_TRIGGER_IG_LINKS_NEED_DM");
  });
});
