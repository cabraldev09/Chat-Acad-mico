import fs from "fs";
import { isEmail } from "../helpers/Email";
import { Request, Response } from "express";
import { Op, WhereOptions } from "sequelize";

import AppError from "../errors/AppError";
import { getPublicUrl } from "../helpers/PublicUrl";
import { isManagerRole, roleOf } from "../helpers/Roles";
import { academicWhereOf, curricularWhereOf, inTeamOfPolos, polosOfCoordination, studentWhereOf } from "../helpers/PoloAccess";
import type { PoloLimit } from "../services/CrmServices/EnrollLead";
import { assertLead } from "../middleware/scope";
import { hasContactAccessOrFree } from "../middleware/canAccessContact";
import AcademicAnalysis from "../models/AcademicAnalysis";
import CurricularAnalysis from "../models/CurricularAnalysis";
import Polo from "../models/Polo";
import Student from "../models/Student";
import User from "../models/User";
import {
  addCurricularSubject,
  listAnalysisEvents,
  removeCurricularSubject,
  academicView,
  correctAcademic,
  correctCurricularSubject,
  createAcademic,
  createCurricular,
  createStudent,
  curricularView,
  getRules,
  issueToken,
  normalizeRgm,
  saveRules,
  searchStudents,
  studentView,
  updateCurricular,
  countDueFollowUps,
  listDueFollowUps,
  listStaleEnrollmentCases,
  setEnrollment
} from "../analysis/Store";
import { buildCommercialMessage, buildCommercialProposal, type CommercialProposalInput } from "../analysis/domain/commercial/proposal";
import { analysisDocumentPath, removeAnalysisDocument } from "../analysis/Documents";
import { ticketFromTarget } from "../helpers/ChatTarget";
import Lead from "../models/Lead";
import { assertTutorChoice, assignTutor, recordAnalysis } from "../services/TutoriaServices/AnalysisRecord";
import { assertTicketAccess } from "../middleware/canAccessTicket";
import ShowTicketService from "../services/TicketServices/ShowTicketService";
import SendWhatsAppMessage from "../services/WbotServices/SendWhatsAppMessage";
import { mailConfigured, sendMail } from "../services/MailServices/SendMail";
import { studentAnalysisMail, studentLinkMail } from "../services/MailServices/Templates";
import { notify } from "../services/MailServices/Notify";
import { logger } from "../utils/logger";

// ------------------------------------------------------------------ who may do what
// Curricular analysis (the candidate's entry forecast): the whole sales side, the tutors and the management.
// Academic analysis and the students of the portal: the tutors (their own students) and the management.

const me = (req: Request): number => Number(req.user.id);
const isManager = (req: Request): boolean => isManagerRole(roleOf(req.user));
// the coordination hands a student only to a person of the team of its polos (the administration: anyone)
const tutorLimitOf = async (req: Request): Promise<PoloLimit | null> => {
  const polos = await polosOfCoordination(req);
  return polos ? { polos, coordination: true } : null;
};
const assertTutorOfTeam = async (req: Request, userId: number | null | undefined): Promise<void> => {
  const polos = await polosOfCoordination(req);
  if (polos && userId && userId !== me(req) && !(await inTeamOfPolos(polos, userId))) throw new AppError("ERR_NO_PERMISSION", 403);
};
const isTutor = (req: Request): boolean => roleOf(req.user) === "tutor";

// N-2 (LGPD): a RGM or e-mail that belongs to a student the coordination does not see (another polo, or no polo) is answered with the
// same generic words as the preview of the import, never "Já existe um aluno com este RGM/e-mail" (that told the student exists, and
// which data matched). A student it sees keeps the precise 409; the administration is unchanged. The tutor too (N-2, rest): a tutor sees
// only the students it follows, so a RGM or e-mail of any other student gets the same generic words.
export const OUTSIDE_STUDENT = "Fora dos seus polos: só a administração altera este aluno";
// the tutor has no polos to speak of: its own words (Segurança, O-1)
export const OTHER_TUTOR_STUDENT = "Aluno de outro responsável: fale com a administração.";
// the polos whose students the person sees besides its own (null = sees every student: the administration)
const visiblePolosOf = async (req: Request): Promise<number[] | null> => (isTutor(req) ? [] : polosOfCoordination(req));
const assertNoHiddenStudent = async (req: Request, polos: number[] | null, match: { rgm?: string; email?: string | null }, exceptId?: number): Promise<void> => {
  if (!polos) return;
  const or: any[] = [];
  if (match.rgm) or.push({ rgm: match.rgm });
  if (match.email) or.push({ email: match.email });
  if (!or.length) return;
  const found = await Student.findAll({ where: { [Op.or]: or }, attributes: ["id", "poloId", "responsibleUserId"] });
  const hidden = found.some(x => x.id !== exceptId && x.responsibleUserId !== me(req) && !(x.poloId && polos.includes(Number(x.poloId))));
  if (hidden) throw new AppError(isTutor(req) ? OTHER_TUTOR_STUDENT : OUTSIDE_STUDENT, 403);
};
const emailOf = (v: unknown): string | null => (v ? String(v).trim().toLowerCase() : null);
const frontBase = (): string => String(process.env.FRONTEND_URL || "").split(",")[0].trim().replace(/\/$/, "") || "http://localhost:3000";

const mustAcademic = (req: Request): void => {
  if (!isManager(req) && !isTutor(req)) throw new AppError("ERR_NO_PERMISSION", 403);
};

const fileOf = (req: Request): { bytes: Buffer; name: string } => {
  const file = (req as any).file as Express.Multer.File | undefined;
  if (!file || !file.buffer) throw new AppError("Envie um arquivo PDF.", 400);
  return { bytes: file.buffer, name: file.originalname || "documento.pdf" };
};

const num = (v: unknown): number | null => {
  if (v === undefined || v === null || v === "") return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};

// ------------------------------------------------------------------ rules


// the name of the polo of each analysis (the view carries the id)
const withPolo = async <T extends { poloId: number | null }>(views: T[]): Promise<Array<T & { poloName: string | null }>> => {
  const ids = [...new Set(views.map(v => v.poloId).filter(Boolean))] as number[];
  const names = new Map((ids.length ? await Polo.findAll({ where: { id: ids }, attributes: ["id", "name"] }) : []).map(p => [p.id, p.name]));
  return views.map(v => ({ ...v, poloName: v.poloId ? names.get(v.poloId) || null : null }));
};
// who asked for each analysis (the manager follows it) and where it came from: a consultant on the screen or the AI agent in the conversation
const withRequester = async <T extends { userId: number | null }>(views: T[]): Promise<Array<T & { requesterName: string | null }>> => {
  const ids = [...new Set(views.map(v => v.userId).filter(Boolean))] as number[];
  const names = new Map((ids.length ? await User.findAll({ where: { id: ids }, attributes: ["id", "name"] }) : []).map(u => [u.id, u.name]));
  return views.map(v => ({ ...v, requesterName: v.userId ? names.get(v.userId) || null : null }));
};
const viewOf = async (row: CurricularAnalysis, withSubjects = true): Promise<any> => (await withRequester(await withPolo([curricularView(row, withSubjects)])))[0];

// the PDF kept with the analysis (only who may see the analysis reaches it)
const sendDocument = (row: { filePath: string | null; originalName: string | null }, res: Response): void => {
  const full = analysisDocumentPath(row.filePath);
  if (!full) throw new AppError("O documento desta análise não foi guardado (análise antiga). Envie o PDF de novo para conferir.", 410);
  res.setHeader("Content-Type", "application/pdf");
  res.setHeader("Content-Disposition", `inline; filename*=UTF-8''${encodeURIComponent(row.originalName || "documento.pdf")}`);
  res.setHeader("Cache-Control", "private, no-store");
  fs.createReadStream(full).pipe(res);
};

// a consultant with a return past due (the candidate of an analysis delivered more than 24 hours ago, with no answer "enrolled or not")
// does not start a new analysis or send a proposal before answering. The management is never blocked.
const mustAnswerFollowUps = async (req: Request): Promise<void> => {
  if (isManager(req)) return;
  const due = await listDueFollowUps(me(req), 5);
  if (!due.length) return;
  const total = await countDueFollowUps(me(req));
  throw new AppError("ERR_FOLLOWUP_PENDING", 409, {
    detail: `Pendentes: ${due.map(d => d.candidateName || d.courseName || `análise ${d.id}`).slice(0, 3).join(", ")}${total > 3 ? ` e mais ${total - 3}` : ""}.`,
    pending: due.map(d => ({ id: d.id, candidateName: d.candidateName, courseName: d.courseName, dueAt: d.followUpDueAt })),
    total
  });
};

export const rulesShow = async (_req: Request, res: Response): Promise<Response> => res.json(await getRules());
export const rulesSave = async (req: Request, res: Response): Promise<Response> => res.json(await saveRules(req.body));

// The lead (and the contact) an analysis is attached to must be one this person works on: attaching writes in the lead's history and
// puts the analysis in its record. Before, only the coordination was checked, and only when creating an academic analysis: a consultant
// could attach one to a colleague's lead. A link that does not change (the screen sends it back on every save) is not checked again.
const assertLinks = async (req: Request, leadId: unknown, contactId: unknown, current?: { leadId?: number | null; contactId?: number | null }): Promise<void> => {
  const lead = num(leadId);
  if (lead && lead !== Number(current?.leadId || 0)) await assertLead(req, lead);
  const contact = num(contactId);
  if (contact && contact !== Number(current?.contactId || 0) && !(await hasContactAccessOrFree(req, contact))) throw new AppError("ERR_NO_PERMISSION", 403);
};

// ------------------------------------------------------------------ curricular analysis

// who made it and the management change it; the tutor (or the consultant who owns the lead) of the person it is about may read it
const loadCurricular = async (req: Request, readOnly = false): Promise<CurricularAnalysis> => {
  const row = await CurricularAnalysis.findByPk(req.params.id);
  if (!row) throw new AppError("Análise não encontrada.", 404);
  // the coordination reaches only the analyses of its polos (a row with no polo is the administration's) and the ones it made
  const polos = await polosOfCoordination(req);
  if (polos && row.userId !== me(req) && !polos.includes(Number(row.poloId))) throw new AppError("ERR_NO_PERMISSION", 403);
  if (!isManager(req) && row.userId !== me(req)) {
    const lead = readOnly && row.leadId ? await Lead.findByPk(row.leadId, { attributes: ["onboardingTutorId", "ownerId"] }) : null;
    if (!lead || (lead.onboardingTutorId !== me(req) && lead.ownerId !== me(req))) throw new AppError("ERR_NO_PERMISSION", 403);
  }
  return row;
};

export const curricularIndex = async (req: Request, res: Response): Promise<Response> => {
  const where: WhereOptions = {};
  const and: any[] = [];
  if (!isManager(req)) and.push({ userId: me(req) });
  const polosOf = await polosOfCoordination(req);
  if (polosOf) and.push(curricularWhereOf(polosOf, me(req)));
  const q = String(req.query.search || "").trim();
  if (q) {
    const like = `%${q.replace(/[%_]/g, "")}%`;
    and.push({ [Op.or]: [{ candidateName: { [Op.iLike]: like } }, { courseName: { [Op.iLike]: like } }, { originalName: { [Op.iLike]: like } }] });
  }
  if (num(req.query.leadId)) and.push({ leadId: num(req.query.leadId) });
  if (num(req.query.contactId)) and.push({ contactId: num(req.query.contactId) });
  // the manager follows who asked, where and what is still unanswered
  if (isManager(req) && num(req.query.userId)) and.push({ userId: num(req.query.userId) });
  if (num(req.query.poloId)) and.push({ poloId: num(req.query.poloId) });
  const enrollment = String(req.query.enrollment || "").toUpperCase();
  if (["PENDING", "ENROLLED", "NOT_ENROLLED"].includes(enrollment)) and.push({ enrollmentStatus: enrollment });
  if (String(req.query.due || "") === "1") and.push({ status: "COMPLETED", enrollmentStatus: "PENDING", followUpDueAt: { [Op.lte]: new Date() } });
  const from = req.query.from ? new Date(String(req.query.from)) : null;
  const to = req.query.to ? new Date(String(req.query.to)) : null;
  if (from && !Number.isNaN(+from)) and.push({ createdAt: { [Op.gte]: from } });
  if (to && !Number.isNaN(+to)) and.push({ createdAt: { [Op.lte]: new Date(+to + 86400000 - 1) } });
  const pageSize = Math.min(100, Math.max(1, num(req.query.pageSize) || 50));
  const page = Math.max(1, num(req.query.page) || 1);
  const { rows, count } = await CurricularAnalysis.findAndCountAll({ where: and.length ? { [Op.and]: and } : where, order: [["createdAt", "DESC"]], limit: pageSize, offset: (page - 1) * pageSize });
  res.setHeader("X-Total-Count", String(count));
  return res.json(await withRequester(await withPolo(rows.map(r => curricularView(r, false)))));
};

export const curricularStore = async (req: Request, res: Response): Promise<Response> => {
  await mustAnswerFollowUps(req);
  const { bytes, name } = fileOf(req);
  const b = req.body || {};
  // the consultant says who the analysis is for (before the PDF is read: reading may cost)
  const candidate = String(b.candidateName || "").replace(/\s+/g, " ").trim();
  if (candidate.length < 3) throw new AppError("Informe o nome do aluno.", 400);
  const polo = num(b.poloId) ? await Polo.findByPk(num(b.poloId) as number) : null;
  if (!polo || polo.active === false) throw new AppError("Informe o polo do aluno.", 400);
  // the coordination makes analyses only for the polos it is in
  const myPolos = await polosOfCoordination(req);
  if (myPolos && !myPolos.includes(polo.id)) throw new AppError("ERR_NO_PERMISSION", 403);
  await assertLinks(req, b.leadId, b.contactId);
  if (isManager(req) && b.tutorId !== undefined && b.tutorId !== "") await assertTutorChoice({ leadId: num(b.leadId), tutorId: b.tutorId === "auto" ? "auto" : Number(b.tutorId) || null }, await tutorLimitOf(req));
  const row = await createCurricular(me(req), bytes, name, {
    poloId: polo.id,
    entryPeriod: num(b.entryPeriod),
    startTerm: b.startTerm ? String(b.startTerm).trim() : undefined,
    leadId: num(b.leadId),
    contactId: num(b.contactId),
    candidateName: candidate
  });
  if (row.leadId) {
    if (isManager(req) && b.tutorId !== undefined && b.tutorId !== "") await assignTutor(me(req), { leadId: row.leadId, tutorId: b.tutorId === "auto" ? "auto" : Number(b.tutorId) || null }, await tutorLimitOf(req));
    await recordAnalysis({ kind: "curricular", id: row.id, actorId: me(req), leadId: row.leadId, who: candidate, course: row.courseName || null });
  }
  return res.status(201).json(await viewOf(row));
};

export const curricularShow = async (req: Request, res: Response): Promise<Response> => res.json(await viewOf(await loadCurricular(req, true)));

export const curricularUpdate = async (req: Request, res: Response): Promise<Response> => {
  const row = await loadCurricular(req);
  const b = req.body || {};
  const movedTo = b.poloId === undefined ? null : num(b.poloId);
  const myPolos = await polosOfCoordination(req);
  if (myPolos && movedTo && !myPolos.includes(movedTo)) throw new AppError("ERR_NO_PERMISSION", 403);
  await assertLinks(req, b.leadId, b.contactId, row);
  const out = await updateCurricular(row, {
    entryPeriod: b.entryPeriod === undefined ? undefined : num(b.entryPeriod),
    startTerm: b.startTerm === undefined ? undefined : String(b.startTerm).trim(),
    leadId: b.leadId === undefined ? undefined : num(b.leadId),
    contactId: b.contactId === undefined ? undefined : num(b.contactId),
    poloId: b.poloId === undefined ? undefined : num(b.poloId),
    candidateName: b.candidateName
  }, me(req));
  return res.json(await viewOf(out));
};

export const curricularSubject = async (req: Request, res: Response): Promise<Response> => {
  const row = await loadCurricular(req);
  const b = req.body || {};
  const out = await correctCurricularSubject(row, String(req.params.subjectId), { status: b.status, name: b.name, period: b.period === undefined ? undefined : Number(b.period), workload: b.workload === undefined ? undefined : Number(b.workload) }, me(req));
  return res.json(await viewOf(out));
};

// a discipline the document did not bring, added by hand (it stays marked as manual, and the trail says who added it)
export const curricularSubjectAdd = async (req: Request, res: Response): Promise<Response> => {
  const row = await loadCurricular(req);
  const b = req.body || {};
  const out = await addCurricularSubject(row, me(req), { name: b.name, period: Number(b.period), workload: Number(b.workload), status: b.status });
  return res.status(201).json(await viewOf(out));
};

export const curricularSubjectRemove = async (req: Request, res: Response): Promise<Response> => {
  const row = await loadCurricular(req);
  return res.json(await viewOf(await removeCurricularSubject(row, me(req), String(req.params.subjectId))));
};

// who changed what, and when
export const curricularEvents = async (req: Request, res: Response): Promise<Response> => {
  const row = await loadCurricular(req);
  return res.json({ events: await listAnalysisEvents("CURRICULAR", row.id) });
};

// ------------------------------------------------------------------ the 24-hour return and the commercial proposal

export const curricularEnrollment = async (req: Request, res: Response): Promise<Response> => {
  const row = await loadCurricular(req);
  const b = req.body || {};
  const out = await setEnrollment(row, me(req), { status: b.status, note: b.note, reanalysis: b.reanalysis === true });
  return res.json(await viewOf(out));
};

// returns waiting for an answer: the owner sees theirs, the management sees everyone's and the cases without enrollment for too long
export const followUps = async (req: Request, res: Response): Promise<Response> => {
  const scope = isManager(req) ? null : me(req);
  // the coordination: only the returns of the analyses of its polos
  const polosOf = await polosOfCoordination(req);
  const extra = polosOf ? curricularWhereOf(polosOf, me(req)) : undefined;
  const [rows, total, stale] = await Promise.all([listDueFollowUps(scope, 20, extra), countDueFollowUps(scope, extra), isManager(req) ? listStaleEnrollmentCases(null, 6, extra) : Promise.resolve([])]);
  const owners = new Map<number, string>();
  if (isManager(req)) {
    const ids = [...new Set([...rows, ...stale].map(r => r.userId).filter(Boolean))];
    (await User.findAll({ where: { id: ids }, attributes: ["id", "name"] })).forEach(u => owners.set(u.id, u.name));
  }
  const item = (r: CurricularAnalysis) => ({ id: r.id, candidateName: r.candidateName, courseName: r.courseName, dueAt: r.followUpDueAt, reanalysis: !!r.enrollmentReanalysisAt, status: r.enrollmentStatus, ownerName: owners.get(r.userId) || null, deliveredAt: r.enrollmentReanalysisAt || r.createdAt });
  return res.json({ total, due: rows.map(item), stale: stale.map(item) });
};

const proposalInputOf = (row: CurricularAnalysis): CommercialProposalInput => {
  const view = curricularView(row, false);
  const result: any = view.result || {};
  const totals = result.totals || { total: 0, exempted: 0, periods: [] };
  const sim = result.simulation;
  return {
    studentName: row.candidateName || null,
    courseName: row.courseName || null,
    totalSubjects: totals.total || 0,
    exemptedSubjects: totals.exempted || 0,
    totalPeriods: Math.max(0, ...(totals.periods || [0])),
    projectedPeriods: sim ? (sim.semestersRemaining ?? sim.semesters?.length ?? null) : null,
    estimatedCompletionTerm: sim?.estimatedCompletionTerm || null
  };
};

export const curricularProposal = async (req: Request, res: Response): Promise<Response> => {
  const row = await loadCurricular(req);
  const input = proposalInputOf(row);
  return res.json({ ...buildCommercialProposal(input), message: buildCommercialMessage(input) });
};

// the message of the proposal goes to the chosen contact (its open conversation, or a new one) and the analysis is linked to it
export const curricularSendProposal = async (req: Request, res: Response): Promise<Response> => {
  await mustAnswerFollowUps(req);
  const row = await loadCurricular(req);
  if (row.status !== "COMPLETED") throw new AppError("A análise ainda não está pronta para ser enviada.", 400);
  const ticketId = await ticketFromTarget(req, req.body || {});
  await assertTicketAccess(req, ticketId, "send");
  const ticket = await ShowTicketService(ticketId);
  if (ticket.status === "closed") throw new AppError("Só é possível enviar para conversas abertas.", 400);
  if (ticket.isGroup) throw new AppError("A proposta tem dados do candidato: envie para um contato, não para um grupo.", 400);
  await SendWhatsAppMessage({ body: buildCommercialMessage(proposalInputOf(row)), ticket });
  if (!row.contactId) await row.update({ contactId: ticket.contactId });
  return res.json({ ok: true, ticketId });
};

export const curricularFile = async (req: Request, res: Response): Promise<void> => sendDocument(await loadCurricular(req, true), res);

export const academicFile = async (req: Request, res: Response): Promise<void> => sendDocument(await loadAcademic(req), res);

export const curricularRemove = async (req: Request, res: Response): Promise<Response> => {
  const row = await loadCurricular(req);
  removeAnalysisDocument(row.filePath);
  await row.destroy();
  return res.status(204).end();
};

// ------------------------------------------------------------------ academic analysis

// a tutor reaches the analyses of the students they follow and the ones they made; the management reaches all
const academicScope = async (req: Request): Promise<any[]> => {
  const polosOf = await polosOfCoordination(req);
  if (polosOf) return [academicWhereOf(polosOf, me(req))];
  if (isManager(req)) return [];
  const mine = await Student.findAll({ where: { responsibleUserId: me(req) }, attributes: ["id"] });
  return [{ [Op.or]: [{ userId: me(req) }, { studentId: { [Op.in]: mine.map(s => s.id) } }] }];
};

const academicInPolos = async (row: AcademicAnalysis, polos: number[]): Promise<boolean> => {
  if (row.studentId) {
    const s = await Student.findByPk(row.studentId, { attributes: ["id", "poloId"] });
    if (s && polos.includes(Number(s.poloId))) return true;
  }
  if (row.leadId) {
    const l = await Lead.findByPk(row.leadId, { attributes: ["id", "poloId"] });
    if (l && polos.includes(Number(l.poloId))) return true;
  }
  return false;
};

const loadAcademic = async (req: Request): Promise<AcademicAnalysis> => {
  mustAcademic(req);
  const row = await AcademicAnalysis.findByPk(req.params.id);
  if (!row) throw new AppError("Análise não encontrada.", 404);
  // the coordination: an analysis of a student or of a lead of its polos, or one it made
  const polosOf = await polosOfCoordination(req);
  if (polosOf && row.userId !== me(req) && !(await academicInPolos(row, polosOf))) throw new AppError("ERR_NO_PERMISSION", 403);
  if (!isManager(req) && row.userId !== me(req)) {
    const student = row.studentId ? await Student.findByPk(row.studentId, { attributes: ["responsibleUserId"] }) : null;
    const lead = !student && row.leadId ? await Lead.findByPk(row.leadId, { attributes: ["onboardingTutorId"] }) : null;
    if ((!student || student.responsibleUserId !== me(req)) && (!lead || lead.onboardingTutorId !== me(req))) throw new AppError("ERR_NO_PERMISSION", 403);
  }
  return row;
};

export const academicIndex = async (req: Request, res: Response): Promise<Response> => {
  mustAcademic(req);
  const and: any[] = [{ isCurrent: true }, ...(await academicScope(req))];
  const q = String(req.query.search || "").trim();
  if (q) {
    const like = `%${q.replace(/[%_]/g, "")}%`;
    and.push({ [Op.or]: [{ studentName: { [Op.iLike]: like } }, { rgm: { [Op.iLike]: like } }, { courseName: { [Op.iLike]: like } }] });
  }
  if (num(req.query.leadId)) and.push({ leadId: num(req.query.leadId) });
  const rows = await AcademicAnalysis.findAll({ where: { [Op.and]: and }, order: [["createdAt", "DESC"]], limit: 100 });
  return res.json(rows.map(r => academicView(r, false)));
};

export const academicStore = async (req: Request, res: Response): Promise<Response> => {
  mustAcademic(req);
  const { bytes, name } = fileOf(req);
  const b = req.body || {};
  let student: Student | null = null;
  if (num(b.studentId)) {
    student = await Student.findByPk(num(b.studentId) as number);
    if (!student) throw new AppError("Aluno não encontrado.", 404);
    if (!isManager(req) && student.responsibleUserId !== me(req)) throw new AppError("ERR_NO_PERMISSION", 403);
    await assertStudentInPolos(req, student);
  }
  // an analysis is attached only to a lead (and a contact) this person works on: the coordination's polos, the consultant's own leads
  await assertLinks(req, b.leadId, b.contactId);
  if (isManager(req) && (student || num(b.leadId)) && b.tutorId !== undefined && b.tutorId !== "") {
    await assertTutorChoice({ leadId: num(b.leadId) || student?.leadId || null, studentId: student?.id || null, tutorId: b.tutorId === "auto" ? "auto" : Number(b.tutorId) || null }, await tutorLimitOf(req));
  }
  const { analysis, reused } = await createAcademic(me(req), bytes, name, { student, origin: "STAFF_UPLOAD", leadId: num(b.leadId) || student?.leadId || undefined, contactId: num(b.contactId) });
  if (!reused) {
    if (isManager(req) && (student || num(b.leadId)) && b.tutorId !== undefined && b.tutorId !== "") await assignTutor(me(req), { leadId: num(b.leadId) || student?.leadId || null, studentId: student?.id || null, tutorId: b.tutorId === "auto" ? "auto" : Number(b.tutorId) || null }, await tutorLimitOf(req));
    await recordAnalysis({ kind: "academic", id: analysis.id, actorId: me(req), leadId: analysis.leadId || null, studentId: analysis.studentId || null, who: analysis.studentName || student?.name || null, course: analysis.courseName || null });
  }
  return res.status(reused ? 200 : 201).json({ ...academicView(analysis), reused });
};

export const academicShow = async (req: Request, res: Response): Promise<Response> => {
  const row = await loadAcademic(req);
  const history = row.studentId ? await AcademicAnalysis.findAll({ where: { studentId: row.studentId }, order: [["version", "DESC"]] }) : [];
  return res.json({ ...academicView(row), versions: history.map(h => ({ id: h.id, version: h.version, isCurrent: h.isCurrent, origin: h.origin, createdAt: h.createdAt, changeSummary: academicView(h, false).changeSummary })) });
};

// the student who already uses the portal is told when the team publishes a new version of the analysis
const notifyAnalysis = (student: Student | null, course: string | null): void => {
  if (student && student.activatedAt && !student.blockedAt) notify(student.email, studentAnalysisMail(student.name, course || student.courseName || "", `${frontBase()}/portal/login`), "student analysis", { leadId: student.leadId || null });
};

export const academicUpdate = async (req: Request, res: Response): Promise<Response> => {
  const row = await loadAcademic(req);
  const b = req.body || {};
  await assertLinks(req, b.leadId, b.contactId, row);
  const out = await correctAcademic(row, me(req), {
    currentPeriod: b.currentPeriod === undefined ? undefined : num(b.currentPeriod),
    enrollment: b.enrollmentSituation === undefined ? undefined : String(b.enrollmentSituation || "") || null,
    discipline: b.discipline && typeof b.discipline === "object" ? b.discipline : undefined
  });
  if (out.id !== row.id && row.studentId) notifyAnalysis(await Student.findByPk(row.studentId), out.courseName);
  if (b.leadId !== undefined) await out.update({ leadId: num(b.leadId) });
  if (b.contactId !== undefined) await out.update({ contactId: num(b.contactId) });
  return res.json(academicView(out));
};

export const academicRemove = async (req: Request, res: Response): Promise<Response> => {
  const row = await loadAcademic(req);
  // what is part of a student's history is not deleted by the common action
  if (row.studentId) throw new AppError("Esta análise faz parte do histórico de um aluno e não pode ser excluída.", 400);
  removeAnalysisDocument(row.filePath);
  await row.destroy();
  return res.status(204).end();
};

// ------------------------------------------------------------------ students of the portal

const assertStudentInPolos = async (req: Request, s: Student): Promise<void> => {
  const polosOf = await polosOfCoordination(req);
  if (polosOf && s.responsibleUserId !== me(req) && !polosOf.includes(Number(s.poloId))) throw new AppError("ERR_NO_PERMISSION", 403);
};

const loadStudent = async (req: Request): Promise<Student> => {
  mustAcademic(req);
  const s = await Student.findByPk(req.params.id);
  if (!s) throw new AppError("Aluno não encontrado.", 404);
  if (!isManager(req) && s.responsibleUserId !== me(req)) throw new AppError("ERR_NO_PERMISSION", 403);
  await assertStudentInPolos(req, s);
  return s;
};

export const studentIndex = async (req: Request, res: Response): Promise<Response> => {
  mustAcademic(req);
  const and: any[] = [];
  if (!isManager(req)) and.push({ responsibleUserId: me(req) });
  const polosOf = await polosOfCoordination(req);
  if (polosOf) and.push(studentWhereOf(polosOf, me(req)));
  const q = String(req.query.search || "").trim();
  if (q) and.push(searchStudents(q));
  const students = await Student.findAll({ where: and.length ? { [Op.and]: and } : {}, order: [["name", "ASC"]], limit: 300 });
  const users = await User.findAll({ where: { id: { [Op.in]: students.map(s => s.responsibleUserId).filter(Boolean) } }, attributes: ["id", "name"] });
  const names = new Map(users.map(u => [u.id, u.name]));
  const current = await AcademicAnalysis.findAll({ where: { studentId: { [Op.in]: students.map(s => s.id) }, isCurrent: true } });
  const byStudent = new Map(current.map(a => [a.studentId, a]));
  return res.json(
    students.map(s => {
      const a = byStudent.get(s.id);
      return { ...studentView(s), responsibleName: s.responsibleUserId ? names.get(s.responsibleUserId) || null : null, current: a ? academicView(a, false) : null };
    })
  );
};

export const studentStore = async (req: Request, res: Response): Promise<Response> => {
  mustAcademic(req);
  const b = req.body || {};
  // a tutor follows the students they create; the management chooses who follows
  const responsible = isManager(req) ? num(b.responsibleUserId) || me(req) : me(req);
  await assertTutorOfTeam(req, responsible);
  await assertLinks(req, b.leadId, undefined);
  // the coordination creates students only in the polos it is in (the polo of the lead when none is given, or its only polo)
  let poloId = num(b.poloId);
  const myPolos = await polosOfCoordination(req);
  if (myPolos) {
    if (num(b.leadId)) await assertLead(req, num(b.leadId) as number);
    if (!poloId && num(b.leadId)) poloId = (await Lead.findByPk(num(b.leadId) as number, { attributes: ["poloId"] }))?.poloId || null;
    if (!poloId && myPolos.length === 1) [poloId] = myPolos;
    if (!poloId || !myPolos.includes(poloId)) throw new AppError("ERR_NO_PERMISSION", 403);
  }
  await assertNoHiddenStudent(req, await visiblePolosOf(req), { rgm: normalizeRgm(b.rgm), email: emailOf(b.email) });
  const s = await createStudent({ rgm: b.rgm, name: b.name, email: b.email, phone: b.phone, courseName: b.courseName, poloId, responsibleUserId: responsible, leadId: num(b.leadId) });
  return res.status(201).json(studentView(s));
};

export const studentShow = async (req: Request, res: Response): Promise<Response> => {
  const s = await loadStudent(req);
  const versions = await AcademicAnalysis.findAll({ where: { studentId: s.id }, order: [["version", "DESC"]] });
  const current = versions.find(v => v.isCurrent) || null;
  return res.json({ ...studentView(s), current: current ? academicView(current) : null, versions: versions.map(v => academicView(v, false)) });
};

export const studentUpdate = async (req: Request, res: Response): Promise<Response> => {
  const s = await loadStudent(req);
  const b = req.body || {};
  const patch: any = {};
  if (b.name !== undefined) {
    const name = String(b.name).trim().slice(0, 160);
    if (!name) throw new AppError("Informe o nome do aluno.", 400);
    patch.name = name;
  }
  if (b.phone !== undefined) patch.phone = b.phone ? String(b.phone).slice(0, 40) : null;
  if (b.courseName !== undefined) patch.courseName = b.courseName ? String(b.courseName).slice(0, 200) : null;
  if (b.email !== undefined) {
    const email = b.email ? String(b.email).trim().toLowerCase() : null;
    if (email && !isEmail(email)) throw new AppError("E-mail inválido.", 400);
    if (email && email !== s.email) await assertNoHiddenStudent(req, await visiblePolosOf(req), { email }, s.id);
    if (email && email !== s.email && (await Student.findOne({ where: { email } }))) throw new AppError("Já existe um aluno com este e-mail.", 409);
    patch.email = email;
    // another address means another person may be reading: the old sessions stop
    if (email !== s.email) patch.sessionVersion = (s.sessionVersion || 0) + 1;
  }
  if (b.responsibleUserId !== undefined && isManager(req)) {
    patch.responsibleUserId = num(b.responsibleUserId);
    if (patch.responsibleUserId && patch.responsibleUserId !== s.responsibleUserId) await assertTutorOfTeam(req, patch.responsibleUserId);
  }
  if (b.blocked !== undefined) {
    patch.blockedAt = b.blocked ? new Date() : null;
    patch.sessionVersion = (patch.sessionVersion ?? s.sessionVersion ?? 0) + 1;
  }
  await s.update(patch);
  return res.json(studentView(s));
};

// The invitation: a link to choose the password. It goes by e-mail when the account is set up; the link is always
// returned too, so the tutor can send it by WhatsApp.
export const studentInvite = async (req: Request, res: Response): Promise<Response> => {
  const s = await loadStudent(req);
  if (s.blockedAt) throw new AppError("Este acesso está bloqueado. Desbloqueie antes de convidar.", 400);
  const token = await issueToken(s, s.activatedAt ? "reset" : "invite");
  const link = `${frontBase()}/portal/ativar/${token}`;
  let emailed = false;
  if (s.email && (await mailConfigured())) {
    try {
      await sendMail({ to: s.email, ...studentLinkMail(s.activatedAt ? "reset" : "invite", s.name, link, s.activatedAt ? "1 hora" : "7 dias"), idempotencyKey: `student-invite/${s.id}/${token.slice(0, 16)}`, leadId: s.leadId || null });
      emailed = true;
    } catch (err) {
      logger.warn(`student invite mail not sent: ${(err as Error).message}`);
    }
  }
  return res.json({ link, emailed, expires: s.activatedAt ? "1 hora" : "7 dias" });
};

// the staff sends a document on behalf of the student: the same checks (RGM and course) and the same versioning
export const studentUpload = async (req: Request, res: Response): Promise<Response> => {
  const s = await loadStudent(req);
  const { bytes, name } = fileOf(req);
  const { analysis, reused } = await createAcademic(me(req), bytes, name, { student: s, origin: "STAFF_UPLOAD" });
  if (!reused) notifyAnalysis(s, analysis.courseName);
  return res.status(reused ? 200 : 201).json({ ...academicView(analysis), reused });
};

export const portalUrl = (_req: Request, res: Response): Response => res.json({ url: `${frontBase()}/portal/login`, backend: getPublicUrl() });
void normalizeRgm;

// the analyses of one person (the lead, and the portal student made from it), newest first: the record of the student shows them
export const leadAnalyses = async (req: Request, res: Response): Promise<Response> => {
  const leadId = Number(req.params.id) || 0;
  const students = await Student.findAll({ where: { leadId } as any, attributes: ["id"] });
  const academic = await AcademicAnalysis.findAll({
    where: { isCurrent: true, [Op.or]: [{ leadId }, ...(students.length ? [{ studentId: { [Op.in]: students.map(x => x.id) } }] : [])] } as any,
    attributes: ["id", "courseName", "status", "version", "createdAt", "userId"], order: [["createdAt", "DESC"]], limit: 20
  });
  const curricular = await CurricularAnalysis.findAll({ where: { leadId } as any, attributes: ["id", "courseName", "status", "createdAt", "userId"], order: [["createdAt", "DESC"]], limit: 20 });
  const ids = [...new Set([...academic, ...curricular].map(a => a.userId).filter(Boolean))] as number[];
  const users = ids.length ? await User.findAll({ where: { id: ids } as any, attributes: ["id", "name"] }) : [];
  const by = (id: number | null) => users.find(u => u.id === id)?.name || null;
  return res.json([
    ...academic.map(a => ({ kind: "academic", id: a.id, title: "Análise acadêmica", course: a.courseName || null, status: a.status || null, version: a.version || null, createdAt: a.createdAt, by: by(a.userId) })),
    ...curricular.map(c => ({ kind: "curricular", id: c.id, title: "Análise curricular", course: c.courseName || null, status: c.status || null, version: null, createdAt: c.createdAt, by: by(c.userId) }))
  ].sort((x, y) => +new Date(y.createdAt) - +new Date(x.createdAt)));
};
