import { beforeEach, describe, expect, it, vi } from "vitest";

// "Comece aqui": cada passo fica feito quando os dados existem; só contagens. Dados de exemplo.
const { counts, secrets, company, model } = vi.hoisted(() => {
  const counts: Record<string, number> = {};
  const secrets: Record<string, string> = {};
  const company = { name: "" };
  const model = (name: string) => ({ default: { count: async (opts: any = {}) => counts[`${name}${opts.where ? ` ${JSON.stringify(opts.where)}` : ""}`] ?? 0 } });
  return { counts, secrets, company, model };
});
vi.mock("../../src/models/Polo", () => model("Polo"));
vi.mock("../../src/models/Course", () => model("Course"));
vi.mock("../../src/models/ProposalTemplate", () => model("ProposalTemplate"));
vi.mock("../../src/models/User", () => model("User"));
vi.mock("../../src/models/LeadStage", () => model("LeadStage"));
vi.mock("../../src/models/Whatsapp", () => model("Whatsapp"));
vi.mock("../../src/models/AiAgent", () => model("AiAgent"));
vi.mock("../../src/models/ChatFlow", () => model("ChatFlow"));
vi.mock("../../src/models/Lead", () => model("Lead"));
vi.mock("../../src/models/Campaign", () => model("Campaign"));
vi.mock("../../src/helpers/SecretSettings", () => ({ getSecretSetting: async (k: string) => secrets[k] || "" }));
vi.mock("../../src/helpers/Company", () => ({ companyNow: () => ({ name: company.name }) }));

import { gettingStarted } from "../../src/services/SystemServices/GettingStarted";

const ok = (r: any) => Object.fromEntries(r.steps.map((s: any) => [s.key, s.ok]));
beforeEach(() => {
  Object.keys(counts).forEach(k => delete counts[k]);
  Object.keys(secrets).forEach(k => delete secrets[k]);
  company.name = "";
  delete process.env.ANTHROPIC_API_KEY;
  delete process.env.OPENAI_API_KEY;
});

describe("Comece aqui", () => {
  it("instalação vazia: nenhum passo feito, os 10 obrigatórios faltando, em 4 fases", async () => {
    const r = await gettingStarted();
    expect(r.total).toBe(12);
    expect(r.done).toBe(0);
    expect(r.missing).toBe(10);
    expect(new Set(r.steps.map(s => s.phase))).toEqual(new Set([1, 2, 3, 4]));
    expect(r.steps.filter(s => s.level === "recommended").map(s => s.key)).toEqual(["fluxo", "campanha"]);
  });
  it("cada passo marca sozinho quando os dados existem", async () => {
    company.name = "Polo Exemplo";
    counts['Polo {"active":true}'] = 2;
    counts['Course {"active":true}'] = 30;
    counts['ProposalTemplate {"active":true}'] = 1;
    counts['LeadStage {"type":"won"}'] = 1;
    counts['LeadStage {"type":"lost"}'] = 1;
    counts['Whatsapp {"status":"CONNECTED"}'] = 1;
    counts['ChatFlow {"status":"published"}'] = 1;
    counts.Lead = 5;
    const r = await gettingStarted();
    expect(ok(r)).toMatchObject({ empresa: true, polos: true, cursos: true, propostas: true, funil: true, canal: true, fluxo: true, lead: true });
    expect(ok(r)).toMatchObject({ equipe: false, agente: false, campanha: false, matricula: false });
    expect(r.steps.find(s => s.key === "polos")!.count).toBe(2);
    expect(r.missing).toBe(3);
  });
  it("funil só conta com etapa de ganho e de perda; agente só com a chave da IA salva", async () => {
    counts['LeadStage {"type":"won"}'] = 1;
    counts['AiAgent {"active":true}'] = 1;
    expect(ok(await gettingStarted())).toMatchObject({ funil: false, agente: false });
    secrets.ai_anthropic_key = "chave-de-exemplo";
    expect(ok(await gettingStarted())).toMatchObject({ agente: true });
  });
  it("devolve só contagens: nenhum nome, telefone ou outro dado pessoal", async () => {
    company.name = "Empresa Exemplo";
    counts.Lead = 3;
    const r = await gettingStarted();
    const keys = new Set(r.steps.flatMap(s => Object.keys(s)));
    expect([...keys].sort()).toEqual(["count", "key", "level", "ok", "phase"]);
    expect(JSON.stringify(r)).not.toContain("Empresa Exemplo");
  });
});
