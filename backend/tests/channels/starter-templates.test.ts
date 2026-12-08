import { describe, expect, it, vi } from "vitest";

// only the texts and the blocks of the models: no database
vi.mock("../../src/database", () => ({ default: { query: vi.fn(), getDialect: () => "postgres", transaction: vi.fn() } }));
vi.mock("../../src/models/ChatbotNode", () => ({ default: {} }));
vi.mock("../../src/models/AiAgent", () => ({ default: {} }));
vi.mock("../../src/models/LeadStage", () => ({ default: {} }));
vi.mock("../../src/services/AiServices/Tools", () => ({ slotsOf: () => [] }));
vi.mock("../../src/services/FlowServices/Runner", () => ({ startFlowForTicket: vi.fn() }));

import { AGENT_TEMPLATES, templateSummary } from "../../src/services/FlowServices/AgentTemplates";
import { TEMPLATES } from "../../src/services/FlowServices/Templates";
import { EVENTS } from "../../src/services/FlowServices/Events";
import { validateGraph } from "../../src/services/FlowServices/Graph";

const EMOJI = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u;

describe("modelos de agente do modo simples", () => {
  const simple = ["atendimento_geral", "secretaria_documentos", "recuperacao_lead_parado", "pos_venda_aluno"];

  it("cada um tem persona, regras, proibições, respostas prontas e nenhum roteiro em blocos", () => {
    for (const key of simple) {
      const t = AGENT_TEMPLATES.find(x => x.key === key);
      expect(t, key).toBeTruthy();
      expect(t!.graph).toBeUndefined();
      expect(t!.persona.systemPrompt.length).toBeGreaterThan(80);
      expect(t!.persona.rules).toMatch(/uma pergunta por vez/i);
      expect(t!.persona.forbidden).toMatch(/Inventar valores, bolsas/);
      expect(t!.faq.length).toBeGreaterThan(0);
      expect(templateSummary(t!)).toMatchObject({ simple: true, stages: 0, blocks: 0 });
    }
  });

  it("sem emoji, sem preço e sem prazo inventado", () => {
    for (const key of simple) {
      const text = JSON.stringify(AGENT_TEMPLATES.find(x => x.key === key));
      expect(text, key).not.toMatch(EMOJI);
      expect(text, key).not.toMatch(/R\$\s*\d|\d+\s*dias úteis|\d+%/);
    }
  });

  it("encerrar quando a pessoa some vem ligado só no atendimento geral e na secretaria", () => {
    const idle = (key: string) => (AGENT_TEMPLATES.find(x => x.key === key)!.persona as any).idleClose;
    expect(idle("atendimento_geral")).toEqual({ enabled: true, askMinutes: 10, closeMinutes: 30 });
    expect(idle("secretaria_documentos")).toEqual({ enabled: true, askMinutes: 10, closeMinutes: 30 });
    for (const t of AGENT_TEMPLATES.filter(x => !["atendimento_geral", "secretaria_documentos"].includes(x.key))) expect(idle(t.key), t.key).toBeUndefined();
  });

  it("ferramentas ligadas só no necessário: secretaria e pós-venda não falam de curso nem de polo", () => {
    const tools = (key: string) => AGENT_TEMPLATES.find(x => x.key === key)!.tools || {};
    expect(tools("secretaria_documentos")).toEqual({});
    expect(tools("pos_venda_aluno")).toEqual({});
    expect(tools("atendimento_geral")).toEqual({ buscar_curso: true, listar_polos: true });
    // nothing that changes the CRM starts on in a ready agent
    for (const key of simple) expect(Object.keys(tools(key)).filter(k => !["buscar_curso", "listar_polos"].includes(k)), key).toEqual([]);
  });

  it("o agente comercial continua com o roteiro em blocos", () => {
    const c = AGENT_TEMPLATES.find(x => x.commercial)!;
    expect(templateSummary(c).simple).toBe(false);
    expect(templateSummary(c).stages).toBeGreaterThan(0);
  });
});

describe("modelos de automação com gatilho", () => {
  it("confirmação de matrícula e documentos recebidos: válidos, sem emoji e com um evento que existe", () => {
    for (const key of ["confirmacao-matricula", "documentos-completos", "follow-up-lead-parado"]) {
      const t = TEMPLATES.find(x => x.key === key)!;
      expect(t, key).toBeTruthy();
      expect(validateGraph(t.graph).filter(i => i.level === "error"), key).toEqual([]);
      expect(JSON.stringify(t.graph)).not.toMatch(EMOJI);
      expect(t.entry.type).toBe("manual");
      // the gallery shows models with more than two blocks (channels-e2e)
      expect(t.graph.nodes.length, key).toBeGreaterThan(2);
      expect(EVENTS.find(e => e.key === t.trigger!.event && e.available), key).toBeTruthy();
    }
    expect(TEMPLATES.find(x => x.key === "confirmacao-matricula")!.trigger!.event).toBe("enrollment.confirmed");
    expect(TEMPLATES.find(x => x.key === "documentos-completos")!.trigger!.event).toBe("documents.complete");
  });
});
