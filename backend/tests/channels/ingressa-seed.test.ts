import { readFileSync } from "node:fs";
import path from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";

// The seed of the environment Ingressa Vendas (scripts/seed-ingressa-vendas.js), with the database in memory: it runs twice and nothing
// is made twice; the agent is born off, with the B2B persona, the knowledge of the Ingressa and the plans exactly as in docs/PLANOS.md.
const { db, model } = vi.hoisted(() => {
  const db = { pipelines: [] as any[], stages: [] as any[], fields: [] as any[], agents: [] as any[], docs: [] as any[], institution: { id: 3 } as any, next: 10 };
  const rowOf = (list: any[], row: any) => {
    const r: any = { id: (db.next += 1), ...row };
    r.update = async (patch: any) => Object.assign(r, patch);
    list.push(r);
    return r;
  };
  const match = (row: any, where: any) => Object.entries(where || {}).every(([k, v]) => row[k] === v);
  const model = (list: () => any[]) => ({
    findOne: async ({ where }: any = {}) => list().find(r => match(r, where)) || null,
    findAll: async ({ where }: any = {}) => list().filter(r => match(r, where)),
    count: async ({ where }: any = {}) => list().filter(r => match(r, where)).length,
    create: async (row: any) => rowOf(list(), row)
  });
  return { db, model };
});
vi.mock("../../src/database", () => ({ default: { query: vi.fn(async () => []), getDialect: () => "postgres", transaction: async (fn: any) => fn({}) } }));
vi.mock("../../src/models/Pipeline", () => ({ default: model(() => db.pipelines) }));
vi.mock("../../src/models/LeadStage", () => ({ default: model(() => db.stages) }));
vi.mock("../../src/models/LeadFieldDef", () => ({ default: model(() => db.fields) }));
vi.mock("../../src/models/AiAgent", () => ({ default: model(() => db.agents) }));
vi.mock("../../src/models/ChatFlow", () => ({ default: { create: vi.fn() } }));
vi.mock("../../src/models/ChatbotNode", () => ({ default: {} }));
vi.mock("../../src/services/AiServices/Tools", () => ({ slotsOf: () => [] }));
vi.mock("../../src/services/FlowServices/Runner", () => ({ startFlowForTicket: vi.fn() }));
vi.mock("../../src/services/CrmServices/Pipelines", () => ({ forgetPipelines: () => undefined }));
vi.mock("../../src/services/CommercialServices/Pipeline", () => ({ ensurePipeline: vi.fn() }));
vi.mock("../../src/services/AiServices/Kb", () => ({ addDocument: async (d: any) => model(() => db.docs).create(d) }));
vi.mock("../../src/services/AiServices/Keys", () => ({ defaultProvider: async () => ({ provider: "anthropic", model: "claude-haiku-5-5" }) }));
vi.mock("../../src/helpers/Institution", () => ({ defaultInstitution: async () => db.institution, loadInstitution: async () => undefined, institutionName: () => "Ingressa" }));

import { INGRESSA_FIELDS, INGRESSA_META_TEMPLATE, INGRESSA_STAGES, seedIngressaVendas } from "../../src/services/SystemServices/IngressaVendas";

const DOCS = path.resolve(__dirname, "../../../docs");
const EMOJI = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u;

beforeEach(() => {
  db.pipelines.length = 0; db.stages.length = 0; db.fields.length = 0; db.agents.length = 0; db.docs.length = 0;
  db.institution = { id: 3 };
});

describe("seed da Ingressa Vendas", () => {
  it("cria o funil Mantenedores com as etapas na ordem, os campos próprios e o agente desligado", async () => {
    const out = await seedIngressaVendas();
    expect(db.pipelines.map(p => p.name)).toEqual(["Mantenedores"]);
    expect(db.pipelines[0]).toMatchObject({ active: true, isDefault: false });
    const stages = db.stages.filter(s => s.pipelineId === db.pipelines[0].id).sort((a, b) => a.position - b.position);
    expect(stages.map(s => s.name)).toEqual(["Novo", "Contato feito", "Falou com o decisor", "Demonstração marcada", "Proposta", "Fechado", "Perdido"]);
    expect(stages.map(s => s.type)).toEqual(["open", "open", "open", "open", "open", "won", "lost"]);
    expect(INGRESSA_STAGES).toHaveLength(7);
    expect(db.fields.map(f => f.code).sort()).toEqual(["cargo", "cidade", "instituicao", "quantidade_polos"]);
    expect(db.fields.find(f => f.code === "quantidade_polos").type).toBe("number");
    expect(INGRESSA_FIELDS).toHaveLength(4);
    expect(db.agents).toHaveLength(1);
    const agent = db.agents[0];
    expect(agent.active).toBe(false);
    expect(agent.institutionId).toBe(3);
    expect(agent.persona.catalog).toBe(false);
    expect(agent.persona.tools).toMatchObject({ agendar_horario: true, adicionar_nota: true, encerrar_atendimento: true, buscar_curso: false, listar_polos: false, mover_etapa: false });
    expect(agent.slots.map((s: any) => s.key)).toEqual(expect.arrayContaining(["instituicao", "cargo", "quantidade_polos"]));
    expect(out.created.length).toBeGreaterThan(0);
  });

  it("roda duas vezes sem duplicar nada", async () => {
    await seedIngressaVendas();
    const before = { p: db.pipelines.length, s: db.stages.length, f: db.fields.length, a: db.agents.length, d: db.docs.length };
    const again = await seedIngressaVendas();
    expect(again.created).toEqual([]);
    expect({ p: db.pipelines.length, s: db.stages.length, f: db.fields.length, a: db.agents.length, d: db.docs.length }).toEqual(before);
  });

  it("completa só o que falta (uma etapa e um campo apagados voltam; o que a equipe mudou fica)", async () => {
    await seedIngressaVendas();
    db.stages.splice(db.stages.findIndex(s => s.name === "Proposta"), 1);
    db.fields.splice(db.fields.findIndex(f => f.code === "cargo"), 1);
    db.agents[0].active = true;
    const out = await seedIngressaVendas();
    expect(out.created.sort()).toEqual(["campo:cargo", "etapa:Proposta"]);
    expect(db.agents[0].active).toBe(true);
  });

  it("sem instituição cadastrada, para com aviso e não cria o agente", async () => {
    db.institution = null;
    await expect(seedIngressaVendas()).rejects.toThrow(/empresa/i);
    expect(db.agents).toHaveLength(0);
  });

  it("a base de conhecimento traz os planos e valores exatamente como em docs/PLANOS.md, sem emoji e sem marca de terceiros", async () => {
    await seedIngressaVendas();
    const kb = db.docs.map(d => `${d.title}\n${d.content}`).join("\n");
    expect(kb).not.toMatch(EMOJI);
    expect(kb).not.toMatch(/Cruzeiro|SESTED|Unicsul|Braz Cubas/i);
    const plans = readFileSync(path.join(DOCS, "PLANOS.md"), "utf8");
    const table = plans.slice(plans.indexOf("## Planos sugeridos"), plans.indexOf("### Valores do"));
    const rows = table.split("\n").filter(l => /^\| (Captação|Polo|Rede|Gestão Completa) \|/.test(l));
    expect(rows).toHaveLength(4);
    for (const row of rows) {
      const cells = row.split("|").map(c => c.trim()).filter(Boolean);
      for (const cell of cells) expect(kb, `${cells[0]}: ${cell}`).toContain(cell);
    }
    expect(kb).toMatch(/taxa da Meta por conversa/i);
    // the agent knows what it may not answer alone
    expect(db.docs.some(d => d.kind === "faq")).toBe(true);
  });

  it("o texto sugerido do modelo da Meta está registrado em docs/INGRESSA-VENDAS.md", () => {
    const doc = readFileSync(path.join(DOCS, "INGRESSA-VENDAS.md"), "utf8");
    expect(INGRESSA_META_TEMPLATE.category).toBe("MARKETING");
    expect(INGRESSA_META_TEMPLATE.body).toMatch(/\{\{1\}\}/);
    expect(INGRESSA_META_TEMPLATE.body).toMatch(/\{\{2\}\}/);
    expect(INGRESSA_META_TEMPLATE.buttons).toEqual(["Quero conhecer", "Não tenho interesse"]);
    expect(INGRESSA_META_TEMPLATE.body).not.toMatch(EMOJI);
    expect(doc).toContain(INGRESSA_META_TEMPLATE.body);
    expect(doc).toContain(INGRESSA_META_TEMPLATE.name);
    expect(doc).toMatch(/seed-ingressa-vendas\.js/);
  });
});

describe("Prospecção: só na instalação Ingressa Vendas", () => {
  it("INSTALL_KIND=ingressa_vendas liga a área; qualquer outro valor, não", async () => {
    const { isSalesInstall } = await import("../../src/services/ProspectServices/Prospect");
    expect(isSalesInstall({ INSTALL_KIND: "ingressa_vendas" } as any)).toBe(true);
    expect(isSalesInstall({ INSTALL_KIND: " Ingressa_Vendas " } as any)).toBe(true);
    expect(isSalesInstall({} as any)).toBe(false);
    expect(isSalesInstall({ INSTALL_KIND: "operacao" } as any)).toBe(false);
  });
});
