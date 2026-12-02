import { describe, expect, it } from "vitest";
import { createRequire } from "node:module";
import fs from "node:fs";
import path from "node:path";

const require = createRequire(import.meta.url);
const audit = require("../../scripts/audit-routes.js");
const migrations = require("../../scripts/check-migrations.js");

describe("audit-routes: rota que altera dados só com login", () => {
  const text = `
    r.get("/a", isAuth, A.list);
    r.post("/a", isAuth, A.store);
    r.put("/a/:id", isAuth, canAccessLead, A.update);
    r.delete("/a/:id", isAuth, isManager, A.remove);
    r.post("/b", isAuth, Ctl.onlyStaff, Ctl.store);
    r.post("/c", isAuth, upload.single("file"), C.store);
    r.post("/public", Pub.store);
  `;
  const rows = audit.routesOf(text, "x.ts");

  it("só entra na revisão o que muda dados, pede login e não tem outra checagem antes do controller", () => {
    expect(audit.reviewOf(rows).map(audit.keyOf)).toEqual(["POST /a", "POST /c"]);
  });

  it("um middleware de controller (Ctl.onlyStaff) conta como checagem", () => {
    expect(rows.find((r: any) => r.path === "/b").scoped).toBe("Ctl.onlyStaff");
  });

  it("falha com rota nova fora da lista e com item da lista que não existe mais", () => {
    const review = audit.reviewOf(rows);
    const allow = [{ method: "POST", path: "/a", reason: "ação da própria pessoa" }, { method: "PUT", path: "/sumiu", reason: "x" }];
    const out = audit.checkAllowList(review, allow);
    expect(out.missing.map(audit.keyOf)).toEqual(["POST /c"]);
    expect(out.stale.map(audit.keyOf)).toEqual(["PUT /sumiu"]);
    expect(audit.checkAllowList(review, [...allow.slice(0, 1), { method: "post", path: "/c", reason: "y" }])).toEqual({ missing: [], stale: [] });
  });

  it("a lista aprovada do repositório tem motivo em cada item e bate com as rotas de hoje", () => {
    const allow = audit.readAllowList();
    expect(allow.every((a: any) => String(a.reason).trim().length > 10)).toBe(true);
    const dir = path.join(__dirname, "../../src/routes");
    const all = fs.readdirSync(dir).filter(f => f.endsWith(".ts")).flatMap(f => audit.routesOf(fs.readFileSync(path.join(dir, f), "utf8"), f));
    expect(audit.checkAllowList(audit.reviewOf(all), allow)).toEqual({ missing: [], stale: [] });
  });
});

describe("check-migrations: migração nova não remove nem muda coluna ou tabela", () => {
  const mig = (up: string, down = "await q.removeColumn('T', 'c');") => `module.exports = {\n up: async (q) => {\n ${up}\n },\n down: async (q) => {\n ${down}\n }\n};`;

  it("acrescentar coluna passa; o down pode remover", () => {
    expect(migrations.destructiveCalls(mig("await q.addColumn('T', 'c', {});"))).toEqual([]);
  });

  it("removeColumn, dropTable, renameColumn e changeColumn no up falham", () => {
    expect(migrations.destructiveCalls(mig("await q.removeColumn('T', 'c');"))).toEqual(["removeColumn"]);
    expect(migrations.destructiveCalls(mig("await q.dropTable('T');"))).toEqual(["dropTable"]);
    expect(migrations.destructiveCalls(mig("await q.renameColumn('T', 'a', 'b');"))).toEqual(["renameColumn"]);
    expect(migrations.destructiveCalls(mig("await q.changeColumn('T', 'a', {});"))).toEqual(["changeColumn"]);
  });

  it("o marcador libera e um comentário não conta", () => {
    expect(migrations.destructiveCalls(`${migrations.MARKER}\n${mig("await q.dropTable('T');")}`)).toEqual([]);
    expect(migrations.destructiveCalls(mig("// não usamos removeColumn( aqui\n await q.addColumn('T', 'c', {});"))).toEqual([]);
  });

  it("só confere as migrações depois da linha de base", () => {
    const files = [
      { name: "20270203000001-antiga.ts", text: mig("await q.dropTable('T');") },
      { name: "20270210000002-nova.ts", text: mig("await q.removeColumn('T', 'c');") },
      { name: "20270210000003-boa.ts", text: mig("await q.addColumn('T', 'c', {});") }
    ];
    expect(migrations.checkMigrations(files)).toEqual([{ file: "20270210000002-nova.ts", calls: ["removeColumn"] }]);
  });

  it("as migrações do repositório passam", () => {
    const dir = path.join(__dirname, "../../src/database/migrations");
    const files = fs.readdirSync(dir).map(name => ({ name, text: fs.readFileSync(path.join(dir, name), "utf8") }));
    expect(migrations.checkMigrations(files)).toEqual([]);
  });
});
