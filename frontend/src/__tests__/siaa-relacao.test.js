import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import { describe, expect, it } from "vitest";
import * as XLSX from "xlsx";

import { readRelacao, readRelation, planImport, normalizePhone, digitsOf, splitStatus, ROW_KEYS, fileKind } from "../pages/Billets/siaaRelacao";

// The spreadsheets of the QA (Shared/qa/boletos_fixtures, ESP-021 Parte 1): ALL FICTITIOUS ("Aluno Teste NN", @exemplo.test, RGM 9000NN,
// CPFs with an invalid check digit). Never a real spreadsheet of the SIAA (L-01).
const DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), "fixtures", "siaa");
const bytesOf = name => new Uint8Array(fs.readFileSync(path.join(DIR, name)));
const read = name => readRelacao(bytesOf(name), { fileName: name });
const ALFA = "WACDREL19-1_04122026-090000.xlsx";
const BETA = "WACDREL19-2_04122026-091500.xlsx";
const GAMA = "WACDREL19-3_04122026-093000.xlsx";
const ALFA_COPIA = "WACDREL19-1-copia.xlsx";
const ALFA_OUTRA = "WACDREL19-4_04122026-100000.xlsx";
const BETA_HTML = "WACDREL19-5_04122026-101500.xls";
const GAMA_XLSM = "WACDREL19-6_04122026-103000.xlsm";
const FALSO = "WACDREL19-7_04122026-104500.xlsx";
const BETA_2026_1 = "WACDREL19-8_04122026-110000.xlsx";
const ZERO = "WACDREL19-9_04122026-111500.xlsx";
const SEM_CABECALHO = "WACDREL19-10_04122026-113000.xlsx";

// every CPF of the fixtures, with and without the zeros on the left: none may leave the reader
const allCpfs = () => {
  const out = new Set();
  fs.readdirSync(DIR).forEach(f => {
    let wb;
    try { wb = XLSX.read(fs.readFileSync(path.join(DIR, f)), { type: "buffer" }); } catch (e) { return; }
    const rows = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { header: 1, raw: true, defval: "" });
    const h = rows.findIndex(r => r.includes("CPF"));
    if (h < 0) return;
    const c = rows[h].indexOf("CPF");
    rows.slice(h + 1).forEach(r => { const d = digitsOf(r[c]); if (d.length >= 9) { out.add(d); out.add(d.padStart(11, "0")); } });
  });
  return [...out];
};

const byRgm = (res, rgm) => res.rows.find(r => r.rgm === rgm);

describe("leitor da WACDREL19 (uma planilha)", () => {
  it("ALFA: polo e semestre do título, Total e linha sem RGM fora, números sem perder dígito, situação como veio", async () => {
    const r = await read(ALFA);
    expect(r.ok).toBe(true);
    expect([r.siaaCode, r.term]).toEqual(["1893", "2026/2"]);
    expect(r.fileSha256).toMatch(/^[0-9a-f]{64}$/);
    expect(r.rows.map(x => x.rgm)).toEqual(["900001", "900002", "900003", "900004", "900005", "900006", "900007", "900008", "900009", "900010", "900111"]);
    expect(r.summary).toMatchObject({ students: 11, ignored: 1, invalidPhone: 2, noEmail: 1, sameCpf: 1 });
    expect(r.summary.byStatus).toEqual({ "0 - Em Curso": 9, "3 - Trancado": 1, Formado: 1 });
    expect(byRgm(r, "900001")).toMatchObject({ line: 4, phone: "+5511900000001", email: "aluno.teste01@exemplo.test", statusCode: "0", statusText: "Em Curso" });
    expect(byRgm(r, "900002").phone).toBe("+5569999990000"); // float of the Excel (6,9999E+10)
    expect(byRgm(r, "900004").phone).toBe(""); // 9 digits: invalid, no guess
    expect(byRgm(r, "900005")).toMatchObject({ phone: "", email: "" });
    expect(byRgm(r, "900009").phone).toBe("+5511900000009"); // 13 digits with 55
    expect(byRgm(r, "900008")).toMatchObject({ statusCode: "", statusText: "Formado" });
    // the pair with the same CPF (900006 and 900007) is warned by its LINES, and both rows go as the others
    expect(r.warnings.sameCpfLines).toEqual([[byRgm(r, "900006").line, byRgm(r, "900007").line]]);
    expect(r.warnings.invalidPhoneLines).toEqual([byRgm(r, "900004").line, byRgm(r, "900005").line]);
    expect(r.warnings.ignoredLines).toEqual([15]); // the line without RGM (the title is line 2, the header line 3)
    expect(r.warnings.totalMismatch).toBe(false);
  });

  it("o que sai do leitor só tem as chaves do contrato e nenhum CPF (nem com zeros à esquerda)", async () => {
    const cpfs = allCpfs();
    expect(cpfs).toContain("01234567891"); // the CPF of 10 digits of the 900001
    for (const f of [ALFA, BETA, GAMA, BETA_HTML, GAMA_XLSM]) {
      // eslint-disable-next-line no-await-in-loop
      const r = await read(f);
      r.rows.forEach(row => expect(Object.keys(row).sort()).toEqual([...ROW_KEYS].sort()));
      const plan = planImport({ files: [r], polos: [{ id: 1, name: "P", siaaCode: r.siaaCode }], selectedPoloIds: [1], term: r.term });
      expect(Object.keys(plan.uploads[0].body).sort()).toEqual(["fileSha256", "rows", "siaaCode", "term"]);
      const sent = JSON.stringify(plan.uploads);
      cpfs.forEach(c => expect(sent.includes(c)).toBe(false));
      expect(sent).not.toMatch(/cpf/i);
    }
  });

  it("GAMA com 2 linhas a mais antes do cabeçalho (linha 5) e o .xlsm (só valores, sem macro) dão o mesmo resultado", async () => {
    const g = await read(GAMA);
    const m = await read(GAMA_XLSM);
    expect(g.ok && m.ok).toBe(true);
    expect(g.rows[0].line).toBe(6);
    expect(g.rows).toHaveLength(4);
    expect(m.rows).toEqual(g.rows);
    expect([m.siaaCode, m.term]).toEqual(["2085", "2026/2"]);
  });

  it("o HTML salvo como .xls lê igual ao BETA; situação vazia e celular de 10 dígitos", async () => {
    const x = await read(BETA);
    const h = await read(BETA_HTML);
    expect(fileKind(bytesOf(BETA_HTML))).toBe("html");
    expect(h.ok).toBe(true);
    // the same students; only the line numbers differ (the HTML has no empty first line: its title is line 1)
    const noLine = rows => rows.map(r => ({ ...r, line: undefined }));
    expect(noLine(h.rows)).toEqual(noLine(x.rows));
    expect(h.rows[0].line).toBe(x.rows[0].line - 1);
    expect(byRgm(h, "900023").phone).toBe("+552190000023");
    const vazio = h.rows.find(r => r.statusText === "");
    expect(vazio).toBeTruthy();
    expect(h.warnings.noStatusLines).toHaveLength(1);
    expect(JSON.stringify(h.rows)).not.toMatch(/nan/i);
  });

  it("recusa pelo conteúdo, com mensagem clara e sem valor de célula: arquivo falso, sem cabeçalho; 0 alunos é lido e avisado", async () => {
    const falso = await read(FALSO);
    expect(falso.ok).toBe(false);
    expect(falso.error.code).toBe("not_spreadsheet");
    const sem = await read(SEM_CABECALHO);
    expect(sem.ok).toBe(false);
    expect(sem.error.code).toBe("no_header");
    const zero = await read(ZERO);
    expect(zero.ok).toBe(true);
    expect(zero.rows).toHaveLength(0);
    const plan = planImport({ files: [zero], polos: [{ id: 3, name: "GAMA", siaaCode: "2085" }], selectedPoloIds: [3], term: "2026/2" });
    expect(plan.uploads).toHaveLength(0);
    expect(plan.notices.map(n => n.code)).toEqual(["no_students"]);
    expect((await readRelacao(new Uint8Array(0))).error.code).toBe("empty_file");
    expect((await readRelacao(new Uint8Array(5 * 1024 * 1024 + 1))).error.code).toBe("too_big");
  });

  it("a cópia do Excel remoto tem o mesmo SHA-256; a outra planilha do mesmo polo, não", async () => {
    const [a, c, o] = await Promise.all([read(ALFA), read(ALFA_COPIA), read(ALFA_OUTRA)]);
    expect(c.fileSha256).toBe(a.fileSha256);
    expect(o.fileSha256).not.toBe(a.fileSha256);
    expect(o.siaaCode).toBe("1893");
  });
});

describe("vários polos: a seleção do cliente", () => {
  const OITO = [
    { id: 1, name: "ALFA", siaaCode: "1893" },
    { id: 2, name: "BETA", siaaCode: "1959" },
    { id: 3, name: "GAMA", siaaCode: "2085" },
    { id: 4, name: "DELTA", siaaCode: "3001" },
    { id: 5, name: "ÉPSILON", siaaCode: "3002" },
    { id: 6, name: "ZETA", siaaCode: "3003" },
    { id: 7, name: "ETA", siaaCode: "3004" },
    { id: 8, name: "TETA", siaaCode: "" }
  ];

  it("cliente com 1 polo: a planilha do polo dele entra; a de outro polo é avisada e não entra", async () => {
    const files = await Promise.all([read(ALFA), read(BETA)]);
    const plan = planImport({ files, polos: [{ id: 10, name: "ALFA", siaaCode: "1893" }], selectedPoloIds: [10], term: "2026/2" });
    expect(plan.uploads.map(u => u.poloId)).toEqual([10]);
    expect(plan.uploads[0].body).toMatchObject({ siaaCode: "1893", term: "2026/2" });
    expect(plan.uploads[0].body.rows).toHaveLength(11);
    expect(plan.notices.map(n => n.code)).toEqual(["other_client_polo"]);
    expect(plan.notices[0].message).not.toMatch(/1959|BETA/); // never shows the other polo
    expect(plan.polos).toEqual([expect.objectContaining({ id: 10, siaaCode: "1893", selected: true, status: "pronto", fileName: ALFA, students: 11 })]);
  });

  it("cliente com 8 polos e 3 selecionados: só os 3 geram envio; polo sem código fica fora; cada envio só com os alunos do seu polo", async () => {
    const files = await Promise.all([read(ALFA), read(BETA), read(GAMA)]);
    // 3 selected: ALFA, GAMA and DELTA (no spreadsheet yet); BETA has a spreadsheet but is NOT selected; TETA has no SIAA code
    const plan = planImport({ files, polos: OITO, selectedPoloIds: [1, 3, 4], term: "2026/2" });
    expect(plan.uploads.map(u => u.poloId)).toEqual([1, 3]);
    const status = Object.fromEntries(plan.polos.map(p => [p.id, p.status]));
    expect(status).toEqual({ 1: "pronto", 2: "nao_selecionado", 3: "pronto", 4: "sem_planilha", 5: "sem_planilha", 6: "sem_planilha", 7: "sem_planilha", 8: "sem_codigo" });
    expect(plan.polos.find(p => p.id === 2)).toMatchObject({ fileName: BETA, students: 5, selected: false });
    expect(plan.notices.map(n => n.code).sort()).toEqual(["polo_not_selected", "polo_without_siaa_code"]);
    // isolation: the rows of each upload are only those of its own spreadsheet
    const alfa = plan.uploads.find(u => u.poloId === 1).body.rows.map(r => r.rgm);
    const gama = plan.uploads.find(u => u.poloId === 3).body.rows.map(r => r.rgm);
    expect(alfa.every(r => /^9000(0\d|1\d)$|^900111$/.test(r))).toBe(true);
    expect(gama).toEqual(["900031", "900032", "900033", "900034"]);
    expect(JSON.stringify(plan.uploads)).not.toMatch(/9000(2\d)/); // nothing of BETA
    // a polo without SIAA code never enters, even if it comes as selected
    expect(planImport({ files, polos: OITO, selectedPoloIds: [8], term: "2026/2" }).uploads).toHaveLength(0);
  });

  it("polo repetido (cópia idêntica ou planilha diferente), semestre diferente do ciclo e planilha já importada: avisam e não entram", async () => {
    const [a, c, o, b1, h] = await Promise.all([read(ALFA), read(ALFA_COPIA), read(ALFA_OUTRA), read(BETA_2026_1), read(BETA_HTML)]);
    // identical copy: one is enough, the copy is dropped
    let plan = planImport({ files: [a, c], polos: OITO, selectedPoloIds: [1], term: "2026/2" });
    expect(plan.uploads.map(u => u.poloId)).toEqual([1]);
    expect(plan.notices.map(n => n.code)).toContain("identical_copy");
    // two different spreadsheets of the same polo: none (the admin chooses one)
    plan = planImport({ files: [a, o], polos: OITO, selectedPoloIds: [1], term: "2026/2" });
    expect(plan.uploads).toHaveLength(0);
    expect(plan.polos.find(p => p.id === 1).status).toBe("repetido");
    expect(plan.notices.map(n => n.code)).toContain("repeated_polo");
    // another semester
    plan = planImport({ files: [b1, h], polos: OITO, selectedPoloIds: [2], term: "2026/2" });
    expect(plan.uploads.map(u => [u.poloId, u.body.term])).toEqual([[2, "2026/2"]]);
    expect(plan.notices.filter(n => n.code === "other_term")).toHaveLength(1);
    // the semester is the one of the cycle of EACH polo: a polo set to 2026/1 takes the 2026/1 spreadsheet, and refuses the 2026/2 one
    plan = planImport({ files: [b1], polos: OITO.map(p => (p.id === 2 ? { ...p, term: "2026/1" } : p)), selectedPoloIds: [2], term: "2026/2" });
    expect(plan.uploads.map(u => [u.poloId, u.body.term])).toEqual([[2, "2026/1"]]);
    plan = planImport({ files: [h], polos: OITO.map(p => (p.id === 2 ? { ...p, term: "2026/1" } : p)), selectedPoloIds: [2], term: "2026/2" });
    expect(plan.uploads).toHaveLength(0);
    expect(plan.notices.map(n => n.code)).toEqual(["other_term", "polo_without_siaa_code"]);
    // already imported in the cycle (same SHA or same polo + semester)
    plan = planImport({ files: [a], polos: OITO.map(p => (p.id === 1 ? { ...p, imported: { term: "2026/2", fileSha256: "x" } } : p)), selectedPoloIds: [1], term: "2026/2" });
    expect(plan.uploads).toHaveLength(0);
    expect(plan.notices.map(n => n.code)).toContain("already_imported");
  });

  it("nenhum aviso traz valor de célula (nome, RGM, e-mail, telefone)", async () => {
    const files = await Promise.all([ALFA, ALFA_OUTRA, BETA_2026_1, FALSO, ZERO, SEM_CABECALHO, BETA].map(read));
    const plan = planImport({ files, polos: [{ id: 1, name: "ALFA", siaaCode: "1893" }, { id: 2, name: "BETA", siaaCode: "1959" }], selectedPoloIds: [1, 2], term: "2026/2" });
    const text = JSON.stringify(plan.notices) + JSON.stringify(files.map(f => f.error || f.warnings));
    expect(text).not.toMatch(/Aluno Teste|exemplo\.test|9000\d\d|\+55|119000/);
  });

  it("readRelation (a tela de um polo): o corpo do contrato; outro polo, outro semestre, sem código e 0 alunos viram mensagem", async () => {
    const file = name => new File([bytesOf(name)], name);
    const body = await readRelation(file(ALFA), { siaaCode: "1893", term: "2026/2" });
    expect(Object.keys(body).sort()).toEqual(["fileSha256", "rows", "siaaCode", "term"]);
    expect(body.rows).toHaveLength(11);
    await expect(readRelation(file(ALFA), { siaaCode: "1959", term: "2026/2" })).rejects.toThrow(/outro polo/);
    await expect(readRelation(file(ALFA), { siaaCode: "1893", term: "2027/1" })).rejects.toThrow(/semestre 2026\/2/);
    await expect(readRelation(file(ALFA), { siaaCode: "", term: "2026/2" })).rejects.toThrow(/código do SIAA/);
    await expect(readRelation(file(ZERO), { siaaCode: "2085", term: "2026/2" })).rejects.toThrow(/0 alunos/);
    await expect(readRelation(file(FALSO), { siaaCode: "1893" })).rejects.toThrow(/não é uma planilha/);
  });
});

describe("pedaços", () => {
  it("celular, números do Excel e situação", () => {
    expect(normalizePhone(11900000001)).toBe("+5511900000001");
    expect(normalizePhone("6.999999E+10")).toBe("+5569999990000");
    expect(normalizePhone("69999990000.0")).toBe("+5569999990000");
    expect(normalizePhone("(21) 9000-0023")).toBe("+552190000023");
    expect(normalizePhone("999990000")).toBe("");
    expect(normalizePhone("nan")).toBe("");
    expect(digitsOf(1234567891).padStart(11, "0")).toBe("01234567891");
    expect(splitStatus("0 - Em Curso")).toEqual({ statusCode: "0", statusText: "Em Curso" });
    expect(splitStatus("Formado")).toEqual({ statusCode: "", statusText: "Formado" });
    expect(splitStatus("NaN")).toEqual({ statusCode: "", statusText: "" });
  });

});
