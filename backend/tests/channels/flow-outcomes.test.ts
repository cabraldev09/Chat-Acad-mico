import { describe, expect, it, vi } from "vitest";

vi.mock("../../src/database", () => ({ default: { query: vi.fn(), getDialect: () => "postgres", transaction: vi.fn() } }));

import { advance, Effects } from "../../src/services/FlowServices/Engine";
import { flowCode, httpStatus, outcomesOf } from "../../src/helpers/FlowErrors";
import { exitsOf } from "../../src/services/FlowServices/Graph";

// A1: sucessos, alertas e erros por bloco, e a saída "se der erro". Dados fictícios.
const fx = (over: Partial<Effects> = {}): Effects => ({
  say: vi.fn(async () => undefined),
  readField: vi.fn(async () => ""),
  saveField: vi.fn(async () => undefined),
  crm: vi.fn(async () => ""),
  transfer: vi.fn(async () => undefined),
  handToAi: vi.fn(async () => undefined),
  close: vi.fn(async () => undefined),
  webhook: vi.fn(async () => ({ ok: true, status: 200, data: {} })),
  who: () => ({ name: "Pessoa Fictícia", first: "Pessoa" }),
  listPolos: vi.fn(async () => []),
  setPolo: vi.fn(async () => ""),
  aiTurn: vi.fn(async () => ({ text: "" })),
  humanHandoff: vi.fn(async () => undefined),
  startFlow: vi.fn(async () => true),
  commercial: vi.fn(async () => undefined),
  ...over
} as any);
const graph = (nodes: any[], edges: Array<[string, string, string?]>) => ({
  nodes: [{ id: "s", type: "start", data: {} }, ...nodes, { id: "e", type: "end", data: {} }, { id: "x", type: "end", data: { text: "Deu errado" } }],
  edges: edges.map(([source, target, sourceHandle], i) => ({ id: String(i), source, target, sourceHandle: sourceHandle || "out" }))
}) as any;
const state = () => ({ nodeId: null, vars: {}, tries: 0 });

describe("A1: resultado de cada bloco", () => {
  it("mensagem enviada conta sucesso; recusada conta erro com o status e segue pela saída de erro", async () => {
    const g = graph([{ id: "m", type: "message", data: { text: "Olá" } }], [["s", "m"], ["m", "e"], ["m", "x", "error"]]);
    const ok = await advance(g, "s", state(), fx());
    expect(ok.outcomes).toEqual([{ node: "m", kind: "ok" }]);
    expect(ok.path).toEqual(["s", "m", "e"]);
    const said = vi.fn(async () => ({ failed: true as const, status: 400 }));
    const bad = await advance(g, "s", state(), fx({ say: said as any }));
    expect(bad.outcomes![0]).toEqual({ node: "m", kind: "error", code: "ERR_SEND_FAILED", status: 400 });
    expect(bad.path).toEqual(["s", "m", "x"]);
  });

  it("sem a saída de erro ligada, a mensagem recusada segue como antes (pela saída normal)", async () => {
    const g = graph([{ id: "m", type: "message", data: { text: "Olá" } }], [["s", "m"], ["m", "e"]]);
    const r = await advance(g, "s", state(), fx({ say: vi.fn(async () => ({ failed: true as const })) as any }));
    expect(r.path).toEqual(["s", "m", "e"]);
    expect(r.outcomes![0].kind).toBe("error");
  });

  it("uma pessoa já atendia: a mensagem não sai e o bloco conta um alerta", async () => {
    const g = graph([{ id: "m", type: "message", data: { text: "Olá" } }], [["s", "m"], ["m", "e"]]);
    const r = await advance(g, "s", state(), fx({ say: vi.fn(async () => "skipped" as const) as any }));
    expect(r.outcomes).toEqual([{ node: "m", kind: "warn", code: "WARN_HUMAN_ATTENDING" }]);
  });

  it("API sem resposta conta ERR_API_UNREACHABLE; com erro, ERR_API_FAILED e o status", async () => {
    const g = graph([{ id: "w", type: "webhook", data: { url: "https://api.exemplo.test/x", method: "GET" } }], [["s", "w"], ["w", "e"], ["w", "x", "error"]]);
    const down = await advance(g, "s", state(), fx({ webhook: vi.fn(async () => ({ ok: false, status: 0 })) as any }));
    expect(down.outcomes![0]).toMatchObject({ node: "w", kind: "error", code: "ERR_API_UNREACHABLE" });
    expect(down.path).toEqual(["s", "w", "x"]);
    const five = await advance(g, "s", state(), fx({ webhook: vi.fn(async () => ({ ok: false, status: 503 })) as any }));
    expect(five.outcomes![0]).toEqual({ node: "w", kind: "error", code: "ERR_API_FAILED", status: 503 });
  });

  it("bloco de CRM que falha: conta o erro pelo tipo (nunca a mensagem da falha) e a falha segue para cima como antes", async () => {
    const g = graph([{ id: "c", type: "crm", data: { action: "send_to_crm" } }], [["s", "c"], ["c", "e"]]);
    const err = new Error("telefone 69999990000 de Fulano");
    await expect(advance(g, "s", state(), fx({ crm: vi.fn(async () => { throw err; }) as any }))).rejects.toBe(err);
    expect((err as any).flowStep.outcomes).toEqual([{ node: "c", kind: "error", code: "ERR_CRM_FAILED" }]);
    expect(JSON.stringify((err as any).flowStep)).not.toMatch(/6999|Fulano/);
  });

  it("IA que não começa vai pela saída de erro quando ligada", async () => {
    const g = graph([{ id: "a", type: "ai", data: {} }], [["s", "a"], ["a", "x", "error"]]);
    const r = await advance(g, "s", state(), fx({ handToAi: vi.fn(async () => { throw new Error("sem orçamento"); }) as any }));
    expect(r.path).toEqual(["s", "a", "x"]);
    expect(r.outcomes).toEqual([{ node: "a", kind: "error", code: "ERR_AI_FAILED" }]);
  });

  it("um erro antes de uma etapa de IA continua contado (o passo que chega à etapa não perde os resultados)", async () => {
    const g = graph([{ id: "m", type: "message", data: { text: "Olá" } }, { id: "st", type: "stage", data: { title: "Etapa", goal: "Conversar" } }], [["s", "m"], ["m", "st"]]);
    const r = await advance(g, "s", state(), fx({ say: vi.fn(async () => ({ failed: true as const, status: 500 })) as any, aiTurn: vi.fn(async () => ({ text: "Oi" })) as any }));
    expect(r.path.slice(0, 3)).toEqual(["s", "m", "st"]);
    expect(r.outcomes).toContainEqual({ node: "m", kind: "error", code: "ERR_SEND_FAILED", status: 500 });
  });

  it("mensagem, links e IA têm a saída opcional \"se der erro\"", () => {
    for (const type of ["message", "links", "ai", "webhook"]) {
      expect(exitsOf({ id: "n", type, data: {} } as any).find(h => h.handle === "error")).toMatchObject({ required: false });
    }
  });
});

describe("A1: contas dos contadores", () => {
  it("cada bloco do caminho conta um sucesso, menos onde o passo disse alerta ou erro", () => {
    const out = outcomesOf(["s", "m", "w", "m"], [{ node: "w", kind: "error", code: "ERR_API_FAILED", status: 500 }, { node: "m", kind: "warn", code: "WARN_HUMAN_ATTENDING" }]);
    const count = (node: string, kind: string) => out.filter(o => o.node === node && o.kind === kind).length;
    expect([count("s", "ok"), count("m", "ok"), count("m", "warn"), count("w", "error"), count("w", "ok")]).toEqual([1, 1, 1, 1, 0]);
  });

  it("só códigos da lista fechada e status HTTP de 3 dígitos", () => {
    expect(flowCode("ERR_SEND_FAILED")).toBe("ERR_SEND_FAILED");
    expect(flowCode("Request failed: token abc")).toBe("ERR_DESCONHECIDO");
    expect(flowCode(undefined)).toBe("ERR_DESCONHECIDO");
    expect(httpStatus(503)).toBe(503);
    expect(httpStatus("abc")).toBe(null);
    expect(httpStatus(0)).toBe(null);
    expect(httpStatus(1000)).toBe(null);
  });
});
