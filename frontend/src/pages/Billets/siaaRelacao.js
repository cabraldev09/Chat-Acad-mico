import * as XLSX from "xlsx";

// THE READER OF THE SIAA "RELAÇÃO DE ALUNOS MATRICULADOS POR POLO" (WACDREL19), ESP-021 item 2A.
// The spreadsheet is read HERE, in the browser, and never goes to the server (decision of 04/12; SEGURANCA U-01, U-03, U-04):
//   - what leaves the browser is only JSON in the format of the import of the Construtor (POST /billets/cycles/:month/:poloId/statuses):
//     { siaaCode, semester, fileSha256, rows: [{ rgm, status, statusCode, name, phone, email }] }. NOTHING ELSE: no CPF, no file;
//   - the CPF is read only to warn about one student with 2 RGMs in the same file, then dropped;
//   - the errors and warnings say the line and the column, NEVER the value of a cell (a name, a CPF, a phone).
// One file per polo. A client may have 1 polo or many: several files are read at once, each polo is found by the title of its file, and the
// admin selects which polos go into the cycle (planImport). A polo not selected sends nothing.
// Formats of the SIAA: .xlsx, .xlsm ("Planilha Habilitada": only the values are read, a macro is never run) and HTML saved as .xls. NOT CSV.

export const LIMITS = { bytes: 5 * 1024 * 1024, rows: 5000 };
// the keys the server accepts in each row (it refuses anything else, e.g. cpf)
export const ROW_KEYS = ["rgm", "status", "statusCode", "name", "phone", "email"];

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

// "0 - Em Curso" -> code "0"; "Formado" -> no code. The text goes as it came (the server splits and counts it).
export const splitStatus = v => {
  const status = cellText(v);
  const m = /^(\d+)\s*-\s*\S/.exec(status);
  return { status, statusCode: m ? m[1] : "" };
};

const colName = i => XLSX.utils.encode_col(i);

// ---- one file

const TITLE = /Polo:\s*(\d+)\s*-\s*(.*?)\s+(\d{4}\/[12])\b/i;
const HEADERS = { nome: "name", rgm: "rgm", cpf: "cpf", situacao: "status", "fone.cel": "phone", email: "email" };

// The rows of the first sheet (values only: no formula, no macro, no style). Throws a { code, message } for a file that is not a spreadsheet.
const sheetRows = bytes => {
  let wb;
  try {
    wb = XLSX.read(bytes, { type: "array", cellFormula: false, cellHTML: false, cellStyles: false, bookVBA: false, bookFiles: false, sheetRows: LIMITS.rows + 50 });
  } catch (e) {
    throw fail("not_spreadsheet", "O arquivo não é uma planilha do SIAA (Excel ou HTML).");
  }
  const ws = wb && wb.SheetNames && wb.SheetNames.length ? wb.Sheets[wb.SheetNames[0]] : null;
  if (!ws) throw fail("not_spreadsheet", "O arquivo não tem nenhuma aba com dados.");
  return XLSX.utils.sheet_to_json(ws, { header: 1, raw: true, defval: "", blankrows: true });
};

// Reads one WACDREL19. Returns { ok: true, siaaCode, poloName, semester, fileSha256, rows, lines, summary, warnings }
// or { ok: false, error: { code, message, line?, column? } }. `rows` are ready for the server; `lines[i]` is the line of rows[i] in the spreadsheet
// (only in the browser: to show where a line the server refused is).
export const readRelacao = async (bytes, { fileName = "" } = {}) => {
  const base = { fileName };
  if (!bytes || !bytes.length) return { ...base, ok: false, error: fail("empty_file", "O arquivo está vazio.") };
  if (bytes.length > LIMITS.bytes) return { ...base, ok: false, error: fail("too_big", "A planilha passa de 5 MB.") };
  const kind = fileKind(bytes);
  if (!kind) return { ...base, ok: false, error: fail("not_spreadsheet", "O arquivo não é uma planilha do SIAA (Excel ou HTML).") };
  const fileSha256 = await sha256Hex(bytes);
  let raw;
  try {
    raw = sheetRows(bytes);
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
      if (hit) title = { siaaCode: hit[1], poloName: hit[2].trim(), semester: hit[3] };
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
  const missing = ["status"].filter(k => col[k] === undefined);
  if (missing.length) return { ...base, fileSha256, ok: false, error: fail("no_status_column", "A coluna Situacao não está no cabeçalho.", { line: headerAt + 1 }) };

  const rows = [];
  const lines = [];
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
    const rgm = digitsOf(r[col.rgm]);
    if (!rgm) { warnings.ignoredLines.push(line); continue; }
    if (rows.length >= LIMITS.rows) return { ...base, fileSha256, ok: false, error: fail("too_many_rows", `A planilha passa de ${LIMITS.rows} alunos.`, { line }) };
    if (seenRgm.has(rgm)) { warnings.repeatedRgmLines.push([seenRgm.get(rgm), line]); continue; }
    seenRgm.set(rgm, line);

    const { status, statusCode } = splitStatus(r[col.status]);
    const name = cellText(r[col.name]).slice(0, 120);
    const phone = col.phone === undefined ? "" : normalizePhone(r[col.phone]);
    const email = col.email === undefined ? "" : normalizeEmail(r[col.email]);
    if (!status) warnings.noStatusLines.push(line);
    if (col.phone !== undefined && !phone) warnings.invalidPhoneLines.push(line);
    if (!email) warnings.noEmailLines.push(line);
    byStatus[status || ""] = (byStatus[status || ""] || 0) + 1;

    // the CPF stays in this function: only to find one student with 2 RGMs in the file (then it is gone)
    if (col.cpf !== undefined) {
      const cpf = digitsOf(r[col.cpf]);
      if (cpf) {
        const key = cpf.padStart(11, "0");
        if (byCpf.has(key)) byCpf.get(key).push(line);
        else byCpf.set(key, [line]);
      }
    }
    rows.push({ rgm, status, statusCode, name, phone, email });
    lines.push(line);
  }
  if (totalAt < 0) return { ...base, fileSha256, ok: false, error: fail("no_total", "A linha Total do fim da planilha não foi encontrada: o arquivo pode estar cortado.") };
  byCpf.forEach(ls => { if (ls.length > 1) warnings.sameCpfLines.push(ls); });
  if (declaredTotal != null && declaredTotal !== rows.length) warnings.totalMismatch = true;

  return {
    ...base,
    ok: true,
    siaaCode: title.siaaCode,
    poloName: title.poloName,
    semester: title.semester,
    fileSha256,
    rows,
    lines,
    summary: { students: rows.length, ignored: warnings.ignoredLines.length, byStatus, invalidPhone: warnings.invalidPhoneLines.length, noEmail: warnings.noEmailLines.length, sameCpf: warnings.sameCpfLines.length },
    warnings,
  };
};

// ---- many files and the polos of the client

// Puts the files read (readRelacao) against the polos of the client and the selection of the admin. A file is imported only when: its polo is a
// polo of THIS client, with a SIAA code; that polo is selected; the semester is the cycle's; and it is the only file of that polo (an identical
// copy, like the "- Copia.xlsx" of the remote Excel, is dropped with a notice; two different files of the same polo import neither).
// Already imported in the cycle (same polo + semester, or the same SHA-256) -> repeated, not sent.
// Returns { polos: [...one line per polo of the client], uploads: [{ poloId, body }], notices: [{ fileName?, poloId?, code, message }] }.
export const planImport = ({ files = [], polos = [], selectedPoloIds = [], semester = "", imported = [] }) => {
  const selected = new Set(selectedPoloIds.map(String));
  const notices = [];
  const byCode = new Map();
  polos.forEach(p => { const c = String(p.siaaCode || "").trim(); if (c) byCode.set(c, p); });
  const importedKey = new Set(imported.map(i => `${i.poloId}|${i.semester}`));
  const importedSha = new Set(imported.map(i => i.fileSha256).filter(Boolean));

  const perPolo = new Map(); // poloId -> files read for it
  files.forEach(f => {
    if (!f.ok) { notices.push({ fileName: f.fileName, code: f.error.code, message: f.error.message, line: f.error.line, column: f.error.column }); return; }
    const polo = byCode.get(f.siaaCode);
    if (!polo) { notices.push({ fileName: f.fileName, code: "other_client_polo", message: "A planilha é de um polo que não é deste cliente: não será importada." }); return; }
    if (semester && f.semester !== semester) { notices.push({ fileName: f.fileName, poloId: polo.id, code: "other_semester", message: `A planilha é do semestre ${f.semester}, e o ciclo é de ${semester}: não será importada.` }); return; }
    if (f.rows.length === 0) { notices.push({ fileName: f.fileName, poloId: polo.id, code: "no_students", message: "A planilha não tem nenhum aluno (0 alunos): nada a importar." }); return; }
    if (importedSha.has(f.fileSha256) || importedKey.has(`${polo.id}|${f.semester}`)) { notices.push({ fileName: f.fileName, poloId: polo.id, code: "already_imported", message: "Este polo já tem a planilha deste semestre importada no ciclo: repetida, não será importada." }); return; }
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
    const base = { id: p.id, name: p.name, siaaCode: code, selected: false, fileName: list.length === 1 ? list[0].fileName : null, students: list.length === 1 ? list[0].rows.length : 0 };
    if (!code) {
      notices.push({ poloId: p.id, code: "polo_without_siaa_code", message: `O polo ${p.name} não tem código SIAA: fica fora do ciclo até o código ser cadastrado.` });
      return { ...base, status: "sem_codigo" };
    }
    if (list.length > 1) {
      notices.push({ poloId: p.id, code: "repeated_polo", message: `Há ${list.length} planilhas diferentes do polo ${p.name}: envie só uma. Nenhuma foi importada.` });
      return { ...base, status: "repetido" };
    }
    if (!selected.has(id)) return { ...base, status: list.length ? "nao_selecionado" : "sem_planilha" };
    if (!list.length) return { ...base, selected: true, status: "sem_planilha" };
    const f = list[0];
    uploads.push({ poloId: p.id, fileName: f.fileName, lines: f.lines, body: { siaaCode: f.siaaCode, semester: f.semester, fileSha256: f.fileSha256, rows: f.rows.map(r => ({ ...r })) } });
    return { ...base, selected: true, status: "pronto" };
  });
  return { polos: lines, uploads, notices };
};

// the spreadsheet line of a line the server refused (it answers the index of the row sent + 2)
export const sheetLineOf = (upload, serverLine) => (upload && upload.lines ? upload.lines[Number(serverLine) - 2] : undefined) || null;

// ---- CSV exported by the Boletos area (SEGURANCA U-06): a cell that starts with = + - @ (or a tab / carriage return) cannot become a formula
export const csvCell = v => {
  let t = v == null ? "" : String(v);
  if (/^[=+\-@\t\r]/.test(t)) t = `'${t}`;
  return /[";\n\r,]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t;
};
export const toCsv = (header, rows) => [header, ...rows].map(r => r.map(csvCell).join(";")).join("\r\n");

// where the column is, for a message ("coluna C")
export const columnLabel = i => (i == null ? "" : colName(i));
