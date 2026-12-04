import api from "../../services/api";

// ESP-021, Parte 1 (2A): the relation of the SIAA (WACDREL19) is read IN THE BROWSER and only JSON goes to the server. The reader of the
// spreadsheet (xlsx/xlsm/HTML .xls, with the checks of the title, the header, "Total", the copy, the CPF and the mobile) is the module of the
// Construtor 2 (siaaRelacao.js): it plugs in here as `readRelation(file, { siaaCode, term })` and returns the payload below. The CPF never goes in the payload and no file is sent.
//
// POST /billets/cycles/:month/:poloId/statuses (JSON only)
// { siaaCode: "1893", term: "2026/2", fileSha256: "<64 hex>", replace?: true,
//   rows: [{ line: 4, rgm: "900001", name: "...", phone: "+5511900000001" | "", email: "..." | "", statusCode: "0", statusText: "Em Curso" }] }
// Any other key (e.g. "cpf" or "semester") → 400. The server checks again the polo (selected in the month), the semester of the cycle, the
// RGM, the mobile, the e-mail, the copy and the limit. The answer: counts, `errors: [{ line, code }]` (lines refused) and
// `warnings: [{ line, code }]` (lines written with a remark), where `line` is the line the reader sent. Contract:
// Shared/tecnologia/contrato_importacao_boletos.md (docs/BOLETOS.md).
// the reader (pages/Billets/siaaRelacao.js): readRelation(file, { siaaCode, term }) -> the body above, or an Error with a message for the admin
export { readRelation } from "./siaaRelacao";

export const sendRelation = async (month, poloId, payload, replace = false) => {
  const { data } = await api.post(`/billets/cycles/${month}/${poloId}/statuses`, replace ? { ...payload, replace: true } : payload);
  return data;
};

// the summary of the import, counts only
export const relationSummary = (s) => [
  `${s.read} aluno(s) lido(s)`, `${s.active} ativo(s)`, `${s.created} novo(s) no CRM`, `${s.updated} atualizado(s)`,
  `${s.invalidPhone} celular(es) inválido(s)`, `${s.noEmail} sem e-mail`, `${s.ignored} linha(s) ignorada(s)`,
  s.movedPolo ? `${s.movedPolo} mudaram de polo` : null,
  s.divergences && s.divergences.length ? `${s.divergences.length} divergência(s) de contato (linhas ${s.divergences.map((d) => d.line).join(", ")})` : null,
  s.errors && s.errors.length ? `${s.errors.length} linha(s) recusada(s) (linhas ${s.errors.map((e) => e.line).join(", ")})` : null,
].filter(Boolean).join(" · ");

// SEGURANCA U-06: a cell that starts with = + - @ goes out with a single quote before it (a spreadsheet never runs it as a formula)
export const csvCell = (v) => {
  let t = v === null || v === undefined ? "" : String(v);
  if (/^[=+\-@\t\r]/.test(t)) t = `'${t}`;
  return /[";\n\r]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t;
};
export const toCsv = (rows) => `\uFEFF${rows.map((r) => r.map(csvCell).join(";")).join("\r\n")}\r\n`;
