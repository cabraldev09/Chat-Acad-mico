import * as XLSX from "xlsx";

// THE READER OF THE SIAA "RELAÇÃO DE ALUNOS MATRICULADOS POR POLO" (WACDREL19), ESP-021 items 2A and 2B.
// The spreadsheet is read HERE, in the browser, and never goes to the server (decision of 04/12; SEGURANCA U-01, U-03, U-04). What leaves the
// browser is only the JSON of the contract (Shared/tecnologia/contrato_importacao_boletos.md; the server of the import is the reference):
//   POST /billets/cycles/:month/:poloId/statuses
//   { siaaCode, term, fileSha256, rows: [{ line, rgm, name, phone, email, statusCode, statusText }] }   NOTHING ELSE: no CPF, no file.
// - the CPF is read only to warn about one student with 2 RGMs in the same file (by the LINES), then dropped;
// - the errors and the warnings say the line, NEVER the value of a cell (a name, a CPF, a phone).
// One file per polo. A client may have 1 polo or many: several files are read at once, each polo is found by the title of its file, and the
// admin marks which polos go into the month (planImport). A polo not marked sends nothing.
// Formats of the SIAA: .xlsx, .xlsm ("Planilha Habilitada": only the values are read, a macro is never run) and HTML saved as .xls. NOT CSV.

export const LIMITS = { bytes: 5 * 1024 * 1024, rows: 5000 };
// the keys of each row the server accepts (it refuses anything else, e.g. cpf)
export const ROW_KEYS = ["line", "rgm", "name", "phone", "email", "statusCode", "statusText"];

const fail = (code, message, where = {}) => ({ code, message, ...where });

// ---- the bytes

const startsWith = (bytes, sig) => sig.every((b, i) => bytes[i] === b);
// what the file really is, by its content (never by the extension)
export const fileKind = bytes => {
  if (!bytes || !bytes.length) return null;
  if (startsWith(bytes, [0x50, 0x4b, 0x03, 0x04])) return "zip"; // .xlsx / .xlsm
  if (startsWith(bytes, [0xd0, 0xcf, 0x11, 0xe0])) return "cfb"; // the old binary .xls
  let head = "";
  const n = Math.min(bytes.length, 4096);
  for (let i = 0; i < n; i += 1) head += String.fromCharCode(bytes[i]);
  head = head.replace(/^(\u00EF\u00BB\u00BF|\uFEFF)/, "").trimStart().toLowerCase();
  if (head.startsWith("<") && /<(table|html|!doctype html|meta|head|body)\b/.test(head)) return "html";
  return null;
};

export const sha256Hex = async bytes => {
  const digest = await globalThis.crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest)).map(b => b.toString(16).padStart(2, "0")).join("");
};

// the bytes of a File of the <input type="file"> (File.arrayBuffer, or FileReader where it does not exist)
export const fileBytes = file =>
  typeof file.arrayBuffer === "function"
    ? file.arrayBuffer().then(b => new Uint8Array(b))
    : new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(new Uint8Array(reader.result));
        reader.onerror = () => reject(reader.error);
        reader.readAsArrayBuffer(file);
      });

// ---- the cells

const strip = s => s.normalize("NFD").replace(/[̀-ͯ]/g, "");
const norm = v => strip(String(v == null ? "" : v)).trim().toLowerCase().replace(/\s+/g, " ");

// the text of a cell: empty for nothing and for "nan" (some HTML exports write it in an empty cell)
export const cellText = v => {
  if (v == null) return "";
  if (typeof v === "number") return Number.isFinite(v) ? String(v) : "";
  const t = String(v).replace(/\s+/g, " ").trim();
  return /^nan$/i.test(t) ? "" : t;
};

// CPF, RGM and Fone.Cel come as NUMBERS from the Excel (69999990000, 6.9999E+10, "69999990000.0"): only the digits, without losing any
export const digitsOf = v => {
  if (typeof v === "number") return Number.isFinite(v) && Number.isInteger(v) && v >= 0 ? BigInt(v).toString() : "";
  const t = cellText(v);
  if (/^\d+(\.\d+)?(e\+?\d+)?$/i.test(t)) {
    const n = Number(t);
    if (Number.isInteger(n) && Number.isSafeInteger(n)) return String(n);
  }
  return t.replace(/\D/g, "");
};

// the RGM: the digits of the value; when the cell SHOWS more digits (a formatted 0123456 kept as the number 123456), the shown ones, so a
// zero on the left is never lost
const rgmOf = (raw, shown) => {
  const d = digitsOf(raw);
  const s = cellText(shown);
  return /^\d+$/.test(s) && s.length > d.length && s.endsWith(d) ? s : d;
};

// the WhatsApp number: 10 or 11 digits (DDD + number) -> +55...; 12 or 13 starting with 55 -> +...; anything else is invalid ("")
export const normalizePhone = v => {
  const d = digitsOf(v);
  if (d.length === 10 || d.length === 11) return `+55${d}`;
  if ((d.length === 12 || d.length === 13) && d.startsWith("55")) return `+${d}`;
  return "";
};

const EMAIL = /^[^\s@,;<>"]+@[^\s@,;<>"]+\.[^\s@,;<>"]+$/;
export const normalizeEmail = v => {
  const t = cellText(v).toLowerCase();
  return t && t.length <= 254 && EMAIL.test(t) ? t : "";
};

// "0 - Em Curso" -> code "0" and text "Em Curso"; "Formado" -> no code, the whole text
export const splitStatus = v => {
  const t = cellText(v);
  const m = /^(\d+)\s*-\s*(\S.*)$/.exec(t);
  return m ? { statusCode: m[1], statusText: m[2].trim() } : { statusCode: "", statusText: t };
};
const statusLabel = r => (r.statusCode ? `${r.statusCode} - ${r.statusText}` : r.statusText);

// ---- one file

const TITLE = /Polo:\s*(\d+)\s*-\s*(.*?)\s+(\d{4}\/[12])\b/i;
const HEADERS = { nome: "name", rgm: "rgm", cpf: "cpf", situacao: "status", "fone.cel": "phone", email: "email" };

// The rows of the first sheet, the values and what each cell shows (values only: no formula, no macro, no style).
const sheetRows = bytes => {
  let wb;
  try {
    wb = XLSX.read(bytes, { type: "array", cellFormula: false, cellHTML: false, cellStyles: false, bookVBA: false, bookFiles: false, sheetRows: LIMITS.rows + 50 });
  } catch (e) {
    throw fail("not_spreadsheet", "O arquivo não é uma planilha do SIAA (Excel ou HTML).");
  }
  const ws = wb && wb.SheetNames && wb.SheetNames.length ? wb.Sheets[wb.SheetNames[0]] : null;
  if (!ws) throw fail("not_spreadsheet", "O arquivo não tem nenhuma aba com dados.");
  const opts = { header: 1, defval: "", blankrows: true };
  return { raw: XLSX.utils.sheet_to_json(ws, { ...opts, raw: true }), shown: XLSX.utils.sheet_to_json(ws, { ...opts, raw: false }) };
};

// Reads one WACDREL19. Returns { ok: true, siaaCode, poloName, term, fileSha256, rows, summary, warnings } or { ok: false, error: { code, message, line? } }.
// `rows` are the rows of the contract, each with its `line` in the spreadsheet.
export const readRelacao = async (bytes, { fileName = "" } = {}) => {
  const base = { fileName };
  if (!bytes || !bytes.length) return { ...base, ok: false, error: fail("empty_file", "O arquivo está vazio.") };
  if (bytes.length > LIMITS.bytes) return { ...base, ok: false, error: fail("too_big", "A planilha passa de 5 MB.") };
  if (!fileKind(bytes)) return { ...base, ok: false, error: fail("not_spreadsheet", "O arquivo não é uma planilha do SIAA (Excel ou HTML).") };
  const fileSha256 = await sha256Hex(bytes);
  let raw;
  let shown;
  try {
    ({ raw, shown } = sheetRows(bytes));
  } catch (e) {
    return { ...base, fileSha256, ok: false, error: e && e.code ? e : fail("not_spreadsheet", "Não foi possível ler a planilha.") };
  }

  // the title (polo, name, semester) and the header (Nome + RGM) are in the first 10 lines; their line numbers are never fixed
  let title = null;
  let headerAt = -1;
  for (let i = 0; i < Math.min(raw.length, 10) && headerAt < 0; i += 1) {
    const cells = raw[i].map(cellText);
    if (!title) {
      const hit = cells.map(c => TITLE.exec(c)).find(Boolean);
      if (hit) title = { siaaCode: hit[1], poloName: hit[2].trim(), term: hit[3] };
    }
    const names = cells.map(norm);
    if (names.includes("nome") && names.includes("rgm")) headerAt = i;
  }
  if (headerAt < 0) return { ...base, fileSha256, ok: false, error: fail("no_header", "Cabeçalho com as colunas Nome e RGM não encontrado nas 10 primeiras linhas.") };
  if (!title) return { ...base, fileSha256, ok: false, error: fail("no_title", "Título com o polo e o semestre (\"Polo: <código> - <nome> <aaaa/s>\") não encontrado.", { line: 1 }) };

  const col = {};
  raw[headerAt].forEach((h, i) => {
    const key = HEADERS[norm(h)];
    if (key && col[key] === undefined) col[key] = i;
  });
  if (col.status === undefined) return { ...base, fileSha256, ok: false, error: fail("no_status_column", "A coluna Situacao não está no cabeçalho.", { line: headerAt + 1 }) };

  const rows = [];
  const warnings = { ignoredLines: [], invalidPhoneLines: [], noEmailLines: [], noStatusLines: [], repeatedRgmLines: [], sameCpfLines: [], noPhoneColumn: col.phone === undefined, noEmailColumn: col.email === undefined, totalMismatch: false };
  const byStatus = {};
  const seenRgm = new Map();
  const byCpf = new Map();
  let totalAt = -1;
  let declaredTotal = null;

  for (let i = headerAt + 1; i < raw.length; i += 1) {
    const r = raw[i];
    const line = i + 1;
    if (norm(r[col.name]) === "total" || norm(r[0]) === "total") {
      totalAt = i;
      const t = digitsOf(r[col.rgm]);
      declaredTotal = t ? Number(t) : null;
      break;
    }
    if (!r.some(c => cellText(c))) continue;
    const rgm = rgmOf(r[col.rgm], (shown[i] || [])[col.rgm]);
    if (!rgm) { warnings.ignoredLines.push(line); continue; }
    if (rows.length >= LIMITS.rows) return { ...base, fileSha256, ok: false, error: fail("too_many_rows", `A planilha passa de ${LIMITS.rows} alunos.`, { line }) };
    if (seenRgm.has(rgm)) { warnings.repeatedRgmLines.push([seenRgm.get(rgm), line]); continue; }
    seenRgm.set(rgm, line);

    const { statusCode, statusText } = splitStatus(r[col.status]);
    const name = cellText(r[col.name]).slice(0, 120);
    const phone = col.phone === undefined ? "" : normalizePhone(r[col.phone]);
    const email = col.email === undefined ? "" : normalizeEmail(r[col.email]);
    const row = { line, rgm, name, phone, email, statusCode, statusText };
    if (!statusText) warnings.noStatusLines.push(line);
    if (col.phone !== undefined && !phone) warnings.invalidPhoneLines.push(line);
    if (!email) warnings.noEmailLines.push(line);
    const label = statusLabel(row);
    byStatus[label] = (byStatus[label] || 0) + 1;

    // the CPF stays in this function: only to find one student with 2 RGMs in the file (then it is gone)
    if (col.cpf !== undefined) {
      const cpf = digitsOf(r[col.cpf]);
      if (cpf) {
        const key = cpf.padStart(11, "0");
        if (byCpf.has(key)) byCpf.get(key).push(line);
        else byCpf.set(key, [line]);
      }
    }
    rows.push(row);
  }
  if (totalAt < 0) return { ...base, fileSha256, ok: false, error: fail("no_total", "A linha Total do fim da planilha não foi encontrada: o arquivo pode estar cortado.") };
  byCpf.forEach(ls => { if (ls.length > 1) warnings.sameCpfLines.push(ls); });
  if (declaredTotal != null && declaredTotal !== rows.length) warnings.totalMismatch = true;

  return {
    ...base,
    ok: true,
    siaaCode: title.siaaCode,
    poloName: title.poloName,
    term: title.term,
    fileSha256,
    rows,
    summary: { students: rows.length, ignored: warnings.ignoredLines.length, byStatus, invalidPhone: warnings.invalidPhoneLines.length, noEmail: warnings.noEmailLines.length, sameCpf: warnings.sameCpfLines.length },
    warnings,
  };
};

// the body of the contract for one file read
export const payloadOf = f => ({ siaaCode: f.siaaCode, term: f.term, fileSha256: f.fileSha256, rows: f.rows.map(r => ({ ...r })) });

// What the screen of one polo uses (pages/Billets/relation.js): reads the file and checks it is of THIS polo and of the cycle's semester.
// Throws an Error with a message for the admin (line, never a value); returns the body of the contract.
export const readRelation = async (file, { siaaCode, term } = {}) => {
  const f = await readRelacao(await fileBytes(file), { fileName: file && file.name });
  if (!f.ok) throw new Error(f.error.line ? `${f.error.message} (linha ${f.error.line})` : f.error.message);
  if (siaaCode && f.siaaCode !== String(siaaCode)) throw new Error("A planilha é de outro polo: escolha a relação deste polo.");
  if (!siaaCode) throw new Error("Este polo não tem código do SIAA: cadastre o código para importar a relação.");
  if (term && f.term !== term) throw new Error(`A planilha é do semestre ${f.term}, e o ciclo é de ${term}.`);
  if (!f.rows.length) throw new Error("A planilha não tem nenhum aluno (0 alunos): nada a importar.");
  return payloadOf(f);
};

// ---- many files and the polos of the client

// Puts the files read (readRelacao) against the polos of the month (GET /billets/months/:month/polos: id, name, siaaCode, selected, term, imported)
// and the marks of the admin. A file is imported only when: its polo is a polo of THIS client, with a SIAA code; that polo is marked; the
// semester is the cycle's; it has students; it was not imported yet; and it is the only file of that polo (an identical copy, like the
// "- Copia.xlsx" of the remote Excel, is dropped with a notice; two different files of the same polo import neither).
// Returns { polos: [...one line per polo], uploads: [{ poloId, fileName, body }], notices: [{ fileName?, poloId?, code, message, line? }] }.
export const planImport = ({ files = [], polos = [], selectedPoloIds = [], term = "" }) => {
  const selected = new Set(selectedPoloIds.map(String));
  const notices = [];
  const byCode = new Map();
  polos.forEach(p => { const c = String(p.siaaCode || "").trim(); if (c) byCode.set(c, p); });
  const wasImported = (polo, f) => !!polo.imported && (polo.imported.fileSha256 === f.fileSha256 || polo.imported.term === f.term);

  const perPolo = new Map(); // poloId -> files read for it
  files.forEach(f => {
    if (!f.ok) { notices.push({ fileName: f.fileName, code: f.error.code, message: f.error.message, line: f.error.line }); return; }
    const polo = byCode.get(f.siaaCode);
    if (!polo) { notices.push({ fileName: f.fileName, code: "other_client_polo", message: "A planilha é de um polo que não é deste cliente: não será importada." }); return; }
    // the semester of the cycle of THIS polo (the admin may set the previous one while nothing was imported), else the month's
    const want = polo.term || term;
    if (want && f.term !== want) { notices.push({ fileName: f.fileName, poloId: polo.id, code: "other_term", message: `A planilha é do semestre ${f.term}, e o ciclo do polo ${polo.name} é de ${want}: não será importada.` }); return; }
    if (f.rows.length === 0) { notices.push({ fileName: f.fileName, poloId: polo.id, code: "no_students", message: "A planilha não tem nenhum aluno (0 alunos): nada a importar." }); return; }
    if (wasImported(polo, f)) { notices.push({ fileName: f.fileName, poloId: polo.id, code: "already_imported", message: `O polo ${polo.name} já tem a relação deste semestre importada no mês: repetida, não será importada. Para substituir, use "Relação do SIAA" no polo.` }); return; }
    const list = perPolo.get(String(polo.id)) || [];
    if (list.some(o => o.fileSha256 === f.fileSha256)) { notices.push({ fileName: f.fileName, poloId: polo.id, code: "identical_copy", message: "Cópia idêntica de outra planilha deste envio: ignorada." }); return; }
    list.push(f);
    perPolo.set(String(polo.id), list);
  });

  const uploads = [];
  const lines = polos.map(p => {
    const id = String(p.id);
    const code = String(p.siaaCode || "").trim();
    const list = perPolo.get(id) || [];
    const one = list.length === 1 ? list[0] : null;
    const base = { id: p.id, name: p.name, siaaCode: code, selected: !!code && selected.has(id), imported: p.imported || null, fileName: one ? one.fileName : null, students: one ? one.rows.length : 0 };
    if (!code) {
      notices.push({ poloId: p.id, code: "polo_without_siaa_code", message: `O polo ${p.name} não tem código do SIAA: fica fora do mês até o código ser cadastrado.` });
      return { ...base, status: "sem_codigo" };
    }
    if (list.length > 1) {
      notices.push({ poloId: p.id, code: "repeated_polo", message: `Há ${list.length} planilhas diferentes do polo ${p.name} neste envio: escolha só uma. Nenhuma foi importada.` });
      return { ...base, status: "repetido" };
    }
    // no spreadsheet chosen now: the relation already imported in the month is the polo's spreadsheet (the same as the list of the polos above)
    const none = p.imported ? "carregada" : "sem_planilha";
    if (!base.selected) {
      if (one) notices.push({ fileName: one.fileName, poloId: p.id, code: "polo_not_selected", message: `O polo ${p.name} não está marcado para envio neste mês: a planilha não será importada.` });
      return { ...base, status: one ? "nao_selecionado" : none };
    }
    if (!one) return { ...base, status: none };
    uploads.push({ poloId: p.id, fileName: one.fileName, body: payloadOf(one) });
    return { ...base, status: "pronto" };
  });
  return { polos: lines, uploads, notices };
};
