import "express-async-errors";
import express from "express";
import request from "supertest";
import { beforeEach, describe, expect, it, vi } from "vitest";

// "Ativar" in one step: the number, the publication of the script and the switch (with its triggers). The database is in memory.
const db = vi.hoisted(() => ({
  agents: [] as any[],
  flows: [] as any[],
  triggers: [] as any[],
  whatsapps: [{ id: 7, institutionId: null }, { id: 8, institutionId: null }] as any[],
  keys: {} as Record<string, string>,
  versions: [] as any[],
  revisions: [] as any[]
}));
const row = (data: any) => {
  const r: any = { ...data };
  r.update = async (patch: any) => Object.assign(r, patch);
  r.set = (patch: any) => Object.assign(r, patch);
  r.save = async () => r;
  return r;
};
vi.mock("../../src/database", () => ({ default: { query: vi.fn(async () => []), getDialect: () => "postgres", transaction: async (fn: any) => fn({}) } }));
vi.mock("../../src/models/ChatbotNode", () => ({ default: {} }));
vi.mock("../../src/helpers/Institution", () => ({ legacyInstitutionId: async () => 1, institutionName: () => "Rede Fictícia" }));
vi.mock("../../src/helpers/SecretSettings", () => ({ getSecretSetting: async (k: string) => db.keys[k] || "" }));
vi.mock("../../src/services/AiServices/Keys", () => ({
  defaultProvider: async () => (db.keys.ai_openai_key ? { provider: "openai", model: "gpt-4o-mini" } : { provider: "anthropic", model: "claude-haiku-5-5" })
}));
vi.mock("../../src/services/AiServices/RunAiAgent", () => ({ resolveKey: async (a: any) => a.apiKey || db.keys[`ai_${a.provider}_key`] || "" }));
vi.mock("../../src/services/AiServices/Revisions", () => ({ snapshotOf: (a: any) => ({ active: a.active, whatsappIds: a.whatsappIds }), recordRevision: async (...args: any[]) => { db.revisions.push(args); } }));
vi.mock("../../src/services/FlowServices/FlowStage", () => ({ wonStageIssues: async () => [] }));
vi.mock("../../src/services/FlowServices/Runner", () => ({ hasActiveAiAgent: async () => false }));
const byId = (list: any[], id: any) => list.find(x => x.id === Number(id)) || null;
vi.mock("../../src/models/AiAgent", () => ({ default: { findByPk: async (id: any) => byId(db.agents, id), findAll: async () => [] } }));
vi.mock("../../src/models/Whatsapp", () => ({
  default: { findAll: async ({ where }: any) => db.whatsapps.filter(w => where.id.includes(w.id)), findByPk: async (id: any) => byId(db.whatsapps, id) }
}));
vi.mock("../../src/models/ChatFlow", () => ({
  default: {
    findByPk: async (id: any) => byId(db.flows, id),
    findAll: async ({ where }: any) => db.flows.filter(f => f.kind === where.kind && f.agentId === where.agentId)
  }
}));
vi.mock("../../src/models/ChatFlowVersion", () => ({ default: { create: async (v: any) => { db.versions.push(v); return v; } } }));
vi.mock("../../src/models/AutomationTrigger", () => ({ default: { findAll: async ({ where }: any) => db.triggers.filter(t => t.flowId === where.flowId) } }));

import { activateAgent, activateFlow } from "../../src/services/FlowServices/Activate";

const GOOD = { nodes: [{ id: "start", type: "start", data: {} }, { id: "fim", type: "end", data: { text: "Olá" } }], edges: [{ id: "e0", source: "start", target: "fim", sourceHandle: null }] };
// the script of an agent: one AI stage
const SCRIPT = { nodes: [{ id: "start", type: "start", data: {} }, { id: "s", type: "stage", data: { title: "Conversa", objective: "Atender a pessoa e passar para a equipe." } }, { id: "eq", type: "transfer", data: { to: "polo_sales" } }], edges: [{ id: "e0", source: "start", target: "s", sourceHandle: null }, { id: "e1", source: "s", target: "eq", sourceHandle: "done" }] };
// a message block with no text: the publication refuses it
const BAD = { nodes: [{ id: "start", type: "start", data: {} }, { id: "m", type: "message", data: { text: "" } }], edges: [{ id: "e0", source: "start", target: "m", sourceHandle: null }] };
const admin = { id: 1, role: "admin", profile: "admin" };

beforeEach(() => {
  db.agents = [row({ id: 3, name: "Secretaria", active: false, provider: "anthropic", model: "claude-haiku-5-5", apiKey: "", whatsappId: null, whatsappIds: null, institutionId: null, persona: {} })];
  db.flows = [
    row({ id: 20, kind: "flow", name: "Confirmação", status: "draft", version: 0, whatsappId: null, agentId: null, draft: JSON.stringify(GOOD), published: null }),
    row({ id: 21, kind: "flow", name: "Com erro", status: "draft", version: 0, whatsappId: null, agentId: null, draft: JSON.stringify(BAD), published: null })
  ];
  db.triggers = [row({ id: 50, flowId: 20, active: false }), row({ id: 51, flowId: 21, active: false })];
  db.keys = { ai_anthropic_key: "chave-de-teste" };
  db.versions = []; db.revisions = [];
});

describe("ativar um agente do pacote", () => {
  it("grava os números, liga o agente e guarda no histórico", async () => {
    const out = await activateAgent(3, [7, "8"], admin);
    expect(out.ok).toBe(true);
    expect(db.agents[0]).toMatchObject({ active: true, whatsappIds: [7, 8], whatsappId: null });
    expect(db.revisions.length).toBe(1);
  });

  it("publica o roteiro em rascunho antes de ligar", async () => {
    db.flows.push(row({ id: 30, kind: "agent", agentId: 3, name: "Roteiro", status: "draft", version: 0, whatsappId: null, draft: JSON.stringify(SCRIPT), published: null }));
    const out = await activateAgent(3, [7], admin);
    expect(out.ok ? [] : (out as any).issues.filter((i: any) => i.level === "error")).toEqual([]);
    expect(db.flows[2]).toMatchObject({ status: "published", version: 1 });
    expect(db.versions.length).toBe(1);
    expect(db.agents[0].active).toBe(true);
  });

  it("roteiro inválido: devolve os erros e não liga nem grava o número", async () => {
    db.flows.push(row({ id: 30, kind: "agent", agentId: 3, name: "Roteiro", status: "draft", version: 0, whatsappId: null, draft: JSON.stringify(BAD), published: null }));
    const out = await activateAgent(3, [7], admin);
    expect(out.ok).toBe(false);
    expect((out as any).issues.some((i: any) => i.level === "error")).toBe(true);
    expect(db.agents[0]).toMatchObject({ active: false, whatsappIds: null });
  });

  it("sem chave de IA: recusa com um erro claro", async () => {
    db.keys = {};
    await expect(activateAgent(3, [7], admin)).rejects.toMatchObject({ message: "ERR_AI_KEY_REQUIRED", statusCode: 400 });
    expect(db.agents[0].active).toBe(false);
  });

  it("com a chave de outro provedor, passa a usar esse provedor", async () => {
    db.keys = { ai_openai_key: "chave-de-teste" };
    expect((await activateAgent(3, [7], admin)).ok).toBe(true);
    expect(db.agents[0]).toMatchObject({ active: true, provider: "openai", model: "gpt-4o-mini" });
  });

  it("sem número ou com um número que não existe: recusa", async () => {
    await expect(activateAgent(3, [], admin)).rejects.toMatchObject({ message: "ERR_ACTIVATE_CONNECTION_REQUIRED" });
    await expect(activateAgent(3, [99], admin)).rejects.toMatchObject({ statusCode: 404 });
    await expect(activateAgent(404, [7], admin)).rejects.toMatchObject({ statusCode: 404 });
  });
});

describe("ativar uma automação do pacote", () => {
  it("grava o número, publica e liga os gatilhos dela", async () => {
    const out = await activateFlow(20, 7, admin);
    expect(out.ok).toBe(true);
    expect(db.flows[0]).toMatchObject({ status: "published", whatsappId: 7, version: 1 });
    expect(db.triggers[0].active).toBe(true);
    expect(db.triggers[1].active).toBe(false);
  });

  it("roteiro inválido: devolve os erros, sem publicar, sem número e com o gatilho desligado", async () => {
    const out = await activateFlow(21, 7, admin);
    expect(out.ok).toBe(false);
    expect(db.flows[1]).toMatchObject({ status: "draft", whatsappId: null });
    expect(db.triggers[1].active).toBe(false);
  });

  it("sem número: recusa", async () => {
    await expect(activateFlow(20, null, admin)).rejects.toMatchObject({ message: "ERR_ACTIVATE_CONNECTION_REQUIRED" });
    await expect(activateFlow(20, 99, admin)).rejects.toMatchObject({ statusCode: 404 });
  });
});

// the routes: the management only
vi.mock("../../src/middleware/isAuth", () => ({
  default: (req: any, _res: any, next: any) => { req.user = JSON.parse(String(req.headers["x-user"] || "{}")); next(); }
}));
const ok = vi.hoisted(() => (_req: any, res: any) => res.json({ reached: true }));
vi.mock("../../src/controllers/StarterPackController", () => ({ ready: ok, activateAgent: ok, activateFlow: ok }));
import starterPackRoutes from "../../src/routes/starterPackRoutes";

describe("rotas do pacote pronto", () => {
  const app = express();
  app.use(express.json());
  app.use(starterPackRoutes);
  app.use((err: any, _req: any, res: any, _next: any) => res.status(err.statusCode || 500).json({ error: err.message }));
  const ROUTES: Array<["get" | "post", string]> = [["get", "/starter-pack"], ["post", "/ai-agents/3/activate"], ["post", "/flows/20/activate"]];
  const who = (role: string) => JSON.stringify({ id: 9, profile: role === "admin" ? "admin" : "user", role });

  it.each(["consultor", "tutor", "academico", "relacionamento"])("%s recebe 403", async role => {
    for (const [m, p] of ROUTES) expect((await (request(app) as any)[m](p).set("x-user", who(role)).send({})).status, `${role} ${m} ${p}`).toBe(403);
  });
  it.each(["admin", "coordenacao"])("%s usa", async role => {
    for (const [m, p] of ROUTES) expect((await (request(app) as any)[m](p).set("x-user", who(role)).send({})).status, `${role} ${m} ${p}`).toBe(200);
  });
});
