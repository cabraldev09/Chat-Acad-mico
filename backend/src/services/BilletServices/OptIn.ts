import { createHash } from "crypto";
import { Op } from "sequelize";

import AppError from "../../errors/AppError";
import ConsentTerm from "../../models/ConsentTerm";
import EnrollmentForm from "../../models/EnrollmentForm";
import Lead from "../../models/Lead";
import Student from "../../models/Student";
import { logger } from "../../utils/logger";
import { switchOn } from "./Settings";

// ESP-021, O-01: the consent of the student to receive the slips by WhatsApp. Without it, the slip goes only by e-mail. The owner decided
// (04/12/2026) that the consent comes with the enrollment: (a) the enrollment form gets its own financial consent; (b) the confirmed enrollment
// of who accepted records it; (c) the students already enrolled count on the contract they signed (confirmed by the owner on 04/12/2026), by
// an action of the administrator. Withdrawing never erases: it only writes whatsappOptInRevokedAt.
export const OPT_IN_SOURCES = ["matricula", "matricula_confirmada_dono_2026-12-04", "admin"] as const;
export const CURRENT_STUDENTS_SOURCE = "matricula_confirmada_dono_2026-12-04";
// what the owner pointed as the document of the current students (04/12/2026): the clauses of the enrollment contract
export const CURRENT_STUDENTS_DOC = "contrato de matrícula";

const clean = (s: unknown, n: number): string => String(s ?? "").replace(/\s+/g, " ").trim().slice(0, n);

export const optInActive = (s: Pick<Student, "whatsappOptInAt" | "whatsappOptInRevokedAt">): boolean => !!s.whatsappOptInAt && !s.whatsappOptInRevokedAt;

// one student, by hand (the screen of the student or a spreadsheet of RGMs): the origin is required; "admin" requires a short note
export const registerOptIn = async (student: Student, input: { source?: unknown; note?: unknown; docRef?: unknown; at?: Date | null }, userId: number): Promise<Student> => {
  const source = String(input.source || "");
  if (!(OPT_IN_SOURCES as readonly string[]).includes(source)) throw new AppError("ERR_OPTIN_SOURCE", 400);
  const note = clean(input.note, 200);
  if (source === "admin" && note.length < 5) throw new AppError("ERR_OPTIN_NOTE", 400);
  return student.update({
    whatsappOptInAt: input.at || new Date(), whatsappOptInSource: source, whatsappOptInBy: userId, whatsappOptInNote: note || null,
    whatsappOptInDocRef: clean(input.docRef, 120) || null, whatsappOptInRevokedAt: null
  } as any);
};

export const revokeOptIn = async (student: Student): Promise<Student> => {
  if (!student.whatsappOptInAt || student.whatsappOptInRevokedAt) return student;
  return student.update({ whatsappOptInRevokedAt: new Date() } as any);
};

// (c) the students already enrolled: who has no consent recorded and never withdrew one. The screen shows the count before confirming.
const currentWhere = (before: Date) => ({ whatsappOptInAt: null, whatsappOptInRevokedAt: null, createdAt: { [Op.lte]: before } } as any);
export const currentStudentsCount = async (): Promise<number> => Student.count({ where: currentWhere(new Date()) });
export const registerCurrentStudents = async (userId: number, docRef: unknown): Promise<{ registered: number }> => {
  const now = new Date();
  const students = await Student.findAll({ where: currentWhere(now), attributes: ["id", "leadId", "createdAt"] });
  const leads = await Lead.findAll({ where: { id: students.map(s => s.leadId).filter(Boolean) } as any, attributes: ["id", "enrolledAt"] });
  const enrolledAt = new Map(leads.map(l => [l.id, l.enrolledAt]));
  const doc = clean(docRef, 120) || CURRENT_STUDENTS_DOC;
  let registered = 0;
  for (const s of students) {
    // the date of the enrollment; without it, the date of this action
    const at = (s.leadId && enrolledAt.get(s.leadId)) || now;
    // eslint-disable-next-line no-await-in-loop
    const [n] = await Student.update(
      { whatsappOptInAt: at, whatsappOptInSource: CURRENT_STUDENTS_SOURCE, whatsappOptInBy: userId, whatsappOptInDocRef: doc, whatsappOptInNote: null } as any,
      { where: { id: s.id, whatsappOptInAt: null, whatsappOptInRevokedAt: null } as any }
    );
    registered += n;
  }
  return { registered };
};

// ---- (a) the financial consent of the enrollment form
export const FINANCE_TERM_KIND = "finance_comms";
export const DRAFT_FINANCE_TERM = "Aceito receber os boletos e os avisos financeiros do meu curso por WhatsApp e por e-mail, nos contatos que informei nesta ficha.";
export const hashText = (t: string): string => createHash("sha256").update(String(t || "").trim()).digest("hex");
export const isDraftVersion = (v: string | null | undefined): boolean => /^rascunho/i.test(String(v || ""));

export const currentFinanceTerm = async (): Promise<ConsentTerm | null> => ConsentTerm.findOne({ where: { kind: FINANCE_TERM_KIND }, order: [["id", "DESC"]] });
// the draft of the PR (marked "rascunho"): written the first time the settings are read; the owner approves the text and the administrator
// saves it as a new version before the consent can show on the form
export const ensureDraftTerm = async (): Promise<ConsentTerm> => {
  const current = await currentFinanceTerm();
  if (current) return current;
  return ConsentTerm.create({ kind: FINANCE_TERM_KIND, version: "rascunho-1", text: DRAFT_FINANCE_TERM, hash: hashText(DRAFT_FINANCE_TERM) } as any);
};
export const saveFinanceTerm = async (version: unknown, text: unknown): Promise<ConsentTerm> => {
  const v = clean(version, 30);
  const t = String(text ?? "").trim().slice(0, 2000);
  if (!/^[0-9A-Za-z._-]{1,30}$/.test(v) || t.length < 20) throw new AppError("ERR_CONSENT_TERM", 400);
  if (await ConsentTerm.findOne({ where: { kind: FINANCE_TERM_KIND, version: v } })) throw new AppError("ERR_CONSENT_TERM_VERSION_EXISTS", 409);
  return ConsentTerm.create({ kind: FINANCE_TERM_KIND, version: v, text: t, hash: hashText(t) } as any);
};

// what the form shows: the consent only with the switch on and a term that is not a draft
export const financeConsentOfForm = async (): Promise<{ required: boolean; text: string | null; version: string | null }> => {
  if (!(await switchOn("finance_consent_in_form"))) return { required: false, text: null, version: null };
  const term = await currentFinanceTerm();
  if (!term || isDraftVersion(term.version)) return { required: false, text: null, version: null };
  return { required: true, text: term.text, version: term.version };
};
// the person ticks (or unticks) the box: when, the version and the hash of the text shown
export const financeConsentPatch = async (accept: boolean): Promise<Record<string, unknown>> => {
  const f = await financeConsentOfForm();
  if (!f.required) return {};
  if (!accept) return { financeCommsConsentAt: null, financeCommsTermVersion: null, financeCommsTermHash: null };
  return { financeCommsConsentAt: new Date(), financeCommsTermVersion: f.version, financeCommsTermHash: hashText(f.text || "") };
};

// (b) the confirmed enrollment of who accepted on the form records the consent ("matricula", the date of the confirmation, the version)
export const optInFromEnrollment = async (lead: Lead, student: Student): Promise<void> => {
  try {
    if (student.whatsappOptInAt && !student.whatsappOptInRevokedAt) return;
    if (student.whatsappOptInRevokedAt) return;
    const form = await EnrollmentForm.findOne({ where: { leadId: lead.id, financeCommsConsentAt: { [Op.ne]: null } } as any, order: [["id", "DESC"]] });
    if (!form) return;
    await student.update({ whatsappOptInAt: new Date(), whatsappOptInSource: "matricula", whatsappOptInBy: null, whatsappOptInTermVersion: form.financeCommsTermVersion || null, whatsappOptInRevokedAt: null } as any);
  } catch (err) {
    logger.warn(`opt-in of the enrollment not recorded (student ${student.id}): ${(err as Error).message}`);
  }
};
