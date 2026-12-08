import AppError from "../../errors/AppError";
import LeadFieldDef from "../../models/LeadFieldDef";
import CrmListItem from "../../models/CrmListItem";
import { CRM_OPTIONS } from "./crmOptions";

// The fields the management adds to the lead and the lists it edits (reasons of loss, sources). A field has a stable code
// (what the lead records, the API and the imports use) and a type that decides what a value may be. A field may be
// required to enter some stages: moving the lead there by hand without it is refused, and the screen asks for it.

export const FIELD_TYPES = ["text", "number", "date", "select", "multi", "bool", "phone", "url", "currency"] as const;
export type FieldType = typeof FIELD_TYPES[number];
export const LISTS = ["lostReasons", "sources"] as const;
export type ListName = typeof LISTS[number];
const MAX_TEXT = 500;

export const activeDefs = (): Promise<LeadFieldDef[]> =>
  LeadFieldDef.findAll({ where: { active: true }, order: [["position", "ASC"], ["id", "ASC"]] });

// a code from a name: "Já tem graduação?" -> "ja_tem_graduacao"
export const codeOf = (name: string): string =>
  String(name || "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 40);

// "R$ 1.234,56" / "1234,56" -> 1234.56; "1.500" (thousands) -> 1500; "99.9" -> 99.9; anything else -> NaN
const moneyOf = (raw: string): number => {
  const s = raw.replace(/R\$/i, "").replace(/\s/g, "");
  if (!/^\d[\d.,]*$/.test(s)) return NaN;
  if (s.includes(",")) return /^\d{1,3}(\.\d{3})*,\d{1,2}$|^\d+,\d{1,2}$/.test(s) ? Number(s.replace(/\./g, "").replace(",", ".")) : NaN;
  if (/^\d{1,3}(\.\d{3})+$/.test(s)) return Number(s.replace(/\./g, ""));
  return /^\d+(\.\d{1,2})?$/.test(s) ? Number(s) : NaN;
};

const isEmpty = (v: any): boolean => v === undefined || v === null || v === "" || (Array.isArray(v) && v.length === 0);

// one value checked against its field; throws ERR_LEAD_FIELD_INVALID (with the field) when it does not fit
export const cleanValue = (def: { code: string; name: string; type: string; options?: string[] }, raw: any): any => {
  if (isEmpty(raw)) return null;
  const bad = () => new AppError("ERR_LEAD_FIELD_INVALID", 400, { field: def.code, name: def.name });
  const options = Array.isArray(def.options) ? def.options : [];
  switch (def.type) {
    case "number": {
      const n = typeof raw === "number" ? raw : Number(String(raw).replace(/\./g, "").replace(",", "."));
      if (!Number.isFinite(n)) throw bad();
      return n;
    }
    // money in reais: a number with two decimals ("R$ 1.234,56", "1234,5", "99.9" or a number); never negative
    case "currency": {
      const n = typeof raw === "number" ? raw : moneyOf(String(raw));
      if (!Number.isFinite(n) || n < 0 || n > 1e12) throw bad();
      return Math.round(n * 100) / 100;
    }
    case "date": {
      const s = String(raw).slice(0, 10);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(s) || Number.isNaN(new Date(`${s}T12:00:00Z`).getTime())) throw bad();
      return s;
    }
    case "bool":
      if (raw === true || raw === "true" || raw === "sim" || raw === 1 || raw === "1") return true;
      if (raw === false || raw === "false" || raw === "nao" || raw === "não" || raw === 0 || raw === "0") return false;
      throw bad();
    case "select": {
      const s = String(raw);
      if (!options.includes(s)) throw bad();
      return s;
    }
    case "multi": {
      const list = (Array.isArray(raw) ? raw : String(raw).split(",")).map(x => String(x).trim()).filter(Boolean);
      if (list.some(x => !options.includes(x))) throw bad();
      return [...new Set(list)];
    }
    case "phone": {
      const digits = String(raw).replace(/\D/g, "");
      if (digits.length < 10 || digits.length > 13) throw bad();
      return digits;
    }
    case "url": {
      const s = String(raw).trim();
      if (!/^https?:\/\/[^\s]+\.[^\s]+$/i.test(s) || s.length > MAX_TEXT) throw bad();
      return s;
    }
    default: {
      const s = String(raw).trim();
      if (s.length > MAX_TEXT) throw bad();
      return s || null;
    }
  }
};

// the new values merged over the ones the lead has (unknown codes are ignored; an empty value removes the field)
export const mergeCustomFields = (current: Record<string, any> | null | undefined, input: Record<string, any>, defs: LeadFieldDef[]): Record<string, any> => {
  const out: Record<string, any> = { ...(current || {}) };
  if (!input || typeof input !== "object" || Array.isArray(input)) return out;
  const byCode = new Map(defs.map(d => [d.code, d]));
  Object.entries(input).forEach(([code, raw]) => {
    const def = byCode.get(code);
    if (!def) return;
    const v = cleanValue(def, raw);
    if (v === null) delete out[code];
    else out[code] = v;
  });
  return out;
};

// Fills only the custom fields that are still empty (an import, what the AI agent found out): a value of the team is never replaced. A value
// that does not fit its field is left out and its field named in `invalid`; unknown codes are ignored.
export const fillEmptyFields = (
  current: Record<string, any> | null | undefined,
  input: Record<string, any> | null | undefined,
  defs: Array<{ code: string; name: string; type: string; options?: string[] }>
): { values: Record<string, any>; changed: string[]; invalid: string[] } => {
  const values: Record<string, any> = { ...(current && typeof current === "object" ? current : {}) };
  const changed: string[] = [];
  const invalid: string[] = [];
  if (!input || typeof input !== "object" || Array.isArray(input)) return { values, changed, invalid };
  defs.forEach(def => {
    const raw = input[def.code];
    if (isEmpty(raw) || (typeof raw === "string" && !raw.trim()) || !isEmpty(values[def.code])) return;
    try {
      const v = cleanValue(def, raw);
      if (v === null) return;
      values[def.code] = v;
      changed.push(def.code);
    } catch (e) {
      invalid.push(def.name);
    }
  });
  return { values, changed, invalid };
};

// the fields still missing for the lead to enter this stage
export const missingForStage = (values: Record<string, any> | null | undefined, stageId: number, defs: LeadFieldDef[]): Array<{ code: string; name: string }> =>
  defs
    .filter(d => (d.requiredStageIds || []).map(Number).includes(Number(stageId)))
    .filter(d => isEmpty((values || {})[d.code]))
    .map(d => ({ code: d.code, name: d.name }));

// the items of a list the screens offer (active, in order); the list of the code while the table is empty
export const listValues = async (list: ListName, all = false): Promise<string[]> => {
  const items = await CrmListItem.findAll({ where: all ? { list } : { list, active: true }, order: [["position", "ASC"], ["id", "ASC"]] });
  if (!items.length && !all) return [...(CRM_OPTIONS as any)[list]];
  return items.map(i => i.value);
};
