import { beforeEach, describe, expect, it, vi } from "vitest";

// The ready pack, with the database in memory: the settings, the agents, the flows and the triggers are plain lists here.
const db = vi.hoisted(() => ({
  settings: new Map<string, string>(),
  agents: [] as any[],
  flows: [] as any[],
  triggers: [] as any[],
  company: { name: "Rede Fictícia" } as any,
  institution: { id: 4 } as any,
  next: 100
}));
vi.mock("../../src/database", () => ({ default: { query: vi.fn(async () => []), getDialect: () => "postgres", transaction: async (fn: any) => fn({}) } }));
vi.mock("../../src/models/ChatbotNode", () => ({ default: {} }));
vi.mock("../../src/models/LeadStage", () => ({ default: {} }));
vi.mock("../../src/services/AiServices/Tools", () => ({ slotsOf: () => [] }));
vi.mock("../../src/services/FlowServices/Runner", () => ({ startFlowForTicket: vi.fn() }));
vi.mock("../../src/helpers/AppSettings", () => ({
  getSetting: async (k: string, fallback = "") => (db.settings.has(k) ? db.settings.get(k) : fallback),
  setSetting: async (k: string, v: string) => { db.settings.set(k, v); }
}));
vi.mock("../../src/helpers/Company", () => ({ loadCompany: async () => db.company, companyConfigured: (c: any) => !!c.name }));
vi.mock("../../src/helpers/Institution", () => ({ defaultInstitution: async () => db.institution, loadInstitution: async () => undefined, institutionName: () => "Rede Fictícia" }));
vi.mock("../../src/services/AiServices/AgentFromTemplate", () => ({
  createAgentFromTemplate: vi.fn(async (a: any) => {
    const agent = { id: (db.next += 1), name: a.name, active: false, whatsappIds: null, institutionId: a.institutionId, persona: { tools: a.tools } };
    db.agents.push(agent);
    return { agentId: agent.id, flowId: null };
  })
}));
const where = (rows: any[], w: any) => rows.filter(r => !w || !w.id || (Array.isArray(w.id) ? w.id.includes(r.id) : r.id === w.id));
vi.mock("../../src/models/AiAgent", () => ({ default: { findAll: async ({ where: w }: any = {}) => where(db.agents, w) } }));
vi.mock("../../src/models/ChatFlow", () => ({
  default: {
    create: async (row: any) => { const f = { id: (db.next += 1), status: "draft", ...row }; db.flows.push(f); return f; },
    findAll: async ({ where: w }: any = {}) => where(db.flows, w)
  }
}));
vi.mock("../../src/models/AutomationTrigger", () => ({
  default: { create: async (row: any) => { const t = { id: (db.next += 1), ...row }; db.triggers.push(t); return t; } }
}));

import { STARTER_PACK_SETTING, installStarterPack, readyToActivate } from "../../src/services/SystemServices/StarterPack";
import { createAgentFromTemplate } from "../../src/services/AiServices/AgentFromTemplate";

beforeEach(() => {
  db.settings.clear(); db.agents.length = 0; db.flows.length = 0; db.triggers.length = 0;
  db.company = { name: "Rede Fictícia" }; db.institution = { id: 4 };
  (createAgentFromTemplate as any).mockClear();
});

describe("pacote pronto", () => {
  it("cria os agentes desligados e sem número, os fluxos como rascunho e os gatilhos desligados", async () => {
    const out = await installStarterPack();
    expect(out.skipped).toBeUndefined();
    expect(db.agents.map(a => a.name).sort()).toEqual(["Atendimento geral", "Pós-venda do aluno", "Recuperação de lead parado", "Secretaria e documentos"]);
    expect(db.agents.every(a => a.active === false && !a.whatsappIds && a.institutionId === 4)).toBe(true);
    expect(db.flows.map(f => f.name).sort()).toEqual(["Confirmação de matrícula", "Documentos recebidos", "Follow-up de lead parado"]);
    expect(db.flows.every(f => f.status === "draft" && f.kind === "flow" && !f.whatsappId && !f.published)).toBe(true);
    expect(db.triggers.map(t => t.event).sort()).toEqual(["documents.complete", "enrollment.confirmed", "lead.idle"]);
    expect(db.triggers.every(t => t.active === false && db.flows.some(f => f.id === t.flowId))).toBe(true);
    const saved = JSON.parse(String(db.settings.get(STARTER_PACK_SETTING)));
    expect(Object.keys(saved).sort()).toEqual(["agent:atendimento_geral", "agent:pos_venda_aluno", "agent:recuperacao_lead_parado", "agent:secretaria_documentos", "flow:confirmacao-matricula", "flow:documentos-completos", "flow:follow-up-lead-parado"]);
  });

  it("roda de novo e não cria nada; nem depois que o cliente apagou um agente e um fluxo", async () => {
    await installStarterPack();
    const before = { agents: db.agents.length, flows: db.flows.length, triggers: db.triggers.length };
    expect((await installStarterPack()).created).toEqual([]);
    db.agents.splice(0, 1);
    db.flows.splice(0, 1);
    expect((await installStarterPack()).created).toEqual([]);
    expect(db.agents.length).toBe(before.agents - 1);
    expect(db.flows.length).toBe(before.flows - 1);
    expect(db.triggers.length).toBe(before.triggers);
  });

  it("instala só o que falta numa instalação que já tinha parte do pacote", async () => {
    db.settings.set(STARTER_PACK_SETTING, JSON.stringify({ "agent:atendimento_geral": 7 }));
    const out = await installStarterPack();
    expect(out.created).not.toContain("agent:atendimento_geral");
    expect(db.agents.some(a => a.name === "Atendimento geral")).toBe(false);
    expect(out.created.length).toBe(6);
  });

  it("pula sem empresa configurada ou sem instituição", async () => {
    db.company = { name: "" };
    expect(await installStarterPack()).toMatchObject({ skipped: "empresa", created: [] });
    db.company = { name: "Rede Fictícia" }; db.institution = null;
    expect(await installStarterPack()).toMatchObject({ skipped: "instituicao", created: [] });
    expect(db.agents.length + db.flows.length + db.triggers.length).toBe(0);
    expect(db.settings.has(STARTER_PACK_SETTING)).toBe(false);
  });

  it("duas chamadas ao mesmo tempo instalam uma vez só", async () => {
    await Promise.all([installStarterPack(), installStarterPack()]);
    expect(db.agents.length).toBe(4);
    expect(db.flows.length).toBe(3);
  });

  it("pronto para ativar: só os itens do pacote que existem e ainda não foram ativados", async () => {
    await installStarterPack();
    db.agents[0].active = true;
    db.flows[0].status = "published";
    db.agents.splice(1, 1);
    const ready = await readyToActivate();
    expect(ready.agents.length).toBe(2);
    expect(ready.flows.length).toBe(2);
    expect(ready.agents[0]).toMatchObject({ key: expect.any(String), id: expect.any(Number), name: expect.any(String), description: expect.any(String) });
    expect(ready.flows[0]).toMatchObject({ trigger: expect.any(String) });
  });
});
