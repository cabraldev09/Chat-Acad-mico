import AppError from "../../errors/AppError";

// One rule for a lead that is cooling down (the card's "Parado há N dias", the "Esfriando" of the Painel and of the priorities): the lead
// is in an open column, nobody talked to it for the days of that column (LeadStages.staleDays; empty = 3, 0 = this column never cools
// down) and there is no task planned for the future (a lead with a next step already set is not forgotten). Raw SQL in the style of
// helpers/sqlDialect (portable() quotes the identifiers); l = the lead, s = its column.
export const DEFAULT_STALE_DAYS = 3;

export const staleSql = (l = "l", s = "s"): string =>
  `(COALESCE(${s}.staleDays, ${DEFAULT_STALE_DAYS}) > 0
    AND COALESCE(${l}.lastContactAt, ${l}.createdAt) < NOW() - COALESCE(${s}.staleDays, ${DEFAULT_STALE_DAYS}) * INTERVAL '1 day'
    AND NOT EXISTS (SELECT 1 FROM LeadTasks st WHERE st.leadId = ${l}.id AND st.doneAt IS NULL AND st.dueAt >= NOW()))`;

// ------------------------------------------------------------------ the card of a funnel
// the name, the score, the next step, the last contact, the owner and the warnings (queue, cooling down, paid fee…) are always on the card;
// these are the pieces a funnel chooses, at most 4
export const CARD_FIELDS = ["course", "source", "tags", "temperature", "proposal", "form", "city", "chance"] as const;
export const MAX_CARD_FIELDS = 4;

export interface FunnelCard {
  fields: string[];
  photo: boolean;
  channel: boolean;
  lastMessage: boolean;
}

// what the cards showed before the card could be chosen
export const DEFAULT_CARD: FunnelCard = { fields: ["course", "tags", "source", "temperature"], photo: false, channel: false, lastMessage: false };

export const cleanCard = (raw: any): FunnelCard | null => {
  if (raw === null) return null;
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) throw new AppError("ERR_PIPELINE_CARD");
  const fields = Array.isArray(raw.fields) ? [...new Set(raw.fields.map((f: any) => String(f)))] as string[] : [];
  if (fields.length > MAX_CARD_FIELDS || fields.some(f => !(CARD_FIELDS as readonly string[]).includes(f))) throw new AppError("ERR_PIPELINE_CARD");
  return { fields, photo: !!raw.photo, channel: !!raw.channel, lastMessage: !!raw.lastMessage };
};

export const cardOf = (raw: any): FunnelCard => {
  try { return cleanCard(raw) || DEFAULT_CARD; } catch (e) { return DEFAULT_CARD; }
};

// ------------------------------------------------------------------ saved filters ("Filas")
// the filters of the board a saved queue may hold, each with what a value may look like
const FILTER_RULES: Record<string, RegExp> = {
  search: /^.{1,80}$/s,
  ownerId: /^(none|\d{1,10})$/,
  courseId: /^\d{1,10}$/,
  source: /^.{1,60}$/s,
  affiliate: /^(any|\d{1,10})$/,
  tagId: /^\d{1,10}$/,
  ready: /^consultant$/,
  followUp: /^(overdue|today)$/,
  from: /^\d{4}-\d{2}-\d{2}$/,
  to: /^\d{4}-\d{2}-\d{2}$/,
  pipelineId: /^\d{1,10}$/,
  nextStep: /^none$/,
  stale: /^1$/,
  proposal: /^viewed_no_reply$/,
  temperature: /^(hot|warm|cold)$/,
  formPending: /^1$/,
  // Onda 4: the leads with a high chance of enrollment (60% or more, CrmServices/WinModel)
  chance: /^alta$/
};
export const FILTER_KEYS = Object.keys(FILTER_RULES);

export const cleanFilters = (raw: any): Record<string, string> => {
  const out: Record<string, string> = {};
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return out;
  for (const key of FILTER_KEYS) {
    const v = raw[key];
    if (v === undefined || v === null || v === "") continue;
    const text = String(v).trim();
    if (FILTER_RULES[key].test(text)) out[key] = text;
  }
  return out;
};

export interface SavedQueue {
  id: string;
  name: string;
  filters: Record<string, string>;
  pinned?: boolean;
}

// a list of saved queues: known filters only, a short name, a short id; one that keeps no filter is dropped
export const cleanQueues = (raw: any, max: number): SavedQueue[] => {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const out: SavedQueue[] = [];
  for (const item of raw) {
    if (!item || typeof item !== "object") continue;
    const name = String(item.name || "").trim().replace(/\s+/g, " ").slice(0, 40);
    const filters = cleanFilters(item.filters);
    let id = String(item.id || "").replace(/[^a-z0-9_-]/gi, "").slice(0, 24);
    if (!name || !Object.keys(filters).length) continue;
    if (!id || seen.has(id)) id = `q${Date.now().toString(36)}${out.length}`;
    seen.add(id);
    out.push({ id, name, filters, ...(item.pinned ? { pinned: true } : {}) });
    if (out.length >= max) break;
  }
  return out;
};
