import { describe, expect, it, vi } from "vitest";

vi.mock("../../src/database", () => ({ default: { query: vi.fn(), getDialect: () => "postgres", transaction: vi.fn() } }));
vi.mock("../../src/models/Polo", () => ({ default: { addHook: vi.fn(), findAll: vi.fn(async () => []) } }));

import { advance, Effects } from "../../src/services/FlowServices/Engine";
import { delayResumeAt } from "../../src/services/FlowServices/BlockRules";
import { validateGraph, Graph } from "../../src/services/FlowServices/Graph";

// Bloco Espera "até uma data e hora", no fuso da empresa (os testes usam America/Porto_Velho, UTC-4). Dados fictícios.
const TZ = "America/Porto_Velho";
const fx = () => {
  const said: string[] = [];
  return { said, fx: { say: async (t: string) => { said.push(t); }, readField: async () => "", saveField: async () => undefined, who: () => ({ name: "Ana", first: "Ana" }) } as unknown as Effects };
};
const graph = (wait: any): Graph => ({
  nodes: [{ id: "s", type: "start", data: {} }, { id: "w", type: "delay", data: wait }, { id: "m", type: "message", data: { text: "Oi" } }, { id: "e", type: "end", data: {} }] as any,
  edges: [{ id: "a", source: "s", target: "w" }, { id: "b", source: "w", target: "m" }, { id: "c", source: "m", target: "e" }] as any
});

describe("espera até uma data e hora", () => {
  it("calcula o instante no fuso da empresa", () => {
    const now = new Date("2026-12-07T12:00:00Z");
    expect(delayResumeAt({ mode: "until", date: "2026-12-10", time: "09:30" }, now, TZ)?.toISOString()).toBe("2026-12-10T13:30:00.000Z");
  });
  it("a duração continua como antes", () => {
    const now = new Date("2026-12-07T12:00:00Z");
    expect(delayResumeAt({ seconds: 60 }, now, TZ)?.toISOString()).toBe("2026-12-07T12:01:00.000Z");
  });
  it("data que já passou: continua na hora", async () => {
    expect(delayResumeAt({ mode: "until", date: "2020-01-01", time: "08:00" }, new Date(), TZ)).toBeNull();
    const { fx: f, said } = fx();
    const step = await advance(graph({ mode: "until", date: "2020-01-01", time: "08:00" }), "s", { nodeId: null, vars: {}, tries: 0 }, f);
    expect(step.status).toBe("done");
    expect(said).toEqual(["Oi"]);
  });
  it("data futura: o fluxo fica em espera até o instante", async () => {
    const { fx: f, said } = fx();
    const step = await advance(graph({ mode: "until", date: "2099-05-01", time: "10:00" }), "s", { nodeId: null, vars: {}, tries: 0 }, f);
    expect(step.status).toBe("delayed");
    expect(step.state.nodeId).toBe("w");
    expect(step.resumeAt!.getTime()).toBeGreaterThan(Date.now());
    expect(said).toEqual([]);
  });
  it("a validação pede data e hora", () => {
    const issues = (d: any) => validateGraph(graph(d)).filter(i => i.level === "error").map(i => i.text).join(" | ");
    expect(issues({ mode: "until", date: "", time: "10:00" })).toMatch(/data/);
    expect(issues({ mode: "until", date: "2099-05-01", time: "25:00" })).toMatch(/hor/);
    expect(issues({ mode: "until", date: "2099-05-01", time: "10:00" })).not.toMatch(/Espera/);
  });
});
