import { describe, expect, it } from "vitest";
import axios from "axios";
import { limiter, oneAtATime } from "../../src/helpers/Concurrency";
import { beat, resetBeats, staleWorkers } from "../../src/helpers/WorkerBeat";
import { redactUrl, sqlShape } from "../../src/helpers/Redact";
import { applyHttpDefaults, HTTP_TIMEOUT_MS } from "../../src/config/http";

const { lockingCalls, checkMigrations } = require("../../scripts/check-migrations.js");

const wait = (ms: number) => new Promise(r => setTimeout(r, ms));

describe("limite de tarefas ao mesmo tempo", () => {
  it("nunca passa do limite e roda tudo que entrou", async () => {
    const run = limiter(2);
    let now = 0;
    let peak = 0;
    const done: number[] = [];
    await Promise.all(
      [1, 2, 3, 4, 5].map(n =>
        run(async () => {
          now += 1;
          peak = Math.max(peak, now);
          await wait(5);
          now -= 1;
          done.push(n);
        })
      )
    );
    expect(peak).toBe(2);
    expect(done.sort()).toEqual([1, 2, 3, 4, 5]);
  });

  it("uma tarefa que falha libera a vaga", async () => {
    const run = limiter(1);
    await expect(run(async () => { throw new Error("x"); })).rejects.toThrow("x");
    await expect(run(async () => "ok")).resolves.toBe("ok");
  });

  it("um ciclo ainda rodando não começa outro por cima", async () => {
    let calls = 0;
    const tick = oneAtATime(async () => {
      calls += 1;
      await wait(10);
    });
    await Promise.all([tick(), tick(), tick()]);
    expect(calls).toBe(1);
    await tick();
    expect(calls).toBe(2);
  });
});

describe("sinal de vida das tarefas em segundo plano", () => {
  it("uma tarefa sem sinal por mais de 3 intervalos aparece como parada", () => {
    resetBeats();
    beat("scheduler", 60000, 1000);
    beat("outbound", 5000, 1000);
    expect(staleWorkers(1000 + 3 * 5000 - 1)).toEqual([]);
    expect(staleWorkers(1000 + 3 * 5000 + 1).map(s => s.name)).toEqual(["outbound"]);
    beat("outbound", 5000, 20000);
    expect(staleWorkers(20000)).toEqual([]);
  });
});

describe("logs sem segredo e sem dado pessoal", () => {
  it("esconde o segredo do webhook da Efí", () => {
    expect(redactUrl("/webhooks/efi/abc123/pix")).toBe("/webhooks/efi/***/pix");
    expect(redactUrl("/webhooks/efi/abc123")).toBe("/webhooks/efi/***");
    expect(redactUrl("/tickets/5?x=1")).toBe("/tickets/5?x=1");
  });

  it("a consulta lenta vai para o log sem os valores", () => {
    const sql = `SELECT * FROM "Contacts" WHERE number = '5569999990000' AND name = 'Maria' AND id = 42 AND $1`;
    const shape = sqlShape(sql);
    expect(shape).not.toContain("5569999990000");
    expect(shape).not.toContain("Maria");
    expect(shape).not.toContain("42");
    expect(shape).toContain(`"Contacts"`);
  });
});

describe("tempo-limite padrão das chamadas externas", () => {
  it("uma chamada sem tempo-limite próprio ganha o padrão; a que tem, mantém", () => {
    const client = axios.create();
    applyHttpDefaults(client);
    expect(client.defaults.timeout).toBe(HTTP_TIMEOUT_MS);
    const other = axios.create({ timeout: 5000 });
    applyHttpDefaults(other);
    expect(other.defaults.timeout).toBe(5000);
  });

  it("um servidor que nunca responde faz a chamada falhar em vez de travar", async () => {
    const http = await import("http");
    const server = http.createServer(() => undefined);
    await new Promise<void>(r => server.listen(0, r));
    const { port } = server.address() as any;
    const client = axios.create({ timeout: 200 });
    await expect(client.get(`http://127.0.0.1:${port}/`)).rejects.toThrow(/timeout/i);
    server.close();
  });
});

describe("check-migrations: migração que trava tabela grande", () => {
  const up = (body: string) => `module.exports = { up: async (q) => { ${body} }, down: async () => {} };`;
  it("índice sem CONCURRENTLY em tabela movimentada falha; com CONCURRENTLY passa", () => {
    expect(lockingCalls(up(`await q.addIndex("Messages", ["ticketId"]);`))).toEqual(["índice sem CONCURRENTLY em Messages"]);
    expect(lockingCalls(up(`await q.sequelize.query('CREATE INDEX "x" ON "Tickets" ("a")');`))).toEqual(["índice sem CONCURRENTLY em Tickets"]);
    expect(lockingCalls(up(`await q.addIndex("Messages", ["ticketId"], { concurrently: true });`))).toEqual([]);
    expect(lockingCalls(up(`await q.sequelize.query('CREATE INDEX CONCURRENTLY IF NOT EXISTS "x" ON "Leads" ("a")');`))).toEqual([]);
    expect(lockingCalls(up(`await q.addIndex("AiLearnings", ["agentId"]);`))).toEqual([]);
  });

  it("UPDATE sem WHERE em tabela movimentada falha", () => {
    expect(lockingCalls(up(`await q.sequelize.query('UPDATE "Leads" SET "x" = 1');`))).toEqual(["UPDATE sem WHERE em Leads"]);
    expect(lockingCalls(up(`await q.sequelize.query('UPDATE "Leads" SET "x" = 1 WHERE "x" IS NULL');`))).toEqual([]);
  });

  it("o marcador libera e a checagem entra no resultado geral", () => {
    const text = up(`await q.addIndex("Messages", ["ticketId"]);`);
    expect(lockingCalls(`// migracao-trava-aprovada\n${text}`)).toEqual([]);
    const problems = checkMigrations([{ name: "20991231000001-x.ts", text }]);
    expect(problems).toEqual([{ file: "20991231000001-x.ts", calls: ["índice sem CONCURRENTLY em Messages"] }]);
  });
});
