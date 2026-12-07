import { describe, expect, it, vi } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

// ESP-021 Parte 4, item 4 (G-02): the PDF of a slip is erased N days after max(due date, last send, last file saved), never while it waits
// to be sent, never later than its creation + 60 + N; the files of the folder without a slip go too
const dir = vi.hoisted(() => {
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const d = require("node:fs").mkdtempSync(require("node:path").join(require("node:os").tmpdir(), "billets-purge-"));
  process.env.BILLETS_DIR = d;
  return d as string;
});
vi.mock("../../src/database", () => ({ default: { query: vi.fn(), getDialect: () => "postgres", transaction: vi.fn() } }));
vi.mock("../../src/models/Billet", () => ({ default: { findAll: vi.fn(async () => [{ filePath: "1/2027-01/5.pdf" }]), update: vi.fn() } }));

import { CAP_DAYS, DUE_SQL, ORPHAN_MIN_AGE_MS, QR_COPY_MIN_AGE_MS, eraseOrphans, eraseStaleQrCopies } from "../../src/services/BilletServices/Purge";
import { SETTLE_TUTOR_COPY_SQL } from "../../src/services/BilletServices/TutorCopySql";

const read = (p: string) => fs.readFileSync(path.resolve(__dirname, "../..", p), "utf8");
const flat = DUE_SQL.replace(/\s+/g, " ");

describe("prazo do PDF do boleto (G-02)", () => {
  it("o dia é max(vencimento, último envio, último anexo) + N, filtrado no banco (não os primeiros por id)", () => {
    expect(flat).toMatch(/GREATEST\( COALESCE\(b\."pdfDueDate", \(to_date\(c\.month, 'YYYY-MM'\) \+ interval '1 month - 1 day'\)::date\), \(b\."pdfSavedAt" AT TIME ZONE :tz\)::date, \(SELECT MAX\(s\."sentAt" AT TIME ZONE :tz\)::date FROM "BilletSends" s WHERE s\."billetId" = b\.id\) \) \+ :days <= CAST\(:today AS date\)/);
    expect(flat).toMatch(/ORDER BY b\.id LIMIT 500$/);
    expect(flat).not.toMatch(/LIMIT 5000/);
  });
  it("nunca apaga o que espera envio: envio na fila ou enviando, lote aguardando, aprovado, enviando ou pausado", () => {
    expect(flat).toMatch(/NOT EXISTS \(SELECT 1 FROM "BilletSends" s WHERE s\."billetId" = b\.id AND s\.status IN \('na_fila', 'enviando'\)\)/);
    expect(flat).toMatch(/NOT EXISTS \( SELECT 1 FROM "BilletBatchItems" i JOIN "BilletBatches" t ON t\.id = i\."batchId" WHERE i\."billetId" = b\.id AND t\.status IN \('aguardando', 'aprovado', 'enviando', 'pausado'\) \)/);
  });
  it("teto absoluto (B-2): último PDF salvo + 60 + N (sem ele, a criação), seja qual for o vencimento; só um envio em andamento segura", () => {
    expect(CAP_DAYS).toBe(60);
    expect(flat).toMatch(/\(COALESCE\(b\."pdfSavedAt", b\."createdAt"\) AT TIME ZONE :tz\)::date \+ :cap \+ :days <= CAST\(:today AS date\) OR \(/);
    expect(flat).toMatch(/AND NOT EXISTS \(SELECT 1 FROM "BilletSends" s WHERE s\."billetId" = b\.id AND s\.status = 'enviando'\) AND \( \(COALESCE/);
  });
  it("roda a cada rodada da retenção, grava purgedAt, zera o caminho e só conta a linha que ainda não estava apagada", () => {
    const p = read("src/services/BilletServices/Purge.ts");
    // E-2: the RGM read from the PDF goes with it
    expect(p).toMatch(/Billet\.update\(\{ purgedAt: now, filePath: null, pdfRgm: null \} as any, \{ where: \{ id: b\.id, purgedAt: null \}/);
    expect(p).toMatch(/fs\.rmSync\(full, \{ force: true \}\)/);
    const w = read("src/workers/DataRetention.ts");
    expect(w.indexOf("purgeExpiredBilletPdfs()")).toBeLessThan(w.indexOf("if (hour < 3 || hour > 5"));
  });
  it("as rotas do PDF dão 404 quando o boleto foi apagado; a da conversa confere o polo da coordenação (B-4)", () => {
    expect(read("src/services/BilletServices/Cycle.ts")).toMatch(/export const pdfOf = \(b: Billet\): string \| null => \(b\.purgedAt \? null :/);
    const c = read("src/controllers/BilletController.ts");
    expect(c.match(/const full = (?:b \? )?Cycle\.pdfOf\(b\)(?: : null)?;\n\s+if \((?:!b \|\| )?!full \|\| !fs\.existsSync\(full\)\) throw new AppError\("ERR_BILLET_PDF_GONE", 404\)/g)?.length).toBe(2);
    expect(c).toMatch(/if \(b && roleOf\(req\.user as any\) === "coordenacao"\) await assertPolo\(req, b\.poloId\);\n\s+const full = b \? Cycle\.pdfOf\(b\) : null;/);
  });
  it("boleto apagado: a importação recusa; o anexo do administrador reabre com registro (quem e quando)", () => {
    const c = read("src/services/BilletServices/Cycle.ts");
    // ESP-024 4b: the writes of a student's PDF go through SecondCopy.placePdf; the bulk import never reopens (reopen: false, "purged" is
    // refused), the administrator's attach on the student's row does (reopen: true), with who and when
    const sc = read("src/services/BilletServices/SecondCopy.ts");
    expect(c).toMatch(/placePdf\(\{ cycle, studentId, kind: "mensal", fields, hash, userId, reopen: false \}\)/);
    expect(c).toMatch(/if \(placed\.outcome === "purged"\) \{ out\.refused\.push\(/);
    expect(c).toMatch(/placePdf\(\{ cycle, studentId, kind: "mensal", fields, hash, userId, reopen: true \}\)/);
    expect(sc).toMatch(/if \(current\.purgedAt && !input\.reopen\) return \{ billet: current, outcome: "purged"/);
    expect(sc).toMatch(/\(b\.purgedAt \? \{ purgedAt: null, pdfReopenedBy: userId, pdfReopenedAt: new Date\(\) \} : \{\}\)/);
    expect(c).toMatch(/return \{ purgedAt: null, pdfReopenedBy: userId, pdfReopenedAt: new Date\(\) \};/);
    // the charge: a reopening on its own row, with who and when
    expect(c).toMatch(/const reopen = reopenOf\(billet, userId\);/);
    expect(c).toMatch(/await billet\.update\(\{ \.\.\.reopen, \.\.\.fields \} as any\);/);
    expect(c.match(/pdfSavedAt: new Date\(\)/g)?.length).toBe(3);
  });
});

describe("arquivos sem boleto na pasta (B-3)", () => {
  const put = (rel: string, ageMs: number) => {
    const full = path.join(dir, rel);
    fs.mkdirSync(path.dirname(full), { recursive: true });
    fs.writeFileSync(full, "%PDF-1.4 ficticio");
    const t = new Date(Date.now() - ageMs);
    fs.utimesSync(full, t, t);
    return full;
  };
  it("apaga o arquivo antigo que nenhum boleto vivo aponta; guarda o do boleto, o recente, o que está fora da pasta e o que não tem nome de boleto (E-3)", async () => {
    const day = ORPHAN_MIN_AGE_MS;
    const live = put("1/2027-01/5.pdf", 3 * day);
    const orphan = put("1/2027-01/6.pdf", 2 * day);
    const fresh = put("1/2027-01/7.pdf", 60 * 1000);
    const outside = fs.mkdtempSync(path.join(os.tmpdir(), "billets-outside-"));
    const target = path.join(outside, "x.pdf");
    fs.writeFileSync(target, "fora");
    const t = new Date(Date.now() - 3 * day);
    fs.utimesSync(target, t, t);
    fs.symlinkSync(outside, path.join(dir, "link"));
    const notSlip = [put("1/2027-01/leia-me.txt", 3 * day), put("outro.pdf", 3 * day), put("1/2027-01/x5.pdf", 3 * day), put("1/27-01/8.pdf", 3 * day)];
    expect(await eraseOrphans(new Date())).toBe(1);
    expect(fs.existsSync(live)).toBe(true);
    expect(fs.existsSync(orphan)).toBe(false);
    expect(fs.existsSync(fresh)).toBe(true);
    expect(fs.existsSync(target)).toBe(true);
    notSlip.forEach(f => expect(fs.existsSync(f)).toBe(true));
    fs.rmSync(dir, { recursive: true, force: true });
    fs.rmSync(outside, { recursive: true, force: true });
  });
});

describe("cópias temporárias do envio QR deixadas por um processo que caiu (E-1)", () => {
  it("apaga as pastas boleto-qr-* com mais de 1 h; guarda a recente e as outras", () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "purge-tmp-"));
    const mk = (name: string, ageMs: number) => {
      const d = path.join(tmp, name);
      fs.mkdirSync(d);
      fs.writeFileSync(path.join(d, "boleto-2027-01.pdf"), "%PDF-1.4 ficticio");
      const t = new Date(Date.now() - ageMs);
      fs.utimesSync(d, t, t);
      return d;
    };
    const stale = mk("boleto-qr-abc123", QR_COPY_MIN_AGE_MS + 60000);
    const fresh = mk("boleto-qr-def456", 60000);
    const other = mk("outra-coisa", 3 * QR_COPY_MIN_AGE_MS);
    expect(eraseStaleQrCopies(new Date(), tmp)).toBe(1);
    expect(fs.existsSync(stale)).toBe(false);
    expect(fs.existsSync(fresh)).toBe(true);
    expect(fs.existsSync(other)).toBe(true);
    fs.rmSync(tmp, { recursive: true, force: true });
  });
});

describe("apagar para mim: uma tentativa por momento, também com 2 processos", () => {
  it("o momento é reservado por um UPDATE condicional (não ler e depois gravar)", () => {
    const q = read("src/services/BilletServices/QrQueue.ts");
    const body = q.slice(q.indexOf("export const removeTutorCopy"), q.indexOf("// ---- the signals from the conversations"));
    expect(body.replace(/\s+/g, " ")).toMatch(/WHERE id = :id AND "providerMsgId" IS NOT NULL AND "tutorCopyRemovedAt" IS NULL AND NOT jsonb_exists\(COALESCE\("tutorCopyTries", '\{\}'::jsonb\), CAST\(:moment AS text\)\) RETURNING id/);
    expect(body).toMatch(/if \(!claimed\.length\) return;/);
    expect(body).not.toMatch(/if \(tries\[moment\]\) return;/);
  });
  it("N-b: o resultado (ok/erro) entra na marca do banco, sem regravar o objeto lido antes", () => {
    const q = read("src/services/BilletServices/QrQueue.ts");
    const body = q.slice(q.indexOf("export const removeTutorCopy"), q.indexOf("// ---- the signals from the conversations"));
    expect(body).not.toMatch(/tutorCopyTries: \{/);
    expect(body).not.toMatch(/fresh\.update\(/);
    expect(body).toMatch(/settleTutorCopy\(row\.id, moment, "ok"\)/);
    expect(body).toMatch(/settleTutorCopy\(row\.id, moment, "erro", /);
    expect(SETTLE_TUTOR_COPY_SQL.replace(/\s+/g, " ")).toMatch(/SET "tutorCopyTries" = COALESCE\("tutorCopyTries", '\{\}'::jsonb\) \|\| jsonb_build_object\(CAST\(:moment AS text\), CAST\(:result AS text\)\)/);
  });
});
