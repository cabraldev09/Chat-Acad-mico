import { ParseRules } from "./Settings";

// ESP-021, Parte 1: what the CRM accepts as a slip and what it reads in it. Never a PDF with JavaScript, an embedded file or an action that
// opens something (SEGURANCA): it is refused before being kept.
export const MAX_PDF_BYTES = 2 * 1024 * 1024;
export const MAX_FILES_PER_IMPORT = 1000;

const RISKY = /\/(JavaScript|JS|EmbeddedFile|EmbeddedFiles|Launch|RichMedia|XFA)\b/;
export const pdfProblem = (bytes: Buffer): string | null => {
  if (!bytes || !bytes.length) return "arquivo vazio";
  if (bytes.length > MAX_PDF_BYTES) return "maior que 2 MB";
  if (bytes.slice(0, 5).toString("latin1") !== "%PDF-") return "não é um PDF";
  // the names of the PDF objects are plain text even in a compressed file (only the streams are compressed)
  if (RISKY.test(bytes.toString("latin1"))) return "PDF com JavaScript, anexo ou ação embutida";
  return null;
};

// the RGM as it is compared: only letters and digits
export const normRgm = (s: string | null | undefined): string => String(s || "").replace(/[^0-9A-Za-z]/g, "").toUpperCase();
// "1.234,56" → 123456
export const centsOf = (s: string): number | null => {
  const m = String(s || "").trim().match(/^([0-9]{1,3}(?:\.[0-9]{3})*|[0-9]+),([0-9]{2})$/);
  if (!m) return null;
  return Number(m[1].replace(/\./g, "")) * 100 + Number(m[2]);
};
// "10/01/2027" → "2027-01-10" (a real date only)
export const isoOf = (s: string): string | null => {
  const m = String(s || "").match(/^([0-3][0-9])\/([01][0-9])\/([0-9]{4})$/);
  if (!m) return null;
  const iso = `${m[3]}-${m[2]}-${m[1]}`;
  const d = new Date(`${iso}T12:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === iso ? iso : null;
};

export interface Reading { rgm: string | null; amountCents: number | null; dueDate: string | null }
export const readBillet = (text: string, rules: ParseRules): Reading => {
  const flat = String(text || "").replace(/\s+/g, " ");
  const first = (rule: string): string | null => {
    try { return (flat.match(new RegExp(rule, "i")) || [])[1] || null; } catch (e) { return null; }
  };
  const rgm = normRgm(first(rules.rgm));
  return { rgm: rgm.length >= 3 ? rgm : null, amountCents: centsOf(first(rules.amount) || ""), dueDate: isoOf(first(rules.due) || "") };
};

// the text of the PDF (pdf.js); a PDF of an image has no text and is checked by hand
export const textOfPdf = async (bytes: Buffer): Promise<string> => {
  try {
    const { pdfText } = await import("../../analysis/services/pdf/parser");
    return await pdfText(bytes, 3);
  } catch (e) {
    return "";
  }
};

// the RGM the name of the file suggests ("12345678.pdf"): only a hint, the RGM read in the PDF prevails
export const rgmOfFileName = (name: string): string | null => {
  const base = String(name || "").split(/[\\/]/).pop() || "";
  const m = base.match(/^([0-9A-Za-z.\-]{3,30})\.pdf$/i);
  const r = m ? normRgm(m[1]) : "";
  return r.length >= 3 ? r : null;
};

// ---- the check (Parte 1, item 6): pure, so the rules are tested without a database
export type CheckStatus = "ok" | "conferir" | "bloqueado";
export interface CheckInput {
  reading: Reading;
  cycleMonth: string; // AAAA-MM
  cyclePoloId: number;
  // the PDF is the same file as another slip already kept (SHA-256)
  duplicate: boolean;
  // the student whose RGM the PDF carries (any polo), and whether that student is on the list of the month (active, status imported)
  owner: { id: number; poloId: number | null; active: boolean } | null;
  // the student the name of the file points to, when it is not the same as the owner
  fileOwnerId?: number | null;
}
const nextMonth = (m: string): string => {
  const [y, mm] = m.split("-").map(Number);
  return mm === 12 ? `${y + 1}-01` : `${y}-${String(mm + 1).padStart(2, "0")}`;
};
export const checkBillet = (i: CheckInput): { status: CheckStatus; reason: string | null } => {
  if (i.duplicate) return { status: "bloqueado", reason: "PDF repetido: o mesmo arquivo já está em outro boleto" };
  if (i.owner && i.owner.poloId !== i.cyclePoloId) return { status: "bloqueado", reason: "o RGM do PDF é de um aluno de outro polo" };
  if (i.owner && i.fileOwnerId && i.fileOwnerId !== i.owner.id) return { status: "bloqueado", reason: "o PDF é de outro aluno: o nome do arquivo indica um RGM e o PDF traz outro" };
  const missing = [!i.reading.rgm && "RGM", !i.reading.amountCents && "valor", !i.reading.dueDate && "vencimento"].filter(Boolean);
  if (missing.length) return { status: "conferir", reason: `não li ${missing.join(", ")} no PDF` };
  if (!i.owner) return { status: "conferir", reason: "o RGM do PDF não é de nenhum aluno cadastrado" };
  if (!i.owner.active) return { status: "conferir", reason: "o aluno não está na lista de ativos do mês" };
  if ((i.reading.amountCents || 0) <= 0) return { status: "conferir", reason: "valor zerado" };
  const dueMonth = String(i.reading.dueDate).slice(0, 7);
  if (dueMonth !== i.cycleMonth && dueMonth !== nextMonth(i.cycleMonth)) return { status: "conferir", reason: "vencimento fora do mês do ciclo e do seguinte" };
  return { status: "ok", reason: null };
};
