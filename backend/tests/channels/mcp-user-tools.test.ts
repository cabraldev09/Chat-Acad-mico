import "express-async-errors";
import express from "express";
import request from "supertest";
import { Op } from "sequelize";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// As ferramentas do MCP com a conta da pessoa (OAuth): o perfil decide quais existem; a ação passa pela MESMA guarda e pelo MESMO controller
// da rota da tela (aqui simulados, para ver o que receberam); o que sai nunca traz nome, telefone, e-mail ou CPF do lead.
const calls = vi.hoisted(() => ({ list: [] as Array<{ name: string; body: any; params: any; user: any }> }));
const ctl = (name: string, answer: (req: any) => any = () => ({ ok: true }), status = 200) =>
  vi.fn(async (req: any, res: any) => {
    calls.list.push({ name, body: req.body, params: req.params, user: req.user });
    return res.status(status).json(answer(req));
  });

vi.mock("../../src/database", () => ({ default: { getDialect: () => "postgres", query: vi.fn(async () => []) } }));
vi.mock("../../src/helpers/AppSettings", async orig => ({ ...(await orig<any>()), getSetting: vi.fn(async (_k: string, d: string) => d) }));
vi.mock("../../src/services/ChannelServices/SendToContact", () => ({ default: vi.fn() }));
vi.mock("../../src/services/ChannelServices/ResolveOutboundContact", () => ({ resolveOutboundContact: vi.fn() }));
vi.mock("../../src/services/WhatsappService/ListWhatsAppsService", () => ({ default: vi.fn() }));
vi.mock("../../src/helpers/GetDefaultWhatsApp", () => ({ default: vi.fn() }));
vi.mock("../../src/services/CrmServices/LeadCore", () => ({ addActivity: vi.fn(async () => ({ id: 1 })), changeStage: vi.fn(async () => undefined) }));
vi.mock("../../src/services/CrmServices/TaskNotify", () => ({ notifyTaskAssigned: vi.fn(async () => undefined) }));
vi.mock("../../src/services/CrmServices/CustomFields", () => ({ activeDefs: vi.fn(async () => []), missingForStage: vi.fn(() => []) }));
// the scope of the app, simplified: the administration everything; the coordination polo 1; the consultant reads polo 1 and acts on their own
vi.mock("../../src/middleware/scope", () => {
  const role = (req: any) => req.user.role;
  return {
    leadReadScopeWhere: async (req: any) => (role(req) === "admin" ? null : { poloId: { [Op.in]: [1] } }),
    leadScopeWhere: async (req: any) => (role(req) === "admin" ? null : role(req) === "consultor" ? { ownerId: Number(req.user.id) } : { poloId: { [Op.in]: [1] } }),
    crmPolosOf: async (req: any) => (role(req) === "coordenacao" ? [1] : null),
    canAccessLead: vi.fn(async (_req: any, _res: any, next: any) => next())
  };
});
vi.mock("../../src/middleware/canAccessTicket", () => ({
  assertTicketAccess: vi.fn(async () => undefined),
  canWriteTicket: vi.fn(async (req: any, _res: any, next: any) => {
    if (req.user.role === "tutor") {
      const err: any = new Error("ERR_FORBIDDEN");
      err.statusCode = 403;
      throw err;
    }
    next();
  })
}));
vi.mock("../../src/controllers/LeadController", () => ({
  setStage: ctl("setStage"),
  update: ctl("update"),
  addNote: ctl("addNote", () => ({ id: 31 })),
  addTask: ctl("addTask", req => ({ id: 41, leadId: Number(req.params.id), title: req.body.title, type: req.body.type, dueAt: req.body.dueAt, userId: 5 })),
  setTaskDone: ctl("setTaskDone")
}));
vi.mock("../../src/controllers/TicketController", () => ({ update: ctl("ticketUpdate") }));
vi.mock("../../src/controllers/StageAutomationController", () => ({
  index: ctl("automations", () => ({ stages: [{ id: 3, name: "Proposta" }], automations: [{ id: 2, stageId: 3, when: "enter", delayMinutes: 60, action: "send_template", active: true, params: { text: "Olá Maria" } }] })),
  update: ctl("automationUpdate", req => ({ id: 2, active: req.body.active }))
}));
vi.mock("../../src/controllers/CampaignController", () => ({ store: ctl("campaignStore", req => ({ id: 51, status: req.body.status || "draft" })) }));
vi.mock("../../src/controllers/PostController", () => ({ store: ctl("postStore", req => ({ id: 61, status: req.body.status })) }));
vi.mock("../../src/controllers/GoalController", () => ({ buildPoloBoard: vi.fn(async () => ({ goal: null, rows: [] })) }));

import Lead from "../../src/models/Lead";
import LeadActivity from "../../src/models/LeadActivity";
import LeadStage from "../../src/models/LeadStage";
import LeadTask from "../../src/models/LeadTask";
import Queue from "../../src/models/Queue";
import Tag from "../../src/models/Tag";
import Ticket from "../../src/models/Ticket";
import User from "../../src/models/User";
import { handle } from "../../src/controllers/ApiV1McpController";
import { matches } from "./helpers/memoryModel";
import { roleOf } from "../../src/helpers/Roles";

// "Bearer <perfil>:<id>[:somente-leitura]": who the access token of OAuth would be (isAuthMcp is in mcp-oauth.test.ts)
const app = express();
app.use(express.json());
app.post("/mcp", (req: any, _res, next) => {
  const [role, id, ro] = String(req.headers.authorization || "").replace(/^Bearer /, "").split(":");
  req.user = { id: String(id), profile: role === "admin" ? "admin" : "user", role, coordArea: null };
  req.mcpCaller = { kind: "user", userId: Number(id), role: roleOf(req.user), scopes: ro ? ["mcp:read"] : ["mcp:read", "mcp:write"], grantId: 1 };
  next();
}, handle);
app.use((err: any, _req: any, res: any, _next: any) => res.status(err.statusCode || 500).json({ error: err.message }));

const AS = { admin: "admin:1", coord: "coordenacao:6", consultor: "consultor:5", tutor: "tutor:7", rel: "relacionamento:8", academico: "academico:9" };
const rpc = (who: string, method: string, params: any = {}) => request(app).post("/mcp").set("Authorization", `Bearer ${who}`).send({ jsonrpc: "2.0", id: 1, method, params });
const call = (who: string, name: string, args: any) => rpc(who, "tools/call", { name, arguments: args });
const toolsOf = async (who: string) => (await rpc(who, "tools/list")).body.result.tools.map((t: any) => t.name);
const out = (res: any) => {
  expect(res.body.result.isError).toBeFalsy();
  return res.body.result.structuredContent ?? JSON.parse(res.body.result.content[0].text);
};
const errorOf = (res: any) => {
  expect(res.body.result.isError).toBe(true);
  return res.body.result.content[0].text as string;
};

const PERSONAL = ["Maria", "Aparecida", "5569999123456", "69999123456", "maria@exemplo.com", "12345678909", "123.456.789-09", "Joana Prado"];
const noPersonal = (value: any) => {
  const s = JSON.stringify(value);
  PERSONAL.forEach(p => expect(s).not.toContain(p));
};

const leadRow = (over: any = {}) => {
  const plain: any = {
    id: 7, name: "Maria Aparecida Souza", phone: "5569999123456", email: "maria@exemplo.com", cpf: "12345678909", stageId: 3, pipelineId: 1,
    poloId: 1, courseId: 4, ownerId: 5, enrolledAt: null, isHistorical: false, contactId: 70, customFields: {}, createdAt: new Date("2026-11-01"),
    updatedAt: new Date("2026-12-01"), stage: { id: 3, name: "Proposta", type: "open" }, polo: { id: 1, name: "Buritis" }, course: { id: 4, name: "Pedagogia" },
    tags: [{ id: 2, name: "Quente" }], owner: { id: 5, name: "Consultora Ana" }, ...over
  };
  return { ...plain, get: () => plain, $get: async () => plain.tags };
};
const LEADS = [leadRow(), leadRow({ id: 8, poloId: 2, ownerId: 9, contactId: 80 }), leadRow({ id: 9, ownerId: 99 })];
const evalWhere = (row: any, where: any): boolean => {
  if (!where) return true;
  const and = where[Op.and] as any[] | undefined;
  const or = where[Op.or] as any[] | undefined;
  return matches(row, where) && (!and || and.every(w => evalWhere(row, w))) && (!or || or.some(w => evalWhere(row, w)));
};

beforeEach(() => {
  calls.list = [];
  vi.spyOn(Lead, "findOne").mockImplementation((async (opts: any) => LEADS.find(l => evalWhere(l, opts.where)) || null) as any);
  vi.spyOn(Lead, "findByPk").mockImplementation((async (id: any) => LEADS.find(l => l.id === Number(id)) || null) as any);
  vi.spyOn(LeadActivity, "findOne").mockResolvedValue({ id: 1, type: "note", createdAt: new Date("2026-12-01") } as any);
  vi.spyOn(LeadTask, "findOne").mockResolvedValue({ id: 41, title: "Ligar para Maria Aparecida no 69999123456 com a Joana Prado", type: "ligacao", dueAt: new Date("2026-12-01"), userId: 5 } as any);
  vi.spyOn(LeadStage, "findByPk").mockImplementation((async (id: any) => ({ 3: { id: 3, type: "open" }, 4: { id: 4, type: "open", name: "Visita" }, 5: { id: 5, type: "won" }, 6: { id: 6, type: "lost" } } as any)[Number(id)] || null) as any);
  vi.spyOn(User, "findByPk").mockResolvedValue({ id: 5 } as any);
});
afterEach(() => vi.restoreAllMocks());

describe("MCP com a conta: as ferramentas de cada perfil", () => {
  it("consultor: leads, tarefas, conversas e campanha; sem automações, publicações nem agentes", async () => {
    const t = await toolsOf(AS.consultor);
    ["buscar_lead", "mover_etapa", "atribuir_responsavel", "adicionar_etiqueta", "criar_tarefa", "listar_conversas", "transferir_conversa", "ver_desempenho", "criar_campanha_rascunho"].forEach(n => expect(t).toContain(n));
    ["listar_automacoes", "ligar_desligar_automacao", "agendar_post_rascunho", "ver_indicadores", "criar_agente", "listar_agentes"].forEach(n => expect(t).not.toContain(n));
  });
  it("gestão (admin e coordenação): tudo, inclusive automações, publicações e agentes", async () => {
    for (const who of [AS.admin, AS.coord]) {
      const t = await toolsOf(who);
      ["ligar_desligar_automacao", "agendar_post_rascunho", "ver_indicadores", "criar_agente", "desligar_agente", "ver_analises_agente"].forEach(n => expect(t).toContain(n));
      expect(t).not.toContain("publicar_e_ativar_agente");
    }
  });
  it("relacionamento: consulta, nota e tarefa; nada de mover etapa, transferir, campanha ou agente", async () => {
    for (const who of [AS.rel]) {
      const t = await toolsOf(who);
      ["buscar_lead", "ver_lead", "adicionar_nota", "criar_tarefa"].forEach(n => expect(t).toContain(n));
      ["transferir_conversa", "criar_campanha_rascunho", "criar_agente", "ligar_desligar_automacao", "ver_desempenho"].forEach(n => expect(t).not.toContain(n));
    }
    expect(errorOf(await call(AS.rel, "transferir_conversa", { conversaId: 1, filaId: 2 }))).toMatch(/ERR_MCP_ROLE/);
  });
  it("acadêmico vale como tutor (como no sistema): sem gestão nem agentes", async () => {
    const t = await toolsOf(AS.academico);
    expect(t).toEqual(await toolsOf(AS.tutor));
    ["criar_agente", "ligar_desligar_automacao", "ver_indicadores", "atribuir_responsavel"].forEach(n => expect(t).not.toContain(n));
  });
  it("as instruções dizem o exato: o assistente não envia mensagem a lead; mover etapa pode disparar automações da equipe", async () => {
    const text = (await rpc(AS.consultor, "initialize", { protocolVersion: "2025-06-18" })).body.result.instructions as string;
    expect(text).toMatch(/não envia mensagem a lead/);
    expect(text).toMatch(/mover etapa .*pode disparar automações já configuradas pela equipe/i);
    expect(text).not.toMatch(/Nenhuma ferramenta matricula, apaga ou envia mensagem a lead/);
  });
  it("conexão só de leitura: ferramenta que altera é recusada", async () => {
    expect(errorOf(await call(`${AS.coord}:ro`, "adicionar_nota", { leadId: 7, texto: "x" }))).toMatch(/ERR_MCP_READ_ONLY/);
    expect(calls.list).toHaveLength(0);
  });
});

describe("MCP com a conta: leads", () => {
  it("ver_lead: o resumo, a etiqueta, o responsável e a próxima tarefa com os dados pessoais escondidos", async () => {
    const o = out(await call(AS.coord, "ver_lead", { leadId: 7 }));
    expect(o.lead).toMatchObject({ id: 7, etiquetas: [{ id: 2, nome: "Quente" }], responsavel: "Consultora Ana", ultimaAtividade: { tipo: "note" } });
    // the title is free text (it may carry the name of anybody): only the type and the deadline leave
    expect(o.lead.proximaTarefa).toMatchObject({ id: 41, tipo: "ligacao", responsavelId: 5 });
    expect(o.lead.proximaTarefa.titulo).toBeUndefined();
    noPersonal(o);
  });
  it("lead de outro polo: responde como se não existisse", async () => {
    expect(errorOf(await call(AS.coord, "ver_lead", { leadId: 8 }))).toMatch(/ERR_LEAD_NOT_FOUND/);
    expect(errorOf(await call(AS.coord, "mover_etapa", { leadId: 8, etapaId: 4 }))).toMatch(/ERR_LEAD_NOT_FOUND/);
    expect(out(await call(AS.admin, "ver_lead", { leadId: 8 })).lead.id).toBe(8);
  });
  it("consultor: lê o lead do polo, mas só age no próprio (assuma antes)", async () => {
    expect(out(await call(AS.consultor, "ver_lead", { leadId: 9 })).lead.id).toBe(9);
    expect(errorOf(await call(AS.consultor, "adicionar_nota", { leadId: 9, texto: "Ligou" }))).toMatch(/ERR_LEAD_CLAIM_FIRST/);
    expect(calls.list).toHaveLength(0);
  });
  it("mover_etapa: passa pela rota da tela; nunca para Matriculado; perda pede motivo", async () => {
    out(await call(AS.consultor, "mover_etapa", { leadId: 7, etapaId: 4 }));
    expect(calls.list[0]).toMatchObject({ name: "setStage", params: { id: "7" }, body: { stageId: 4 } });
    expect(errorOf(await call(AS.coord, "mover_etapa", { leadId: 7, etapaId: 5 }))).toMatch(/ERR_API_STAGE_NOT_ALLOWED/);
    expect(errorOf(await call(AS.coord, "mover_etapa", { leadId: 7, etapaId: 6 }))).toMatch(/ERR_LOST_REASON_REQUIRED/);
    expect(calls.list).toHaveLength(1);
  });
  it("adicionar_nota e criar_tarefa: a rota da tela, como a pessoa", async () => {
    expect(out(await call(AS.consultor, "adicionar_nota", { leadId: 7, texto: "Pediu retorno" }))).toEqual({ leadId: 7, notaId: 31 });
    expect(calls.list[0]).toMatchObject({ name: "addNote", body: { type: "note", body: "Pediu retorno" }, user: { id: "5", role: "consultor" } });
    const t = out(await call(AS.consultor, "criar_tarefa", { leadId: 7, titulo: "Ligar", prazo: "2027-01-10T09:00:00-04:00" }));
    expect(t.tarefa).toMatchObject({ id: 41, leadId: 7, titulo: "Ligar", tipo: "outro" });
  });
  it("adicionar_etiqueta: pela etiqueta existente, nunca cria uma", async () => {
    vi.spyOn(Tag, "findOne").mockResolvedValue(null as any);
    expect(errorOf(await call(AS.consultor, "adicionar_etiqueta", { leadId: 7, etiqueta: "Nova" }))).toMatch(/ERR_MCP_TAG_NOT_FOUND/);
    vi.spyOn(Tag, "findOne").mockResolvedValue({ id: 3, name: "Bolsa" } as any);
    vi.spyOn(Tag, "findAll").mockResolvedValue([{ id: 2, name: "Quente" }, { id: 3, name: "Bolsa" }] as any);
    const o = out(await call(AS.consultor, "adicionar_etiqueta", { leadId: 7, etiqueta: "bolsa" }));
    expect(calls.list[0]).toMatchObject({ name: "update", body: { tagIds: [2, 3] } });
    expect(o.etiquetas).toHaveLength(2);
  });
});

describe("MCP com a conta: tarefas", () => {
  it("listar_tarefas: só leads ao alcance, títulos sem dados pessoais", async () => {
    const spy = vi.spyOn(LeadTask, "findAll").mockResolvedValue([
      { id: 41, leadId: 7, title: "Mandar proposta para Maria Aparecida (maria@exemplo.com, CPF 123.456.789-09) e avisar a Joana Prado", type: "outro", dueAt: new Date("2026-12-01"), userId: 6, lead: { name: "Maria Aparecida Souza" } }
    ] as any);
    const o = out(await call(AS.coord, "listar_tarefas", {}));
    expect(o.filtro).toBe("minhas");
    expect(spy.mock.calls[0][0]).toMatchObject({ where: { userId: 6, doneAt: null } });
    const include = (spy.mock.calls[0][0] as any).include[0];
    expect(include.required).toBe(true);
    expect(include.where[Op.and]).toContainEqual({ poloId: { [Op.in]: [1] } });
    expect(o.tarefas[0]).toMatchObject({ id: 41, leadId: 7, tipo: "outro", atrasada: true });
    expect(o.tarefas[0].titulo).toBeUndefined();
    noPersonal(o);
  });
  it("concluir_tarefa de lead fora do alcance: tarefa não encontrada", async () => {
    vi.spyOn(LeadTask, "findByPk").mockResolvedValue({ id: 42, leadId: 8, doneAt: null } as any);
    expect(errorOf(await call(AS.coord, "concluir_tarefa", { tarefaId: 42 }))).toMatch(/ERR_MCP_TASK_NOT_FOUND/);
    expect(calls.list).toHaveLength(0);
  });
});

describe("MCP com a conta: conversas", () => {
  it("listar_conversas: contagens e ids, sem nomes nem telefones; o consultor só as suas", async () => {
    const count = vi.spyOn(Ticket, "count").mockResolvedValueOnce([{ status: "open", count: "2" }] as any).mockResolvedValueOnce([{ queueId: 3, count: "2" }] as any);
    vi.spyOn(Queue, "findAll").mockResolvedValue([{ id: 3, name: "Vendas" }] as any);
    vi.spyOn(Ticket, "findAll").mockResolvedValue([{ id: 100, status: "open", queueId: 3, userId: 5, segment: "sales", contactId: 70, updatedAt: new Date() }] as any);
    vi.spyOn(Lead, "findAll").mockResolvedValue([{ id: 7, contactId: 70 }] as any);
    const o = out(await call(AS.consultor, "listar_conversas", {}));
    expect(o).toMatchObject({ porSituacao: { open: 2 }, porFila: [{ filaId: 3, fila: "Vendas", total: 2 }], conversas: [{ id: 100, leadId: 7 }] });
    expect((count.mock.calls[0][0] as any).where[Op.and]).toContainEqual({ userId: 5 });
    noPersonal(o);
  });
  it("transferir_conversa: nunca para a tutoria, nunca encerrada, nunca avisa o cliente", async () => {
    vi.spyOn(Ticket, "findByPk").mockResolvedValue({ id: 100, status: "open", queueId: 3, userId: 5 } as any);
    vi.spyOn(Queue, "findByPk").mockResolvedValueOnce({ id: 9, role: "tutoria" } as any).mockResolvedValueOnce({ id: 4, role: "vendas" } as any);
    expect(errorOf(await call(AS.consultor, "transferir_conversa", { conversaId: 100, filaId: 9 }))).toMatch(/ERR_MCP_TRANSFER_TUTORING/);
    expect(errorOf(await call(AS.consultor, "transferir_conversa", { conversaId: 100 }))).toMatch(/ERR_MCP_TARGET_REQUIRED/);
    out(await call(AS.consultor, "transferir_conversa", { conversaId: 100, filaId: 4 }));
    expect(calls.list[0]).toMatchObject({ name: "ticketUpdate", params: { ticketId: "100" }, body: { queueId: 4, notifyClient: false } });
    // the guard of the screen refuses (here the tutor): the error of the app goes back
    vi.spyOn(Queue, "findByPk").mockResolvedValue({ id: 4, role: "vendas" } as any);
    expect(errorOf(await call(AS.tutor, "transferir_conversa", { conversaId: 100, filaId: 4 }))).toMatch(/ERR_FORBIDDEN/);
    vi.spyOn(Ticket, "findByPk").mockResolvedValue({ id: 101, status: "closed" } as any);
    expect(errorOf(await call(AS.consultor, "transferir_conversa", { conversaId: 101, filaId: 4 }))).toMatch(/ERR_MCP_TICKET_CLOSED/);
  });
});

describe("MCP com a conta: automações, campanhas e publicações", () => {
  it("listar_automacoes: só códigos, nunca o texto da mensagem", async () => {
    const o = out(await call(AS.coord, "listar_automacoes", {}));
    expect(o.automacoes[0]).toEqual({ id: 2, etapaId: 3, etapa: "Proposta", quando: "enter", esperaMinutos: 60, acao: "send_template", ativa: true, esperando: 0 });
    noPersonal(o);
  });
  it("ligar_desligar_automacao: ligar é recusado (só pela tela); nada chega à rota", async () => {
    const text = errorOf(await call(AS.admin, "ligar_desligar_automacao", { automacaoId: 2, ligar: true, confirmar: true }));
    expect(text).toMatch(/ERR_MCP_TURN_ON_ON_SCREEN/);
    expect(text).toMatch(/pela tela/);
    expect(calls.list).toHaveLength(0);
  });
  it("ligar_desligar_automacao: desligar só com confirmar true", async () => {
    expect(errorOf(await call(AS.coord, "ligar_desligar_automacao", { automacaoId: 2, ligar: false, confirmar: false }))).toMatch(/ERR_MCP_CONFIRM_REQUIRED/);
    expect(calls.list).toHaveLength(0);
    expect(out(await call(AS.coord, "ligar_desligar_automacao", { automacaoId: 2, ligar: false, confirmar: true }))).toEqual({ automacaoId: 2, ativa: false });
    expect(calls.list[0]).toMatchObject({ name: "automationUpdate", params: { id: "2" }, body: { active: false } });
  });
  it("criar_campanha_rascunho: sem data e sem situação (fica rascunho)", async () => {
    const o = out(await call(AS.consultor, "criar_campanha_rascunho", { nome: "Volta às aulas", objetivo: "Avisar sobre o vestibular", mensagem: "Oi" }));
    expect(o).toMatchObject({ campanhaId: 51, situacao: "draft" });
    expect(calls.list[0].body.scheduledAt).toBeUndefined();
    expect(calls.list[0].body.status).toBeUndefined();
  });
  it("agendar_post_rascunho: sempre draft", async () => {
    const o = out(await call(AS.coord, "agendar_post_rascunho", { rede: "instagram", legenda: "Inscrições abertas", data: "2027-01-10T09:00:00-04:00" }));
    expect(o).toEqual({ publicacaoId: 61, situacao: "draft" });
    expect(calls.list[0].body).toMatchObject({ network: "instagram", kind: "image", status: "draft" });
  });
});
