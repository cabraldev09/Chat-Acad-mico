import { Op } from "sequelize";

import AppError from "../../errors/AppError";
import Lead from "../../models/Lead";
import LeadCommercial from "../../models/LeadCommercial";
import Student from "../../models/Student";
import { createStudent, normalizeRgm } from "../../analysis/Store";

// THE ENROLLMENT CARRIES THE RGM. The consultant confirms the enrollment with the registration number the institution gave the student:
// it stays on the lead and the student of the portal is created with it at once (the tutor only informs the academic e-mail afterwards).

// the RGM as it is kept, or a refusal the consultant understands
export const rgmOf = (value: unknown): string => {
  const rgm = normalizeRgm(value);
  if (!rgm) throw new AppError("Informe o RGM do aluno para confirmar a matrícula.", 400);
  if (!/^[A-Za-z0-9.\-/]+$/.test(rgm)) throw new AppError("RGM inválido: use só letras, números e traços.", 400);
  return rgm;
};

// an RGM belongs to one student: refused when another lead or another student of the portal already has it (checked before anything changes)
// N-2 (LGPD): the coordination works only its polos; a RGM taken by a person it does not see (another polo, or none) is refused with
// these generic words, never the name of that person nor where the RGM is. The administration and the consultants (the central team,
// who see every polo) keep the precise words.
export const RGM_UNAVAILABLE = "RGM indisponível: fale com a administração";
export type SeeLimit = { polos: number[]; coordination: boolean } | null | undefined;
export const seesRecord = (limit: SeeLimit, actorId: number, poloId?: number | null, responsibleId?: number | null): boolean =>
  !limit || !limit.coordination || (!!poloId && limit.polos.includes(Number(poloId))) || (!!responsibleId && Number(responsibleId) === Number(actorId));
const taken = (limit: SeeLimit, actorId: number, poloId: number | null | undefined, responsibleId: number | null | undefined, precise: string): AppError =>
  new AppError(seesRecord(limit, actorId, poloId, responsibleId) ? precise : RGM_UNAVAILABLE, 409);

export const assertRgmFree = async (rgm: string, leadId: number, limit: SeeLimit = null, actorId = 0): Promise<void> => {
  const other = await Lead.findOne({ where: { rgm, id: { [Op.ne]: leadId } } as any, attributes: ["id", "name", "poloId", "ownerId"] });
  if (other) throw taken(limit, actorId, other.poloId, other.ownerId, `Este RGM já está na matrícula de ${other.name}. Confira o número.`);
  const student = await Student.findOne({ where: { rgm }, attributes: ["id", "name", "leadId", "poloId", "responsibleUserId"] });
  if (student && student.leadId && student.leadId !== leadId) throw taken(limit, actorId, student.poloId, student.responsibleUserId, `Este RGM já é do aluno ${student.name} no portal. Confira o número.`);
  // a student of the portal the coordination does not see, with or without a lead (registered by hand): refused before studentOf would
  // link it to this lead and MOVE it to the polo and the tutor of the coordination (who would then see its name, e-mail and analyses).
  // The administration and the consultants keep linking the student registered by hand, as before.
  if (student && limit && limit.coordination && !seesRecord(limit, actorId, student.poloId, student.responsibleUserId)) throw new AppError(RGM_UNAVAILABLE, 409);
};

// the additional enrollment (another course): its RGM is new, not of a student nor of another enrollment
export const assertRgmNew = async (rgm: string, limit: SeeLimit = null, actorId = 0): Promise<void> => {
  const { default: LeadEnrollment } = await import("../../models/LeadEnrollment");
  const student = await Student.findOne({ where: { rgm }, attributes: ["id", "poloId", "responsibleUserId"] });
  if (student) throw taken(limit, actorId, student.poloId, student.responsibleUserId, "Já existe um aluno com este RGM.");
  const enrollment = await LeadEnrollment.findOne({ where: { rgm }, attributes: ["id", "poloId"] });
  if (enrollment) throw taken(limit, actorId, enrollment.poloId, null, "Este RGM já está em outra matrícula.");
};

// the student of the portal for this enrollment: created with the RGM, or the one already there (registered by hand before) linked to the lead
export const studentForEnrollment = async (input: { lead: Lead; rgm: string; courseName: string | null; poloId: number | null; tutorId: number | null }): Promise<Student> => {
  const student = await studentOf(input);
  // ESP-021, O-01 (b): who accepted the financial consent on the enrollment form gets the WhatsApp of the slips from this confirmation on
  await (await import("../BilletServices/OptIn")).optInFromEnrollment(input.lead, student);
  return student;
};

const studentOf = async (input: { lead: Lead; rgm: string; courseName: string | null; poloId: number | null; tutorId: number | null }): Promise<Student> => {
  const { lead, rgm } = input;
  const existing = await Student.findOne({ where: { rgm } });
  if (existing) {
    await existing.update({
      leadId: lead.id,
      poloId: input.poloId || existing.poloId || null,
      responsibleUserId: input.tutorId || existing.responsibleUserId || null,
      courseName: existing.courseName || input.courseName || null,
      phone: existing.phone || lead.phone || null
    } as any);
    return existing;
  }
  return createStudent({ rgm, name: lead.name, phone: lead.phone || null, courseName: input.courseName, poloId: input.poloId, responsibleUserId: input.tutorId, leadId: lead.id });
};

const phoneText = (phone: string | null | undefined): string => {
  const d = String(phone || "").replace(/\D/g, "");
  return d ? `+${d}` : "não informado";
};

// What the tutor reads when the student arrives: who it is, what was sold and by whom, in one note of the conversation
export const handoverNote = async (input: { lead: Lead; rgm: string; courseName: string | null; poloName: string; consultantName: string | null; note?: string | null }): Promise<string> => {
  const commercial = await LeadCommercial.findOne({ where: { leadId: input.lead.id }, attributes: ["summary"] }).catch(() => null);
  const lines = [
    "Ficha de passagem para a tutoria",
    `Aluno: ${input.lead.name}`,
    `WhatsApp: ${phoneText(input.lead.phone)}`,
    `Curso: ${input.courseName || "não informado"}`,
    `Polo: ${input.poloName}`,
    `RGM: ${input.rgm}`,
    `Consultor: ${input.consultantName || "não informado"}`,
    ...(input.note ? [`Observação do consultor: ${String(input.note).trim()}`] : []),
    ...(commercial && commercial.summary ? [`Resumo do atendimento: ${String(commercial.summary).replace(/\s+/g, " ").trim()}`] : [])
  ];
  return lines.join("\n").slice(0, 1800);
};

// The portal at the enrollment: the e-mail the student typed in the enrollment form (else the lead's) goes to the lead, the contact and the
// student of the portal, and the student gets the invitation to create the password (they enter with the RGM). Never blocks the enrollment.
export const portalAccessAtEnrollment = async (lead: Lead, student: Student, warnings: string[]): Promise<void> => {
  try {
    const { formEmailOf } = await import("./EnrollmentForm");
    const fromForm = await formEmailOf(lead.id);
    const email = fromForm || (lead.email ? String(lead.email).trim().toLowerCase() : "") || null;
    if (fromForm && lead.email !== fromForm) {
      lead.set({ email: fromForm } as any);
      await lead.save();
    }
    // without an e-mail (or without the e-mail of the system) the invitation is sent later from the student's screen
    if (!email) return;
    if (student.email !== email && !student.activatedAt) {
      student.set({ email } as any);
      await student.save();
    }
    if (student.activatedAt || student.blockedAt || !student.email) return;
    const { mailConfigured, sendMail } = await import("../MailServices/SendMail");
    if (!(await mailConfigured())) return;
    const { issueToken } = await import("../../analysis/Store");
    const { studentLinkMail } = await import("../MailServices/Templates");
    const { frontBase } = await import("../MailServices/Notify");
    const token = await issueToken(student, "invite");
    await sendMail({ to: student.email, ...studentLinkMail("invite", student.name, `${frontBase()}/portal/ativar/${token}`, "7 dias"), idempotencyKey: `student-invite/${student.id}/${token.slice(0, 16)}`, leadId: lead.id });
  } catch (err) {
    warnings.push(`O convite do Portal do Aluno não foi enviado (${(err as Error).message}). Envie pela tela do aluno.`);
  }
};
