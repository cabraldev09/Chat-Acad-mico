import { Op } from "sequelize";

import AppError from "../../errors/AppError";
import { normalizeEmail } from "../../helpers/Phone";
import BilletCycle from "../../models/BilletCycle";
import BilletImport from "../../models/BilletImport";
import Polo from "../../models/Polo";
import Student from "../../models/Student";
import { normRgm } from "./Parse";

// ESP-021, Parte 1 (2A): the relation of the SIAA (WACDREL19) of one polo, read IN THE BROWSER (the reader module of the screen). Only JSON
// reaches here: the polo code and the semester of the title, the SHA-256 of the file and, per student, the RGM, the name, the mobile, the
// e-mail and the status. The CPF never leaves the browser and no file comes. The server trusts nothing of the browser: it checks again the
// keys, the polo, the semester, each RGM, mobile and e-mail, the copy and the limit. Errors and the summary carry line numbers and counts,
// never the value of a cell (SEGURANCA U-03).
export const MAX_RELATION_ROWS = 5000;
export const RELATION_KEYS = ["siaaCode", "term", "fileSha256", "replace", "rows"] as const;
export const ROW_KEYS = ["line", "rgm", "name", "phone", "email", "statusCode", "statusText", "status"] as const;

export interface RelationRow { line?: unknown; rgm?: unknown; name?: unknown; phone?: unknown; email?: unknown; statusCode?: unknown; statusText?: unknown; status?: unknown }
export interface RelationBody { siaaCode?: unknown; term?: unknown; fileSha256?: unknown; replace?: unknown; rows?: unknown }

// pure: a key outside the list refuses the whole body (e.g. "cpf"): the name of the key, never its value
export const keysProblem = (body: unknown): string | null => {
  if (!body || typeof body !== "object" || Array.isArray(body)) return "corpo";
  const extra = Object.keys(body as object).find(k => !(RELATION_KEYS as readonly string[]).includes(k));
  if (extra) return extra.slice(0, 40);
  const rows = (body as RelationBody).rows;
  if (!Array.isArray(rows)) return null;
  for (const r of rows) {
    if (!r || typeof r !== "object" || Array.isArray(r)) return "linha";
    const bad = Object.keys(r).find(k => !(ROW_KEYS as readonly string[]).includes(k));
    if (bad) return bad.slice(0, 40);
  }
  return null;
};

// pure: "0 - Em Curso" → { code: "0", text: "Em Curso" }; without the pattern → no code, the whole text
export const splitStatus = (raw: unknown): { code: string; text: string } => {
  const v = String(raw ?? "").replace(/\s+/g, " ").trim();
  const m = v.match(/^([0-9A-Za-z]{1,10})\s*-\s*(.+)$/);
  return m ? { code: m[1], text: m[2].trim().slice(0, 60) } : { code: "", text: v.slice(0, 60) };
};

// pure: the mobile of the relation. 10 or 11 digits = area code + number → +55 + digits; 12 or 13 digits starting with 55 → + digits;
// anything else = invalid (a pending item, never a guess). A number of Excel ("69999990000.0") loses only the decimal zeros.
export const siaaPhone = (raw: unknown): { phone: string | null; invalid: boolean } => {
  let v = String(raw ?? "").trim();
  if (!v) return { phone: null, invalid: true };
  if (/^\d+\.0+$/.test(v)) v = v.replace(/\.0+$/, "");
  if (/e\+?\d+$/i.test(v)) {
    // scientific notation: only when it is a whole number with every digit kept
    const n = Number(v);
    v = Number.isSafeInteger(n) ? String(n) : "";
  }
  const d = v.replace(/\D/g, "");
  if (d.length === 10 || d.length === 11) return { phone: `+55${d}`, invalid: false };
  if ((d.length === 12 || d.length === 13) && d.startsWith("55")) return { phone: `+${d}`, invalid: false };
  return { phone: null, invalid: true };
};

const digitsOf = (v: string | null | undefined): string => String(v || "").replace(/\D/g, "");
const isTerm = (v: unknown): v is string => typeof v === "string" && /^20[0-9]{2}\/[12]$/.test(v);
const clean = (v: unknown, max: number): string => String(v ?? "").replace(/\s+/g, " ").trim().slice(0, max);

export interface RelationSummary {
  read: number; ignored: number; byStatus: Record<string, number>; active: number; created: number; updated: number;
  invalidPhone: number; noEmail: number; noStatus: number; divergences: Array<{ line: number; field: "celular" | "e-mail" }>;
  lines: Array<{ line: number; result: string }>; replaced: boolean;
}

export const importRelation = async (cycle: BilletCycle, body: RelationBody, userId: number): Promise<RelationSummary> => {
  const bad = keysProblem(body);
  if (bad) throw new AppError("ERR_BILLET_IMPORT_FIELDS", 400, { detail: bad });
  if (cycle.status !== "aberto") throw new AppError("ERR_BILLET_CYCLE_CLOSED", 409);
  const polo = await Polo.findByPk(cycle.poloId, { attributes: ["id", "siaaCode"] });
  if (!polo || !polo.siaaCode) throw new AppError("ERR_BILLET_POLO_NO_SIAA_CODE", 409);
  const siaaCode = clean(body.siaaCode, 20);
  // the relation of another polo is refused whole: nothing is written
  if (siaaCode !== polo.siaaCode) throw new AppError("ERR_BILLET_IMPORT_POLO", 400, { detail: siaaCode ? `a planilha é do polo ${siaaCode}` : "sem o código do polo" });
  if (!isTerm(body.term)) throw new AppError("ERR_BILLET_IMPORT_TERM", 400);
  const fileSha256 = String(body.fileSha256 || "").toLowerCase();
  if (!/^[a-f0-9]{64}$/.test(fileSha256)) throw new AppError("ERR_BILLET_IMPORT_SHA", 400);
  const rows = body.rows as RelationRow[];
  if (!Array.isArray(rows) || !rows.length) throw new AppError("ERR_BILLET_STATUS_EMPTY", 400);
  if (rows.length > MAX_RELATION_ROWS) throw new AppError("ERR_BILLET_STATUS_TOO_MANY", 400);

  // the copy the remote Excel makes (same file) or the same polo and semester again: refused, unless "substituir" (recorded)
  const previous = await BilletImport.findOne({ where: { cycleId: cycle.id, [Op.or]: [{ term: body.term }, { fileSha256 }] } as any, order: [["id", "DESC"]] });
  if (previous && body.replace !== true) throw new AppError("ERR_BILLET_IMPORT_REPEATED", 409);

  const { activeStatuses, statusMatches } = await import("./Settings");
  const statuses = await activeStatuses();
  const out: RelationSummary = { read: 0, ignored: 0, byStatus: {}, active: 0, created: 0, updated: 0, invalidPhone: 0, noEmail: 0, noStatus: 0, divergences: [], lines: [], replaced: !!previous };
  const rgms = [...new Set(rows.map(r => normRgm(String(r?.rgm ?? ""))).filter(r => r.length >= 3))];
  const existing = rgms.length ? await Student.findAll({ where: { rgm: { [Op.ne]: null } } as any }) : [];
  const byRgm = new Map(existing.map(s => [normRgm(s.rgm), s]));
  const now = new Date();
  const seen = new Set<string>();
  for (let i = 0; i < rows.length; i += 1) {
    const r = rows[i] || {};
    const line = Number.isInteger(Number(r.line)) && Number(r.line) > 0 ? Number(r.line) : i + 1;
    const rgm = normRgm(String(r.rgm ?? ""));
    if (rgm.length < 3 || rgm.length > 20) { out.ignored += 1; out.lines.push({ line, result: "sem RGM válido (ignorada)" }); continue; }
    if (seen.has(rgm)) { out.ignored += 1; out.lines.push({ line, result: "RGM repetido na planilha (ignorada)" }); continue; }
    seen.add(rgm);
    const st = r.statusCode !== undefined || r.statusText !== undefined ? { code: clean(r.statusCode, 10), text: clean(r.statusText, 60) } : splitStatus(r.status);
    const label = st.code && st.text ? `${st.code} - ${st.text}` : st.text || st.code || "";
    const phone = siaaPhone(r.phone);
    const email = normalizeEmail(clean(r.email, 120));
    const name = clean(r.name, 120);
    const found = byRgm.get(rgm);
    // a new RGM without a name is ignored before anything is counted
    if (!found && !name) { out.ignored += 1; out.lines.push({ line, result: "RGM novo sem nome (ignorada)" }); continue; }
    out.read += 1;
    if (label) out.byStatus[label] = (out.byStatus[label] || 0) + 1;
    else { out.noStatus += 1; out.lines.push({ line, result: "sem situação" }); }
    if (phone.invalid) { out.invalidPhone += 1; out.lines.push({ line, result: "celular inválido" }); }
    if (!email) out.noEmail += 1;
    const active = !!label && statusMatches(statuses, st.code, st.text);
    if (active) out.active += 1;
    const siaa = label ? { siaaStatusCode: st.code || null, siaaStatusText: st.text || null, siaaTerm: body.term, siaaStatusAt: now, siaaStatusMonth: cycle.month, financeActiveOverride: null, financeOverrideBy: null, financeOverrideAt: null, financeOverrideNote: null } : {};
    if (found) {
      // the status, the polo and the semester follow the relation; the mobile and the e-mail only fill what is empty (a difference is shown)
      const patch: Record<string, unknown> = { ...siaa, poloId: cycle.poloId };
      if (phone.phone) {
        if (!digitsOf(found.phone)) patch.phone = phone.phone;
        else if (digitsOf(found.phone) !== digitsOf(phone.phone)) out.divergences.push({ line, field: "celular" });
      }
      if (email) {
        if (!found.email) patch.email = email;
        else if (String(found.email).trim().toLowerCase() !== email) out.divergences.push({ line, field: "e-mail" });
      }
      found.set(patch as any);
      // eslint-disable-next-line no-await-in-loop
      await found.save();
      out.updated += 1;
    } else {
      // a new student of the relation: no access to the portal is sent (accessSentAt untouched, no e-mail, no message)
      // eslint-disable-next-line no-await-in-loop
      const created = await Student.create({ name, rgm, poloId: cycle.poloId, phone: phone.phone, email, ...siaa } as any);
      byRgm.set(rgm, created);
      out.created += 1;
    }
  }
  await BilletImport.create({ cycleId: cycle.id, poloId: cycle.poloId, siaaCode, term: body.term, fileSha256, summary: { ...out, lines: out.lines.slice(0, 500) }, replacesId: previous ? previous.id : null, userId } as any);
  await cycle.update({ statusImportedAt: now });
  const { refreshChecksOf } = await import("./Cycle");
  await refreshChecksOf(cycle);
  return { ...out, lines: out.lines.slice(0, 500) };
};
