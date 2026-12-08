import { getAppTz } from "../helpers/AppTime";
import { searchSql } from "../helpers/Search";
import { isValidCpf, maskCpf, cpfLookup, cpfWhere } from "../helpers/Cpf";
import { standaloneToCrm } from "../services/ProposalServices/StandaloneToCrm";
import { touchAnalytics } from "../services/AnalyticsServices/Realtime";
import { assertLead, isAdminReq, poloTeamIds, seesEveryPolo } from "../middleware/scope";
import { Request, Response } from "express";
import { PUBLIC_DIR } from "../config/paths";
import fs from "fs";
import path from "path";
import { Op, literal } from "sequelize";
import { randomBytes } from "crypto";

import Affiliate from "../models/Affiliate";
import Lead from "../models/Lead";
import { leadScopeWhere } from "../middleware/scope";
import LeadStage from "../models/LeadStage";
import Course from "../models/Course";
import Institution from "../models/Institution";
import ProposalTemplate from "../models/ProposalTemplate";
import Proposal from "../models/Proposal";
import User from "../models/User";
import AppError from "../errors/AppError";
import { logger } from "../utils/logger";
import { getPublicUrl } from "../helpers/PublicUrl";
import { getIO } from "../libs/socket";
import SendToContact from "../services/ChannelServices/SendToContact";
import { addActivity, changeStage, loadLead, resolveLeadTarget } from "../services/CrmServices/LeadCore";
import dispatchWebhook from "../services/WebhookServices/DispatchWebhook";
import { baseMonthly, calcProposal, installmentsFor, modelFitsCourse, parseDurationTable, parseLevels, ProposalParams, SemestralStep } from "../services/ProposalServices/calc";
import { resolveStage } from "../services/CommercialServices/Pipeline";
import { renderProposalHtml } from "../services/ProposalServices/render";
import { buildProposalMessages } from "../services/ProposalServices/proposalMessage";
import ProposalTemplateInstitution from "../models/ProposalTemplateInstitution";
import { renderPdf } from "../services/ProposalServices/pdf";
import makeCrud from "./crudFactory";
import { markMilestone } from "../services/CommercialServices/Milestones";
import { dueDatesOf, EntryTurma, getEntryCalendar, startOf, turmaFor } from "../services/CrmServices/EntryCalendar";
import { todayInAppTz } from "../helpers/AppTime";
import Polo from "../models/Polo";
import { assertOffered, checkPoloOffer, offerWarningText } from "../services/PoloServices/Offers";


const uid = (req: Request) => Number(req.user.id);
const num = (v: any, d = 0) => (v === undefined || v === null || v === "" || Number.isNaN(Number(v)) ? d : Number(v));

interface Snapshot {
  title: string;
  modalityLabel?: string;
  texts: { bolsaNote?: string | null; observation?: string | null; disclaimer?: string | null; finalMessage?: string | null; waIntro?: string | null; waClosing?: string | null };
  institutionId?: number | null;
}

const parseSchedule = (v: any): SemestralStep[] => {
  try {
    const arr = typeof v === "string" ? JSON.parse(v) : v;
    return (Array.isArray(arr) ? arr : [])
      .map((s: any) => ({ from: num(s.from, 2), pct: num(s.pct, 0) }))
      .filter((s: SemestralStep) => s.from >= 2);
  } catch (e) {
    return [];
  }
};

// explicit choice, else a model made for the course's institution and level (default one first), else a model for the level of
// the course, else the default model of the system
const defaultTemplate = async (id?: number | null, institutionId?: number | null, course?: Course | null) => {
  // a model chosen by id is used even when inactive (a draft made with it keeps working); the automatic choice skips inactive ones
  if (id) {
    const chosen = await ProposalTemplate.findByPk(id);
    if (chosen) return chosen;
  }
  const fits = (t: ProposalTemplate) => modelFitsCourse(t.courseLevels, course);
  // the ones made for the level come before the ones for any level
  const best = (list: ProposalTemplate[]) => {
    const ok = list.filter(fits);
    const sorted = (xs: ProposalTemplate[]) => [...xs].sort((a, b) => Number(!!b.isDefault) - Number(!!a.isDefault) || String(a.name).localeCompare(String(b.name)));
    return sorted(ok.filter(t => parseLevels(t.courseLevels).length))[0] || sorted(ok)[0] || null;
  };
  const active = await ProposalTemplate.findAll({ where: { active: true }, order: [["id", "ASC"]] });
  if (institutionId) {
    const links = await ProposalTemplateInstitution.findAll({ where: { institutionId } });
    const ids = new Set(links.map(l => l.templateId));
    const own = best(active.filter(t => ids.has(t.id))) || best(active.filter(t => t.institutionId === institutionId));
    if (own) return own;
  }
  const dflt = active.find(t => t.isDefault);
  return (
    best(active) ||
    dflt ||
    active[0] ||
    (await ProposalTemplate.findOne({ order: [["id", "ASC"]] }))
  );
};

const defaultStart = (entryTerm?: string | null) => {
  const m = String(entryTerm || "").match(/(20\d{2})\s*[./-]\s*([12])/);
  if (m) return { startYear: Number(m[1]), startSemester: Number(m[2]) as 1 | 2 };
  const now = new Date();
  return { startYear: now.getFullYear(), startSemester: (now.getMonth() < 6 ? 1 : 2) as 1 | 2 };
};

const modalityLabel = (c?: Course | null) =>
  c ? [c.modality, c.category || c.level].filter(Boolean).join(" - ") : undefined;

// Everything the studio needs to start: course price, template rules, calendar. The class of the entry calendar comes from the day
// of the enrollment (today), unless the studio asks for another one; it sets the period, the installments of the first semester and
// the due date of the 1st monthly fee (the boleto deadline of the class).
const buildDefaults = async (lead: Lead, courseId?: number | null, templateId?: number | null, turmaKey?: string | null) => {
  const course = courseId ? await Course.findByPk(courseId) : lead.courseId ? await Course.findByPk(lead.courseId) : null;
  // the university of the proposal: the one of the course, else the one of the lead (the number it came through)
  const ownInstitution = course?.institutionId || lead.institutionId || null;
  const tpl = await defaultTemplate(templateId, ownInstitution, course);
  if (!tpl) throw new AppError("ERR_NO_PROPOSAL_TEMPLATE");
  const gross = course?.monthlyFee ? Number(course.monthlyFee) : 0;
  const calendar = await getEntryCalendar();
  const turma: EntryTurma | null =
    turmaKey === "" ? null : (turmaKey && calendar.find(t => t.key === turmaKey)) || turmaFor(calendar, todayInAppTz());
  const params: ProposalParams = {
    gross,
    // the monthly fee with the scholarship; the 1st installment starts the same (a model that waives it sets firstExempt, and the
    // saving makes it R$ 0). "monthly" is left out here: a caller that changes only firstMonthly keeps meaning every installment
    firstMonthly: gross ? Math.round(gross * 0.2 * 100) / 100 : 0,
    enrollmentFee: Number(tpl.enrollmentFee),
    dueDay: tpl.dueDay,
    installments: tpl.installments,
    courseSemesters: course?.semesters || 8,
    entrySemester: Math.min(lead.entrySemester || 1, course?.semesters || 8),
    admissionType: lead.admissionType || null,
    extraSemesters: lead.extraSemesters || 0,
    semesters:
      (course?.semesters || 8) - Math.min(lead.entrySemester || 1, course?.semesters || 8) + 1 + (lead.extraSemesters || 0),
    ...defaultStart(lead.entryTerm),
    bolsaFirst: Number(tpl.bolsaFirst),
    bolsaNext: Number(tpl.bolsaNext),
    punctualityPct: tpl.punctualityPct,
    lateFee1Pct: tpl.lateFee1Pct,
    lateFee2Pct: tpl.lateFee2Pct,
    annualMin: Number(tpl.annualMin),
    annualMax: Number(tpl.annualMax),
    semestralSchedule: parseSchedule(tpl.semestralSchedule),
    projectionFrom: null,
    projectionTo: null,
    firstDueDate: null,
    hasRegression: tpl.hasRegression !== false,
    hasAdjustment: tpl.hasAdjustment !== false,
    fixedUntilEnd: !!tpl.fixedUntilEnd,
    installmentsFixed: tpl.installmentsFixed || null,
    firstExempt: !!tpl.firstExempt,
    secondDueDate: null,
    entryTurma: null,
    releaseDate: null
  };
  if (turma) {
    Object.assign(params, startOf(turma), dueDatesOf(turma, params.dueDay), { installments: turma.installments, entryTurma: turma.name, releaseDate: turma.releaseDate || null });
  }
  // a model in installments (post-graduate, technical, short courses): fixed installments of a fixed value, with the fees of the course
  if (tpl.planType === "parcelado") {
    const monthly = gross ? Math.round(gross * (1 - Number(tpl.bolsaFirst || 0) / 100) * 100) / 100 : 0;
    const courseCert = course && course.certificationFee !== null && course.certificationFee !== undefined ? Number(course.certificationFee) : null;
    Object.assign(params, {
      planType: "parcelado",
      durationMonths: course?.durationMonths || null,
      installmentsTotal: installmentsFor(course, parseDurationTable(tpl.installmentsByDuration), tpl.installmentsFixed) || 1,
      monthly,
      firstMonthly: tpl.firstExempt ? 0 : monthly,
      enrollmentFee: course && course.enrollmentFee !== null && course.enrollmentFee !== undefined ? Number(course.enrollmentFee) : Number(tpl.enrollmentFee),
      enrollmentExempt: false,
      certification: courseCert !== null ? (courseCert > 0 ? "charge" : "none") : tpl.chargeCertification ? "charge" : "none",
      certificationFee: courseCert !== null ? courseCert : Number(tpl.certificationFee || 0),
      singlePayment: !!(course && course.singlePayment),
      singleValue: null,
      pixDiscountPct: Number(tpl.pixDiscountPct || 0),
      cardInstallments: Number(tpl.cardMaxInstallments || 1),
      cardRatePct: Number(tpl.cardRatePct || 0),
      cardPassInterest: tpl.cardPassInterest !== false,
      hasRegression: false,
      hasAdjustment: false,
      fixedUntilEnd: true
    });
  }
  const institutionId = ownInstitution || tpl.institutionId || null;
  const snapshot: Snapshot = {
    title: course?.name || lead.name,
    modalityLabel: modalityLabel(course),
    texts: { bolsaNote: tpl.bolsaNote, observation: tpl.observation, disclaimer: tpl.disclaimer, finalMessage: tpl.finalMessage, waIntro: tpl.waIntro, waClosing: tpl.waClosing },
    institutionId
  };
  return { course, tpl, params, snapshot, calendar, turma };
};

const normalizeParams = (base: ProposalParams, raw: any = {}): ProposalParams => {
  const p: ProposalParams = {
    gross: num(raw.gross, base.gross),
    // the monthly fee with the scholarship; a caller that only knows "firstMonthly" (the API before the 1st installment had its own value)
    // means the same value for every installment
    monthly: num(raw.monthly, raw.monthly === undefined && raw.firstMonthly !== undefined ? num(raw.firstMonthly, 0) : baseMonthly(base)),
    firstMonthly: num(raw.firstMonthly, base.firstMonthly),
    enrollmentFee: num(raw.enrollmentFee, base.enrollmentFee),
    dueDay: Math.min(28, Math.max(1, num(raw.dueDay, base.dueDay))),
    installments: Math.max(1, Math.round(num(raw.installments, base.installments))),
    courseSemesters: Math.min(20, Math.max(1, Math.round(num(raw.courseSemesters, num(raw.semesters, base.courseSemesters || 8))))),
    entrySemester: 1,
    extraSemesters: 0,
    admissionType: raw.admissionType !== undefined ? raw.admissionType || null : base.admissionType || null,
    semesters: 1,
    startYear: Math.round(num(raw.startYear, base.startYear)),
    startSemester: (num(raw.startSemester, base.startSemester) === 1 ? 1 : 2) as 1 | 2,
    bolsaFirst: num(raw.bolsaFirst, base.bolsaFirst),
    bolsaNext: num(raw.bolsaNext, base.bolsaNext),
    punctualityPct: num(raw.punctualityPct, base.punctualityPct),
    lateFee1Pct: num(raw.lateFee1Pct, base.lateFee1Pct),
    lateFee2Pct: num(raw.lateFee2Pct, base.lateFee2Pct),
    annualMin: num(raw.annualMin, base.annualMin),
    annualMax: num(raw.annualMax, base.annualMax),
    semestralSchedule: raw.semestralSchedule ? parseSchedule(raw.semestralSchedule) : base.semestralSchedule,
    projectionFrom: null,
    projectionTo: null,
    firstDueDate: raw.firstDueDate !== undefined ? raw.firstDueDate || null : base.firstDueDate || null,
    hasRegression: raw.hasRegression === undefined ? base.hasRegression !== false : !!raw.hasRegression,
    hasAdjustment: raw.hasAdjustment === undefined ? base.hasAdjustment !== false : !!raw.hasAdjustment,
    fixedUntilEnd: raw.fixedUntilEnd === undefined ? !!base.fixedUntilEnd : !!raw.fixedUntilEnd,
    installmentsFixed:
      raw.installmentsFixed === undefined ? base.installmentsFixed || null : num(raw.installmentsFixed, 0) > 0 ? Math.round(num(raw.installmentsFixed, 0)) : null,
    firstExempt: raw.firstExempt === undefined ? !!base.firstExempt : !!raw.firstExempt,
    secondDueDate: raw.secondDueDate !== undefined ? raw.secondDueDate || null : base.secondDueDate || null,
    entryTurma: raw.entryTurma !== undefined ? String(raw.entryTurma || "").trim().slice(0, 40) || null : base.entryTurma || null,
    releaseDate: raw.releaseDate !== undefined ? (/^\d{4}-\d{2}-\d{2}$/.test(String(raw.releaseDate)) ? String(raw.releaseDate) : null) : base.releaseDate || null,
    // a proposal in installments (the type comes from the model and is not changed by the studio)
    planType: base.planType === "parcelado" ? "parcelado" : "semestral",
    durationMonths: base.durationMonths || null,
    installmentsTotal: Math.min(120, Math.max(1, Math.round(num(raw.installmentsTotal, base.installmentsTotal || 1)))),
    enrollmentExempt: raw.enrollmentExempt === undefined ? !!base.enrollmentExempt : !!raw.enrollmentExempt,
    certification: ["charge", "exempt", "none"].includes(raw.certification) ? raw.certification : base.certification || "none",
    certificationFee: Math.max(0, num(raw.certificationFee, base.certificationFee || 0)),
    singlePayment: raw.singlePayment === undefined ? !!base.singlePayment : !!raw.singlePayment,
    singleValue: raw.singleValue !== undefined ? (num(raw.singleValue, 0) > 0 ? num(raw.singleValue, 0) : null) : base.singleValue || null,
    pixDiscountPct: Math.min(100, Math.max(0, num(raw.pixDiscountPct, base.pixDiscountPct || 0))),
    cardInstallments: Math.min(48, Math.max(1, Math.round(num(raw.cardInstallments, base.cardInstallments || 1)))),
    cardRatePct: Math.min(30, Math.max(0, num(raw.cardRatePct, base.cardRatePct || 0))),
    cardPassInterest: raw.cardPassInterest === undefined ? base.cardPassInterest !== false : !!raw.cardPassInterest
  };
  if (p.enrollmentExempt) p.enrollmentFee = 0;
  ["firstDueDate", "secondDueDate"].forEach(k => {
    if ((p as any)[k] && !/^\d{4}-\d{2}-\d{2}$/.test(String((p as any)[k]))) (p as any)[k] = null;
  });
  // the projection covers only the semesters still to be attended
  p.entrySemester = Math.min(
    p.courseSemesters || 1,
    Math.max(1, Math.round(num(raw.entrySemester, base.entrySemester || 1)))
  );
  // what the curriculum still requires, plus extra semesters the candidate may need
  // (the total can go beyond the course's own length)
  p.extraSemesters = Math.min(10, Math.max(0, Math.round(num(raw.extraSemesters, base.extraSemesters || 0))));
  const remaining = (p.courseSemesters || 1) - p.entrySemester + 1;
  p.semesters = Math.min(20, remaining + p.extraSemesters);
  // the consultant can set the total directly (e.g. credits validated => fewer, dependencies => more)
  if (raw.attendSemesters !== undefined && raw.attendSemesters !== null && Number(raw.attendSemesters) > 0) {
    p.semesters = Math.min(20, Math.max(1, Math.round(Number(raw.attendSemesters))));
    p.extraSemesters = Math.max(0, p.semesters - remaining);
  }
  if (!(p.gross > 0)) throw new AppError("ERR_PROPOSAL_NO_GROSS");
  if (!(Number(p.monthly) > 0) || Number(p.monthly) > p.gross) throw new AppError("ERR_PROPOSAL_FIRST_MONTHLY");
  // the 1st installment: the value the consultant typed (0 means waived), never above the gross fee
  // not typed: it follows the others (as it did before), unless it had its own value
  if (raw.firstMonthly === undefined && !p.firstExempt) {
    const own = Number(base.firstMonthly) > 0 && Math.abs(Number(base.firstMonthly) - baseMonthly(base)) >= 0.01;
    p.firstMonthly = own ? Number(base.firstMonthly) : Number(p.monthly);
  }
  if (!(p.firstMonthly >= 0) || p.firstMonthly > p.gross) throw new AppError("ERR_PROPOSAL_FIRST_PAYMENT");
  if (p.firstMonthly === 0) p.firstExempt = true;
  if (p.firstExempt) p.firstMonthly = 0;
  return p;
};

// The gross monthly fee is the course's price and the consultant cannot change it. The management (admin, coordination) may unlock it
// and type another value; a value they unlocked stays when a consultant edits the draft later. Without a course there is nothing to
// lock (the draft is only a simulation and cannot be sent); a course without a price needs the management.
const lockedGross = (req: Request, d: { course: Course | null; params: ProposalParams }, raw: any = {}, before?: ProposalParams | null) => {
  const manager = isAdminReq(req);
  const coursePrice = d.params.gross;
  if (manager && raw.grossUnlocked) return { gross: num(raw.gross, coursePrice), unlocked: true };
  if (!manager && before?.grossUnlocked) return { gross: Number(before.gross), unlocked: true };
  if (coursePrice > 0) return { gross: coursePrice, unlocked: false };
  if (!d.course) return { gross: num(raw.gross, 0), unlocked: false };
  if (!manager) throw new AppError("ERR_PROPOSAL_COURSE_NO_PRICE");
  return { gross: num(raw.gross, 0), unlocked: true };
};

const paramsFor = (req: Request, d: { course: Course | null; params: ProposalParams }, raw: any = {}, before?: ProposalParams | null): ProposalParams => {
  const lock = lockedGross(req, d, raw || {}, before);
  const params = normalizeParams(d.params, { ...(raw || {}), gross: lock.gross });
  params.grossUnlocked = lock.unlocked;
  return params;
};

// the WhatsApp blocks the consultant edited, kept with the draft: { intro: "…", summary: "…" }
const cleanBlocks = (v: any): Record<string, string> | null => {
  if (!v || typeof v !== "object" || Array.isArray(v)) return null;
  const out: Record<string, string> = {};
  Object.entries(v).slice(0, 10).forEach(([k, text]) => {
    if (/^[a-z]{1,20}$/.test(k) && typeof text === "string") out[k] = text.slice(0, 4000);
  });
  return out;
};

// what a proposal must say before it is generated (PDF) or sent: the form of admission, the course and the deadlines.
// A draft saves without them, so the consultant can leave and come back.
export const missingOf = (p: { courseId?: number | null }, params: Partial<ProposalParams>): string | null => {
  // the form of admission is a question of the graduation; a course in installments does not need it
  if (!params.admissionType && params.planType !== "parcelado") return "ERR_PROPOSAL_NEEDS_ADMISSION";
  if (!p.courseId) return "ERR_PROPOSAL_NEEDS_COURSE";
  if (!(params.firstExempt ? params.secondDueDate || params.firstDueDate : params.firstDueDate)) return "ERR_PROPOSAL_NEEDS_DUE_DATE";
  return null;
};
const assertReady = (p: Proposal) => {
  const { params } = JSON.parse(p.params || "{}");
  const missing = missingOf(p, params || {});
  if (missing) throw new AppError(missing);
};

const compose = async (lead: Lead, params: ProposalParams, snapshot: Snapshot, generatedAt = new Date()) => {
  const institution = snapshot.institutionId ? await Institution.findByPk(snapshot.institutionId) : null;
  const result = calcProposal(params);
  const messages = buildProposalMessages({
    leadName: lead.name,
    courseName: snapshot.title,
    modalityLabel: snapshot.modalityLabel,
    params,
    result,
    generatedAt,
    intro: snapshot.texts.waIntro,
    closing: snapshot.texts.waClosing
  });
  const html = renderProposalHtml({
    title: snapshot.title,
    modalityLabel: snapshot.modalityLabel,
    leadName: lead.name,
    institution,
    params,
    result,
    texts: snapshot.texts,
    generatedAt
  });
  return { result, html, institution, messages };
};

const link = (p: Proposal) => `${getPublicUrl()}/p/${p.token}`;

// What the polo of the lead may sell (PoloServices/Offers, opt-in): the warning the studio shows before sending; null = nothing to warn.
// An "avulsa" has no lead, so no polo to check.
const offerWarningOf = async (lead: Lead, course: Course | null): Promise<{ allowed: false; text: string } | null> => {
  if (!lead.id || !lead.poloId || !course) return null;
  const modality = course.modality || lead.modality;
  const decision = await checkPoloOffer(lead.poloId, course.id, modality);
  if (decision.allowed) return null;
  const polo = await Polo.findByPk(lead.poloId, { attributes: ["id", "name"] });
  return { allowed: false, text: offerWarningText(course.name, polo ? polo.name : null, modality) };
};

// A proposal without a lead ("avulsa"): made for a colleague to send to a lead of theirs, or for someone who is not in the CRM.
// It is computed like any other, from the course and the model, with only the name of the person; nothing in the CRM changes.
const standaloneLead = (name: string): Lead => ({
  id: null, name, courseId: null, institutionId: null, admissionType: null, entryTerm: null, entrySemester: null, extraSemesters: null,
  affiliateId: null, ownerId: null, stageId: null, firstContactAt: null, update: async () => undefined
}) as unknown as Lead;
const cleanRecipient = (v: unknown): string => String(v || "").replace(/\s+/g, " ").trim().slice(0, 120);
// the optional contact of an "avulsa": a valid CPF (or nothing) and a phone with DDD (or nothing); anything else is refused
export const recipientContactOf = (body: any): { recipientCpf?: string | null; recipientPhone?: string | null } => {
  const out: { recipientCpf?: string | null; recipientPhone?: string | null } = {};
  if (body.recipientCpf !== undefined) {
    const d = String(body.recipientCpf || "").replace(/\D/g, "");
    if (d && !isValidCpf(d)) throw new AppError("ERR_CPF_INVALID", 400);
    out.recipientCpf = d || null;
  }
  if (body.recipientPhone !== undefined) {
    const d = String(body.recipientPhone || "").replace(/\D/g, "");
    if (d && (d.length < 10 || d.length > 13)) throw new AppError("ERR_PROPOSAL_RECIPIENT_PHONE", 400);
    out.recipientPhone = d || null;
  }
  return out;
};
// who the proposal is for: the lead (with its permission) or, for an "avulsa", the name typed
const targetOf = async (req: Request, existing?: Proposal | null, query = false): Promise<Lead> => {
  const src: any = query ? req.query : req.body;
  if (existing) {
    if (!existing.leadId) return standaloneLead(existing.recipientName || "Candidato");
    // an avulsa that went to the CRM in the name of a colleague stays editable by who made it
    if (!(existing.recipientName && existing.createdBy === uid(req))) await assertLead(req, existing.leadId);
    return (await Lead.findByPk(existing.leadId)) as Lead;
  }
  if (src.leadId) {
    await assertLead(req, src.leadId);
    const lead = await Lead.findByPk(src.leadId);
    if (!lead) throw new AppError("ERR_LEAD_NOT_FOUND", 404);
    return lead;
  }
  const name = cleanRecipient(src.recipientName);
  if (!name) throw new AppError("ERR_PROPOSAL_RECIPIENT", 400);
  return standaloneLead(name);
};
const nameOf = (p: Proposal & { lead?: Lead }): string => (p.lead && p.lead.name) || p.recipientName || "Candidato";
// who referred the student: proposals carry the affiliate so the team can follow what each one brings
const affiliateNames = async (ids: Array<number | null | undefined>): Promise<Map<number, string>> => {
  const list = Array.from(new Set(ids.filter(Boolean) as number[]));
  const rows = list.length ? await Affiliate.findAll({ where: { id: list }, attributes: ["id", "name"] }) : [];
  return new Map(rows.map(a => [a.id, a.name]));
};

const present = (p: Proposal) => ({ ...p.toJSON(), params: JSON.parse(p.params), link: link(p) });
// the class and period of a proposal, for the list of the lead
const entryOf = (p: Proposal) => {
  try {
    const { params } = JSON.parse(p.params);
    return params ? { turma: params.entryTurma || null, term: params.startYear ? `${params.startYear}/${params.startSemester}` : null, firstDueDate: params.firstDueDate || null } : null;
  } catch (e) {
    return null;
  }
};

// ---------------------------------------------------------------------------

export const defaults = async (req: Request, res: Response): Promise<Response> => {
  const lead = await targetOf(req, null, true);
  const { params, snapshot, tpl, course, calendar, turma } = await buildDefaults(
    lead,
    req.query.courseId ? Number(req.query.courseId) : null,
    req.query.templateId ? Number(req.query.templateId) : null,
    req.query.turma !== undefined ? String(req.query.turma) : null
  );
  params.grossUnlocked = false;
  return res.json({
    params, snapshot, templateId: tpl.id, courseId: course ? course.id : null,
    calendar, turmaKey: turma ? turma.key : "",
    // the price of the course locks the gross fee; only the management may unlock it
    coursePrice: course?.monthlyFee ? Number(course.monthlyFee) : null,
    canUnlockGross: isAdminReq(req)
  });
};

export const preview = async (req: Request, res: Response): Promise<Response> => {
  const { courseId, templateId, params: raw, snapshot: snapRaw } = req.body;
  const lead = await targetOf(req);
  const d = await buildDefaults(lead, courseId, templateId);
  const before = req.body.proposalId ? await Proposal.findByPk(req.body.proposalId, { attributes: ["id", "leadId", "courseId", "params"] }) : null;
  const sameDraft = before && (before.leadId || null) === (lead.id || null) && before.courseId === (d.course ? d.course.id : null);
  const params = paramsFor(req, d, raw, sameDraft ? JSON.parse(before.params || "{}").params : null);
  const snapshot: Snapshot = {
    ...d.snapshot,
    ...(snapRaw && typeof snapRaw === "object" ? { texts: { ...d.snapshot.texts, ...(snapRaw.texts || {}) }, institutionId: snapRaw.institutionId ?? d.snapshot.institutionId } : {})
  };
  const { result, html, messages } = await compose(lead, params, snapshot);
  const offer = await offerWarningOf(lead, d.course || null);
  return res.json({ result, html, messages, gross: params.gross, grossUnlocked: !!params.grossUnlocked, missing: missingOf({ courseId: d.course ? d.course.id : null }, params), offer });
};

const save = async (req: Request, existing?: Proposal) => {
  const { courseId, templateId, params: raw, snapshot: snapRaw } = req.body;
  const lead = await targetOf(req, existing);
  // the course and the model the studio shows now (they may have changed since the first save)
  const d = await buildDefaults(
    lead,
    courseId !== undefined ? courseId : existing ? existing.courseId : null,
    templateId !== undefined ? templateId : existing ? existing.templateId : null
  );
  // a new proposal for a course (or format) the polo of the lead does not offer is refused (opt-in by polo; sending checks again)
  if (!existing && lead.id && lead.poloId && d.course) await assertOffered(lead.poloId, d.course.id, d.course.modality || lead.modality);
  const stored = existing ? JSON.parse(existing.params || "{}") : {};
  // a value the management unlocked holds for the same course; another course brings its own price
  const sameCourse = !!existing && existing.courseId === (d.course ? d.course.id : null);
  const params = paramsFor(req, d, raw, sameCourse ? stored.params || null : null);
  const blocks = req.body.messageBlocks !== undefined ? cleanBlocks(req.body.messageBlocks) : stored.blocks || null;
  const snapshot: Snapshot = {
    ...d.snapshot,
    ...(snapRaw && typeof snapRaw === "object" ? { texts: { ...d.snapshot.texts, ...(snapRaw.texts || {}) }, institutionId: snapRaw.institutionId ?? d.snapshot.institutionId } : {})
  };
  const result = calcProposal(params);
  const data: any = {
    courseName: snapshot.title,
    grossFee: params.gross,
    // the column keeps the monthly fee with the scholarship (what reports and the affiliate bonus read)
    firstMonthly: baseMonthly(params),
    bolsaPct: result.bolsaApplied,
    params: JSON.stringify({ params, snapshot, ...(blocks && Object.keys(blocks).length ? { blocks } : {}) }),
    courseId: d.course ? d.course.id : null,
    templateId: d.tpl.id,
    institutionId: snapshot.institutionId || null
  };
  // what the proposal settled also fills the lead, where it is still empty
  const fill: any = {};
  if (!lead.admissionType && params.admissionType) fill.admissionType = params.admissionType;
  if (!lead.courseId && d.course) fill.courseId = d.course.id;
  if (!lead.entryTerm && params.startYear) fill.entryTerm = `${params.startYear}/${params.startSemester}`;
  if (lead.id && Object.keys(fill).length) await lead.update(fill);
  // an "avulsa" keeps the name, and the CPF and phone when they were typed (all can be corrected while it is a draft)
  const contact = lead.id ? {} : recipientContactOf(req.body);
  // the consultant who takes the lead in the CRM when the avulsa is generated: who made it, or a colleague chosen in the avulsa
  if (!lead.id && req.body.recipientOwnerId !== undefined) {
    const owner = Number(req.body.recipientOwnerId) || null;
    if (owner && !(await User.count({ where: { id: owner } }))) throw new AppError("ERR_NO_USER_FOUND", 404);
    (contact as any).recipientOwnerId = owner;
  }
  // a saved contact chosen in the avulsa: only one this person can reach (their conversation, or one nobody is attending)
  if (!lead.id && req.body.recipientContactId !== undefined) {
    const cid = Number(req.body.recipientContactId) || null;
    if (cid) {
      const { hasContactAccessOrFree } = await import("../middleware/canAccessContact");
      if (!(await hasContactAccessOrFree(req, cid))) throw new AppError("ERR_NO_PERMISSION", 403);
    }
    (contact as any).recipientContactId = cid;
  }
  if (!lead.id && existing && req.body.recipientName !== undefined && cleanRecipient(req.body.recipientName)) (contact as any).recipientName = cleanRecipient(req.body.recipientName);
  if (existing) {
    await existing.update({ ...data, ...contact });
    return existing;
  }
  return Proposal.create({ ...data, ...contact, leadId: lead.id || null, recipientName: lead.id ? null : lead.name, affiliateId: lead.affiliateId || null, token: randomBytes(18).toString("hex"), createdBy: uid(req), status: "draft" });
};

const rebuild = async (p: Proposal) => {
  const lead = p.leadId ? ((await Lead.findByPk(p.leadId)) as Lead) : standaloneLead(p.recipientName || "Candidato");
  const { params, snapshot } = JSON.parse(p.params);
  const out = await compose(lead, params, snapshot, p.createdAt);
  // a proposal with a last day says it instead of "valid today"
  if (p.validUntil) {
    const until = String(p.validUntil).slice(0, 10).split("-").reverse().join("/");
    out.messages = out.messages.map(m => (m.id === "validity" ? { ...m, text: `A condição desta proposta vale até ${until}.` } : m));
  }
  return out;
};

export const store = async (req: Request, res: Response): Promise<Response> => {
  const p = await save(req);
  if (p.leadId) {
    await addActivity(p.leadId, uid(req), "system", `Proposta #${p.id} criada (${p.courseName}, mensalidade com bolsa ${Number(p.firstMonthly).toLocaleString("pt-BR", { style: "currency", currency: "BRL" })})`);
    getIO().emit("lead", { action: "update", lead: await loadLead(p.leadId) });
  }
  return res.status(201).json(present(p));
};

export const update = async (req: Request, res: Response): Promise<Response> => {
  const existing = await Proposal.findByPk(req.params.id);
  if (!existing) throw new AppError("ERR_NOT_FOUND", 404);
  // a sent proposal of a lead is part of its history (it is duplicated to change); an "avulsa" (not a lead's) that was already sent can
  // be corrected in place by whoever made it, or by the management: the link shows the new values, and the change is recorded
  const avulsa = !!existing.recipientName;
  if (existing.status !== "draft" && !(avulsa && (isAdminReq(req) || existing.createdBy === uid(req)))) throw new AppError("ERR_PROPOSAL_ALREADY_SENT");
  const wasSent = existing.status !== "draft";
  const before = Number(existing.firstMonthly);
  const saved = await save(req, existing);
  if (wasSent && saved.leadId) {
    await addActivity(saved.leadId, uid(req), "system", `Proposta avulsa #${saved.id} editada depois de enviada (mensalidade com bolsa de ${before.toLocaleString("pt-BR", { style: "currency", currency: "BRL" })} para ${Number(saved.firstMonthly).toLocaleString("pt-BR", { style: "currency", currency: "BRL" })})`).catch(() => undefined);
  }
  return res.json(present(saved));
};

export const index = async (req: Request, res: Response): Promise<Response> => {
  // the proposals "avulsas": each person sees the ones they made; the coordination the ones of its polos' team; the administrator all
  if (req.query.standalone) {
    // looked up again by the name, the phone (any part of it) or the whole CPF (it is sealed at rest: found by its keyed hash)
    const q = String(req.query.q || "").trim().slice(0, 80);
    const byCpf = cpfLookup(q);
    const search = q
      ? byCpf
        ? cpfWhere(q, "recipientCpf", "recipientCpfHash")
        : { [Op.and]: [literal(searchSql(q, ['"Proposal"."recipientName"'], ['"Proposal"."recipientPhone"']) || "true")] }
      : {};
    const own = await Proposal.findAll({
      where: { recipientName: { [Op.ne]: null }, ...(seesEveryPolo(req) ? {} : { createdBy: isAdminReq(req) ? { [Op.in]: await poloTeamIds(req) } : uid(req) }), ...search } as any,
      include: [{ model: User, as: "author", attributes: ["id", "name"] }, { model: Lead, as: "lead", attributes: ["id", "ownerId"], include: [{ model: User, as: "owner", attributes: ["id", "name"] }] }],
      order: [["id", "DESC"]],
      limit: 100
    });
    // in the CRM already: the lead and who has it (the enrollment form is sent from there)
    const crmOf = (r: any) => (r.lead ? { leadId: r.lead.id, ownerId: r.lead.ownerId || null, ownerName: r.lead.owner ? r.lead.owner.name : null } : null);
    return res.json(own.map(r => ({ ...r.toJSON(), lead: undefined, crm: crmOf(r), params: undefined, entry: entryOf(r), link: link(r), recipientCpf: undefined, recipientCpfMasked: maskCpf(r.recipientCpf) })));
  }
  const scope = await leadScopeWhere(req);
  const allowed = scope
    ? (await Lead.findAll({ where: scope, attributes: ["id"], limit: 5000 })).map(l => l.id)
    : null;
  const rows = await Proposal.findAll({
    where: {
      ...(req.query.leadId ? { leadId: Number(req.query.leadId) } : {}),
      ...(allowed ? { leadId: req.query.leadId ? { [Op.and]: [Number(req.query.leadId), { [Op.in]: allowed }] } : { [Op.in]: allowed } } : {})
    },
    include: [{ model: User, as: "author", attributes: ["id", "name"] }],
    order: [["id", "DESC"]],
    limit: 100
  });
  const names = await affiliateNames(rows.map(r => r.affiliateId));
  return res.json(rows.map(r => ({ ...r.toJSON(), params: undefined, entry: entryOf(r), link: link(r), affiliate: r.affiliateId ? { id: r.affiliateId, name: names.get(r.affiliateId) || null } : null })));
};

export const show = async (req: Request, res: Response): Promise<Response> => {
  const p = await Proposal.findByPk(req.params.id);
  if (!p) throw new AppError("ERR_NOT_FOUND", 404);
  const { html, result, messages } = await rebuild(p);
  const names = await affiliateNames([p.affiliateId]);
  return res.json({ ...present(p), html, result, messages, affiliate: p.affiliateId ? { id: p.affiliateId, name: names.get(p.affiliateId) || null } : null });
};

export const duplicate = async (req: Request, res: Response): Promise<Response> => {
  const p = await Proposal.findByPk(req.params.id);
  if (!p) throw new AppError("ERR_NOT_FOUND", 404);
  const copy = await Proposal.create({
    courseName: p.courseName, grossFee: p.grossFee, firstMonthly: p.firstMonthly, bolsaPct: p.bolsaPct, params: p.params,
    courseId: p.courseId, templateId: p.templateId, institutionId: p.institutionId, leadId: p.leadId, recipientName: p.recipientName,
    token: randomBytes(18).toString("hex"), createdBy: uid(req), status: "draft"
  } as any);
  return res.status(201).json(present(copy));
};

export const remove = async (req: Request, res: Response): Promise<Response> => {
  const p = await Proposal.findByPk(req.params.id);
  if (!p) throw new AppError("ERR_NOT_FOUND", 404);
  // a proposal the candidate received is part of the history of the lead; only the management removes it. An "avulsa" belongs to
  // whoever made it (no lead, no history in the CRM): they can delete it even after generating the link (the link stops opening)
  if (p.status !== "draft" && !isAdminReq(req) && !(p.recipientName && p.createdBy === uid(req))) throw new AppError("ERR_PROPOSAL_ALREADY_SENT", 403);
  // an avulsa that went to the CRM: the lead stays, and its history says the proposal was deleted
  if (p.leadId && p.recipientName) await addActivity(p.leadId, uid(req), "system", `Proposta avulsa #${p.id} apagada por quem a fez (o link deixou de abrir)`).catch(() => undefined);
  await p.destroy();
  return res.json({ message: "deleted" });
};

const pdfName = (name: string) => `Proposta - ${name.replace(/[\\/:*?"<>|]/g, "").trim()}.pdf`;

export const pdf = async (req: Request, res: Response): Promise<Response> => {
  const p = await Proposal.findByPk(req.params.id, { include: [{ model: Lead, as: "lead", attributes: ["name"] }] });
  if (!p) throw new AppError("ERR_NOT_FOUND", 404);
  if (p.status === "draft") assertReady(p);
  const { html } = await rebuild(p);
  const buf = await renderPdf(html);
  // the PDF of an avulsa was generated: the person goes to the CRM (once)
  await toCrmSafely(p, uid(req));
  res.setHeader("Content-Type", "application/pdf");
  res.setHeader("Content-Disposition", `attachment; filename*=UTF-8''${encodeURIComponent(pdfName(nameOf(p)))}`);
  return res.send(buf);
};

export const send = async (req: Request, res: Response): Promise<Response> => {
  const p = await Proposal.findByPk(req.params.id);
  if (!p) throw new AppError("ERR_NOT_FOUND", 404);
  assertReady(p);
  // a proposal "avulsa" goes in the conversation open on screen (it has no lead to find the person by)
  if (!p.leadId) return sendStandalone(req, res, p);
  const lead = (await Lead.findByPk(p.leadId)) as Lead;
  // the polo of the lead may have restricted its offer after the draft was made: nothing goes for a course or format it does not sell
  const offered = p.courseId && lead.poloId ? await Course.findByPk(p.courseId) : null;
  if (offered) await assertOffered(lead.poloId, offered.id, offered.modality || lead.modality);
  const { html, messages } = await rebuild(p);
  const buf = await renderPdf(html);

  // the file lives in /public so every channel can upload it
  const file = `proposta-${p.id}-${Date.now()}.pdf`;
  fs.writeFileSync(path.join(PUBLIC_DIR, file), buf);

  const { contact, whatsapp } = await resolveLeadTarget(lead, uid(req), req.body.whatsappId, { commercial: true });
  // the consultant may have edited the blocks; the legacy single "message" still works
  const edited: string[] = Array.isArray(req.body.messages)
    ? req.body.messages.map((m: any) => String(m || "").trim())
    : [];
  const blocks = (edited.length ? edited : messages.map(m => m.text)).filter(Boolean);
  const legacy = req.body.message ? String(req.body.message).trim() : "";
  const keepOpen = { userId: uid(req) };
  try {
    if (legacy) {
      await SendToContact({ contact, whatsapp, body: legacy, mediaUrl: file, mediaName: pdfName(lead.name), keepOpen });
    } else {
      // opening line, then the PDF carrying the summary, then the follow-up lines
      const [intro, summary, ...rest] = blocks;
      if (intro) await SendToContact({ contact, whatsapp, body: intro, keepOpen });
      await SendToContact({ contact, whatsapp, body: summary || "", mediaUrl: file, mediaName: pdfName(lead.name), keepOpen });
      for (const text of rest) {
        // eslint-disable-next-line no-await-in-loop
        await SendToContact({ contact, whatsapp, body: text, keepOpen });
      }
    }
  } catch (err) {
    fs.unlink(path.join(PUBLIC_DIR, file), () => undefined);
    if (err instanceof AppError) throw err;
    throw new AppError("ERR_PROPOSAL_SEND_FAILED");
  }

  await p.update({ status: "sent", sentAt: new Date() });
  touchAnalytics(p.createdBy);
  await addActivity(lead.id, uid(req), "whatsapp", `Proposta #${p.id} enviada ao candidato (${p.courseName})`);
  void markMilestone(lead.id, "proposal_sent");
  await lead.update({ lastContactAt: new Date(), ...(lead.firstContactAt ? {} : { firstContactAt: new Date() }) });

  // move to the "proposta" stage when the lead is still earlier in the funnel
  // the column of the proposal itself ("Proposta / negociação"), not the first one with "proposta" in the name ("Pronto para proposta"
  // comes before it in the agent's funnel and kept the lead where it was)
  // only the columns of the lead's funnel
  const { stagesOf } = await import("../services/CrmServices/Pipelines");
  const stages = await LeadStage.findAll({ where: await stagesOf(lead.pipelineId), order: [["position", "ASC"]] });
  const proposalStageId = await resolveStage("proposal", lead.pipelineId);
  const target =
    stages.find(s => s.id === proposalStageId && s.type === "open") ||
    stages.find(s => s.type === "open" && /proposta/i.test(s.name) && !/pronto/i.test(s.name)) ||
    stages.find(s => s.type === "open" && /proposta/i.test(s.name));
  const current = stages.find(s => s.id === lead.stageId);
  if (target && current && current.type === "open" && current.position < target.position) {
    await changeStage(lead.id, target.id, uid(req));
  }
  await dispatchWebhook("proposal.sent", { proposalId: p.id, leadId: lead.id, course: p.courseName, firstMonthly: Number(p.firstMonthly), link: link(p) });
  getIO().emit("lead", { action: "update", lead: await loadLead(lead.id) });
  return res.json(present(p));
};

const sendStandalone = async (req: Request, res: Response, p: Proposal): Promise<Response> => {
  const ticketId = Number(req.body.ticketId);
  // "Gerar link": the proposal is closed as it is and its link goes to whoever will send it (a colleague, another channel)
  if (!ticketId && req.body.share) {
    await p.update({ status: "sent", sentAt: new Date() });
    touchAnalytics(p.createdBy);
    const crm = await toCrmSafely(p, uid(req), { sent: true });
    return res.json({ ...present(p), crm });
  }
  if (!ticketId) throw new AppError("ERR_PROPOSAL_NEEDS_CONVERSATION", 400);
  const { assertTicketAccess } = await import("../middleware/canAccessTicket");
  await assertTicketAccess(req, ticketId, "send");
  const Ticket = (await import("../models/Ticket")).default;
  const ticket = await Ticket.findByPk(ticketId, { include: ["contact", "whatsapp"] as any });
  if (!ticket || !(ticket as any).contact || !(ticket as any).whatsapp) throw new AppError("ERR_NO_TICKET_FOUND", 404);
  const { html, messages } = await rebuild(p);
  const buf = await renderPdf(html);
  const file = `proposta-${p.id}-${Date.now()}.pdf`;
  fs.writeFileSync(path.join(PUBLIC_DIR, file), buf);
  const edited: string[] = Array.isArray(req.body.messages) ? req.body.messages.map((m: any) => String(m || "").trim()) : [];
  const blocks = (edited.length ? edited : messages.map(m => m.text)).filter(Boolean);
  const target = { contact: (ticket as any).contact, whatsapp: (ticket as any).whatsapp, ticketId: ticket.id, keepOpen: { userId: uid(req) } };
  try {
    const [intro, summary, ...rest] = blocks;
    if (intro) await SendToContact({ ...target, body: intro } as any);
    await SendToContact({ ...target, body: summary || "", mediaUrl: file, mediaName: pdfName(nameOf(p)) } as any);
    for (const text of rest) {
      // eslint-disable-next-line no-await-in-loop
      await SendToContact({ ...target, body: text } as any);
    }
  } catch (err) {
    fs.unlink(path.join(PUBLIC_DIR, file), () => undefined);
    if (err instanceof AppError) throw err;
    throw new AppError("ERR_PROPOSAL_SEND_FAILED");
  }
  await p.update({ status: "sent", sentAt: new Date() });
  touchAnalytics(p.createdBy);
  const crm = await toCrmSafely(p, uid(req), { sent: true, contactId: (ticket as any).contactId });
  return res.json({ ...present(p), crm });
};

// "Gerar taxa de matrícula" of an avulsa already generated: the person is in the CRM (made now if needed), the CPF typed here fills the
// lead when it has none, and the charge is the same of the CRM (boleto with Pix), with the enrollment fee of this proposal.
export const enrollmentCharge = async (req: Request, res: Response): Promise<Response> => {
  const p = await Proposal.findByPk(req.params.id);
  if (!p) throw new AppError("ERR_NOT_FOUND", 404);
  if (p.status === "draft") throw new AppError("ERR_PROPOSAL_GENERATE_FIRST", 400);
  if (!p.leadId) {
    await standaloneToCrm(p, uid(req));
    await p.reload();
  }
  const lead = p.leadId ? await Lead.findByPk(p.leadId) : null;
  if (!lead) throw new AppError("ERR_LEAD_NOT_FOUND", 404);
  const typed = String(req.body?.cpf || "").replace(/\D/g, "") || String(p.recipientCpf || "").replace(/\D/g, "");
  if ((!lead.cpf || !isValidCpf(lead.cpf)) && typed) {
    if (!isValidCpf(typed)) throw new AppError("ERR_CPF_INVALID");
    const other = await Lead.findOne({ where: { [Op.and]: [cpfWhere(typed), { id: { [Op.ne]: lead.id } }] } });
    if (other) throw new AppError("ERR_CPF_ALREADY_USED");
    await lead.update({ cpf: typed });
  }
  let amount: number | undefined;
  try { amount = Number(JSON.parse(p.params).params.enrollmentFee) || undefined; } catch { amount = undefined; }
  const { createEnrollmentCharge, present: presentPayment } = await import("../services/PaymentServices/EnrollmentPayments");
  const payment = await createEnrollmentCharge(lead, uid(req), { amount, dueDate: req.body?.dueDate || null });
  const { onEnrollmentStarted } = await import("../services/CommercialServices/Milestones");
  void onEnrollmentStarted(lead.id);
  return res.status(201).json({ leadId: lead.id, payment: presentPayment(payment, true) });
};

// the avulsa goes to the CRM; a failure there never undoes what was already sent (it is logged, and the next PDF tries again)
const toCrmSafely = async (p: Proposal, actor: number, opts: { sent?: boolean; contactId?: number | null } = {}) => {
  try {
    return await standaloneToCrm(p, actor, opts);
  } catch (err) {
    logger.warn(`Proposal ${p.id} to the CRM failed: ${err}`);
    return null;
  }
};

// ------------------------------------------------------------ public viewing
const LINK_PREVIEW_BOT = /whatsapp|facebookexternalhit|facebot|telegrambot|twitterbot|slackbot|discordbot|linkedinbot|skypeuripreview|bot\b|crawler|spider|preview/i;

// Onda 4 (lead quente): every opening counts. A second opening within an hour (a reload in the same minute does not count) tells the
// owner at once: the candidate is looking at the values right now. Once per proposal per day; it can be turned off (crm_hot_alerts).
const countOpening = async (p: Proposal): Promise<void> => {
  const now = new Date();
  const last = p.lastViewedAt ? new Date(p.lastViewedAt).getTime() : 0;
  if (last && now.getTime() - last < 60 * 1000) return;
  const again = !!last && now.getTime() - last <= 60 * 60 * 1000;
  await p.update({ viewCount: (p.viewCount || 0) + 1, lastViewedAt: now });
  if (!again || !p.leadId) return;
  const { hotAlertsEnabled } = await import("./WinModelController");
  if (!(await hotAlertsEnabled())) return;
  const lead = await Lead.findByPk(p.leadId, { attributes: ["id", "name", "ownerId", "wonAt", "lostAt"] });
  if (!lead || lead.wonAt || lead.lostAt) return;
  const day = new Intl.DateTimeFormat("en-CA", { timeZone: getAppTz() }).format(now);
  const { notify } = await import("../services/NotificationServices/Notify");
  void notify([lead.ownerId, p.createdBy], {
    kind: "lead_hot",
    level: "warning",
    title: `${lead.name} está olhando a proposta agora`,
    body: `Abriu a proposta ${p.viewCount} vezes${p.courseName ? ` (${p.courseName})` : ""}. Bom momento para chamar.`,
    link: `/crm?lead=${lead.id}`,
    dedupeKey: `lead-hot:proposal:${p.id}:${day}`
  });
  await addActivity(lead.id, null, "system", `Abriu a proposta #${p.id} de novo (${p.viewCount} vezes no total)`);
};

export const publicView = async (req: Request, res: Response): Promise<Response> => {
  const p = await Proposal.findOne({ where: { token: req.params.token } });
  if (!p || p.status === "draft") return res.status(404).send("Proposta indisponível");
  // the preview of a link (WhatsApp, Instagram, Telegram...) is a robot reading the page, not the candidate opening it
  if (LINK_PREVIEW_BOT.test(String(req.headers["user-agent"] || ""))) return res.type("html").send((await rebuild(p)).html);
  await countOpening(p);
  if (!p.viewedAt && !p.leadId) {
    // an "avulsa": who made it is told, nothing else
    await p.update({ viewedAt: new Date() });
    const { notify } = await import("../services/NotificationServices/Notify");
    void notify([p.createdBy], { kind: "proposal_viewed", title: `${p.recipientName || "O candidato"} abriu a proposta avulsa`, body: `Proposta #${p.id} (${p.courseName}).`, link: "/crm/propostas", dedupeKey: `proposal-viewed:${p.id}` });
  }
  if (!p.viewedAt) {
    await p.update({ viewedAt: new Date() });
    await addActivity(p.leadId, null, "system", `O candidato abriu a proposta #${p.id}`);
    const lead = await Lead.findByPk(p.leadId, { attributes: ["id", "name", "ownerId"] });
    const { notify } = await import("../services/NotificationServices/Notify");
    if (lead) void notify([lead.ownerId, p.createdBy], { kind: "proposal_viewed", title: `${lead.name} abriu a proposta`, body: "Bom momento para falar com o lead.", link: `/crm?lead=${lead.id}`, dedupeKey: `proposal-viewed:${p.id}` });
    await dispatchWebhook("proposal.viewed", { proposalId: p.id, leadId: p.leadId });
    getIO().emit("lead", { action: "update", lead: await loadLead(p.leadId) });
  }
  const { html } = await rebuild(p);
  return res.type("html").send(html);
};

export const publicPdf = async (req: Request, res: Response): Promise<Response> => {
  const p = await Proposal.findOne({ where: { token: req.params.token }, include: [{ model: Lead, as: "lead", attributes: ["name"] }] });
  if (!p || p.status === "draft") return res.status(404).send("Proposta indisponível");
  const { html } = await rebuild(p);
  const buf = await renderPdf(html);
  res.setHeader("Content-Type", "application/pdf");
  res.setHeader("Content-Disposition", `inline; filename*=UTF-8''${encodeURIComponent(pdfName(nameOf(p)))}`);
  return res.send(buf);
};

// --------------------------------------------------- institutions / templates
export const templates = makeCrud(ProposalTemplate, {
  event: "proposalTemplate",
  fields: [
    "name", "institutionId", "enrollmentFee", "dueDay", "installments", "punctualityPct", "lateFee1Pct",
    "lateFee2Pct", "annualMin", "annualMax", "semestralSchedule", "bolsaFirst", "bolsaNext", "bolsaNote",
    "observation", "disclaimer", "finalMessage", "isDefault", "installmentsFixed", "hasRegression", "hasAdjustment",
    "fixedUntilEnd", "firstExempt", "waIntro", "waClosing", "active",
    "planType", "installmentsByDuration", "certificationFee", "chargeCertification", "pixDiscountPct", "cardMaxInstallments", "cardRatePct", "cardPassInterest", "courseLevels"
  ],
  required: ["name"],
  include: [{ model: Institution, as: "institutions", attributes: ["id", "name"], through: { attributes: [] } }],
  order: [["name", "ASC"]],
  beforeSave: (data, _req, existing) => {
    // a number field left empty in the form comes as "": it keeps the value it had (or the default of a new model), instead of the
    // database refusing it ("Algum dado enviado não é válido")
    ["enrollmentFee", "dueDay", "installments", "punctualityPct", "lateFee1Pct", "lateFee2Pct", "annualMin", "annualMax", "bolsaFirst", "bolsaNext",
      "certificationFee", "pixDiscountPct", "cardMaxInstallments", "cardRatePct"].forEach(k => {
      if (data[k] === "" || data[k] === null) delete data[k];
    });
    if (data.planType !== undefined) data.planType = data.planType === "parcelado" ? "parcelado" : "semestral";
    if (data.courseLevels !== undefined) {
      const levels = parseLevels(data.courseLevels);
      data.courseLevels = levels.length ? JSON.stringify(levels) : null;
    }
    if (data.installmentsByDuration !== undefined) {
      const table = parseDurationTable(data.installmentsByDuration);
      data.installmentsByDuration = table.length ? JSON.stringify(table) : null;
    }
    // a new model without the semester steps has none (it used to fail with a server error)
    if (!existing && data.semestralSchedule === undefined) data.semestralSchedule = [];
    if (data.semestralSchedule !== undefined) {
      data.semestralSchedule = JSON.stringify(parseSchedule(data.semestralSchedule));
    }
    if (data.institutionId === "" || data.institutionId === 0) data.institutionId = null;
    if (data.installmentsFixed === "" || data.installmentsFixed === 0) data.installmentsFixed = null;
    // the default model is the one every proposal falls back to: it stays active
    if ((data.isDefault ?? existing?.isDefault) && data.active === false) throw new AppError("ERR_PROPOSAL_TEMPLATE_DEFAULT_ACTIVE");
    return data;
  },
  afterSave: async (row, req) => {
    if (row.isDefault) await ProposalTemplate.update({ isDefault: false } as any, { where: { id: { [Op.ne]: row.id } } });
    // institutions that use this model
    if (Array.isArray(req.body.institutionIds)) {
      const ids = [...new Set(req.body.institutionIds.map(Number))].filter(Boolean) as number[];
      await ProposalTemplateInstitution.destroy({ where: { templateId: row.id } });
      if (ids.length) {
        await ProposalTemplateInstitution.bulkCreate(ids.map(institutionId => ({ templateId: row.id, institutionId })) as any);
      }
    }
  }
});
