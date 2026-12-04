import { canTutorPolo, isOwnTutorOfPolo, tutorsOfPolo } from "../PoloServices/TutorsOfPolo";
import { inTeamOfPolos } from "../../helpers/PoloAccess";
import UserQueue from "../../models/UserQueue";
import { roleOf } from "../../helpers/Roles";
import sequelize from "../../database";
import { Op } from "sequelize";

import AppError from "../../errors/AppError";
import { logger } from "../../utils/logger";
import { getSetting } from "../../helpers/AppSettings";
import { getIO } from "../../libs/socket";
import Lead from "../../models/Lead";
import LeadStage from "../../models/LeadStage";
import LeadTask from "../../models/LeadTask";
import LeadEnrollment from "../../models/LeadEnrollment";
import Course from "../../models/Course";
import { touchAnalytics } from "../AnalyticsServices/Realtime";
import Polo from "../../models/Polo";
import PoloMember from "../../models/PoloMember";
import Queue from "../../models/Queue";
import Ticket from "../../models/Ticket";
import { normTerm } from "../../helpers/EntryTerm";
import { createLiveTicket, liveTicketOf } from "../TicketServices/LiveTicket";
import TicketEvent from "../../models/TicketEvent";
import User from "../../models/User";
import { connectionOfTeam, TUTORIA_SEGMENTS } from "../ChannelServices/ConnectionTeam";
import Whatsapp from "../../models/Whatsapp";
import { pickUserForQueue } from "../AutomationServices/AutoAssignTicket";
import syncPoloQueues from "../PoloServices/SyncPoloQueues";
import { createEnrollmentCharge } from "../PaymentServices/EnrollmentPayments";
import { markFeeExempt, markFeePaid, markFeePending } from "../PaymentServices/FeeTags";
import { startDocuments } from "./Documents";
import ShowTicketService from "../TicketServices/ShowTicketService";
import UpdateTicketService from "../TicketServices/UpdateTicketService";
import dispatchWebhook from "../WebhookServices/DispatchWebhook";
import { addActivity, changeStage, loadLead, resolveLeadTarget } from "./LeadCore";
import { markMilestone } from "../CommercialServices/Milestones";
import { tutorConnectionFor } from "../TicketServices/TutorNumber";
import Student from "../../models/Student";
import { assertRgmFree, handoverNote, portalAccessAtEnrollment, rgmOf, studentForEnrollment } from "./EnrollStudent";
import { notifyOnboarding, notifyTaskAssigned } from "./TaskNotify";


const processAtEnroll = async (leadId: number, contactId: number, actorId?: number | null): Promise<void> => {
  try {
    const sale = await Ticket.findOne({ where: { contactId, segment: { [Op.ne]: "onboarding" } }, order: [["updatedAt", "DESC"]] });
    if (!sale) return;
    const { copilotOf } = await import("../CommercialServices/Process");
    const copilot = await copilotOf(sale);
    const done = copilot.steps.filter(st => st.done).map(st => st.key);
    const missing = copilot.steps.filter(st => !st.done && !st.optional).map(st => st.key);
    await addActivity(leadId, actorId, "process_at_enroll", `Processo na matrícula: ${done.length} de ${copilot.steps.filter(st => !st.optional).length} etapas`, { ticketId: sale.id, userId: sale.userId || null, done, missing });
  } catch (err) {
    logger.warn(`Retrato do processo na matrícula do lead #${leadId} não salvo: ${(err as Error).message}`);
  }
};

// Who is not the administration moves and hands students only inside their polos (null = no limit): the polo of destination is one of
// `polos`; the coordination also hands a student only to a tutor of the team of its polos who already works the polo's tutoring (it
// never puts a tutor of somewhere else into a polo's tutoring queue). Checked before anything is written.
export interface PoloLimit { polos: number[]; coordination: boolean }
const assertPoloLimit = (limit: PoloLimit | null | undefined, poloId: number): void => {
  if (limit && !limit.polos.includes(Number(poloId))) throw new AppError("ERR_NO_PERMISSION", 403);
};
export const assertTutorLimit = async (limit: PoloLimit | null | undefined, poloId: number, tutorId: number): Promise<void> => {
  if (!limit || !limit.coordination) return;
  if (!(await inTeamOfPolos(limit.polos, tutorId)) || !(await isOwnTutorOfPolo(poloId, tutorId))) throw new AppError("ERR_NO_PERMISSION", 403);
};

export interface EnrollInput {
  poloId: number;
  limit?: PoloLimit | null;
  tutorId?: number | "auto" | null;
  note?: string;
  // "exempt": the consultant informs that there is no fee to charge (no charge, label "Matrícula isenta")
  fee?: "paid" | "now" | "later" | "exempt";
  feeDueDate?: string | null;
  // ignored: kept only so older screens that still send it do not break
  introMessage?: string | null;
  whatsappId?: number | null; // connection of the tutoring chat (default: the sales conversation's)
  // another enrollment of a student who is already enrolled (another course): it counts again and the tutor gets a new task
  additional?: boolean;
  courseId?: number | null;
  courseName?: string | null;
  // the registration number the institution gave the student: required to confirm the enrollment (the student of the portal is created with it)
  rgm?: string | null;
  // the entry term of the student ("2026/2"): the semester whose polo goal counts this enrollment (helpers/EntryTerm)
  entryTerm?: string | null;
}

// Confirms the enrollment and hands the student to the polo's tutoring team:
// the sales conversation is closed (the consultant keeps the lead, not the chat) and a

// the tutor chosen by hand: one of the polo's tutoring, or a tutor of another polo, who then joins this polo's tutoring so the student's
// conversation reaches them (the team is told)
const chosenTutor = async (polo: Polo, tutorId: number, warnings: string[]): Promise<User | null> => {
  const tutor = await User.findByPk(tutorId);
  // one of the polo's own tutors (a polo still without any lists every tutor as "outside": choosing one makes them part of it)
  const own = (await tutorsOfPolo(polo.id)).find(t => t.id === tutorId);
  if (own && !own.outside) return tutor;
  if (!tutor || !["tutor", "academico"].includes(roleOf(tutor))) throw new AppError("ERR_USER_NOT_IN_QUEUE", 422);
  const queue = await Queue.findOne({ where: { poloId: polo.id, role: "tutoria" } });
  if (!queue) throw new AppError("ERR_POLO_NO_TUTORING_QUEUE", 400);
  await UserQueue.findOrCreate({ where: { userId: tutor.id, queueId: queue.id } });
  warnings.push(`${tutor.name} passou a fazer parte da tutoria do polo ${polo.name} para acompanhar este aluno.`);
  return tutor;
};

// separate "onboarding" conversation opens for the tutor.
const enrollLeadCore = async (lead: Lead, actorId: number, input: EnrollInput) => {
  const warnings: string[] = [];
  const rgm = rgmOf(input.rgm);
  await assertRgmFree(rgm, lead.id);
  // the course confirmed in the dialog (the lead's own when nothing else was chosen)
  let course: Course | null = input.courseId ? await Course.findByPk(Number(input.courseId)) : null;
  if (input.courseId && !course) throw new AppError("ERR_COURSE_NOT_FOUND", 404);
  if (!course && lead.courseId) course = await Course.findByPk(lead.courseId);

  const polo = await Polo.findByPk(input.poloId);
  if (!polo) throw new AppError("ERR_NO_POLO_FOUND", 404);
  assertPoloLimit(input.limit, polo.id);
  if (input.tutorId && input.tutorId !== "auto") await assertTutorLimit(input.limit, polo.id, Number(input.tutorId));
  let queue = await Queue.findOne({
    where: { poloId: polo.id, role: "tutoria" },
    include: [{ model: User, as: "users", attributes: ["id", "name"] }]
  });
  if (!queue) {
    await syncPoloQueues(polo);
    queue = await Queue.findOne({
      where: { poloId: polo.id, role: "tutoria" },
      include: [{ model: User, as: "users", attributes: ["id", "name"] }]
    });
  }
  if (!queue) throw new AppError("ERR_POLO_NO_TUTORING_QUEUE", 400);

  // the tutor: chosen by hand (must work in the polo's tutoring) or picked by the queue rule
  let tutor: User | null = null;
  if (input.tutorId && input.tutorId !== "auto") {
    tutor = await chosenTutor(polo, Number(input.tutorId), warnings);
  } else {
    tutor = await pickUserForQueue(queue, true);
    if (!tutor) warnings.push("O polo não tem tutor cadastrado: a conversa ficou aguardando na fila de tutoria.");
  }

  // the won column of the lead's funnel
  const { firstStageOfType } = await import("./Pipelines");
  const won = await firstStageOfType(lead.pipelineId, "won");
  if (!won) throw new AppError("ERR_STAGE_NOT_FOUND", 400);

  const { contact, whatsapp: salesConn } = await resolveLeadTarget(lead, actorId, input.whatsappId || null);
  // the student's tutoring conversation lives on the TUTOR's number (their own connection, else the tutoring number set by
  // the administration, else a shared number). It is never the consultant's personal number.
  let whatsapp: Whatsapp | null = null;
  if (input.whatsappId) whatsapp = await Whatsapp.findByPk(input.whatsappId);
  // the tutoring number of the institution (Função do número = Tutoria): the tutor answers there, inside the system, and the consultant's
  // conversation stays on the consultants' number (each side with its own history)
  if (!whatsapp) whatsapp = await connectionOfTeam("tutoria");
  // (the tutor's own QR connection, the one that is connected first; else the tutoring number: the same rule as a transfer to the tutoring)
  if (!whatsapp && tutor) whatsapp = await tutorConnectionFor(tutor.id);
  if (!whatsapp) {
    const tutoriaConnId = Number(await getSetting("tutoria_whatsapp_id", "0")) || 0;
    whatsapp = tutoriaConnId ? await Whatsapp.findByPk(tutoriaConnId) : null;
  }
  // never the consultants' number (atendimento): their side does not see the tutoring
  if (!whatsapp) whatsapp = await Whatsapp.findOne({ where: { ownerId: null as any, channel: salesConn.channel, [Op.or]: [{ team: null }, { team: { [Op.ne]: "atendimento" } }] } as any, order: [["isDefault", "DESC"], ["id", "ASC"]] });
  if (!whatsapp) whatsapp = salesConn;
  // nothing else to talk from: the tutoring stays on the number of the sale. When it is a consultant's own phone (QR Code), the tutor
  // would answer through that phone; the person who confirms is told how to give the tutoring its own number
  if (whatsapp.id === salesConn.id && salesConn.ownerId && salesConn.ownerId !== tutor?.id) {
    warnings.push("Não há número da Tutoria: a ambientação ficou no número do consultor. Em Conexões, escolha a função Tutoria para um número.");
  }

  // 0) the picture of the sales process as it stood before the enrollment (afterwards ficha, taxa and comprovante count as done
  //    by themselves, so what was skipped could no longer be seen): read by Estatísticas → Comercial
  await processAtEnroll(lead.id, contact.id, actorId);

  // 1) the sales conversations end here
  const sales = await Ticket.findAll({
    where: { contactId: contact.id, status: { [Op.in]: ["open", "pending"] }, segment: { [Op.ne]: "onboarding" } }
  });
  for (const t of sales) {
    // eslint-disable-next-line no-await-in-loop
    await UpdateTicketService({ ticketData: { status: "closed" }, ticketId: t.id });
    // eslint-disable-next-line no-await-in-loop
    await TicketEvent.create({
      ticketId: t.id,
      type: "handoff",
      actorId,
      toQueueId: queue.id,
      toUserId: tutor?.id || null,
      note: "Matrícula confirmada: atendimento passou para a tutoria."
    });
  }

  // 2) the lead
  const entryTerm = normTerm(input.entryTerm);
  await lead.update({
    poloId: polo.id,
    poloSource: "enrollment",
    rgm,
    ...(entryTerm ? { entryTerm } : {}),
    ...(course && course.id !== lead.courseId ? { courseId: course.id } : {}),
    onboardingStatus: "pending",
    onboardingTutorId: tutor?.id || null,
    enrolledAt: new Date(),
    onboardingStartedAt: null,
    onboardingDoneAt: null,
    onboardingAlertAt: null
  });
  await changeStage(lead.id, won.id, actorId);
  // the only way to the "Matriculado" column is this one (the AI agent cannot do it); the agent only records the milestone
  void markMilestone(lead.id, "enrolled");
  // the tasks that asked for this enrollment (fee paid, form received) are done
  await LeadTask.update({ doneAt: new Date(), closedReason: "enrolled" } as any, { where: { leadId: lead.id, doneAt: null, automationKey: { [Op.like]: "enroll-after-%" } } as any });

  // 3) the tutor's own conversation
  let ticket = await Ticket.findOne({
    where: { contactId: contact.id, whatsappId: whatsapp.id, status: { [Op.in]: ["open", "pending"] }, segment: "onboarding" }
  });
  // the student already talks with the tutoring on another number: that conversation is the one (never a second one beside it)
  if (!ticket) {
    ticket = await Ticket.findOne({
      where: { contactId: contact.id, isGroup: false, status: { [Op.in]: ["open", "pending"] }, segment: { [Op.in]: TUTORIA_SEGMENTS } } as any,
      order: [["updatedAt", "DESC"]]
    });
    if (ticket) {
      const keep: Record<string, unknown> = { queueId: queue.id };
      if (!ticket.leadId) keep.leadId = lead.id;
      if (!ticket.userId && tutor) Object.assign(keep, { userId: tutor.id, status: "open" });
      ticket.set(keep as any);
      await ticket.save();
    }
  }
  // the tutoring talks on the same number as the commercial side (no number of its own yet): the person's conversation on that number
  // (just closed above) becomes the tutoring one, never a second one beside it (it showed two cards, one "Sem mensagens"); the tutor's
  // attendance starts from here (the time of the first answer is the tutor's)
  if (!ticket) {
    const same = await liveTicketOf(contact.id, whatsapp.id);
    if (same) {
      same.set({ status: tutor ? "open" : "pending", userId: tutor?.id || null, queueId: queue.id, segment: "onboarding", leadId: same.leadId || lead.id, closedAt: null, aiActive: false, chatbotNodeId: -1, firstResponseAt: null } as any);
      await same.save();
      ticket = same;
    }
  }
  if (!ticket) {
    ticket = await createLiveTicket({
      contactId: contact.id,
      whatsappId: whatsapp.id,
      status: tutor ? "open" : "pending",
      userId: tutor?.id || null,
      queueId: queue.id,
      segment: "onboarding",
      leadId: lead.id,
      isGroup: false,
      unreadMessages: 0,
      aiActive: false,
      chatbotNodeId: -1
    });
  }
  await TicketEvent.create({
    ticketId: ticket.id,
    type: "handoff",
    actorId,
    toQueueId: queue.id,
    toUserId: tutor?.id || null,
    note: input.note ? String(input.note).slice(0, 1000) : "Início da ambientação."
  });
  // the student of the portal is born here, with the RGM; and the tutor reads who arrived in one note of the conversation
  const actor = await User.findByPk(actorId, { attributes: ["id", "name"] });
  const student = await studentForEnrollment({ lead, rgm, courseName: course ? course.name : null, poloId: polo.id, tutorId: tutor?.id || null });
  await portalAccessAtEnrollment(lead, student, warnings);
  await TicketEvent.create({
    ticketId: ticket.id,
    type: "handoff",
    actorId,
    toQueueId: queue.id,
    toUserId: tutor?.id || null,
    note: await handoverNote({ lead, rgm, courseName: course ? course.name : null, poloName: polo.name, consultantName: actor ? actor.name : null, note: input.note })
  });
  const fresh = await ShowTicketService(ticket.id);
  getIO().to(fresh.status).to("notification").emit("ticket", { action: "update", ticket: fresh });

  // No greeting is sent here. The tutor sees the text the administration wrote ready in the message box ("Enviar
  // boas-vindas") and sends it, or not, when they decide to.

  // 4) the tutor's task
  if (tutor) {
    const tutorTask = await LeadTask.create({
      leadId: lead.id,
      userId: tutor.id,
      type: "outro",
      kind: "onboarding",
      title: "Ambientar o aluno na plataforma (1º acesso, AVA e contatos do polo)",
      dueAt: new Date(Date.now() + 4 * 3600000)
    } as any);
    void notifyTaskAssigned(tutorTask, actorId);
  }
  void notifyOnboarding(lead, "assigned", polo.name);


  await addActivity(
    lead.id,
    actorId,
    "system",
    `Matrícula confirmada com o RGM ${rgm}${course ? `, curso ${course.name}` : ""}. Polo ${polo.name}; tutor: ${tutor ? tutor.name : "aguardando na fila"}. Aluno do portal criado.${input.note ? ` Obs.: ${input.note}` : ""}`,
    { kind: "enrollment", rgm, courseId: course ? course.id : null, courseName: course ? course.name : null, poloId: polo.id, tutorId: tutor?.id || null, studentId: student.id, actorId, note: input.note ? String(input.note).slice(0, 1000) : null }
  );
  const out = (await loadLead(lead.id)) as Lead;
  getIO().emit("lead", { action: "update", lead: out });
  await dispatchWebhook("lead.enrolled", { leadId: lead.id, lead: lead.name, poloId: polo.id, tutorId: tutor?.id || null, rgm, course: course ? course.name : null, studentId: student.id });
  return { lead: out, ticketId: ticket.id, tutor: tutor ? { id: tutor.id, name: tutor.name } : null, warnings, studentId: student.id };
};


// A student who is already enrolled enrolls again (another course, maybe another polo): the first enrollment stays as it is, this one is
// recorded on its own, counts for the consultant who owns the lead and for the polo, and the tutor receives a task for it.
const enrollAdditional = async (lead: Lead, actorId: number, input: EnrollInput) => {
  const warnings: string[] = [];
  // each course has its own registration number
  const rgm = rgmOf(input.rgm);
  if (rgm === lead.rgm) throw new AppError("Este é o RGM da primeira matrícula. A nova matrícula tem outro número.", 409);
  if (await Student.findOne({ where: { rgm } })) throw new AppError("Já existe um aluno com este RGM.", 409);
  if (await LeadEnrollment.findOne({ where: { rgm } })) throw new AppError("Este RGM já está em outra matrícula.", 409);
  const polo = await Polo.findByPk(input.poloId);
  if (!polo) throw new AppError("ERR_NO_POLO_FOUND", 404);
  assertPoloLimit(input.limit, polo.id);
  if (input.tutorId && input.tutorId !== "auto") await assertTutorLimit(input.limit, polo.id, Number(input.tutorId));
  let queue = await Queue.findOne({ where: { poloId: polo.id, role: "tutoria" }, include: [{ model: User, as: "users", attributes: ["id", "name"] }] });
  if (!queue) {
    await syncPoloQueues(polo);
    queue = await Queue.findOne({ where: { poloId: polo.id, role: "tutoria" }, include: [{ model: User, as: "users", attributes: ["id", "name"] }] });
  }
  if (!queue) throw new AppError("ERR_POLO_NO_TUTORING_QUEUE", 400);
  let tutor: User | null = null;
  if (input.tutorId && input.tutorId !== "auto") {
    tutor = await chosenTutor(polo, Number(input.tutorId), warnings);
  } else {
    tutor = await pickUserForQueue(queue, true);
    if (!tutor) warnings.push("O polo não tem tutor cadastrado: a tarefa da ambientação ficou sem responsável.");
  }
  let courseName = input.courseName ? String(input.courseName).slice(0, 200) : null;
  let courseId: number | null = input.courseId ? Number(input.courseId) : null;
  if (courseId) {
    const course = await Course.findByPk(courseId);
    if (course) courseName = courseName || course.name;
    else courseId = null;
  }
  const row = await LeadEnrollment.create({
    leadId: lead.id,
    ownerId: lead.ownerId || null,
    poloId: polo.id,
    tutorId: tutor?.id || null,
    actorId,
    courseId,
    courseName,
    rgm,
    note: input.note ? String(input.note).slice(0, 1000) : null,
    enrolledAt: new Date()
  } as any);
  const student = await studentForEnrollment({ lead, rgm, courseName, poloId: polo.id, tutorId: tutor?.id || null });
  await portalAccessAtEnrollment(lead, student, warnings);
  const total = 1 + (await LeadEnrollment.count({ where: { leadId: lead.id } }));
  const label = courseName ? ` em ${courseName}` : "";
  const extraTask = await LeadTask.create({
    leadId: lead.id,
    userId: tutor?.id || null,
    type: "outro",
    kind: "onboarding",
    title: `Ambientar o aluno na nova matrícula${label}`,
    dueAt: new Date(Date.now() + 4 * 3600000)
  } as any);
  void notifyTaskAssigned(extraTask, actorId);
  if (tutor) void notifyOnboarding({ id: lead.id, name: lead.name, onboardingTutorId: tutor.id, ownerId: null } as any, "assigned", polo.name);
  await addActivity(lead.id, actorId, "system", `Nova matrícula (${total}ª)${label}, RGM ${rgm}. Polo ${polo.name}; tutor: ${tutor ? tutor.name : "aguardando"}.${input.note ? ` Obs.: ${input.note}` : ""}`, { kind: "enrollment", additional: true, rgm, courseId, courseName, poloId: polo.id, tutorId: tutor?.id || null, studentId: student.id, actorId });
  const out = (await loadLead(lead.id)) as Lead;
  getIO().emit("lead", { action: "update", lead: out });
  if (lead.ownerId) touchAnalytics(lead.ownerId);
  await dispatchWebhook("lead.enrolled", { leadId: lead.id, lead: lead.name, poloId: polo.id, tutorId: tutor?.id || null, additional: true, enrollmentId: row.id, course: courseName, rgm, studentId: student.id });
  const ticket = await Ticket.findOne({ where: { leadId: lead.id, segment: "onboarding" }, order: [["id", "DESC"]], attributes: ["id"] });
  return { lead: out, ticketId: ticket ? ticket.id : null, tutor: tutor ? { id: tutor.id, name: tutor.name } : null, warnings, repeated: false, enrollment: row, number: total };
};

const enrollLead = async (lead: Lead, actorId: number, input: EnrollInput) => {
  if (input.additional) {
    const current = await Lead.findByPk(lead.id);
    if (!current) throw new AppError("ERR_LEAD_NOT_FOUND", 404);
    if (!current.enrolledAt) throw new AppError("ERR_LEAD_NOT_ENROLLED_YET", 400);
    return enrollAdditional(current, actorId, input);
  }
  const result = await sequelize.transaction(async transaction => {
    const locked = await Lead.findByPk(lead.id, { transaction, lock: transaction.LOCK.UPDATE });
    if (!locked) throw new AppError("ERR_LEAD_NOT_FOUND", 404);
    // A retried confirmation must not duplicate the tutor's task or the payment.
    if (locked.onboardingStatus && locked.onboardingStatus !== "none") {
      const ticket = await Ticket.findOne({ where: { leadId: locked.id, segment: "onboarding", status: { [Op.in]: ["open", "pending"] } } });
      if (ticket) return { lead: locked, ticketId: ticket.id, tutor: null, warnings: [] as string[], repeated: true };
    }
    return { ...(await enrollLeadCore(locked, actorId, input)), repeated: false };
  });
  // the documents the student has to deliver (the list of the administration), with the label while something is missing
  if (!result.repeated) await startDocuments(result.lead).catch(err => { logger.warn(`Documentos da matrícula não iniciados (lead ${result.lead.id}): ${err.message}`); result.warnings.push("A lista de documentos não foi criada: abra a aba Documentos do aluno."); });
  // the student gets the tutoring number in the consultant's conversation (to write there for free)
  if (!result.repeated) {
    const { sendTutoriaContact } = await import("./TutoriaContact");
    const warn = await sendTutoriaContact(result.lead, result.tutor?.name);
    if (warn) result.warnings.push(warn);
  }
  // the label of the fee: paid when it was declared paid, otherwise "Taxa pendente" until the payment is confirmed
  if (!result.repeated && input.fee) {
    if (input.fee === "exempt") {
      await markFeeExempt(result.lead);
      await addActivity(result.lead.id, actorId, "system", "Matrícula isenta: informado na confirmação que o aluno não paga a taxa (nenhuma cobrança foi gerada).");
    } else await (input.fee === "paid" ? markFeePaid : markFeePending)(result.lead);
  }
  // Network calls happen after the atomic local enrollment, never while holding the row lock.
  if (!result.repeated && input.fee && input.fee !== "paid" && input.fee !== "exempt") {
    try {
      await createEnrollmentCharge(result.lead, actorId, { method: "bolix", dueDate: input.fee === "later" ? input.feeDueDate || null : null });
    } catch (err) { result.warnings.push(`A cobrança da taxa não foi gerada (${err.message}). Gere pela aba Matrícula.`); }
  }
  // the Meta learns that the person of the ad enrolled (after the commit, with the fee known; switched off by default; never fails the
  // enrollment; the event_id keeps it to one per lead)
  if (!result.repeated) {
    const { queueConversion } = await import("../MarketingServices/MetaConversions");
    await queueConversion("Purchase", result.lead.id);
  }
  return result;
};
export default enrollLead;

// A tutor who starts (or finishes) a student nobody had taken becomes that student's tutor: the conversation is theirs, open, in their list.
// Administration and coordination never take it over by accident (the tutor is the one who talks to the student).
const takeAsTutor = async (lead: Lead, actorId: number): Promise<void> => {
  if (lead.onboardingTutorId) return;
  const actor = await User.findByPk(actorId, { attributes: ["id", "name", "role", "profile"] });
  if (!actor || roleOf(actor) !== "tutor") return;
  await lead.update({ onboardingTutorId: actor.id });
  const tickets = lead.contactId ? await Ticket.findAll({ where: { contactId: lead.contactId, segment: "onboarding", status: { [Op.in]: ["open", "pending"] } } }) : [];
  for (const t of tickets) {
    // the tutor works the queue of the conversation they now hold
    // eslint-disable-next-line no-await-in-loop
    if (t.queueId) await UserQueue.findOrCreate({ where: { userId: actor.id, queueId: t.queueId } });
    // eslint-disable-next-line no-await-in-loop
    await t.update({ userId: actor.id, status: "open" });
    // eslint-disable-next-line no-await-in-loop
    await TicketEvent.create({ ticketId: t.id, type: "handoff", actorId, toQueueId: t.queueId || null, toUserId: actor.id, note: `${actor.name} assumiu a ambientação do aluno.` });
    // eslint-disable-next-line no-await-in-loop
    const fresh = await ShowTicketService(t.id);
    getIO().to("pending").to(fresh.status).to("notification").emit("ticket", { action: "update", ticket: fresh });
  }
  await LeadTask.update({ userId: actor.id } as any, { where: { leadId: lead.id, doneAt: null, title: { [Op.like]: "Ambientar o aluno%" } } as any });
  await addActivity(lead.id, actorId, "system", `${actor.name} assumiu a ambientação como tutor.`);
};

export { CHECKLIST, parseChecklist, missingSteps } from "./OnboardingChecklist";
import { CHECKLIST, parseChecklist, missingSteps } from "./OnboardingChecklist";

export const setChecklist = async (lead: Lead, actorId: number, key: string, done: boolean) => {
  if (lead.onboardingStatus === "none") throw new AppError("ERR_ONBOARDING_NOT_STARTED", 400);
  const step = CHECKLIST.find(c => c.key === key);
  if (!step) throw new AppError("ERR_NOT_FOUND", 404);
  const now = parseChecklist(lead.onboardingChecklist);
  if (done) now[key] = new Date().toISOString();
  else delete now[key];
  await lead.update({ onboardingChecklist: JSON.stringify(now) });
  await addActivity(lead.id, actorId, "system", `Ambientação: "${step.label}" ${done ? "concluído" : "desmarcado"}.`);
  const out = (await loadLead(lead.id)) as Lead;
  getIO().emit("lead", { action: "update", lead: out });
  return { checklist: now };
};

// start / done of the onboarding (tutor side). Done schedules the follow-ups of the consultant.
export const setOnboarding = async (lead: Lead, actorId: number, action: "start" | "done", note = "") => {
  if (lead.onboardingStatus === "none") throw new AppError("ERR_ONBOARDING_NOT_STARTED", 400);
  // a student is only "ambientado" with the checklist done; with a step left, the tutor says why (registered on the lead)
  const missing = action === "done" ? missingSteps(lead.onboardingChecklist as any) : [];
  if (missing.length && !String(note || "").trim()) throw new AppError("ERR_ONBOARDING_CHECKLIST_INCOMPLETE", 400);
  await takeAsTutor(lead, actorId);
  if (action === "start") {
    if (lead.onboardingStatus === "done") throw new AppError("ERR_ONBOARDING_ALREADY_DONE", 400);
    await lead.update({ onboardingStatus: "started", onboardingStartedAt: lead.onboardingStartedAt || new Date() });
    await addActivity(lead.id, actorId, "system", "Ambientação iniciada pelo tutor.");
  } else {
    await lead.update({
      onboardingStatus: "done",
      onboardingDoneAt: new Date(),
      onboardingStartedAt: lead.onboardingStartedAt || new Date()
    });
    // the tasks of the onboarding of this student close with it
    const { closeTasksFor } = await import("./TaskLifecycle");
    await closeTasksFor(lead.id, ["onboarding", "onboarding_late"], "onboarding_done");
    await addActivity(lead.id, actorId, "system", `Ambientação concluída: o aluno foi atendido pelo tutor.${missing.length ? ` Etapas não feitas: ${missing.map(s => s.label).join(", ")}. Motivo: ${String(note).trim().slice(0, 500)}` : ""}`);
    // the consultant gets the student back for referrals and new sales
    if (lead.ownerId) {
      const day = 86400000;
      await LeadTask.bulkCreate([
        { leadId: lead.id, userId: lead.ownerId, type: "whatsapp", kind: "referral", title: "Pedir indicação a este aluno", dueAt: new Date(Date.now() + 30 * day) },
        { leadId: lead.id, userId: lead.ownerId, type: "whatsapp", kind: "upsell", title: "Oferecer nova graduação ou pós a este aluno", dueAt: new Date(Date.now() + 90 * day) }
      ] as any, { individualHooks: true });
    }
    await dispatchWebhook("onboarding.done", { leadId: lead.id, lead: lead.name, tutorId: lead.onboardingTutorId });
    void notifyOnboarding(lead, "done");
  }
  const out = (await loadLead(lead.id)) as Lead;
  getIO().emit("lead", { action: "update", lead: out });
  return out;
};

// Editing an enrollment after it was confirmed: swap the tutor, move the student to another polo, or put the onboarding
// back to an earlier step. The tutor's conversation follows (queue and attendant); nothing is sent to the student.
export interface EditOnboardingInput {
  status?: "pending" | "started" | "done";
  tutorId?: number | "auto" | null;
  poloId?: number | null;
}

export const editOnboarding = async (lead: Lead, actorId: number, input: EditOnboardingInput, limit: PoloLimit | null = null) => {
  if (lead.onboardingStatus === "none") throw new AppError("ERR_ONBOARDING_NOT_STARTED", 400);
  const notes: string[] = [];

  const previousTutorId = lead.onboardingTutorId;
  const changesPolo = !!input.poloId && input.poloId !== lead.poloId;
  const changesTutor = input.tutorId !== undefined && (input.tutorId === "auto" || Number(input.tutorId) !== lead.onboardingTutorId);
  if (changesPolo || changesTutor) {
    const poloId = changesPolo ? Number(input.poloId) : lead.poloId;
    const polo = poloId ? await Polo.findByPk(poloId) : null;
    if (!polo) throw new AppError("ERR_NO_POLO_FOUND", 404);
    if (changesPolo) assertPoloLimit(limit, polo.id);
    if (input.tutorId && input.tutorId !== "auto") await assertTutorLimit(limit, polo.id, Number(input.tutorId));
    let queue = await Queue.findOne({ where: { poloId: polo.id, role: "tutoria" } });
    if (!queue) {
      await syncPoloQueues(polo);
      queue = await Queue.findOne({ where: { poloId: polo.id, role: "tutoria" } });
    }
    if (!queue) throw new AppError("ERR_POLO_NO_TUTORING_QUEUE", 400);
    let tutor: User | null = null;
    if (input.tutorId && input.tutorId !== "auto") {
      if (!(await canTutorPolo(polo.id, Number(input.tutorId)))) throw new AppError("ERR_USER_NOT_IN_QUEUE", 422);
      tutor = await User.findByPk(Number(input.tutorId));
    } else if (input.tutorId === null) {
      tutor = null; // back to the polo's waiting line
    } else {
      // a new polo without a chosen tutor: the queue rule picks one; the same polo keeps the tutor
      tutor = changesPolo || input.tutorId === "auto" ? await pickUserForQueue(queue, true) : await User.findByPk(lead.onboardingTutorId);
    }
    const before = lead.onboardingTutorId ? (await User.findByPk(lead.onboardingTutorId))?.name : null;
    await lead.update({ poloId: polo.id, poloSource: "enrollment", onboardingTutorId: tutor?.id || null } as any);
    // the student's portal and academic analyses follow the new tutor (one tutor for the student everywhere)
    if (tutor) {
      const Student = (await import("../../models/Student")).default;
      await Student.update({ responsibleUserId: tutor.id } as any, { where: { leadId: lead.id } as any }).catch(err => logger.warn(`Tutor do portal não atualizado (lead ${lead.id}): ${err.message}`));
    }
    notes.push(changesPolo ? `Polo alterado para ${polo.name}` : "");
    notes.push(`Tutor: ${before || "fila"} → ${tutor ? tutor.name : "fila"}`);

    const tickets = lead.contactId
      ? await Ticket.findAll({ where: { contactId: lead.contactId, segment: "onboarding", status: { [Op.in]: ["open", "pending"] } } })
      : [];
    // whoever receives the conversation works the queue it is in
    if (tutor) await UserQueue.findOrCreate({ where: { userId: tutor.id, queueId: queue.id } });
    for (const t of tickets) {
      // eslint-disable-next-line no-await-in-loop
      await t.update({ queueId: queue.id, userId: tutor?.id || null, status: tutor ? "open" : "pending" });
      // eslint-disable-next-line no-await-in-loop
      await TicketEvent.create({ ticketId: t.id, type: "handoff", actorId, toQueueId: queue.id, toUserId: tutor?.id || null, note: notes.filter(Boolean).join(". ") });
      // eslint-disable-next-line no-await-in-loop
      const fresh = await ShowTicketService(t.id);
      getIO().to(fresh.status).to("notification").emit("ticket", { action: "update", ticket: fresh });
    }
    if (tutor && tutor.id !== previousTutorId) void notifyOnboarding({ id: lead.id, name: lead.name, onboardingTutorId: tutor.id, ownerId: null } as any, "tutor", polo.name);
    // open tutor task goes with the new tutor
    if (tutor) await LeadTask.update({ userId: tutor.id } as any, { where: { leadId: lead.id, userId: previousTutorId || tutor.id, doneAt: null, title: { [Op.like]: "Ambientar o aluno%" } } as any });
  }

  if (input.status && input.status !== lead.onboardingStatus) {
    if (input.status === "done") {
      // the management editing the enrollment closes it directly (the reason is the edit itself, kept on the history)
      await setOnboarding(lead, actorId, "done", "concluída pela gestão na edição da matrícula");
    } else if (input.status === "started") {
      await takeAsTutor(lead, actorId);
      await lead.update({ onboardingStatus: "started", onboardingStartedAt: lead.onboardingStartedAt || new Date(), onboardingDoneAt: null });
      notes.push("Ambientação em andamento");
    } else {
      await lead.update({ onboardingStatus: "pending", onboardingStartedAt: null, onboardingDoneAt: null, onboardingAlertAt: null });
      notes.push("Ambientação voltou para pendente");
    }
  }

  const summary = notes.filter(Boolean).join(". ");
  if (summary) await addActivity(lead.id, actorId, "system", `Matrícula editada: ${summary}.`);
  const out = (await loadLead(lead.id)) as Lead;
  getIO().emit("lead", { action: "update", lead: out });
  return out;
};

// the enrollment undone (the lead goes back to the open funnel): it stops counting as enrolled and the pending onboarding is cancelled.
// The RGM, the portal access and the conversations stay (they are history); a new confirmation starts the handoff again.
export const undoEnrollment = async (lead: Lead, actorId: number | null): Promise<void> => {
  if (!lead.enrolledAt) return;
  const wasDone = lead.onboardingStatus === "done";
  // (the tutor stays when the ambientação was done: it is history; the board only shows enrolled students)
  lead.set({ enrolledAt: null, onboardingStatus: "none", onboardingTutorId: wasDone ? lead.onboardingTutorId : null, onboardingStartedAt: wasDone ? lead.onboardingStartedAt : null, onboardingAlertAt: null } as any);
  await lead.save();
  const { closeTasksFor } = await import("./TaskLifecycle");
  await closeTasksFor(lead.id, ["onboarding", "onboarding_late"], "enrollment_undone");
  const { addActivity } = await import("./LeadCore");
  await addActivity(lead.id, actorId, "system", "Matrícula desfeita: o lead voltou ao funil e a ambientação pendente foi cancelada.");
};
