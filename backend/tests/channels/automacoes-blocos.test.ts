import { describe, expect, it, vi } from "vitest";

vi.mock("../../src/database", () => ({ default: { query: vi.fn(), getDialect: () => "postgres", transaction: vi.fn() } }));
// the simulator is read without the database (the cache of the polos hooks the model when the module loads)
vi.mock("../../src/models/Polo", () => ({ default: { addHook: vi.fn(), findAll: vi.fn(async () => []) } }));

import { advance, delaySeconds, resume, Effects, DELAY_MIN_SECONDS, DELAY_MAX_SECONDS } from "../../src/services/FlowServices/Engine";
import { validateGraph, Graph } from "../../src/services/FlowServices/Graph";
import { simEffects, TEAM_ACTIONS } from "../../src/services/FlowServices/Effects";

// Automações (PR 1): blocos de mensagem, espera, condição e ações no CRM. Dados fictícios.
const fakeFx = (fields: Record<string, string> = {}) => {
  const said: string[] = [];
  const media: Array<{ media: any; caption: string }> = [];
  const read: string[] = [];
  const fx = {
    say: async (t: string) => { said.push(t); },
    sayMedia: async (m: any, caption: string) => { media.push({ media: m, caption }); },
    readField: async (f: string) => { read.push(f); return fields[f] ?? ""; },
    saveField: async () => undefined,
    who: () => ({ name: "Ana Souza", first: "Ana" }),
    close: async () => undefined
  } as unknown as Effects;
  return { fx, said, media, read };
};

const graph = (nodes: any[], edges: Array<[string, string, string?]>): Graph => ({
  nodes: nodes.map(([id, type, data]) => ({ id, type, data })),
  edges: edges.map(([source, target, handle], i) => ({ id: `e${i}`, source, target, sourceHandle: handle || null }))
});

const rule = (value: string) => ({ rules: [{ id: "r1", label: "Bolsa", all: [{ field: "message", op: "contains", value }] }] });

describe("condição: última mensagem da pessoa", () => {
  const g = graph([["s", "start", {}], ["c", "condition", rule("bolsa")], ["sim", "end", {}], ["nao", "end", {}]], [["s", "c"], ["c", "sim", "r1"], ["c", "nao", "else"]]);

  it("a mensagem que começou o fluxo vale na condição", async () => {
    const { fx } = fakeFx();
    const step = await advance(g, "s", { nodeId: null, vars: {}, tries: 0, pending: "Quero saber da BOLSA" }, fx);
    expect(step.path).toEqual(["s", "c", "sim"]);
  });

  it("a resposta de uma pergunta vale na condição seguinte", async () => {
    const g2 = graph([["s", "start", {}], ["q", "ask", { text: "Diga", field: "x" }], ["c", "condition", rule("bolsa")], ["sim", "end", {}], ["nao", "end", {}]], [["s", "q"], ["q", "c"], ["c", "sim", "r1"], ["c", "nao", "else"]]);
    const { fx } = fakeFx();
    const first = await advance(g2, "s", { nodeId: null, vars: {}, tries: 0 }, fx);
    const step = await resume(g2, first.state, "nada disso", fx);
    expect(step.path).toEqual(["q", "c", "nao"]);
  });

  it("sem mensagem no fluxo (gatilho), a condição lê a última mensagem da conversa", async () => {
    const { fx, read } = fakeFx({ message: "tem bolsa?" });
    const step = await advance(g, "s", { nodeId: null, vars: {}, tries: 0 }, fx);
    expect(read).toContain("message");
    expect(step.path).toEqual(["s", "c", "sim"]);
  });

  it("o fim de uma espera não apaga a última mensagem", async () => {
    const g3 = graph([["s", "start", {}], ["w", "delay", { seconds: 30 }], ["c", "condition", rule("bolsa")], ["sim", "end", {}], ["nao", "end", {}]], [["s", "w"], ["w", "c"], ["c", "sim", "r1"], ["c", "nao", "else"]]);
    const { fx } = fakeFx();
    const first = await advance(g3, "s", { nodeId: null, vars: {}, tries: 0, pending: "bolsa" }, fx);
    expect(first.status).toBe("delayed");
    const step = await resume(g3, first.state, "", fx);
    expect(step.path).toEqual(["c", "sim"]);
  });

  it("o simulador lê a mensagem de exemplo", async () => {
    const { fx } = simEffects({ message: "oi" } as any);
    expect(await fx.readField("message")).toBe("oi");
  });
});

describe("espera em segundos, minutos, horas ou dias", () => {
  it("guarda segundos e aceita o campo antigo em minutos", () => {
    expect(delaySeconds({ seconds: 45 })).toBe(45);
    expect(delaySeconds({ minutes: 5 })).toBe(300);
    expect(delaySeconds({ seconds: 2 })).toBe(DELAY_MIN_SECONDS);
    expect(delaySeconds({ seconds: 99999999 })).toBe(DELAY_MAX_SECONDS);
    expect(DELAY_MIN_SECONDS).toBe(5);
    expect(DELAY_MAX_SECONDS).toBe(30 * 24 * 3600);
  });

  it("o fluxo volta na hora certa", async () => {
    const g = graph([["s", "start", {}], ["w", "delay", { seconds: 20, unit: "seconds" }], ["f", "end", {}]], [["s", "w"], ["w", "f"]]);
    const before = Date.now();
    const step = await advance(g, "s", { nodeId: null, vars: {}, tries: 0 }, fakeFx().fx);
    expect(step.status).toBe("delayed");
    const ms = step.resumeAt!.getTime() - before;
    expect(ms).toBeGreaterThanOrEqual(19000);
    expect(ms).toBeLessThan(22000);
  });

  it("a validação pede de 5 segundos a 30 dias", () => {
    const at = (data: any) => validateGraph(graph([["s", "start", {}], ["w", "delay", data], ["f", "end", {}]], [["s", "w"], ["w", "f"]])).filter(i => i.nodeId === "w").map(i => i.text);
    expect(at({ seconds: 5 })).toEqual([]);
    expect(at({ minutes: 10 })).toEqual([]);
    expect(at({ seconds: 3 })[0]).toMatch(/5 segundos/);
    expect(at({ seconds: 31 * 24 * 3600 })[0]).toMatch(/30 dias/);
    expect(at({})[0]).toMatch(/quanto tempo/);
  });
});

describe("mensagem com anexo", () => {
  const media = { url: "1795786788160-abc.jpg", name: "folder.jpg", kind: "image" };

  it("envia o arquivo com o texto como legenda", async () => {
    const g = graph([["s", "start", {}], ["m", "message", { text: "Olá {{primeiro_nome}}", media }], ["f", "end", {}]], [["s", "m"], ["m", "f"]]);
    const { fx, media: sent, said } = fakeFx();
    const step = await advance(g, "s", { nodeId: null, vars: {}, tries: 0 }, fx);
    expect(sent).toEqual([{ media, caption: "Olá Ana" }]);
    expect(said).toEqual([]);
    expect(step.path).toEqual(["s", "m", "f"]);
  });

  it("o texto fica opcional com anexo; arquivo e tipo inválidos são erro", () => {
    const at = (data: any) => validateGraph(graph([["s", "start", {}], ["m", "message", data], ["f", "end", {}]], [["s", "m"], ["m", "f"]])).filter(i => i.nodeId === "m").map(i => i.text);
    expect(at({ text: "", media })).toEqual([]);
    expect(at({ text: "" })[0]).toMatch(/escreva o texto/);
    expect(at({ text: "x", media: { ...media, url: "../segredo.jpg" } })[0]).toMatch(/anexo/);
    expect(at({ text: "x", media: { ...media, kind: "exe" } })[0]).toMatch(/anexo/);
  });

  it("o simulador mostra o anexo", async () => {
    const { fx, messages } = simEffects();
    await fx.sayMedia!(media as any, "Veja");
    expect(messages).toEqual(["[Imagem: folder.jpg] Veja"]);
  });
});

describe("ações no CRM no simulador", () => {
  it("toda ação tem um resumo próprio", async () => {
    const { fx, actions } = simEffects();
    const all = ["send_to_crm", "move_stage", "add_tag", "remove_tag", "set_owner", "set_polo", "create_task", "add_note", "set_institution", ...TEAM_ACTIONS];
    for (const action of all) await fx.crm({ id: "c", type: "crm", data: { action, title: "Ligar" } }, {});
    expect(actions.length).toBe(all.length);
    expect(actions.filter(a => a === "Ação no CRM")).toEqual([]);
    expect(new Set(actions).size).toBe(all.length);
  });

  it("etiqueta criada pelo nome aparece no resumo", async () => {
    const { fx, actions } = simEffects();
    await fx.crm({ id: "c", type: "crm", data: { action: "add_tag", createTag: true, tagName: "Bolsista" } }, {});
    expect(actions[0]).toMatch(/Bolsista/);
  });
});

describe("colocar etiqueta: criar se não existir", () => {
  const at = (data: any) => validateGraph(graph([["s", "start", {}], ["c", "crm", data], ["f", "end", {}]], [["s", "c"], ["c", "f"]])).filter(i => i.nodeId === "c").map(i => i.text);
  it("vale com o nome da etiqueta no lugar da escolhida", () => {
    expect(at({ action: "add_tag", createTag: true, tagName: "Bolsista" })).toEqual([]);
    expect(at({ action: "add_tag", createTag: true, tagName: " " })[0]).toMatch(/etiqueta/);
    expect(at({ action: "add_tag" })[0]).toMatch(/etiqueta/);
    // tirar etiqueta nunca cria
    expect(at({ action: "remove_tag", createTag: true, tagName: "Bolsista" })[0]).toMatch(/etiqueta/);
  });
});
