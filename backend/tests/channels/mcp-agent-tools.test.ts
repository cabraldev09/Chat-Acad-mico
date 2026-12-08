import "express-async-errors";
import express from "express";
import request from "supertest";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// Criar e cuidar dos agentes de IA pelo MCP (com a conta): só a gestão, pela mesma rota da tela (isManager + AiAgentController /
// StarterPackController, aqui simulados para ver o que receberam). A coordenação só mexe em agente e número dos seus polos. A chave do
// provedor nunca sai nem entra.
const st = vi.hoisted(() => ({ calls: [] as Array<{ name: string; body: any; params: any; query: any }>, activateFails: false }));
const SECRET = "sk-ant-segredo-que-nunca-sai";
const agents = vi.hoisted(() => ({ rows: {} as Record<number, any> }));
const ctl = (name: string, answer: (req: any) => any = () => ({ ok: true }), statusOf: (req: any) => number = () => 200) =>
  vi.fn(async (req: any, res: any) => {
    st.calls.push({ name, body: req.body, params: req.params, query: req.query });
    return res.status(statusOf(req)).json(answer(req));
  });

vi.mock("../../src/database", () => ({ default: { getDialect: () => "postgres", query: vi.fn(async () => []) } }));
vi.mock("../../src/helpers/AppSettings", async orig => ({ ...(await orig<any>()), getSetting: vi.fn(async (_k: string, d: string) => d) }));
vi.mock("../../src/services/AiServices/Keys", () => ({ defaultProvider: async () => ({ provider: "anthropic", model: "claude-haiku-5-5" }) }));
// numbers 7 and 8 belong to people of the coordination's polos; 9 to another polo
vi.mock("../../src/helpers/PoloAccess", () => ({
  ownerOfConnection: async (id: any) => Number(id) * 10,
  coordinationReachesConnection: async (_req: any, owner: any) => [70, 80].includes(Number(owner))
}));
vi.mock("../../src/controllers/AiAgentController", () => ({
  index: ctl("index", () => Object.values(agents.rows)),
  agentTemplates: ctl("agentTemplates", () => [{ key: "secretaria", name: "Secretaria", description: "Atende dúvidas da secretaria", prompt: "x" }]),
  providers: ctl("providers", () => ({ anthropic: true, openai: false, gemini: false })),
  store: ctl("store", req => ({ id: 30, ...req.body })),
  fromTemplate: ctl("fromTemplate", () => ({ agentId: 31 })),
  update: ctl("update", req => ({ id: Number(req.params.id), ...req.body }), req => (String(req.body.systemPrompt || "").length > 15000 ? 422 : 200)),
  kbList: ctl("kbList", () => [{ id: 1, title: "Calendário", kind: "doc", shared: false, chunks: 3 }, { id: 2, title: "Geral", kind: "faq", shared: true, chunks: 1 }]),
  kbAdd: ctl("kbAdd", () => ({ id: 3 })),
  kbRemove: ctl("kbRemove"),
  test: ctl("test", () => ({ text: "A matrícula abre em janeiro.", handoff: false, tools: [{ name: "consultar_base" }], tokens: 120, apiKey: SECRET })),
  usage: ctl("usage", req => ({ days: Number(req.query.days), conversations: 12, activity: { messages: 40, handoffs: 3, crmActions: 5, tools: [{ name: "agendar", count: 2 }] }, total: { input: 1000, output: 400, calls: 40 }, today: 50, cap: 0, costUsd: 0.12, perDay: [] }))
}));
vi.mock("../../src/controllers/StarterPackController", () => ({
  activateAgent: ctl(
    "activateAgent",
    () => (st.activateFails ? { error: "ERR_FLOW_HAS_ERRORS", issues: [{ level: "error", text: "A etapa Conversa está sem objetivo." }, { level: "warning", text: "Aviso que não conta" }] } : { ok: true }),
    () => (st.activateFails ? 422 : 200)
  )
}));

import AiAgent from "../../src/models/AiAgent";
import KbDocument from "../../src/models/KbDocument";
import { handle } from "../../src/controllers/ApiV1McpController";
import { roleOf } from "../../src/helpers/Roles";
import { logger } from "../../src/utils/logger";

const app = express();
app.use(express.json());
app.post("/mcp", (req: any, _res, next) => {
  const [role, id] = String(req.headers.authorization || "").replace(/^Bearer /, "").split(":");
  if (role === "token") {
    req.mcpCaller = { kind: "token", tokenId: 3, scopes: ["leads:read", "leads:write", "tasks:write", "notes:write", "indicators:read"], poloIds: null };
  } else {
    req.user = { id: String(id), profile: role === "admin" ? "admin" : "user", role, coordArea: null };
    req.mcpCaller = { kind: "user", userId: Number(id), role: roleOf(req.user), scopes: ["mcp:read", "mcp:write"], grantId: 1 };
  }
  next();
}, handle);

const AS = { admin: "admin:1", coord: "coordenacao:6", consultor: "consultor:5", tutor: "tutor:7", rel: "relacionamento:8", token: "token:0" };
const call = (who: string, name: string, args: any) =>
  request(app).post("/mcp").set("Authorization", `Bearer ${who}`).send({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } });
const out = (res: any) => {
  expect(res.body.result.isError, res.body.result.content?.[0]?.text).toBeFalsy();
  return res.body.result.structuredContent ?? JSON.parse(res.body.result.content[0].text);
};
const errorOf = (res: any) => {
  expect(res.body.result.isError).toBe(true);
  return res.body.result.content[0].text as string;
};
// invalid arguments are an error of the JSON-RPC (the schema refuses them before any route)
const invalid = (res: any) => {
  expect(res.body.error.code).toBe(-32602);
  return res.body.error.message as string;
};
const agentRow = (data: any) => ({ ...data, get: () => data });

beforeEach(() => {
  st.calls = [];
  st.activateFails = false;
  agents.rows = {
    3: { id: 3, name: "Secretaria Buritis", active: false, provider: "anthropic", model: "claude-haiku-5-5", apiKey: SECRET, whatsappId: 7, whatsappIds: [7, 8], systemPrompt: "Atenda bem.", persona: { tone: "cordial", tools: {} } },
    4: { id: 4, name: "Vendas Vilhena", active: true, provider: "anthropic", model: "claude-haiku-5-5", apiKey: SECRET, whatsappId: 9, whatsappIds: [9], systemPrompt: "", persona: {} }
  };
  vi.spyOn(AiAgent, "findByPk").mockImplementation((async (id: any) => (agents.rows[Number(id)] ? agentRow(agents.rows[Number(id)]) : null)) as any);
});
afterEach(() => vi.restoreAllMocks());

const AGENT_TOOLS: Array<[string, any]> = [
  ["listar_agentes", {}],
  ["ver_agente", { agenteId: 3 }],
  ["criar_agente", { nome: "Secretaria" }],
  ["editar_agente", { agenteId: 3, tom: "formal" }],
  ["base_de_conhecimento", { agenteId: 3, acao: "listar" }],
  ["testar_agente", { agenteId: 3, mensagem: "Quando abre a matrícula?" }],
  ["publicar_e_ativar_agente", { agenteId: 3, numeros: [7], confirmar: true }],
  ["desligar_agente", { agenteId: 3, confirmar: true }],
  ["ver_analises_agente", { agenteId: 3 }]
];

describe("MCP: agentes de IA só para a gestão", () => {
  it("consultor, tutor e relacionamento: recusados em todas, nada chega à rota", async () => {
    for (const who of [AS.consultor, AS.tutor, AS.rel]) {
      for (const [name, args] of AGENT_TOOLS) expect(errorOf(await call(who, name, args))).toMatch(/ERR_MCP_ROLE/);
    }
    expect(st.calls).toHaveLength(0);
  });
  it("token da API: recusado (só com a conta da pessoa)", async () => {
    for (const [name, args] of AGENT_TOOLS) expect(errorOf(await call(AS.token, name, args))).toMatch(/ERR_MCP_ACCOUNT_ONLY/);
    expect(st.calls).toHaveLength(0);
  });
});

describe("MCP: listar, ver e testar", () => {
  it("listar_agentes: agentes e modelos prontos, nunca a chave", async () => {
    const res = await call(AS.coord, "listar_agentes", {});
    const o = out(res);
    expect(o.agentes[0]).toEqual({ id: 3, nome: "Secretaria Buritis", ativo: false, numeros: [7, 8], provedor: "anthropic", modeloIa: "claude-haiku-5-5", modo: expect.any(String), rascunhoPendente: false });
    expect(o.modelosDeAgente).toEqual([{ chave: "secretaria", nome: "Secretaria", descricao: "Atende dúvidas da secretaria" }]);
    expect(JSON.stringify(res.body)).not.toContain(SECRET);
    expect(JSON.stringify(res.body)).not.toMatch(/apiKey/);
  });
  it("ver_agente: instruções, tom, ferramentas e títulos da base, sem a chave", async () => {
    const res = await call(AS.admin, "ver_agente", { agenteId: 3 });
    const o = out(res);
    expect(o.agente).toMatchObject({ id: 3, instrucoes: "Atenda bem.", tom: "cordial" });
    expect(o.agente.baseDeConhecimento).toEqual([{ id: 1, titulo: "Calendário", tipo: "doc", compartilhado: false }, { id: 2, titulo: "Geral", tipo: "faq", compartilhado: true }]);
    expect(typeof o.agente.ferramentas).toBe("object");
    expect(JSON.stringify(res.body)).not.toContain(SECRET);
    expect(errorOf(await call(AS.admin, "ver_agente", { agenteId: 99 }))).toMatch(/ERR_MCP_AGENT_NOT_FOUND/);
  });
  it("testar_agente: o Testar da tela; devolve a resposta e nada da chave", async () => {
    const res = await call(AS.coord, "testar_agente", { agenteId: 3, mensagem: "Quando abre a matrícula?" });
    expect(out(res)).toEqual({ agenteId: 3, resposta: "A matrícula abre em janeiro.", passariaParaPessoa: false, naoSabe: false, ferramentas: ["consultar_base"], tokens: 120 });
    expect(st.calls[0]).toMatchObject({ name: "test", params: { id: "3" }, body: { messages: [{ role: "user", content: "Quando abre a matrícula?" }], useDraft: false } });
    expect(JSON.stringify(res.body)).not.toContain(SECRET);
  });
  it("ver_analises_agente: conversas, transferências, custo", async () => {
    const o = out(await call(AS.coord, "ver_analises_agente", { agenteId: 4, dias: 14 }));
    expect(o).toMatchObject({ agenteId: 4, dias: 14, conversas: 12, mensagens: 40, transferenciasParaPessoa: 3, acoesNoCrm: 5, custoUsd: 0.12 });
  });
});

describe("MCP: criar e editar", () => {
  it("criar_agente em branco: desligado, sem número, no provedor com chave; nunca manda chave", async () => {
    const o = out(await call(AS.coord, "criar_agente", { nome: "Secretaria Buritis", tom: "acolhedor", instrucoes: "Responda dúvidas da secretaria." }));
    expect(o).toMatchObject({ agenteId: 30, ativo: false, numeros: [] });
    expect(st.calls[0].name).toBe("store");
    expect(st.calls[0].body).toEqual({ name: "Secretaria Buritis", provider: "anthropic", model: "claude-haiku-5-5", active: false, systemPrompt: "Responda dúvidas da secretaria.", persona: { tone: "acolhedor" } });
  });
  it("criar_agente de um modelo pronto, com instruções próprias", async () => {
    const o = out(await call(AS.admin, "criar_agente", { nome: "Secretaria", modeloDeAgente: "secretaria", instrucoes: "Só o polo Buritis." }));
    expect(o.agenteId).toBe(31);
    expect(st.calls.map(c => c.name)).toEqual(["fromTemplate", "update"]);
    expect(st.calls[1]).toMatchObject({ params: { id: "31" }, body: { systemPrompt: "Só o polo Buritis." } });
  });
  it("editar_agente: instruções acima do limite recusadas pelo próprio esquema", async () => {
    expect(invalid(await call(AS.admin, "editar_agente", { agenteId: 3, instrucoes: "a".repeat(15001) }))).toMatch(/instrucoes/);
    expect(st.calls).toHaveLength(0);
  });
  it("editar_agente: persona mesclada, ferramentas só as permitidas, provedor só com chave", async () => {
    out(await call(AS.admin, "editar_agente", { agenteId: 3, regras: "Só falar de cursos.", ferramentas: { agendar_horario: false } }));
    expect(st.calls[0].body.persona).toMatchObject({ tone: "cordial", rules: "Só falar de cursos." });
    expect(st.calls[0].body.persona.tools.agendar_horario).toBe(false);
    expect(st.calls[0].body.apiKey).toBeUndefined();
    expect(invalid(await call(AS.admin, "editar_agente", { agenteId: 3, ferramentas: { matricular: true } }))).toMatch(/matricular/);
    expect(errorOf(await call(AS.admin, "editar_agente", { agenteId: 3, provedor: "openai", modeloIa: "gpt-4o-mini" }))).toMatch(/ERR_MCP_PROVIDER_NOT_CONFIGURED/);
    expect(invalid(await call(AS.admin, "editar_agente", { agenteId: 3, apiKey: "sk-nova" }))).toMatch(/apiKey/);
    expect(st.calls.filter(c => c.name === "update")).toHaveLength(1);
  });
  it("coordenação: edita agente dos seus números; de outro polo, recusado", async () => {
    out(await call(AS.coord, "editar_agente", { agenteId: 3, tom: "formal" }));
    expect(errorOf(await call(AS.coord, "editar_agente", { agenteId: 4, tom: "formal" }))).toMatch(/ERR_MCP_AGENT_OTHER_POLO/);
    // the administration: any
    out(await call(AS.admin, "editar_agente", { agenteId: 4, tom: "formal" }));
    expect(st.calls.filter(c => c.name === "update").map(c => c.params.id)).toEqual(["3", "4"]);
  });
});

describe("MCP: base de conhecimento", () => {
  it("adicionar: sempre do próprio agente", async () => {
    expect(out(await call(AS.coord, "base_de_conhecimento", { agenteId: 3, acao: "adicionar", titulo: "Calendário", conteudo: "Aulas em fevereiro.", tipo: "faq" }))).toEqual({ agenteId: 3, itemId: 3 });
    expect(st.calls[0]).toMatchObject({ name: "kbAdd", body: { title: "Calendário", content: "Aulas em fevereiro.", kind: "faq" } });
    expect(st.calls[0].body.shared).toBeUndefined();
    expect(errorOf(await call(AS.coord, "base_de_conhecimento", { agenteId: 3, acao: "adicionar", titulo: "Sem texto" }))).toMatch(/ERR_MCP_KB_FIELDS/);
  });
  it("remover: só com confirmar e só item do próprio agente", async () => {
    vi.spyOn(KbDocument, "findByPk").mockImplementation((async (id: any) => ({ 1: { id: 1, agentId: 3 }, 2: { id: 2, agentId: null }, 5: { id: 5, agentId: 4 } } as any)[Number(id)] || null) as any);
    expect(errorOf(await call(AS.coord, "base_de_conhecimento", { agenteId: 3, acao: "remover", documentoId: 1 }))).toMatch(/ERR_MCP_CONFIRM_REQUIRED/);
    expect(errorOf(await call(AS.coord, "base_de_conhecimento", { agenteId: 3, acao: "remover", documentoId: 2, confirmar: true }))).toMatch(/ERR_MCP_KB_NOT_OWN/);
    expect(errorOf(await call(AS.coord, "base_de_conhecimento", { agenteId: 3, acao: "remover", documentoId: 5, confirmar: true }))).toMatch(/ERR_MCP_KB_NOT_OWN/);
    expect(st.calls).toHaveLength(0);
    expect(out(await call(AS.coord, "base_de_conhecimento", { agenteId: 3, acao: "remover", documentoId: 1, confirmar: true }))).toEqual({ agenteId: 3, removido: 1 });
    expect(st.calls[0]).toMatchObject({ name: "kbRemove", params: { id: "3", docId: "1" } });
  });
  it("coordenação não mexe na base de agente de outro polo", async () => {
    expect(errorOf(await call(AS.coord, "base_de_conhecimento", { agenteId: 4, acao: "adicionar", titulo: "x", conteudo: "y" }))).toMatch(/ERR_MCP_AGENT_OTHER_POLO/);
  });
});

describe("MCP: publicar, ativar e desligar", () => {
  it("publicar_e_ativar_agente: confirmar obrigatório; números da coordenação só dos seus polos", async () => {
    expect(errorOf(await call(AS.coord, "publicar_e_ativar_agente", { agenteId: 3, numeros: [7], confirmar: false }))).toMatch(/ERR_MCP_CONFIRM_REQUIRED/);
    expect(errorOf(await call(AS.coord, "publicar_e_ativar_agente", { agenteId: 3, numeros: [9], confirmar: true }))).toMatch(/ERR_MCP_AGENT_OTHER_POLO/);
    expect(st.calls).toHaveLength(0);
    expect(out(await call(AS.coord, "publicar_e_ativar_agente", { agenteId: 3, numeros: [7, 8], confirmar: true }))).toEqual({ agenteId: 3, ativo: true, numeros: [7, 8] });
    expect(st.calls[0]).toMatchObject({ name: "activateAgent", params: { id: "3" }, body: { whatsappIds: [7, 8] } });
  });
  it("roteiro com erro: devolve o erro traduzido e os pontos a corrigir", async () => {
    st.activateFails = true;
    const text = errorOf(await call(AS.admin, "publicar_e_ativar_agente", { agenteId: 3, numeros: [7], confirmar: true }));
    expect(text).toMatch(/ERR_FLOW_HAS_ERRORS/);
    expect(text).toMatch(/Pontos: A etapa Conversa está sem objetivo/);
    expect(text).not.toMatch(/Aviso que não conta/);
  });
  it("desligar_agente: confirmar obrigatório; coordenação só dos seus polos", async () => {
    expect(errorOf(await call(AS.coord, "desligar_agente", { agenteId: 4, confirmar: false }))).toMatch(/ERR_MCP_CONFIRM_REQUIRED/);
    expect(errorOf(await call(AS.coord, "desligar_agente", { agenteId: 4, confirmar: true }))).toMatch(/ERR_MCP_AGENT_OTHER_POLO/);
    expect(out(await call(AS.admin, "desligar_agente", { agenteId: 4, confirmar: true }))).toEqual({ agenteId: 4, ativo: false });
    expect(st.calls[0]).toMatchObject({ name: "update", params: { id: "4" }, body: { active: false } });
  });
  it("o registro diz a ferramenta e quem, nunca os argumentos", async () => {
    const info = vi.spyOn(logger, "info");
    await call(AS.coord, "criar_agente", { nome: "Secretaria Buritis", instrucoes: "Texto que não vai ao registro." });
    const lines = info.mock.calls.map(c => String(c[0]));
    expect(lines.some(l => /MCP criar_agente por usuário #6: ok/.test(l))).toBe(true);
    expect(lines.join("\n")).not.toMatch(/Texto que não vai|Secretaria Buritis/);
  });
});
