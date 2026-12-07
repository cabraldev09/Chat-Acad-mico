import fs from "fs";
import path from "path";
import { describe, expect, it } from "vitest";

import { platformFeeOf } from "../../src/helpers/PlatformFee";
import { planRepasses } from "../../src/helpers/FeeSplit";

// ESP-024 PR 1, guards D.1 and D.2 (criteria 26 and 27): the consultant has no slip of the SIAA, and no fee, split, commission or repasse
// is tied to a slip. Only checks: the behavior of the area does not change (except the two 403 that were missing, see the PR).
const ROOT = path.resolve(__dirname, "../..");
const read = (rel: string) => fs.readFileSync(path.join(ROOT, rel), "utf8");
const walk = (dir: string): string[] => fs.readdirSync(dir, { withFileTypes: true }).flatMap(e => (e.isDirectory() ? walk(path.join(dir, e.name)) : [path.join(dir, e.name)]));

// the routes of the area as written in the router file (the models need a database to load, the check is on the text of the router)
// "billetDesk" (ESP-024 6a): the permission of the secretaria, read from the database on every request
const ROLE_GUARDS = ["billetReader", "billetApprover", "billetTutor", "billetDesk", "isSystemAdmin"];
const routes = () =>
  [...read("src/routes/billetRoutes.ts").matchAll(/^r\.(get|post|put|delete|patch)\(\s*("[^"]+"|`[^`]+`)\s*,([^;]*)\);/gms)].map(m => ({ method: m[1].toUpperCase(), path: m[2].slice(1, -1), chain: m[3].split(",").map(x => x.trim()).filter(Boolean) }));

describe("D.2: o consultor não recebe boleto do SIAA", () => {
  it("toda rota da área exige quem lê, o administrador, o aprovador ou o tutor: nenhuma fica só com o login", () => {
    const list = routes();
    expect(list.length).toBeGreaterThan(30);
    const open = list.filter(r => !r.chain.some(c => ROLE_GUARDS.includes(c))).map(r => `${r.method} ${r.path}`);
    expect(open).toEqual([]);
    // login first, the area switch before any role check (a consultant never gets past a role check)
    for (const r of list) {
      expect(r.chain[0], `${r.method} ${r.path}`).toBe("isAuth");
      const area = r.chain.indexOf("billetsArea");
      if (area >= 0) expect(area).toBeLessThan(r.chain.findIndex(c => ROLE_GUARDS.includes(c)));
    }
  });
  it("o registro de acesso ao PDF (S-3) só tem leitura, só do administrador: nenhuma rota edita ou apaga uma linha", () => {
    const list = routes().filter(r => /access-log/.test(r.path));
    expect(list.map(r => `${r.method} ${r.path}`)).toEqual(["GET /billets/access-log"]);
    expect(list[0].chain).toContain("isSystemAdmin");
    // the two routes that serve a PDF log the opening (and a refusal) before anything else is decided
    expect(routes().find(r => r.path === "/billets/items/:id/pdf" && r.method === "GET")!.chain).toContain('accessLogger("items/pdf")');
    expect(read("src/routes/messageRoutes.ts")).toMatch(/billet-pdf", isAuth, accessLogger\("messages\/billet-pdf"\)/);
    const ctl = read("src/controllers/BilletController.ts");
    expect(ctl).toMatch(/logAccess\(req, b\.id, "items\/pdf", "viewed"\)/);
    expect(ctl).toMatch(/logAccess\(req, b\.id, "messages\/billet-pdf", "viewed"\)/);
    // no other file of the area serves a PDF without the log
    const servers = walk(path.join(ROOT, "src")).filter(f => /createReadStream/.test(fs.readFileSync(f, "utf8")) && /billet/i.test(fs.readFileSync(f, "utf8")));
    expect(servers.map(f => path.relative(ROOT, f)).sort()).toEqual(["src/controllers/BilletController.ts"]);
  });
  it("/billets/mine é do tutor (antes respondia 200, vazio, a qualquer usuário)", () => {
    const mine = routes().find(r => r.path === "/billets/mine")!;
    expect(mine.chain).toContain("billetTutor");
    expect(mine.chain).not.toContain("billetReader");
  });
  it("o PDF pela conversa só abre para o administrador e a coordenação (do polo): consultor, acadêmico, relacionamento e tutor têm 403 antes de procurar a mensagem", () => {
    const body = read("src/controllers/BilletController.ts");
    const fn = body.slice(body.indexOf("export const messagePdf"));
    expect(fn.slice(0, 1200)).toMatch(/!\["admin", "coordenacao"\]\.includes\(roleOf\(req\.user as any\)\)\) throw new AppError\("ERR_NO_PERMISSION", 403\)/);
    expect(fn.indexOf("ERR_NO_PERMISSION")).toBeLessThan(fn.indexOf("Message.findByPk"));
    // the coordination reads only the slips of its polos (B-4)
    expect(fn).toMatch(/roleOf\(req\.user as any\) === "coordenacao"\) await assertPolo\(req, b\.poloId\)/);
  });
  it("a API v1 não tem rota de boleto (só o aviso da coleta, que não lê nem entrega boleto)", () => {
    // the only billet path of API v1 is the event of the collection agent (ESP-024 S-8: token with the "billets:collect" scope and one
    // polo, body only {"event"}); no route of API v1 reads, lists or sends a slip, a PDF or a student
    const ALLOWED = new Set(["post /billets/collect/windows/:id/events"]);
    const routes = walk(path.join(ROOT, "src/routes")).filter(f => /ApiV1|apiV1|api-v1/i.test(f)).flatMap(f =>
      [...read(path.relative(ROOT, f)).matchAll(/\.(get|post|put|patch|delete)\(\s*["'`]([^"'`]+)["'`]/g)].map(m => `${m[1]} ${m[2]}`));
    expect(routes.filter(r => /billet|boleto/i.test(r) && !ALLOWED.has(r))).toEqual([]);
    expect(routes).toContain("post /billets/collect/windows/:id/events");
  });
});

describe("D.1: nenhuma taxa, divisão, repasse ou comissão ligada a boleto", () => {
  const BILLET_FILES = [
    ...walk(path.join(ROOT, "src/services/BilletServices")),
    path.join(ROOT, "src/controllers/BilletController.ts"),
    path.join(ROOT, "src/routes/billetRoutes.ts"),
    ...fs.readdirSync(path.join(ROOT, "src/models")).filter(f => /^Billet/.test(f)).map(f => path.join(ROOT, "src/models", f))
  ];
  it("o código do boleto não importa taxa, divisão, repasse, comissão nem cobrança da Efí", () => {
    const bad = /(PlatformFee|FeeSplit|EnrollmentPayments|EfiBilletClient|ResellerServices|PaymentServices|Commission|comiss)/i;
    const imports = BILLET_FILES.flatMap(f => read(path.relative(ROOT, f)).split("\n").filter(l => /^\s*(import|export .* from)/.test(l) && bad.test(l)).map(l => `${path.basename(f)}: ${l.trim()}`));
    expect(imports).toEqual([]);
  });
  it("nenhum arquivo nem rota de boleto fala de taxa, divisão, repasse ou comissão", () => {
    const words = /(repasse|comiss|platformFee|PLATFORM_FEE|payee|FeeSplit|splitWays|splitPlan|BilletSplit)/i;
    const hits = BILLET_FILES.filter(f => words.test(read(path.relative(ROOT, f)).replace(/\/\/.*$/gm, "")));
    expect(hits.map(f => path.basename(f))).toEqual([]);
  });
  it("as migrações das tabelas Billet* não criam coluna de taxa, divisão, repasse nem comissão; BilletSplits não existe", () => {
    const migrations = walk(path.join(ROOT, "src/database/migrations"));
    expect(migrations.filter(f => /billet.?split/i.test(f))).toEqual([]);
    for (const f of migrations) {
      const text = read(path.relative(ROOT, f));
      expect(/BilletSplits/i.test(text), f).toBe(false);
      if (!/Billet/.test(text)) continue;
      const lines = text.split("\n").filter(l => /^\s*(\w+):\s*\{\s*type:/.test(l) && /(split|repasse|comiss|fee|taxa|payee|wallet|platform)/i.test(l.trim().split(":")[0]));
      expect(lines, f).toEqual([]);
    }
    for (const f of fs.readdirSync(path.join(ROOT, "src/models")).filter(m => /^Billet/.test(m))) expect(/^(BilletSplit|BilletCommission)/.test(f)).toBe(false);
  });
  it("a cobrança de matrícula pela Efí segue com a taxa da plataforma de 7,82% no repasse; o boleto do SIAA não entra nisso", () => {
    const fee = platformFeeOf({ PLATFORM_FEE_PCT: "7,82", PLATFORM_PAYEE_CODE: "DONO123456" } as any);
    expect(fee).toEqual({ pct: 7.82, payeeCode: "DONO123456" });
    const plan = planRepasses({ code: "CONSULTOR1", pct: 30 }, null, { code: fee!.payeeCode, pct: fee!.pct });
    expect(plan.repasses).toContainEqual({ payeeCode: "DONO123456", percentage: 782 });
    // the enrollment charge is the only place that reads the fee
    const users = walk(path.join(ROOT, "src")).filter(f => /PlatformFee|platformFeeOf/.test(fs.readFileSync(f, "utf8"))).map(f => path.relative(ROOT, f));
    expect(users.filter(f => /Billet/i.test(f))).toEqual([]);
    expect(users.some(f => /EnrollmentPayments|PaymentController|FeeSplit|PlatformFee|ResellerServices/.test(f))).toBe(true);
  });
});
