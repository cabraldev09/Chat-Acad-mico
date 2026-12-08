import "express-async-errors";
import express from "express";
import request from "supertest";
import { Op } from "sequelize";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// "Operar pelo Claude": the MCP server over the API v1 (docs/API-V1.md). No database: the models are spied and the raw SQL of the
// conversation is answered by the mock below, so the masking that runs is the real one of the queue of readings.
const sql = vi.hoisted(() => ({ messages: [] as any[], who: null as any }));
vi.mock("../../src/database", () => ({
  default: {
    getDialect: () => "postgres",
    query: vi.fn(async (text: string) => {
      if (/FROM "?Messages"?/.test(text)) return sql.messages.slice().reverse();
      if (/FROM "?Tickets"? t JOIN "?Contacts"?/.test(text)) return sql.who ? [sql.who] : [];
      return [];
    })
  }
}));
vi.mock("../../src/helpers/AppSettings", async orig => ({ ...(await orig<any>()), getSetting: vi.fn(async (_k: string, d: string) => d) }));
vi.mock("../../src/services/ChannelServices/SendToContact", () => ({ default: vi.fn() }));
vi.mock("../../src/services/ChannelServices/ResolveOutboundContact", () => ({ resolveOutboundContact: vi.fn() }));
vi.mock("../../src/services/WhatsappService/ListWhatsAppsService", () => ({ default: vi.fn() }));
vi.mock("../../src/helpers/GetDefaultWhatsApp", () => ({ default: vi.fn() }));
vi.mock("../../src/services/CrmServices/LeadCore", () => ({ addActivity: vi.fn(async () => ({ id: 1 })), changeStage: vi.fn(async () => undefined) }));
vi.mock("../../src/services/CrmServices/TaskNotify", () => ({ notifyTaskAssigned: vi.fn(async () => undefined) }));
vi.mock("../../src/services/CrmServices/CustomFields", () => ({ activeDefs: vi.fn(async () => []), missingForStage: vi.fn(() => []) }));
vi.mock("../../src/services/CrmServices/Pipelines", () => ({
  allPipelines: vi.fn(async () => [{ id: 1, name: "Graduação", isDefault: true }]),
  defaultPipelineId: vi.fn(async () => 1),
  leadsOf: vi.fn(async () => ({ pipelineId: 1 })),
  stagesOf: vi.fn(async () => ({ pipelineId: 1 })),
  resolveStage: vi.fn(async () => null)
}));
vi.mock("../../src/controllers/GoalController", () => ({
  buildPoloBoard: vi.fn(async () => ({
    goal: { title: "2027.1", startsOn: "2027-01-01", endsOn: "2027-06-30" },
    rows: [
      { poloId: 1, code: "BUR", name: "Buritis", target: 40, done: 10, missing: 30, pct: 25, forecast: 38 },
      { poloId: 2, code: "VIL", name: "Vilhena", target: 50, done: 20, missing: 30, pct: 40, forecast: 55 }
    ]
  }))
}));

import { hashToken } from "../../src/helpers/ApiTokens";
import ApiToken from "../../src/models/ApiToken";
import Lead from "../../src/models/Lead";
import LeadStage from "../../src/models/LeadStage";
import LeadTask from "../../src/models/LeadTask";
import Ticket from "../../src/models/Ticket";
import { MCP_TOOLS, checkArgs, leadSummary } from "../../src/services/McpServices/Catalog";
import apiV1Routes from "../../src/routes/apiV1Routes";

// tokens: every tool of polo 1; read only; and one with no scope of the tools
const TOKENS: Record<string, any> = {
  "wt_tudo_polo1": { id: 11, scopes: JSON.stringify(["leads:read", "leads:write", "tasks:write", "indicators:read", "readings:work"]), poloIds: JSON.stringify([1]) },
  "wt_leitura": { id: 12, scopes: JSON.stringify(["leads:read"]), poloIds: null },
  "wt_conexoes": { id: 13, scopes: JSON.stringify(["connections:read"]), poloIds: null }
};
const byHash = new Map(Object.entries(TOKENS).map(([raw, t]) => [hashToken(raw), { ...t, legacy: false, expiresAt: null, lastUsedAt: new Date(), update: vi.fn(async () => undefined) }]));

const app = express();
app.use(express.json());
app.use("/api/v1", apiV1Routes);
app.use((err: any, _req: any, res: any, _next: any) => res.status(err.statusCode || 500).json({ error: err.message }));

let nextId = 1;
const rpc = (token: string | null, method: string, params?: any, id: any = nextId++) => {
  const r = request(app).post("/api/v1/mcp").set("Content-Type", "application/json");
  if (token) r.set("Authorization", `Bearer ${token}`);
  return r.send({ jsonrpc: "2.0", id, method, ...(params === undefined ? {} : { params }) });
};
const call = (token: string, name: string, args: any) => rpc(token, "tools/call", { name, arguments: args });
const textOf = (res: any): string => res.body.result.content[0].text;

// a lead as the model gives it (with the personal fields that must never leave)
const leadRow = (over: any = {}) => {
  const plain = {
    id: 7, name: "Maria Aparecida Souza", phone: "5569999123456", email: "maria@exemplo.com", cpf: "12345678909", address: "Rua A, 10",
    stageId: 3, pipelineId: 1, poloId: 1, courseId: 4, ownerId: 9, enrolledAt: null, isHistorical: false, contactId: 70,
    customFields: { obs: "mora com a mãe" }, createdAt: new Date("2026-11-01"), updatedAt: new Date("2026-12-01"),
    stage: { id: 3, name: "Proposta", type: "open" }, polo: { id: 1, name: "Buritis" }, course: { id: 4, name: "Pedagogia" }, ...over
  };
  return { ...plain, get: () => plain, reload: vi.fn(async () => undefined) };
};

beforeEach(() => {
  vi.spyOn(ApiToken, "findOne").mockImplementation((async (opts: any) => byHash.get(opts.where.tokenHash) || null) as any);
});
afterEach(() => {
  vi.restoreAllMocks();
  sql.messages = [];
  sql.who = null;
});

describe("MCP: o envelope JSON-RPC", () => {
  it("sem token ou com token errado: 401, como o resto da API v1", async () => {
    expect((await rpc(null, "initialize")).status).toBe(401);
    const bad = await rpc("wt_nao_existe", "initialize");
    expect(bad.status).toBe(401);
    expect(bad.body.error).toBe("ERR_SESSION_EXPIRED");
  });
  it("initialize devolve a versão pedida (ou a atual), as ferramentas e as instruções", async () => {
    const res = await rpc("wt_leitura", "initialize", { protocolVersion: "2025-03-26", capabilities: {}, clientInfo: { name: "teste", version: "1" } }, 1);
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ jsonrpc: "2.0", id: 1, result: { protocolVersion: "2025-03-26", capabilities: { tools: {} }, serverInfo: { name: "ingressa-crm" } } });
    expect(res.body.result.instructions).toMatch(/não matricula, não apaga e não envia mensagem a lead/);
    expect((await rpc("wt_leitura", "initialize", { protocolVersion: "1999-01-01" })).body.result.protocolVersion).toBe("2025-06-18");
  });
  it("notificação: 202 sem corpo; ping: resultado vazio", async () => {
    const n = await request(app).post("/api/v1/mcp").set("Authorization", "Bearer wt_leitura").send({ jsonrpc: "2.0", method: "notifications/initialized" });
    expect(n.status).toBe(202);
    expect(n.text).toBe("");
    expect((await rpc("wt_leitura", "ping")).body.result).toEqual({});
  });
  it("método desconhecido, pedido inválido e lote: erros do JSON-RPC", async () => {
    expect((await rpc("wt_leitura", "resources/list", {}, 5)).body).toEqual({ jsonrpc: "2.0", id: 5, error: { code: -32601, message: "Método não suportado: resources/list" } });
    const invalid = await request(app).post("/api/v1/mcp").set("Authorization", "Bearer wt_leitura").send({ id: 3, method: "ping" });
    expect(invalid.body.error.code).toBe(-32600);
    const batch = await request(app).post("/api/v1/mcp").set("Authorization", "Bearer wt_leitura").send([{ jsonrpc: "2.0", id: 1, method: "ping" }]);
    expect(batch.status).toBe(400);
    expect(batch.body.error.code).toBe(-32600);
    const stream = await request(app).get("/api/v1/mcp").set("Authorization", "Bearer wt_leitura");
    expect(stream.status).toBe(405);
  });
  it("tools/list mostra só as ferramentas dos escopos do token, cada uma com esquema e descrição em português", async () => {
    const all = (await rpc("wt_tudo_polo1", "tools/list")).body.result.tools.map((t: any) => t.name);
    expect(all.sort()).toEqual(["atribuir_responsavel", "buscar_lead", "concluir_tarefa", "criar_tarefa", "ler_conversa", "mover_etapa", "ver_funil", "ver_indicadores", "ver_lead", "ver_metas"]);
    expect((await rpc("wt_leitura", "tools/list")).body.result.tools.map((t: any) => t.name).sort()).toEqual(["buscar_lead", "ver_funil", "ver_lead"]);
    expect((await rpc("wt_conexoes", "tools/list")).body.result.tools).toEqual([]);
    for (const t of MCP_TOOLS) {
      expect(t.inputSchema.type).toBe("object");
      expect(t.inputSchema.additionalProperties).toBe(false);
      expect(t.description.length).toBeGreaterThan(20);
    }
  });
  it("ferramenta desconhecida e argumentos fora do esquema: -32602", async () => {
    expect((await call("wt_tudo_polo1", "matricular", {})).body.error.code).toBe(-32602);
    const bad = await call("wt_tudo_polo1", "mover_etapa", { leadId: "7" });
    expect(bad.body.error).toMatchObject({ code: -32602 });
    expect(bad.body.error.message).toMatch(/leadId precisa ser um número inteiro/);
    expect(checkArgs(MCP_TOOLS[0].inputSchema, { busca: "ab" })).toMatch(/pelo menos 3/);
    expect(checkArgs(MCP_TOOLS[0].inputSchema, { busca: "Maria", extra: 1 })).toMatch(/não existe/);
  });
});

describe("MCP: escopo e polo de cada ferramenta", () => {
  const cases: Array<[string, any]> = [
    ["mover_etapa", { leadId: 7, etapaId: 4 }],
    ["criar_tarefa", { leadId: 7, titulo: "Ligar", prazo: "2026-12-10T14:00:00Z" }],
    ["ver_metas", {}],
    ["ler_conversa", { leadId: 7 }]
  ];
  it.each(cases)("%s sem o escopo: recusa em português e não toca em nada", async (name, args) => {
    const findByPk = vi.spyOn(Lead, "findByPk");
    const res = await call("wt_leitura", name, args);
    expect(res.status).toBe(200);
    expect(res.body.result.isError).toBe(true);
    expect(textOf(res)).toMatch(/não tem permissão.*ERR_API_TOKEN_SCOPE/s);
    expect(findByPk).not.toHaveBeenCalled();
  });
  it("buscar_lead e ver_funil sem escopo de leitura de leads: recusa", async () => {
    for (const [name, args] of [["buscar_lead", { busca: "Maria" }], ["ver_funil", {}]] as const) {
      const res = await call("wt_conexoes", name, args);
      expect(res.body.result.isError).toBe(true);
      expect(textOf(res)).toMatch(/Escopo necessário: leads:read/);
    }
  });
  it.each([
    ["mover_etapa", { leadId: 8, etapaId: 4 }],
    ["criar_tarefa", { leadId: 8, titulo: "Ligar", prazo: "2026-12-10T14:00:00Z" }],
    ["ler_conversa", { leadId: 8 }]
  ] as Array<[string, any]>)("%s em lead de outro polo: 'não encontrado', como se não existisse", async (name, args) => {
    vi.spyOn(Lead, "findByPk").mockResolvedValue(leadRow({ id: 8, poloId: 2 }) as any);
    const create = vi.spyOn(LeadTask, "create");
    const ticket = vi.spyOn(Ticket, "findOne");
    const res = await call("wt_tudo_polo1", name, args);
    expect(res.body.result.isError).toBe(true);
    expect(textOf(res)).toMatch(/Lead não encontrado entre os que você \(ou este token\) pode ver. \(ERR_LEAD_NOT_FOUND\)/);
    expect(create).not.toHaveBeenCalled();
    expect(ticket).not.toHaveBeenCalled();
  });
  it("buscar_lead filtra pelos polos do token e só devolve ids e etapa (sem nome, telefone, e-mail, CPF ou campos livres)", async () => {
    const findAll = vi.spyOn(Lead, "findAll").mockResolvedValue([leadRow()] as any);
    const res = await call("wt_tudo_polo1", "buscar_lead", { busca: "Maria" });
    const where = findAll.mock.calls[0][0]!.where as any;
    expect(where.poloId).toEqual({ [Op.in]: [1] });
    expect(where.isHistorical).toBe(false);
    const out = res.body.result.structuredContent.leads[0];
    expect(out).toMatchObject({ id: 7, etapa: { id: 3, nome: "Proposta", tipo: "open" }, poloId: 1, polo: "Buritis", curso: "Pedagogia", responsavelId: 9, link: "/crm?lead=7" });
    const text = textOf(res);
    for (const leak of ["Maria", "Souza", "99999", "123456", "maria@", "12345678909", "Rua A", "mora com", "customFields", "cpf", "phone", "email"]) expect(text).not.toContain(leak);
    // nem o que o modelo traz fica: a lista de campos é fechada
    expect(Object.keys(leadSummary(leadRow().get())).sort()).toEqual(["atualizadoEm", "criadoEm", "curso", "cursoId", "etapa", "funilId", "id", "link", "matriculado", "polo", "poloId", "responsavelId"]);
  });
  it("buscar_lead por telefone usa os dígitos; texto curto demais não consulta", async () => {
    const findAll = vi.spyOn(Lead, "findAll").mockResolvedValue([] as any);
    await call("wt_leitura", "buscar_lead", { busca: "(69) 9912" });
    const or = (findAll.mock.calls[0][0]!.where as any)[Op.or];
    expect(or).toContainEqual({ phone: { [Op.like]: "%699912%" } });
    // token de todos os polos: sem filtro de polo
    expect((findAll.mock.calls[0][0]!.where as any).poloId).toBeUndefined();
    findAll.mockClear();
    const res = await call("wt_leitura", "buscar_lead", { busca: "12 3" });
    expect(findAll).not.toHaveBeenCalled();
    expect(res.body.result.structuredContent.leads).toEqual([]);
  });
});

describe("MCP: mover_etapa nunca matricula", () => {
  it("recusa a etapa de matrícula (ganho) com mensagem clara, sem mudar a etapa", async () => {
    const { changeStage } = await import("../../src/services/CrmServices/LeadCore");
    vi.spyOn(Lead, "findByPk").mockResolvedValue(leadRow() as any);
    vi.spyOn(LeadStage, "findByPk").mockResolvedValue({ id: 9, type: "won" } as any);
    const res = await call("wt_tudo_polo1", "mover_etapa", { leadId: 7, etapaId: 9 });
    expect(res.body.result.isError).toBe(true);
    expect(textOf(res)).toMatch(/matrícula é confirmada só no sistema.*ERR_API_STAGE_NOT_ALLOWED/s);
    expect(changeStage).not.toHaveBeenCalled();
  });
  it("aluno não volta para etapa aberta; perda pede motivo; etapa aberta move", async () => {
    const { changeStage } = await import("../../src/services/CrmServices/LeadCore");
    const stages: Record<number, any> = { 4: { id: 4, name: "Atendimento", type: "open" }, 5: { id: 5, name: "Perdido", type: "lost" } };
    vi.spyOn(LeadStage, "findByPk").mockImplementation((async (id: any) => stages[Number(id)] || null) as any);
    vi.spyOn(Lead, "findByPk").mockResolvedValue(leadRow({ enrolledAt: new Date() }) as any);
    expect(textOf(await call("wt_tudo_polo1", "mover_etapa", { leadId: 7, etapaId: 4 }))).toMatch(/ERR_API_STAGE_NOT_ALLOWED/);
    vi.spyOn(Lead, "findByPk").mockResolvedValue(leadRow() as any);
    expect(textOf(await call("wt_tudo_polo1", "mover_etapa", { leadId: 7, etapaId: 5 }))).toMatch(/motivoPerda.*ERR_LOST_REASON_REQUIRED/s);
    expect(changeStage).not.toHaveBeenCalled();
    const ok = await call("wt_tudo_polo1", "mover_etapa", { leadId: 7, etapaId: 4 });
    expect(ok.body.result.isError).toBeUndefined();
    expect(changeStage).toHaveBeenCalledWith(7, 4, null, expect.anything());
  });
});

describe("MCP: criar_tarefa, ver_funil e ver_metas", () => {
  it("criar_tarefa cria para o responsável do lead", async () => {
    vi.spyOn(Lead, "findByPk").mockResolvedValue(leadRow() as any);
    const create = vi.spyOn(LeadTask, "create").mockImplementation((async (v: any) => ({ id: 31, ...v })) as any);
    const res = await call("wt_tudo_polo1", "criar_tarefa", { leadId: 7, titulo: "Ligar amanhã", prazo: "2026-12-10T14:00:00Z", tipo: "ligar" });
    expect(create).toHaveBeenCalledWith(expect.objectContaining({ leadId: 7, title: "Ligar amanhã", type: "ligar", userId: 9 }));
    expect(res.body.result.structuredContent.tarefa).toMatchObject({ id: 31, leadId: 7, titulo: "Ligar amanhã", responsavelId: 9 });
    expect(textOf(await call("wt_tudo_polo1", "criar_tarefa", { leadId: 7, titulo: "x", prazo: "amanhã" }))).toMatch(/ERR_INVALID_DATE/);
  });
  it("ver_funil conta por etapa só nos polos do token", async () => {
    vi.spyOn(LeadStage, "findAll").mockResolvedValue([{ id: 3, name: "Proposta", type: "open" }, { id: 9, name: "Matriculado", type: "won" }] as any);
    const count = vi.spyOn(Lead, "count").mockResolvedValue([{ stageId: 3, count: "5" }] as any);
    const res = await call("wt_tudo_polo1", "ver_funil", {});
    expect(JSON.stringify((count.mock.calls[0][0] as any).where[Op.and])).toContain('"poloId"');
    expect(res.body.result.structuredContent).toEqual({ funil: { id: 1, nome: "Graduação" }, total: 5, etapas: [{ etapaId: 3, etapa: "Proposta", tipo: "open", total: 5 }, { etapaId: 9, etapa: "Matriculado", tipo: "won", total: 0 }] });
  });
  it("ver_metas mostra só os polos do token", async () => {
    const res = await call("wt_tudo_polo1", "ver_metas", {});
    expect(res.body.result.structuredContent.polos).toEqual([{ poloId: 1, polo: "Buritis", codigo: "BUR", alvo: 40, feito: 10, falta: 30, percentual: 25, previsao: 38 }]);
  });
});

describe("MCP: ler_conversa sai pseudonimizada como a fila de leituras", () => {
  it("nomes, CPF, telefone, e-mail e números longos viram marcadores", async () => {
    vi.spyOn(Lead, "findByPk").mockResolvedValue(leadRow() as any);
    vi.spyOn(Ticket, "findOne").mockResolvedValue({ id: 500, userId: 9, updatedAt: new Date("2026-12-01") } as any);
    sql.who = { contact: "Cida", consultant: "Joana Lima", lead: "Maria Aparecida Souza" };
    sql.messages = [
      { body: "Oi, aqui é a Maria Aparecida, meu CPF é 123.456.789-09", fromMe: false, mediaType: "chat" },
      { body: "Olá Maria, sou a Joana. Me passa seu e-mail?", fromMe: true, mediaType: "chat" },
      { body: "maria.souza@exemplo.com e o telefone (69) 99912-3456, RGM 7654321", fromMe: false, mediaType: "chat" },
      { body: "Fica R$ 199,90 por mês", fromMe: true, mediaType: "chat" }
    ];
    const res = await call("wt_tudo_polo1", "ler_conversa", { leadId: 7 });
    const out = res.body.result.structuredContent;
    expect(out.mensagens).toBe(4);
    for (const leak of ["Maria", "Aparecida", "Joana", "123.456", "maria.souza", "99912", "7654321"]) expect(out.conversa).not.toContain(leak);
    expect(out.conversa).toContain("[NOME]");
    expect(out.conversa).toContain("R$ 199,90");
    expect(out.conversa).toMatch(/^Interessado: /);
  });
  it("lead sem conversa: aviso claro", async () => {
    vi.spyOn(Lead, "findByPk").mockResolvedValue(leadRow() as any);
    vi.spyOn(Ticket, "findOne").mockResolvedValue(null as any);
    expect(textOf(await call("wt_tudo_polo1", "ler_conversa", { leadId: 7 }))).toMatch(/ainda não tem conversa/);
  });
});
