import { getSetting, setSetting } from "../../helpers/AppSettings";
import AppError from "../../errors/AppError";
import { ModuleSource, moduleOfSetting, moduleSwitch } from "../../helpers/InstallPlan";

// The switches of the area "Boletos" (ESP-021). Nothing is written by the migration. billets_enabled follows the plan of the installation
// while the administrator never saved it (helpers/InstallPlan: the plan "completo", the default, brings it ON); the others start OFF (an
// empty setting is "off"). billets_enabled: the area and its routes exist (off = 404 and no menu). billets_templates_enabled: the templates of the slips may go out
// through the official number even with outbound_allow_templates off (3A, scope "billets"). finance_consent_in_form: the enrollment form
// shows the financial consent (its text is a draft the owner approves). billets_qr_fallback: never used in this version (3B).
// billets_payment_check_enabled (ESP-024 C): the manual actions on the payment of a slip (baixa, "pago informado", "em análise", cancelar); off = none is allowed
export const BILLET_SWITCHES = ["billets_enabled", "billets_templates_enabled", "finance_consent_in_form", "billets_qr_fallback", "billets_payment_check_enabled"] as const;
export type BilletSwitch = typeof BILLET_SWITCHES[number];

export const switchOn = async (key: BilletSwitch): Promise<boolean> => {
  const module = moduleOfSetting(key);
  if (module) return (await moduleSwitch(module)).on;
  return (await getSetting(key, "false")) === "true";
};
// where the value of each switch comes from: "plano" (never saved, the plan decides) or "salvo"
export const switchSource = async (key: BilletSwitch): Promise<ModuleSource> => {
  const module = moduleOfSetting(key);
  return module ? (await moduleSwitch(module)).source : "salvo";
};
export const billetsOn = (): Promise<boolean> => switchOn("billets_enabled");

const parseJson = <T>(raw: string, fallback: T): T => {
  try { const v = JSON.parse(raw); return v === null || v === undefined ? fallback : v; } catch (e) { return fallback; }
};

// D1: which statuses of the SIAA count as active: the code ("0") or the text ("Em Curso"), compared without case and accents. Default: only
// the code "0" ("Em Curso"), the only status verified in the SIAA so far (SIAA_FATOS.md); the others show in the summary of the import, for
// the administrator to decide. An empty list saved by the administrator = nobody active.
export const normStatus = (s: string): string => String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").trim().toLowerCase().replace(/\s+/g, " ");
export const activeStatuses = async (): Promise<string[]> => {
  const v = parseJson<unknown>(await getSetting("billet_active_statuses", '["0"]'), ["0"]);
  return Array.isArray(v) ? v.map(x => String(x || "").trim()).filter(Boolean).slice(0, 30) : [];
};
export const DEFAULT_ACTIVE_STATUSES = ["0"];
// the status of a student is on the list when the code, the text or "code - text" is
export const statusMatches = (list: string[], code: string | null | undefined, text: string | null | undefined): boolean => {
  const set = new Set(list.map(normStatus).filter(Boolean));
  const c = normStatus(code || "");
  const t = normStatus(text || "");
  return (!!c && set.has(c)) || (!!t && set.has(t)) || (!!c && !!t && set.has(normStatus(`${c} - ${t}`)));
};
export const saveActiveStatuses = async (list: unknown): Promise<string[]> => {
  if (!Array.isArray(list)) throw new AppError("ERR_BILLET_STATUSES", 400);
  const clean = [...new Set(list.map(x => String(x || "").replace(/\s+/g, " ").trim().slice(0, 60)).filter(Boolean))].slice(0, 30);
  await setSetting("billet_active_statuses", JSON.stringify(clean));
  return clean;
};

// ESP-021 Parte 4, item 4 (G-02): how many days after the due date the PDF of a slip is erased (7 by default; 1 to 60)
export const DEFAULT_PDF_RETENTION_DAYS = 7;
export const pdfRetentionDays = async (): Promise<number> => {
  const n = Number(await getSetting("billet_pdf_retention_days", String(DEFAULT_PDF_RETENTION_DAYS)));
  return Number.isInteger(n) && n >= 1 && n <= 60 ? n : DEFAULT_PDF_RETENTION_DAYS;
};
export const savePdfRetentionDays = async (v: unknown): Promise<number> => {
  const n = Number(v);
  if (!Number.isInteger(n) || n < 1 || n > 60) throw new AppError("ERR_BILLET_RETENTION_DAYS", 400);
  await setSetting("billet_pdf_retention_days", String(n));
  return n;
};

// the reading of the PDF: three expressions (RGM, amount, due date). The layout of the slip of the SIAA is a hypothesis: the defaults read the
// usual "RGM", "Valor do documento" and "Vencimento"; the administrator may change them after the pilot.
export interface ParseRules { rgm: string; amount: string; due: string }
export const DEFAULT_PARSE_RULES: ParseRules = {
  rgm: "\\b(?:RGM|R\\.G\\.M\\.|Matr[ií]cula|RA)\\s*(?:n[ºo°]?\\.?)?\\s*[:\\-]?\\s*([0-9][0-9.\\-/]{3,20}[0-9])",
  amount: "(?:Valor\\s+(?:do\\s+)?(?:documento|cobrado|a\\s+pagar)|Valor)\\s*[:\\-]?\\s*(?:R\\$\\s*)?([0-9]{1,3}(?:\\.[0-9]{3})*,[0-9]{2})",
  due: "Vencimento\\s*[:\\-]?\\s*([0-3][0-9]/[01][0-9]/[0-9]{4})"
};
const okRegex = (s: unknown): string | null => {
  const v = String(s || "");
  if (!v || v.length > 300) return null;
  try { const r = new RegExp(v, "i"); return /\((?!\?)/.test(v) && r ? v : null; } catch (e) { return null; }
};
export const parseRules = async (): Promise<ParseRules> => {
  const v = parseJson<any>(await getSetting("billet_parse_rules", ""), {});
  return { rgm: okRegex(v?.rgm) || DEFAULT_PARSE_RULES.rgm, amount: okRegex(v?.amount) || DEFAULT_PARSE_RULES.amount, due: okRegex(v?.due) || DEFAULT_PARSE_RULES.due };
};
export const saveParseRules = async (input: any): Promise<ParseRules> => {
  const out = { ...DEFAULT_PARSE_RULES };
  for (const k of ["rgm", "amount", "due"] as const) {
    if (input?.[k] === undefined || input?.[k] === "") continue;
    const ok = okRegex(input[k]);
    if (!ok) throw new AppError("ERR_BILLET_PARSE_RULE", 400);
    out[k] = ok;
  }
  await setSetting("billet_parse_rules", JSON.stringify(out));
  return out;
};

// Parte 2: who approves a batch. Only the people listed in BILLET_APPROVER_EMAILS (an environment variable, like RESELLER_OWNER_EMAILS):
// empty = nobody approves = nothing goes out. A setting of the screen could be changed by any administrator; the variable only by the owner.
export const approverEmails = (): string[] =>
  String(process.env.BILLET_APPROVER_EMAILS || "").split(/[,;\s]+/).map(e => e.trim().toLowerCase()).filter(e => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(e));
export const isApproverEmail = (email: string | null | undefined): boolean => !!email && approverEmails().includes(String(email).trim().toLowerCase());

// an account with an approver's e-mail is created, edited or invited only by an approver (the trava lives in the services of the users, not
// only in a route; the same lesson of S-R3). actorEmail undefined = a path of the system itself (no request), which keeps working.
export const assertApproverAccount = (targetEmail: string | null | undefined, actorEmail: string | null | undefined): void => {
  if (actorEmail === undefined) return;
  if (isApproverEmail(targetEmail) && !isApproverEmail(actorEmail)) throw new AppError("ERR_BILLET_APPROVER_ACCOUNT", 403);
};

// "pago informado" is valid for this many days (ESP-024 C.3: 14 by default, 3 to 30)
export const paidInformedDays = async (): Promise<number> => {
  const n = Number(await getSetting("billets_paid_informed_days", "14"));
  return Number.isInteger(n) && n >= 3 && n <= 30 ? n : 14;
};
