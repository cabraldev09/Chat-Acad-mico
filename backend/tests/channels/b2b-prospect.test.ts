import { describe, expect, it, vi } from "vitest";

// The ready agent of B2B prospecting, the demonstration booking, the opt-out words of a B2B reply and the template variables
// instituicao and cargo: texts and pure functions, with the database in memory.
const db = vi.hoisted(() => ({ lead: null as any, contactFields: [] as any[] }));
vi.mock("../../src/database", () => ({ default: { query: vi.fn(), getDialect: () => "postgres", transaction: vi.fn() } }));
vi.mock("../../src/models/ChatbotNode", () => ({ default: {} }));
vi.mock("../../src/models/AiAgent", () => ({ default: {} }));
vi.mock("../../src/models/LeadStage", () => ({ default: {} }));
vi.mock("../../src/services/AiServices/Tools", () => ({ slotsOf: () => [] }));
vi.mock("../../src/services/FlowServices/Runner", () => ({ startFlowForTicket: vi.fn() }));
vi.mock("../../src/channels/meta", () => ({ GRAPH: "https://graph.test" }));
vi.mock("../../src/channels/types", () => ({ getConfig: (w: any) => w.cfg }));
vi.mock("../../src/helpers/AppSettings", () => ({ getSetting: async (_k: string, d = "") => d, setSetting: async () => undefined }));
vi.mock("../../src/services/CrmServices/TutoriaContact", () => ({ tutoriaNumber: async () => ({ number: "" }), prettyPhone: () => "" }));
vi.mock("../../src/models/Lead", () => ({ default: { findOne: async () => db.lead } }));
vi.mock("../../src/models/Payment", () => ({ default: { findOne: async () => null } }));
vi.mock("../../src/models/Course", () => ({ default: { findByPk: async () => null } }));
vi.mock("../../src/models/Polo", () => ({ default: { findByPk: async () => null } }));
vi.mock("../../src/models/User", () => ({ default: { findByPk: async () => null } }));
vi.mock("../../src/models/ContactCustomField", () => ({ default: { findAll: async () => db.contactFields } }));

import { AGENT_TEMPLATES, templateSummary } from "../../src/services/FlowServices/AgentTemplates";
import { STARTER_AGENTS } from "../../src/services/SystemServices/StarterPack";
import { BOOKING_KINDS } from "../../src/services/AiServices/Booking";
import { TASK_TYPES } from "../../src/helpers/LeadTaskTypes";
import { optKeyword } from "../../src/services/SafetyServices/SendGuard";
import { TEMPLATE_VARIABLES, fillTemplate, templateValues } from "../../src/services/CampaignServices/Templates";

const EMOJI = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u;
const b2b = () => AGENT_TEMPLATES.find(t => t.key === "prospeccao_b2b")!;

describe("modelo de agente Prospecção B2B", () => {
  it("existe no modo simples, genérico, sem roteiro em blocos", () => {
    const t = b2b();
    expect(t).toBeTruthy();
    expect(t.name).toBe("Prospecção B2B");
    expect(t.graph).toBeUndefined();
    expect(t.commercial).toBeFalsy();
    expect(templateSummary(t)).toMatchObject({ simple: true, stages: 0 });
  });

  it("segue as quatro etapas: confirmar o decisor, entender o cenário, apresentar pela base e propor a demonstração", () => {
    const p = b2b().persona;
    const all = `${p.systemPrompt}\n${p.rules}`;
    expect(all).toMatch(/responsável pela decisão/i);
    expect(all).toMatch(/nome e o contato de quem decide/i);
    expect(all).toMatch(/adicionar_nota/);
    expect(all).toMatch(/número errado|não tenho interesse/i);
    expect(all).toMatch(/uma pergunta por vez/i);
    expect(all).toMatch(/base de conhecimento/i);
    expect(all).toMatch(/demonstração/i);
    expect(all).toMatch(/agendar_horario/);
    expect(p.forbidden).toMatch(/preço|valor/i);
    expect(p.forbidden).toMatch(/humano|pessoa/i);
    expect(p.forbidden).toMatch(/emoji/i);
  });

  it("sem gancho de matrícula, curso, bolsa ou polo do catálogo, sem emoji e sem preço", () => {
    const t = b2b();
    const text = JSON.stringify(t);
    expect(text).not.toMatch(EMOJI);
    expect(text).not.toMatch(/matr[íi]cula|bolsa|vestibular|\bcursos?\b/i);
    expect(text).not.toMatch(/R\$\s*\d|\d+%/);
    // no course or polo tool: the course rules and the catalogue stay out of its prompt
    expect(t.tools).toEqual({ agendar_horario: true, adicionar_nota: true, encerrar_atendimento: true });
    expect((t.persona as any).catalog).toBe(false);
  });

  it("descobre os dados do cenário sem campo obrigatório (não passa para a equipe antes da demonstração)", () => {
    const slots = b2b().slots || [];
    expect(slots.map(s => s.key)).toEqual(expect.arrayContaining(["nome", "instituicao", "cargo", "quantidade_polos"]));
    expect(slots.every(s => !s.required)).toBe(true);
  });

  it("não entra no pacote automático de toda instalação", () => {
    expect(STARTER_AGENTS).not.toContain("prospeccao_b2b");
  });
});

describe("agendamento de demonstração", () => {
  it("o tipo demonstracao fica ao lado de ligacao e visita, com uma tarefa de tipo que o CRM conhece", () => {
    expect(Object.keys(BOOKING_KINDS)).toEqual(["ligacao", "visita", "demonstracao"]);
    expect(BOOKING_KINDS.demonstracao.label).toBe("demonstração");
    expect(BOOKING_KINDS.demonstracao.title).toMatch(/^Demonstração marcada pelo agente de IA/);
    expect((TASK_TYPES as readonly string[]).includes(BOOKING_KINDS.demonstracao.type)).toBe(true);
  });
});

describe("recusa na resposta de uma prospecção", () => {
  it("\"Não tenho interesse\" (o botão do modelo) e \"número errado\" contam como pedido para sair", () => {
    expect(optKeyword("Não tenho interesse")).toBe("out");
    expect(optKeyword("não tenho interesse.")).toBe("out");
    expect(optKeyword("Número errado")).toBe("out");
    expect(optKeyword("SAIR")).toBe("out");
    // a sentence with more in it is a conversation, not the keyword
    expect(optKeyword("não tenho interesse agora, mas me chama mês que vem")).toBeNull();
  });
});

describe("variáveis instituicao e cargo da campanha", () => {
  it("existem na lista de variáveis do modelo", () => {
    expect(TEMPLATE_VARIABLES).toEqual(expect.arrayContaining(["instituicao", "cargo"]));
  });

  it("vêm dos campos próprios do lead com esses códigos", async () => {
    db.lead = { id: 1, courseId: null, poloId: null, ownerId: null, customFields: { instituicao: "Rede Saber", cargo: "Diretora" } };
    db.contactFields = [];
    const v = await templateValues(9, "Ana Souza", "5511999990000");
    expect(v.instituicao).toBe("Rede Saber");
    expect(v.cargo).toBe("Diretora");
  });

  it("sem lead, vêm dos campos do contato com o mesmo nome", async () => {
    db.lead = null;
    db.contactFields = [{ name: "Instituicao", value: "Polo Centro" }, { name: "cargo", value: "Mantenedor" }];
    const v = await templateValues(9, "Ana Souza", "5511999990000");
    expect(v.instituicao).toBe("Polo Centro");
    expect(v.cargo).toBe("Mantenedor");
  });

  it("vazio vira texto neutro e o envio não quebra", async () => {
    db.lead = { id: 1, customFields: null };
    db.contactFields = [];
    const v = await templateValues(9, "Ana", "5511999990000");
    expect(v.instituicao).toBe("");
    const r = fillTemplate(["primeiro_nome", "instituicao", "cargo"], v, "Oi {{1}}, falo com quem decide pela {{2}} ({{3}})?");
    expect(r.params).toEqual(["Ana", "sua instituição", "responsável"]);
    expect(r.params.every(p => p.length > 0)).toBe(true);
  });
});
