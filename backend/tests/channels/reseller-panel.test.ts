import { afterEach, describe, expect, it, vi } from "vitest";
import { promises as fs } from "fs";
import os from "os";
import path from "path";

vi.mock("../../src/database", () => ({ default: { query: async () => [{ n: 0 }] } }));

import { assertMetricsToken, probe, readEntries, readRequests, validSlug, writeRequest } from "../../src/services/ResellerServices/Panel";

const tmp = async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "painel-"));
  await fs.mkdir(path.join(dir, "clientes"));
  return dir;
};
const entry = (slug: string, extra: any = {}) => ({ slug, dominio: `${slug}.x`, plano: "basico", estado: "ativo", criadoEm: "2026-12-02T00:00:00Z", url: `http://cliente-${slug}-api:8080`, tokenMetricas: "t".repeat(64), ...extra });
afterEach(() => { delete process.env.RESELLER_METRICS_TOKEN; });

describe("painel do revendedor (ESP-017)", () => {
  it("nomes de cliente: os mesmos dos scripts", () => {
    for (const ok of ["escola-norte", "abc", "polo2"]) expect(validSlug(ok)).toBe(true);
    for (const bad of ["ab", "Escola", "1abc", "api", "painel", "escola-", "a_b", "a".repeat(31)]) expect(validSlug(bad)).toBe(false);
  });
  it("as métricas de um ambiente só saem com o token dele; sem token configurado a rota nem existe", () => {
    expect(() => assertMetricsToken("Bearer x")).toThrow("ERR_NOT_FOUND");
    process.env.RESELLER_METRICS_TOKEN = "a".repeat(64);
    expect(() => assertMetricsToken(undefined)).toThrow("ERR_SESSION_EXPIRED");
    expect(() => assertMetricsToken(`Bearer ${"b".repeat(64)}`)).toThrow("ERR_SESSION_EXPIRED");
    expect(() => assertMetricsToken(`Bearer ${"a".repeat(64)}`)).not.toThrow();
  });
  it("lê só as linhas válidas da pasta (uma quebrada ou com nome trocado fica de fora)", async () => {
    const dir = await tmp();
    await fs.writeFile(path.join(dir, "clientes/escola-norte.json"), JSON.stringify(entry("escola-norte")));
    await fs.writeFile(path.join(dir, "clientes/outro.json"), JSON.stringify(entry("escola-sul")));
    await fs.writeFile(path.join(dir, "clientes/quebrado.json"), "{");
    expect((await readEntries(dir)).map(e => e.slug)).toEqual(["escola-norte"]);
    expect(await readEntries(undefined as any)).toEqual([]);
  });
  it("pergunta a saúde e os números só ao endereço interno do cliente, com o token; fora do ar não derruba o painel", async () => {
    const calls: any[] = [];
    const fetcher: any = async (url: string, init: any) => {
      calls.push([url, init.headers.Authorization || null]);
      if (url.endsWith("/health")) return { ok: true };
      return { ok: true, json: async () => ({ polos: 2, usuarios: 5 }) };
    };
    const r = await probe(entry("escola-norte") as any, fetcher);
    expect(r).toEqual({ saude: "ok", metricas: { polos: 2, usuarios: 5 } });
    expect(calls).toEqual([["http://cliente-escola-norte-api:8080/health", null], ["http://cliente-escola-norte-api:8080/revenda/metricas", `Bearer ${"t".repeat(64)}`]]);
    expect(await probe(entry("escola-norte", { url: "http://169.254.169.254" }) as any, fetcher)).toEqual({ saude: "fora", metricas: null });
    expect(await probe(entry("escola-norte", { estado: "suspenso" }) as any, fetcher)).toEqual({ saude: "fora", metricas: null });
    expect(await probe(entry("escola-norte") as any, (async () => { throw new Error("down"); }) as any)).toEqual({ saude: "fora", metricas: null });
  });
  it("os botões viram pedidos conferidos para o servidor, sem caracteres que quebrem o arquivo", async () => {
    const dir = await tmp();
    await fs.writeFile(path.join(dir, "clientes/escola-norte.json"), JSON.stringify(entry("escola-norte")));
    await expect(writeRequest({ acao: "criar", cliente: "escola-norte", email: "a@b.com", plano: "basico", por: "1" }, dir)).rejects.toThrow("ERR_RESELLER_EXISTS");
    await expect(writeRequest({ acao: "criar", cliente: "api", email: "a@b.com", plano: "basico", por: "1" }, dir)).rejects.toThrow("ERR_RESELLER_SLUG");
    await expect(writeRequest({ acao: "criar", cliente: "escola-sul", email: "x", plano: "basico", por: "1" }, dir)).rejects.toThrow("ERR_RESELLER_EMAIL");
    await expect(writeRequest({ acao: "criar", cliente: "escola-sul", email: "a@b.com", plano: "ouro", por: "1" }, dir)).rejects.toThrow("ERR_RESELLER_PLAN");
    await expect(writeRequest({ acao: "suspender", cliente: "escola-sul", por: "1" }, dir)).rejects.toThrow("ERR_RESELLER_NOT_FOUND");
    const id = await writeRequest({ acao: "criar", cliente: "escola-sul", email: "dir@sul.com", nome: 'Nome "com" aspas\nquebra', plano: "completo", por: "1" }, dir);
    const body = JSON.parse(await fs.readFile(path.join(dir, "pedidos", `${id}.json`), "utf8"));
    expect(body).toMatchObject({ acao: "criar", cliente: "escola-sul", email: "dir@sul.com", nome: "Nome com aspasquebra", plano: "completo" });
    expect(((await fs.stat(path.join(dir, "pedidos", `${id}.json`))).mode & 0o777).toString(8)).toBe("600");
    await fs.writeFile(path.join(dir, "pedidos", `${id}.resultado`), JSON.stringify({ ok: true, terminadoEm: "x", mensagem: "pronto" }));
    const list = await readRequests(dir);
    expect(list[0]).toMatchObject({ id, acao: "criar", cliente: "escola-sul", resultado: { ok: true } });
    await expect(writeRequest({ acao: "suspender", cliente: "escola-norte", por: "1" }, undefined as any)).rejects.toThrow("ERR_RESELLER_PANEL_OFF");
  });
  it("o pedido de novo cliente aceita os planos captacao, polo, rede e gestao", async () => {
    const dir = await tmp();
    for (const plano of ["captacao", "polo", "rede", "gestao"]) {
      const id = await writeRequest({ acao: "criar", cliente: `cli-${plano}`, email: "dir@sul.com", plano, por: "1" }, dir);
      expect(JSON.parse(await fs.readFile(path.join(dir, "pedidos", `${id}.json`), "utf8"))).toMatchObject({ plano });
    }
  });
});

describe("where the database of a client lives (painel: banco)", () => {
  it("reads servidor and supabase:<host>, and nothing else (never a user or a password)", async () => {
    const { dbOf } = await import("../../src/services/ResellerServices/Panel");
    expect(dbOf(undefined)).toEqual({ tipo: "servidor", host: null });
    expect(dbOf("servidor")).toEqual({ tipo: "servidor", host: null });
    expect(dbOf("supabase:aws-0-sa-east-1.pooler.supabase.com")).toEqual({ tipo: "supabase", host: "aws-0-sa-east-1.pooler.supabase.com" });
    expect(dbOf("supabase:postgres:senha@host")).toBeNull();
    expect(dbOf("postgresql://u:p@h/db")).toBeNull();
  });
});

describe("trocar o plano de um cliente (pedido 'plano')", () => {
  it("só plano conhecido e cliente que existe; os limites saem só com números inteiros ou null das chaves conhecidas", async () => {
    const { cleanLimits } = await import("../../src/services/ResellerServices/Panel");
    const dir = await tmp();
    await fs.writeFile(path.join(dir, "clientes/escola-norte.json"), JSON.stringify(entry("escola-norte")));
    await expect(writeRequest({ acao: "plano", cliente: "escola-norte", plano: "ouro", por: "1" }, dir)).rejects.toThrow("ERR_RESELLER_PLAN");
    await expect(writeRequest({ acao: "plano", cliente: "escola-sul", plano: "polo", por: "1" }, dir)).rejects.toThrow("ERR_RESELLER_NOT_FOUND");
    const id = await writeRequest({ acao: "plano", cliente: "escola-norte", plano: "polo", limites: { users: 8, qr: null, polos: -1, official: 1.5, senha: 3 } as any, por: "1" }, dir);
    const body = JSON.parse(await fs.readFile(path.join(dir, "pedidos", `${id}.json`), "utf8"));
    expect(body).toMatchObject({ acao: "plano", cliente: "escola-norte", plano: "polo", limites: { users: 8, qr: null } });
    expect(Object.keys(body.limites).sort()).toEqual(["qr", "users"]);
    expect(cleanLimits(null)).toBeNull();
    expect(cleanLimits({ x: 1 })).toBeNull();
    const plain = await writeRequest({ acao: "plano", cliente: "escola-norte", plano: "completo", por: "1" }, dir);
    expect(JSON.parse(await fs.readFile(path.join(dir, "pedidos", `${plain}.json`), "utf8")).limites).toBeUndefined();
  });
});
