// The rules of the catalog backup (Configurações > Backup do catálogo), with no database: what goes into the file, what never goes, and
// how a row of the file is recognized in another database. Kept apart so the unit tests cover them (tests/system/catalog-rules.test.ts).

export const CATALOG_FORMAT = "chat-academico-catalogo";
export const CATALOG_VERSION = 1;

// A file of a row: the column with the name, the folder inside the public folder ("" = the folder itself) and the folder inside the zip
export interface FileSpec { column: string; dir: string; zipDir: string }

export interface TableSpec {
  table: string;
  // the table has a serial id (the new database gives a new one; the file keeps the old one only to link the rows)
  serial: boolean;
  // alternatives of natural key: a row of the file is the same as a row of the database when every column of one alternative matches
  // (columns that point to another table are compared after the link is translated)
  keys: string[][];
  // columns that point to another table of the catalog
  refs?: Record<string, string>;
  // columns never exported: people (Users, Whatsapps), secrets, numbers of a person
  drop?: string[];
  // only these rows are exported (SQL condition)
  where?: string;
  file?: FileSpec;
  // flags that only one row may have (the new database keeps its own)
  single?: string[];
  // values a created row always gets: what talks to people starts off in the new database (its connections are not in the catalog)
  importAs?: Record<string, unknown>;
}

// people and connections are not in the catalog: every column that points to them is left out
const PEOPLE = ["userId", "uploadedById", "confirmedById", "reviewedBy", "createdBy", "publishedBy", "whatsappId", "reviewWhatsappId", "whatsappIds"];

// in the order of import: a table comes after the tables it points to
const TABLES: TableSpec[] = [
  { table: "Institutions", serial: true, keys: [["slug"], ["name"]], file: { column: "logoFile", dir: "", zipDir: "files/logos" }, single: ["isDefault"] },
  { table: "InstitutionSettings", serial: false, keys: [["institutionId", "key"]], refs: { institutionId: "Institutions" } },
  { table: "Polos", serial: true, keys: [["code"], ["name"]], refs: { enrollPoloId: "Polos" } },
  { table: "PoloInstitutions", serial: false, keys: [["poloId", "institutionId"]], refs: { poloId: "Polos", institutionId: "Institutions" } },
  { table: "PoloCoverages", serial: true, keys: [["cityKey", "state"]], refs: { poloId: "Polos" } },
  { table: "Queues", serial: true, keys: [["name"]], refs: { poloId: "Polos" } },
  { table: "Tags", serial: true, keys: [["name"]] },
  // a quick answer of one person stays with that person: only the team's ones (no owner) are exported
  { table: "QuickAnswers", serial: true, keys: [["shortcut"]], where: `"userId" IS NULL` },
  // the funnels, then their columns (the same name may exist in two funnels)
  { table: "Pipelines", serial: true, keys: [["name"]], single: ["isDefault"] },
  { table: "LeadStages", serial: true, keys: [["pipelineId", "name"], ["name"]], refs: { pipelineId: "Pipelines" } },
  { table: "Courses", serial: true, keys: [["name", "institutionId", "modality", "level"]], refs: { institutionId: "Institutions" } },
  { table: "CourseCohorts", serial: true, keys: [["courseId", "poloId", "label"]], refs: { courseId: "Courses", poloId: "Polos" } },
  { table: "CourseRegulations", serial: true, keys: [["courseId", "intakeTerm"]], refs: { courseId: "Courses" } },
  { table: "CourseMaterials", serial: true, keys: [["courseId", "fileName"]], refs: { courseId: "Courses" }, file: { column: "fileName", dir: "course-materials", zipDir: "files/course-materials" } },
  { table: "CommercialGrades", serial: true, keys: [["contentHash"], ["catalogKey"]], file: { column: "fileName", dir: "grades", zipDir: "files/grades" } },
  { table: "RegulatoryNorms", serial: true, keys: [["key"]] },
  // the key of the agent (apiKey) and the number that reviews it (a person's phone) never go
  { table: "AiAgents", serial: true, keys: [["name"]], refs: { queueId: "Queues", institutionId: "Institutions" }, drop: ["apiKey", "reviewNumber"], importAs: { active: false } },
  { table: "AiRules", serial: true, keys: [["agentId", "text"]], refs: { agentId: "AiAgents" } },
  { table: "KbDocuments", serial: true, keys: [["title", "agentId", "courseId"]], refs: { agentId: "AiAgents", courseId: "Courses" } },
  // a flow without its connection would answer on every connection: it comes as a draft and the team publishes it again
  { table: "ChatFlows", serial: true, keys: [["name"]], refs: { agentId: "AiAgents" }, importAs: { status: "draft" } },
  { table: "ChatFlowVersions", serial: true, keys: [["flowId", "version"]], refs: { flowId: "ChatFlows" } },
  { table: "ProposalTemplates", serial: true, keys: [["name"]], refs: { institutionId: "Institutions" }, single: ["isDefault"] },
  { table: "ProposalTemplateInstitutions", serial: true, keys: [["templateId", "institutionId"]], refs: { templateId: "ProposalTemplates", institutionId: "Institutions" } },
  { table: "Settings", serial: false, keys: [["key"]] }
];
export const CATALOG_TABLES: TableSpec[] = TABLES.map(spec => ({ ...spec, drop: [...PEOPLE, ...(spec.drop || [])] }));

// ------------------------------------------------------------------ secrets
const SEAL_PREFIX = "enc:v1:";

// a value sealed with the server secret (AES-GCM): never exported, wherever it is
export const isSealed = (value: unknown): boolean => typeof value === "string" && value.startsWith(SEAL_PREFIX);

// keys of a setting that hold a credential (AI keys, e-mail password, Efí, Meta, Resend, tokens) or the login of an account
const SECRET_KEY = /(key|secret|token|pass|password|credential|client_id)/i;
const SECRET_KEYS = new Set(["mail_user"]);
// the e-mail of the system (server, port, provider, sender, forward): it carries the links of "Esqueci minha senha" and the invites of the
// approvers of the slips, so it is changed only on its own screen, and only by an approver when there are approvers (G-01, R-1). The
// catalog never exports, creates or changes any of it (Segurança R-3: an import could create mail_host where it was not saved).
const MAIL_KEY = /^mail_/i;
// the state of a routine (counters, last run, "already seeded" marks): belongs to the database that ran it, not to the catalog
const STATE_KEY = /(_day|_last|_last_run|_last_stop|_count|_used|_used_at|_usage|_seeded|_seen|_v\d+|_version)$/i;
// ids of people or connections that do not exist in the other database
const LOCAL_KEYS = new Set(["crm_owner_ids", "tutoria_whatsapp_id", "crm_rr_last"]);

export const isSecretSettingKey = (key: string): boolean => SECRET_KEY.test(key) || SECRET_KEYS.has(key) || MAIL_KEY.test(key);

export type SettingVerdict = "export" | "secret" | "state";
export const settingVerdict = (key: string, value: unknown): SettingVerdict => {
  if (isSecretSettingKey(key) || isSealed(value)) return "secret";
  if (STATE_KEY.test(key) || LOCAL_KEYS.has(key)) return "state";
  return "export";
};

// settings that hold the id of a row of the catalog: translated to the id of the new database on import
export const SETTING_REFS: Record<string, { table: string; shape: "id" | "map" }> = {
  crm_fallback_queue: { table: "Queues", shape: "id" },
  affiliate_stage_id: { table: "LeadStages", shape: "id" },
  efi_move_stage: { table: "LeadStages", shape: "id" },
  legacy_institution_id: { table: "Institutions", shape: "id" },
  crm_stage_map: { table: "LeadStages", shape: "map" }
};

// a column name that, by itself, says it holds a credential (defensive: no catalog table should have one besides apiKey)
const SECRET_COLUMN = /^(apiKey|api_key|password|passwordHash|token|secret|accessToken|refreshToken|appSecret|botToken|verifyToken)$/i;

// the row as it goes into the file: no people, no secrets, no sealed value anywhere
export const scrubRow = (spec: TableSpec, row: Record<string, unknown>): Record<string, unknown> => {
  const out: Record<string, unknown> = {};
  Object.keys(row).forEach(column => {
    if ((spec.drop || []).includes(column) || SECRET_COLUMN.test(column)) return;
    const value = row[column];
    if (isSealed(value)) return;
    out[column] = value;
  });
  return out;
};

// the rows of a table that may be exported (Settings and InstitutionSettings lose the secrets and the state of routines)
export const exportableRows = (spec: TableSpec, rows: Array<Record<string, unknown>>): Array<Record<string, unknown>> => {
  const kept = spec.table === "Settings" || spec.table === "InstitutionSettings"
    ? rows.filter(r => settingVerdict(String(r.key || ""), r.value) === "export")
    : rows;
  return kept.map(r => scrubRow(spec, r));
};

// ------------------------------------------------------------------ links and natural keys
export type IdMap = Map<string, Map<number, number>>;

export const mapId = (ids: IdMap, table: string, oldId: unknown): number | null | undefined => {
  if (oldId === null || oldId === undefined || oldId === "") return null;
  const hit = ids.get(table)?.get(Number(oldId));
  return hit === undefined ? undefined : hit;
};

// the row with its links translated to the ids of the new database. `missing` lists the links whose row is not there
export const translateRefs = (spec: TableSpec, row: Record<string, unknown>, ids: IdMap): { row: Record<string, unknown>; missing: string[] } => {
  const out = { ...row };
  const missing: string[] = [];
  Object.entries(spec.refs || {}).forEach(([column, table]) => {
    if (!(column in out)) return;
    // a link to the same table (the polo that enrolls for another) is set after every row exists
    if (table === spec.table) { out[column] = null; return; }
    const id = mapId(ids, table, out[column]);
    if (id === undefined) { missing.push(column); out[column] = null; } else out[column] = id;
  });
  return { row: out, missing };
};

const same = (a: unknown, b: unknown): boolean => {
  const norm = (v: unknown) => (v === undefined || v === null || v === "" ? null : typeof v === "string" ? v.trim() : String(v));
  return norm(a) === norm(b);
};

const filled = (v: unknown): boolean => v !== null && v !== undefined && v !== "";

// the alternatives of natural key that can be used for this row: every column is in the row and at least one column that is not a link
// has a value (a slug or a code left empty falls to the next alternative, the name); a key made only of links needs all of them
export const usableKeys = (spec: TableSpec, row: Record<string, unknown>): string[][] =>
  spec.keys.filter(cols => {
    if (!cols.every(c => c in row)) return false;
    const plain = cols.filter(c => !(spec.refs || {})[c]);
    return plain.length ? plain.some(c => filled(row[c])) : cols.every(c => filled(row[c]));
  });

// the row of the database that is the same as this row of the file (links already translated), if any
export const findSame = (spec: TableSpec, row: Record<string, unknown>, existing: Array<Record<string, unknown>>): Record<string, unknown> | undefined => {
  for (const cols of usableKeys(spec, row)) {
    const hit = existing.find(e => cols.every(c => same(e[c], row[c])));
    if (hit) return hit;
  }
  return undefined;
};

// the value of a setting with the ids translated; null when the row it points to is not in the new database
export const translateSetting = (key: string, value: string, ids: IdMap): string | null => {
  // the map of another funnel carries the id of the funnel in its name: not carried over (the new database recognises its columns by name)
  if (/^crm_stage_map_\d+$/.test(key)) return null;
  const ref = SETTING_REFS[key];
  if (!ref) return value;
  if (ref.shape === "id") {
    if (!Number(value)) return value;
    const id = mapId(ids, ref.table, Number(value));
    return id ? String(id) : null;
  }
  try {
    const parsed = JSON.parse(value || "{}");
    if (!parsed || typeof parsed !== "object") return value;
    const out: Record<string, number> = {};
    Object.entries(parsed).forEach(([k, v]) => { const id = mapId(ids, ref.table, Number(v)); if (id) out[k] = id; });
    return JSON.stringify(out);
  } catch (e) {
    return null;
  }
};

// a file name inside the zip or the public folder: a plain name, never a path
export const safeFileName = (name: unknown): string | null => {
  if (typeof name !== "string") return null;
  const base = name.trim();
  return /^[A-Za-z0-9][A-Za-z0-9._-]{0,199}$/.test(base) && !base.includes("..") ? base : null;
};
