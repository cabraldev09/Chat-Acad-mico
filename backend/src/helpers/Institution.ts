import { AsyncLocalStorage } from "async_hooks";
import { Op } from "sequelize";

import { getSetting } from "./AppSettings";
import { companyNow } from "./Company";

// The universities of the group. One is the default (isDefault): everything that does not say another one belongs to it. A conversation
// takes the university of the number it came through; a lead, the one of its conversation (or of the form / affiliate link). The texts,
// the brand and the settings follow the university of the conversation, falling back to the default one and to the global settings.

// The name the assistant speaks for when nothing says otherwise (Configurações → Geral): kept in memory (loaded at start, refreshed on save)
// Without a name chosen: the name of the company of the installation (helpers/Company), else a neutral phrase that fits the texts
// ("assistente virtual da nossa instituição"). The installation that existed before has its name saved as a setting.
export const DEFAULT_INSTITUTION = "nossa instituição";
let cached = "";
// inside the work of one conversation (withInstitutionOf), the name is the one of the university of that conversation: every text and
// prompt that says institutionName() follows it with no change of its own
const scope = new AsyncLocalStorage<{ id: number | null; name: string }>();
export const institutionName = (): string => scope.getStore()?.name || cached || companyNow().name || DEFAULT_INSTITUTION;
// the university of the conversation being worked on (null outside one, or with one university only)
export const currentInstitutionId = (): number | null => scope.getStore()?.id || null;
export const setInstitution = (value: string | null | undefined): void => {
  cached = String(value || "").replace(/\s+/g, " ").trim().slice(0, 80);
};
export const loadInstitution = async (): Promise<void> => setInstitution(await getSetting("institution_name", ""));

// ------------------------------------------------------------------ the universities in memory (a few seconds; cleared on every change)
const TTL = 30000;
const memo = new Map<string, { at: number; value: any }>();
const remember = async <T>(key: string, compute: () => Promise<T>): Promise<T> => {
  const hit = memo.get(key);
  if (hit && Date.now() - hit.at < TTL) return hit.value as T;
  const value = await compute();
  memo.set(key, { at: Date.now(), value });
  return value;
};
export const forgetInstitutions = (): void => memo.clear();

export interface InstitutionView { id: number; name: string; shortName: string | null; slug: string | null; brandColor: string | null; site: string | null; mailFromName: string | null; mailFrom: string | null; footer: string | null; logoFile: string | null; isDefault: boolean; active: boolean }

const view = (row: any): InstitutionView | null => (row ? {
  id: row.id, name: row.name, shortName: row.shortName || null, slug: row.slug || null, brandColor: row.brandColor || null, site: row.site || null,
  mailFromName: row.mailFromName || null, mailFrom: row.mailFrom || null, footer: row.footer || null, logoFile: row.logoFile || null,
  isDefault: !!row.isDefault, active: row.active !== false
} : null);

export const allInstitutions = (): Promise<InstitutionView[]> => remember("all", async () => {
  const Institution = (await import("../models/Institution")).default;
  return (await Institution.findAll({ order: [["isDefault", "DESC"], ["name", "ASC"]] })).map(r => view(r) as InstitutionView);
});

export const defaultInstitution = async (): Promise<InstitutionView | null> => {
  const list = await allInstitutions();
  return list.find(i => i.isDefault) || list[0] || null;
};

// Rows that predate university assignment stay with the university that was the default when this feature was introduced,
// even if the operational default changes later. New records must store an explicit institutionId.
export const legacyInstitutionId = async (): Promise<number | null> => remember("legacy", async () => {
  const raw = await getSetting("legacy_institution_id", "");
  const id = Number(raw);
  if (Number.isInteger(id) && id > 0 && (await allInstitutions()).some(i => i.id === id)) return id;
  return (await defaultInstitution())?.id || null;
});

const legacyInstitution = async (): Promise<InstitutionView | null> => {
  const id = await legacyInstitutionId();
  return (id && (await allInstitutions()).find(i => i.id === id)) || (await defaultInstitution());
};

export const institutionById = async (id?: number | null): Promise<InstitutionView | null> => {
  const list = await allInstitutions();
  return (id ? list.find(i => i.id === Number(id)) : null) || (await defaultInstitution());
};

export const institutionBySlug = async (slug?: string | null): Promise<InstitutionView | null> => {
  const s = String(slug || "").toLowerCase();
  return (await allInstitutions()).find(i => i.slug === s) || null;
};

// the university of a number (its own, or the default)
export const institutionIdForWhatsapp = async (whatsappId?: number | null): Promise<number | null> => {
  const own = whatsappId ? await remember(`wa:${whatsappId}`, async () => {
    const Whatsapp = (await import("../models/Whatsapp")).default;
    const row = await Whatsapp.findByPk(whatsappId, { attributes: ["id", "institutionId"] });
    return row ? { institutionId: row.institutionId || null } : null;
  }) : null;
  if (own) return own.institutionId || (await legacyInstitutionId());
  return (await defaultInstitution())?.id || null;
};

// the university of a contact: the one of its latest conversation (else the default)
export const institutionIdForContact = async (contactId?: number | null): Promise<number | null> => {
  if (contactId) {
    const Ticket = (await import("../models/Ticket")).default;
    const t = await Ticket.findOne({ where: { contactId } as any, attributes: ["institutionId", "whatsappId"], order: [["id", "DESC"]] });
    if (t?.institutionId) return t.institutionId;
    // A ticket found with NULL is historical. Do not infer its university from a number that may have been reassigned.
    if (t) return legacyInstitutionId();
  }
  return (await defaultInstitution())?.id || null;
};

// the university of what is being talked about (a conversation, a lead), for the texts and the brand
export const institutionFor = async (ctx: { institutionId?: number | null; ticket?: any; ticketId?: number | null; lead?: any; leadId?: number | null } = {}): Promise<InstitutionView | null> => {
  let id = ctx.institutionId || ctx.ticket?.institutionId || ctx.lead?.institutionId || null;
  let historicalNull = !!(ctx.ticket && !ctx.ticket.institutionId) || !!(ctx.lead && !ctx.lead.institutionId);
  if (!id && ctx.ticketId) {
    const Ticket = (await import("../models/Ticket")).default;
    const row = await Ticket.findByPk(ctx.ticketId, { attributes: ["institutionId"] });
    id = row?.institutionId || null;
    historicalNull = historicalNull || !!row && !row.institutionId;
  }
  if (!id && ctx.leadId) {
    const Lead = (await import("../models/Lead")).default;
    const row = await Lead.findByPk(ctx.leadId, { attributes: ["institutionId"] });
    id = row?.institutionId || null;
    historicalNull = historicalNull || !!row && !row.institutionId;
  }
  if (!id && historicalNull) return legacyInstitution();
  if (!id && !ctx.ticket && !ctx.ticketId && !ctx.lead && !ctx.leadId) return defaultInstitution();
  return institutionById(id);
};

// the name to speak for in a conversation: the short name of its university, else its name; with one university only (or the default
// one), the name of Configurações → Geral (what the team already typed)
export const institutionNameFor = async (ctx: Parameters<typeof institutionFor>[0] = {}): Promise<string> => {
  const list = await allInstitutions();
  if (list.length <= 1) return cached;
  const inst = await institutionFor(ctx);
  if (!inst || inst.isDefault) return cached;
  return inst.shortName || inst.name || cached;
};

// a setting as the university of the conversation has it (InstitutionSettings), else the global one
export const getSettingFor = async (key: string, institutionId: number | null | undefined, fallback = ""): Promise<string> => {
  if (institutionId) {
    const own = await remember(`set:${institutionId}:${key}`, async () => {
      const InstitutionSetting = (await import("../models/InstitutionSetting")).default;
      const row = await InstitutionSetting.findOne({ where: { institutionId, key } as any });
      return row && row.value !== null && row.value !== "" ? row.value : null;
    });
    if (own !== null) return own;
  }
  return getSetting(key, fallback);
};

// runs the work of one conversation (an AI turn, a flow, the copilot) speaking for the university of that conversation
export const withInstitutionOf = async <T>(ctx: Parameters<typeof institutionFor>[0], fn: () => Promise<T>): Promise<T> => {
  // always a scope of its own: a conversation of the default university inside the work of another one never inherits the other's name
  let store: { id: number | null; name: string } = { id: null, name: cached };
  try {
    if ((await allInstitutions()).length > 1) {
      const inst = await institutionFor(ctx);
      if (inst) store = { id: inst.id, name: inst.isDefault ? cached : inst.shortName || inst.name || cached };
    }
  } catch (_) { store = { id: null, name: cached }; }
  return scope.run(store, fn);
};

// the universities with a number of their own: only they have courses of their own (the courses of a university with no number yet are
// still offered by the default one, so nothing disappears before a university really starts to talk)
export const institutionsWithNumbers = (): Promise<number[]> => remember("withNumbers", async () => {
  const Whatsapp = (await import("../models/Whatsapp")).default;
  const rows: any[] = await Whatsapp.findAll({ attributes: ["institutionId"], where: { institutionId: { [Op.ne]: null } } as any, group: ["institutionId"], raw: true });
  return rows.map(r => Number(r.institutionId)).filter(Boolean);
});

// the courses a conversation may offer. With one university: all. In a conversation of a university with numbers: its own and the ones of
// no university in particular. In one of the default: everything except the courses of the other universities that have numbers.
export const courseInstitutionWhere = async (): Promise<Record<string | symbol, unknown>> => {
  const id = currentInstitutionId();
  if (!id) return {};
  const inst = await institutionById(id);
  const owners = await institutionsWithNumbers();
  if (inst?.isDefault) {
    const others = owners.filter(x => x !== id);
    return others.length ? { [Op.or]: [{ institutionId: null }, { institutionId: { [Op.notIn]: others } }] } : {};
  }
  return { institutionId: { [Op.or]: [null, id] } };
};

// the course of a catalogue line: the same name, category and format of the same university. For the default university, a course of no
// university in particular (the catalogue from before the universities) or of a university with no number yet is the same course, so
// importing it again updates instead of doubling
export const findCatalogCourse = async (where: { name: string; category: any; modality: any }, institutionId: number | null): Promise<any> => {
  const Course = (await import("../models/Course")).default;
  const exact = await Course.findOne({ where: { ...where, institutionId: institutionId ?? null } as any });
  if (exact || !institutionId) return exact;
  if ((await defaultInstitution())?.id !== institutionId) return null;
  // for the default one, a course of no university, or of a university with no number yet, is the same course
  const owners = await institutionsWithNumbers();
  return Course.findOne({ where: { ...where, [Op.or]: [{ institutionId: null }, ...(owners.length ? [{ institutionId: { [Op.notIn]: owners } }] : [{ institutionId: { [Op.ne]: null } }])] } as any, order: [["id", "ASC"]] });
};

// runs a piece of work (a public page, a form) as a given university: its name and its courses
export const runAsInstitution = async <T>(inst: InstitutionView | null, fn: () => Promise<T>): Promise<T> => {
  if (!inst || (await allInstitutions()).length <= 1) return fn();
  return scope.run({ id: inst.id, name: inst.isDefault ? cached : inst.shortName || inst.name || cached }, fn);
};
