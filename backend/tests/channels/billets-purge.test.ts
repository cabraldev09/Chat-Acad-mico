import { describe, expect, it, vi } from "vitest";
import fs from "node:fs";
import path from "node:path";

// ESP-021 Parte 4, item 4 (G-02): the PDF of a slip is erased N days after its due date
vi.mock("../../src/database", () => ({ default: { query: vi.fn(), getDialect: () => "postgres", transaction: vi.fn() } }));

import { dueOf, purgeDayOf } from "../../src/services/BilletServices/Purge";

const read = (p: string) => fs.readFileSync(path.resolve(__dirname, "../..", p), "utf8");

describe("prazo do PDF do boleto (G-02)", () => {
  it("vence no dia lido do PDF; sem ele, no último dia do mês do ciclo", () => {
    expect(dueOf("2027-01-10", "2027-01")).toBe("2027-01-10");
    expect(dueOf(null, "2027-02")).toBe("2027-02-28");
    expect(dueOf(null, "2028-02")).toBe("2028-02-29");
    expect(dueOf(null, "2027-12")).toBe("2027-12-31");
    expect(dueOf(null, null)).toBe(null);
  });
  it("apaga a partir do dia V + N", () => {
    expect(purgeDayOf("2027-01-10", 7)).toBe("2027-01-17");
    expect(purgeDayOf("2027-01-28", 7)).toBe("2027-02-04");
  });
  it("roda a cada rodada da retenção, grava purgedAt, zera o caminho e só conta a linha que ainda não estava apagada", () => {
    const p = read("src/services/BilletServices/Purge.ts");
    expect(p).toMatch(/Billet\.update\(\{ purgedAt: now, filePath: null \} as any, \{ where: \{ id: b\.id, purgedAt: null \}/);
    expect(p).toMatch(/fs\.rmSync\(full, \{ force: true \}\)/);
    const w = read("src/workers/DataRetention.ts");
    expect(w.indexOf("purgeExpiredBilletPdfs()")).toBeLessThan(w.indexOf("if (hour < 3 || hour > 5"));
  });
  it("as rotas do PDF dão 404 quando o boleto foi apagado", () => {
    expect(read("src/services/BilletServices/Cycle.ts")).toMatch(/export const pdfOf = \(b: Billet\): string \| null => \(b\.purgedAt \? null :/);
    const c = read("src/controllers/BilletController.ts");
    expect(c.match(/const full = (?:b \? )?Cycle\.pdfOf\(b\)(?: : null)?;\n\s+if \(!full \|\| !fs\.existsSync\(full\)\) throw new AppError\("ERR_BILLET_PDF_GONE", 404\)/g)?.length).toBe(2);
  });
});
