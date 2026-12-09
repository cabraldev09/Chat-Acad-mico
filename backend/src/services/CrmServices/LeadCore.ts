import { touchAnalytics } from "../AnalyticsServices/Realtime";
import { Op, QueryTypes, literal } from "sequelize";
import sequelize from "../../database";

import AgentMetricEvent from "../../models/AgentMetricEvent";
import Lead from "../../models/Lead";
import LeadStage from "../../models/LeadStage";
import { openStagesOf, pipelineForNewLead, pipelineOfStage, pipelineOfLead } from "./Pipelines";
import LeadActivity from "../../models/LeadActivity";
import Course from "../../models/Course";
import User from "../../models/User";
import Contact from "../../models/Contact";
import Tag from "../../models/Tag";
import Whatsapp from "../../models/Whatsapp";
import Ticket from "../../models/Ticket";
import Payment from "../../models/Payment";
import { getIO } from "../../libs/socket";
import { IMPORTED, originOf } from "../../helpers/LeadOrigin";
import { isQueueMode } from "../../helpers/LeadQueue";
import { getSetting, setSetting } from "../../helpers/AppSettings";
import { normalizeEmail, normalizePhone } from "../../helpers/Phone";
import { brPhoneVariants } from "../../helpers/PhoneVariants";
import { legacyInstitutionId } from "../../helpers/Institution";
import { normalizeCpf, cpfLookup, cpfWhere } from "../../helpers/Cpf";
import dispatchWebhook from "../WebhookServices/DispatchWebhook";
import { computeScore } from "./LeadScore";
import { logger } from "../../utils/logger";
import Affiliate from "../../models/Affiliate";
import LeadCommercial from "../../models/LeadCommercial";
import { fire } from "../../helpers/Fire";
import { afterCommit } from "../../helpers/TransactionContext";
import { affiliateStageId, ensureAffiliateStage, tagAffiliateLead } from "../AffiliateServices/AffiliateLane";

export const leadInclude = [
  { model: Course, as: "course", attributes: ["id", "name", "modality", "level"] },
  { model: LeadStage, as: "stage" },
  { model: User, as: "owner", attributes: ["id", "name"] },
  { model: Affiliate, as: "affiliate", attributes: ["id", "name"] },
  { model: Contact, as: "contact", attributes: ["id", "name", "number", "profilePicUrl", "channel"] },
  { model: LeadCommercial, as: "commercial", required: false, attributes: ["temperature", "commercialScore", "readyForProposal", "readyForConsultant", "nextAction", "lastIntent", "followUpReason", "followUpAt", "stageKey", "lastInboundAt", "lastOutboundAt"] },
  { model: Tag, as: "tags", attributes: ["id", "name", "color"], through: { attributes: [] } },
  // only paid enrollment fees: lets cards show a "taxa paga" badge
  { model: Payment, as: "payments", attributes: ["id", "paidAt"], required: false, where: { status: "paid" } }
];

export const loadLead = (id: number | string) => Lead.findByPk(id, { include: leadInclude as any });

export const emitLead = (action: string, lead: Lead) =>
  getIO().emit("lead", { action, lead });

// a "common" note of the lead: written by a person on the screen ({ author: "person" }) or by an integration ({ via: "api" })
export const isCommonNote = (meta: unknown): boolean => {
  const m = (meta && typeof meta === "object" ? meta : {}) as Record<string, unknown>;
  return m.author === "person" || m.via === "api";
};

export const addActivity = async (
  leadId: number,
  userId: number | null | undefined,
  type: string,
  body: string,
  meta?: unknown
): Promise<LeadActivity> => {
  const activity = await LeadActivity.create({
    leadId,
    userId: userId || null,
    type,
    body,
    meta: meta ? JSON.stringify(meta) : null
  });
  // a person's work on a lead (or an enrollment) changes their numbers on every open screen
  touchAnalytics(userId);
  // an annotation written by a person (screen) or by the API goes to the integrations that listen to it. The notes the system writes
  // (the summary of a handoff between teams, the AI's summary with name and phone, the tutoring's protocols, the internal notes of a
  // conversation, the AI agent's note) never leave the CRM (X-1)
  if (type === "note" && isCommonNote(meta)) await dispatchWebhook("note.created", { id: activity.id, leadId, text: body, userId: userId || null, createdAt: activity.createdAt }).catch(err => logger.warn(`Webhook note.created: ${err.message}`));
  return activity;
};

// The open columns of the regular funnel, in order. The column of the people an affiliate referred is not one of them: it
// comes before all the others only to hold those people until the first contact, so "the first column" of an ordinary
// lead (a person from the history who wrote again, the score by stage, the advance after the first reply) is the next one.
// Each funnel has its own columns: these are the ones of the lead's funnel (none = the default funnel).
const openStages = async (pipelineId?: number | null) => {
  const lane = await affiliateStageId();
  return openStagesOf(pipelineId, lane);
};

export const rescore = async (lead: Lead): Promise<void> => {
  const [stage, open] = await Promise.all([LeadStage.findByPk(lead.stageId), openStages(lead.pipelineId)]);
  const pos = open.findIndex(s => s.id === lead.stageId);
  const score = computeScore(lead, stage, Math.max(0, pos), open.length);
  if (score !== lead.score) await lead.update({ score });
};

// Round robin among all users (or the configured subset). `pool` limits the round to these people (a lead created by an API token of some
// polos goes to someone of those polos, never to a consultant of another polo); an empty pool = nobody (the management distributes it).
export const pickOwner = async (pool?: number[]): Promise<number | null> => {
  if ((await getSetting("crm_autoassign", "roundrobin")) === "none") return null;
  // the common queue: a new lead has no owner until a consultant assumes it (helpers/LeadQueue)
  if (await isQueueMode()) return null;
  if (pool && !pool.length) return null;
  let ids: number[] = [];
  try {
    ids = JSON.parse(await getSetting("crm_owner_ids", "[]"));
  } catch (e) {
    ids = [];
  }
  let users = await User.findAll({
    where: { [Op.and]: [ids.length ? { id: { [Op.in]: ids } } : {}, pool ? { id: { [Op.in]: pool } } : {}] } as any,
    attributes: ["id", "acceptsNewTickets"],
    order: [["id", "ASC"]]
  });
  // "Pausar recebimento de leads" (Configurações → Usuários, or the person's own Meu dia): a paused person is out of the round, as in the
  // round of the conversations (AutomationServices/AssignmentPolicy)
  users = users.filter(u => u.acceptsNewTickets !== false);
  // nobody picked on purpose: the round goes to those who HAVE a WhatsApp number (a lead given to someone who cannot answer just waits)
  if (!ids.length && users.length) {
    const withNumber = (await sequelize.query(`SELECT DISTINCT "ownerId" FROM "Whatsapps" WHERE channel = 'whatsapp' AND "ownerId" IS NOT NULL`, { type: QueryTypes.SELECT })) as any[];
    const have = new Set(withNumber.map(r => Number(r.ownerId)));
    const connected = users.filter(u => have.has(u.id));
    if (connected.length) users = connected;
  }
  if (!users.length) return null;
  const last = Number(await getSetting("crm_rr_last", "0"));
  const next = users.find(u => u.id > last) || users[0];
  await setSetting("crm_rr_last", String(next.id));
  return next.id;
};

export interface LeadInput {
  // the university the person came for (a form of one university); else the one of the conversation, else the default
  institutionId?: number | null;
  // the polo decided by who creates the lead (an API token of some polos): it is set at creation, before any notice, socket event,
  // webhook or flow goes out, and the city never moves it (nor the city of an existing lead completed by this call)
  pinPolo?: number | null;
  // the people the round robin may give the new lead to (the consultants of the token's polos)
  ownerPool?: number[];
  name?: string;
  phone?: string | null;
  email?: string | null;
  city?: string;
  state?: string;
  courseId?: number | null;
  modality?: string;
  shift?: string;
  entryTerm?: string;
  educationLevel?: string;
  cpf?: string | null;
  admissionType?: string;
  entrySemester?: number;
  extraSemesters?: number;
  decisionTimeline?: string;
  motivation?: string;
  enemScore?: number | null;
  financing?: string;
  source?: string;
  channel?: string;
  utmSource?: string;
  utmMedium?: string;
  utmCampaign?: string;
  utmContent?: string;
  utmTerm?: string;
  fbclid?: string;
  gclid?: string;
  notes?: string;
  ownerId?: number | null;
  stageId?: number;
  // the funnel (none = the one of the level of the course, else the default one)
  pipelineId?: number | null;
  courseLevel?: string | null;
  contactId?: number | null;
  consentAt?: Date | null;
  tagIds?: number[];
  affiliateId?: number | null;
}

const FILL_FIELDS: Array<keyof LeadInput> = [
  "email", "phone", "city", "state", "courseId", "modality", "shift", "entryTerm",
  "educationLevel", "enemScore", "financing", "utmSource", "utmMedium", "utmCampaign",
  "utmContent", "utmTerm", "fbclid", "gclid",
  "cpf", "admissionType", "entryTerm", "decisionTimeline", "motivation"
];

// Intake periods the administrator offers; the first one is the default
export const getEntryTerms = async (): Promise<{ terms: string[]; defaultTerm: string }> => {
  const now = new Date();
  const y = now.getFullYear();
  const current = now.getMonth() < 6 ? `${y}/1` : `${y}/2`;
  const next = current.endsWith("/1") ? `${y}/2` : `${y + 1}/1`;
  const after = next.endsWith("/1") ? `${next.slice(0, 4)}/2` : `${Number(next.slice(0, 4)) + 1}/1`;
  let terms: string[] = [];
  try {
    terms = JSON.parse(await getSetting("crm_entry_terms", "[]"));
  } catch (e) {
    terms = [];
  }
  if (!terms.length) terms = [current, next, after];
  const stored = await getSetting("crm_default_entry", "");
  return { terms, defaultTerm: terms.includes(stored) ? stored : terms[0] };
};

export const findDuplicate = async (phone: string | null, email: string | null, contactId?: number | null, cpf?: string | null, institutionId?: number | null) => {
  const or: any[] = [];
  // the CPF is sealed at rest: it is found by its keyed hash
  if (cpf && cpfLookup(cpf)) or.push(cpfWhere(cpf));
  // the same person with and without the ninth digit is one lead
  if (phone) or.push({ phone: { [Op.in]: brPhoneVariants(phone) } });
  if (email) or.push({ email });
  if (contactId) or.push({ contactId });
  if (!or.length) return null;
  const conditions: any[] = [{ [Op.or]: or }];
  if (institutionId) {
    const isLegacy = institutionId === await legacyInstitutionId();
    conditions.push(isLegacy ? { [Op.or]: [{ institutionId }, { institutionId: { [Op.is]: null } }] } : { institutionId });
  }
  return Lead.findOne({ where: { [Op.and]: conditions }, order: [["id", "ASC"]] });
};

// the polo of the lead: by the city (and the course) it came with, else by the wallet of its owner (see PoloServices/LeadPolo)
const settlePoloOf = async (lead: Lead, placeChanged: boolean): Promise<void> => {
  try {
    const { settleLeadPolo } = await import("../PoloServices/LeadPolo");
    await settleLeadPolo(lead, { placeChanged });
  } catch (err) {
    logger.warn(`Polo of lead ${lead.id} was not decided: ${err}`);
  }
};

// Creates a lead, or enriches the existing one when the same person arrives again
// a lead that comes with consent (a form the person filled) records it on the contact too (see SafetyServices/Consent)
export const upsertLead = async (
  input: LeadInput,
  actorId?: number | null
): Promise<{ lead: Lead; created: boolean }> => {
  const out = await upsertLeadCore(input, actorId);
  if ((input as any).consentAt) {
    const { noteConsent, noteConsentByPhone } = await import("../SafetyServices/Consent");
    if (out.lead.contactId) await noteConsent(out.lead.contactId, "form").catch(() => undefined);
    else await noteConsentByPhone(input.phone, "form").catch(() => undefined);
  }
  return out;
};

const upsertLeadCore = async (
  input: LeadInput,
  actorId?: number | null
): Promise<{ lead: Lead; created: boolean }> => {
  const phone = normalizePhone(input.phone);
  const email = normalizeEmail(input.email);
  const name = (input.name || "").trim() || phone || email || "Sem nome";

  let contactId = input.contactId || null;
  if (!contactId && phone) {
    const contact = await Contact.findOne({ where: { number: { [Op.in]: brPhoneVariants(phone) } }, order: [["id", "ASC"]] });
    if (contact) contactId = contact.id;
  }

  const cpf = normalizeCpf(input.cpf);
  const existing = await findDuplicate(phone, email, contactId, cpf, input.institutionId);
  if (existing) {
    const patch: any = {};
    FILL_FIELDS.forEach(f => {
      const incoming: any = f === "phone" ? phone : f === "email" ? email : f === "cpf" ? cpf : (input as any)[f];
      if ((existing as any)[f] == null && incoming != null && incoming !== "") patch[f] = incoming;
    });
    if (!existing.contactId && contactId) patch.contactId = contactId;
    if (Object.keys(patch).length) await existing.update(patch);
    // the city came now: the polo is decided by it (not when the caller decides the polo)
    if ((patch.city || patch.state) && !input.pinPolo) await settlePoloOf(existing, true);
    await addActivity(
      existing.id,
      actorId,
      "system",
      `Novo contato recebido${input.source ? ` via ${input.source}` : ""}${input.notes ? `: ${input.notes}` : ""}`
    );
    await rescore(existing);
    const lead = (await loadLead(existing.id)) as Lead;
    emitLead("update", lead);
    return { lead, created: false };
  }

  // people an affiliate referred start in their own column; everyone else in the first regular open column of their funnel
  // (the funnel of the level of the course, else the default one)
  const lane = await affiliateStageId();
  const funnel = await pipelineForNewLead({ pipelineId: input.pipelineId, courseId: input.courseId, courseLevel: input.courseLevel });
  const stage =
    (input.stageId && (await LeadStage.findByPk(input.stageId))) ||
    (input.affiliateId && (await ensureAffiliateStage())) ||
    (await openStagesOf(funnel, lane))[0] ||
    (await openStagesOf(null, lane))[0];
  if (!stage) throw new Error("ERR_NO_LEAD_STAGES");
  const stagePipeline = await pipelineOfStage(stage);

  const ownerId = input.ownerId === undefined ? await pickOwner(input.ownerPool) : input.ownerId;

  const created = await Lead.create({
    ...(input.institutionId ? { institutionId: input.institutionId } : {}),
    name,
    phone,
    email,
    city: input.city,
    state: input.state,
    courseId: input.courseId || null,
    modality: input.modality,
    entryTerm: input.entryTerm || (await getEntryTerms()).defaultTerm,
    educationLevel: input.educationLevel,
    cpf,
    admissionType: input.admissionType,
    entrySemester: input.entrySemester && input.entrySemester > 0 ? input.entrySemester : 1,
    extraSemesters: input.extraSemesters && input.extraSemesters > 0 ? Math.round(input.extraSemesters) : 0,
    decisionTimeline: input.decisionTimeline,
    motivation: input.motivation,
    enemScore: input.enemScore ?? null,
    financing: input.financing,
    source: input.source || "Outro",
    channel: input.channel,
    utmSource: input.utmSource,
    utmMedium: input.utmMedium,
    utmCampaign: input.utmCampaign,
    utmContent: input.utmContent,
    utmTerm: input.utmTerm,
    fbclid: input.fbclid,
    gclid: input.gclid,
    notes: input.notes,
    consentAt: input.consentAt || null,
    affiliateId: input.affiliateId || null,
    stageId: stage.id,
    pipelineId: stagePipeline,
    ownerId,
    contactId,
    ...(input.pinPolo ? { poloId: input.pinPolo, poloSource: "flow" } : {})
  } as any);

  if (input.tagIds?.length) await (created as any).$set("tags", input.tagIds);
  await addActivity(created.id, actorId, "system", `Lead criado${input.source ? ` via ${input.source}` : ""}`);
  if (input.affiliateId) {
    await addActivity(created.id, actorId, "system", "Indicação de afiliado: a produção dele é contada a partir desta matrícula");
    await tagAffiliateLead(created);
  }
  if (!input.pinPolo) await settlePoloOf(created, false);
  await rescore(created);
  // every lead that enters counts once, whether or not the AI agent ever talked to it (the base to read the conversion against)
  await AgentMetricEvent.create({ leadId: created.id, agentId: null, event: "lead_created", once: true, meta: JSON.stringify({ source: input.source || null }) } as any).catch(() => undefined);

  const lead = (await loadLead(created.id)) as Lead;
  emitLead("create", lead);
  await dispatchWebhook("lead.created", leadPayload(lead));
  fire("lead.created", { leadId: lead.id, contactId: lead.contactId });
  // the triggers of the column the lead was created in ("funil digital")
  afterCommit(() => { import("./StageAutomations").then(m => m.onStageEntered(lead.id, lead.stageId, true)).catch(() => undefined); });
  if (input.affiliateId) fire("affiliate.referral", { leadId: lead.id, contactId: lead.contactId, affiliateId: input.affiliateId });
  return { lead, created: true };
};

export const leadPayload = (lead: Lead) => ({
  id: lead.id,
  // the polo the lead is in when the event goes out (a receiver can route it to the right team)
  poloId: lead.poloId ?? null,
  name: lead.name,
  phone: lead.phone,
  email: lead.email,
  course: lead.course?.name,
  source: lead.source,
  stage: lead.stage?.name,
  stageType: lead.stage?.type,
  owner: lead.owner?.name,
  score: lead.score,
  lostReason: lead.lostReason,
  utmSource: lead.utmSource,
  utmCampaign: lead.utmCampaign
});

export const changeStage = async (
  leadId: number | string,
  stageId: number,
  actorId?: number | null,
  // byHand: a person moves it (the screen, the API): the reason of loss that asks for a note and the tasks the column requires are checked
  // (CrmServices/StageRules); the automations of the system move it without them
  extra: { lostReason?: string; lostNote?: string; byHand?: boolean; status?: number } = {}
): Promise<Lead> => {
  const lead = await Lead.findByPk(leadId);
  if (!lead) throw new Error("ERR_LEAD_NOT_FOUND");
  const [from, to] = await Promise.all([LeadStage.findByPk(lead.stageId), LeadStage.findByPk(stageId)]);
  if (!to) throw new Error("ERR_STAGE_NOT_FOUND");
  if (from && from.id === to.id) return (await loadLead(lead.id)) as Lead;
  if (to.type === "lost" && !extra.lostReason) throw new Error("ERR_LOST_REASON_REQUIRED");
  if (extra.byHand) {
    const { assertManualStageEntry } = await import("./StageRules");
    await assertManualStageEntry(lead.id, to, extra, extra.status);
  }

  const patch: any = { stageId: to.id };
  // a column of another funnel takes the lead to that funnel
  const toPipeline = await pipelineOfStage(to);
  const fromPipeline = await pipelineOfLead(lead);
  if (toPipeline && Number(toPipeline) !== Number(fromPipeline)) patch.pipelineId = toPipeline;
  if (to.type === "won") Object.assign(patch, { wonAt: new Date(), lostAt: null, lostReason: null, lostNote: null, nextFollowUpAt: null });
  else if (to.type === "lost") Object.assign(patch, { lostAt: new Date(), wonAt: null, lostReason: extra.lostReason, lostNote: extra.lostNote || null, nextFollowUpAt: null });
  else Object.assign(patch, { wonAt: null, lostAt: null, lostReason: null, lostNote: null });
  await lead.update(patch);
  // the AI's pending suggestion for this lead (StageJudge): accepted when a person moved it there, else it no longer applies
  await import("./StageSuggestions").then(m => m.closeOnMove(lead.id, to.id, actorId)).catch(() => undefined);

  if (patch.pipelineId) {
    const Pipeline = (await import("../../models/Pipeline")).default;
    const p = await Pipeline.findByPk(patch.pipelineId, { attributes: ["id", "name"] });
    await addActivity(lead.id, actorId, "system", `Mudou para o funil “${p ? p.name : "outro"}”.`, { pipelineFrom: fromPipeline, pipelineTo: patch.pipelineId });
  }
  await addActivity(
    lead.id,
    actorId,
    "stage",
    `${from ? from.name : "—"} → ${to.name}${to.type === "lost" ? ` (${extra.lostReason})` : ""}`,
    { from: from?.id, to: to.id }
  );
  await rescore(lead);
  if (to.type === "won" || to.type === "lost") {
    const { closeOnStage } = await import("./TaskLifecycle");
    await closeOnStage(lead.id, to.type as "won" | "lost");
  }

  // affiliates earn on the enrolment, however the card got to "Matriculado"; undoing it cancels what was not paid
  if (lead.affiliateId) {
    const { recordBonus, cancelPendingBonus } = await import("../AffiliateServices/Bonus");
    if (to.type === "won") await recordBonus(lead.id, "enrolled").catch(() => null);
    else if (from?.type === "won") await cancelPendingBonus(lead.id).catch(() => null);
  }

  const fresh = (await loadLead(lead.id)) as Lead;
  emitLead("update", fresh);
  const payload = { ...leadPayload(fresh), from: from?.name };
  await dispatchWebhook("lead.stage_changed", payload);
  fire("stage.changed", { leadId: lead.id, contactId: lead.contactId, stageId: to.id });
  if (!from || from.id !== to.id) afterCommit(() => { import("./StageAutomations").then(m => m.onStageEntered(lead.id, to.id, false)).catch(() => undefined); });
  fire("field.changed", { leadId: lead.id, contactId: lead.contactId, field: "stage", fromStageId: from?.id ?? null, toStageId: to.id });
  if (to.type === "won") fire("enrollment.confirmed", { leadId: lead.id, contactId: lead.contactId });
  // enrolled with the fee not recorded as paid: "Taxa pendente" (the payment confirmed later turns it into "Taxa paga")
  if (to.type === "won") {
    const { markFeePending } = await import("../PaymentServices/FeeTags");
    await markFeePending(lead);
  }
  if (to.type === "won") await dispatchWebhook("lead.won", payload);
  if (to.type === "lost") await dispatchWebhook("lead.lost", payload);
  return fresh;
};

// ------------------------------------------------ hooks used by the chat side

// One lead per contact, created the first time the person writes to us. A per-contact
// lock keeps two simultaneous messages from creating two leads.
const creating = new Map<number, Promise<Lead | null>>();

// The real arrival of a lead: the first message the person ever sent us (any conversation of theirs that is not a group) and, from it,
// whether the lead is new or part of the portfolio (the person had written long before the lead was made: a copied conversation, an old
// client who writes again). Never rewrites a date it already has, unless `again` (a lead brought back from the history).
export const stampArrival = async (lead: Lead, opts: { imported?: boolean; again?: boolean } = {}): Promise<void> => {
  if (lead.firstMessageAt && !opts.again && !(opts.imported && lead.origin !== IMPORTED)) return;
  const [row] = (await sequelize.query(
    `SELECT MIN(m."createdAt") AS first FROM "Messages" m JOIN "Tickets" t ON t.id = m."ticketId" WHERE t."contactId" = :contactId AND t."isGroup" = false AND m."fromMe" = false`,
    { type: QueryTypes.SELECT, replacements: { contactId: lead.contactId } }
  )) as any[];
  const first = row && row.first ? new Date(row.first) : null;
  const firstMessageAt = lead.firstMessageAt && !opts.again ? lead.firstMessageAt : first;
  const origin = lead.origin === IMPORTED ? IMPORTED : originOf(firstMessageAt, new Date(lead.createdAt || Date.now()), !!opts.imported);
  if (+(lead.firstMessageAt || 0) === +(firstMessageAt || 0) && lead.origin === origin) return;
  lead.set({ firstMessageAt, origin } as any);
  await lead.update({ firstMessageAt, origin } as any);
};

// the owner of the WhatsApp by QR Code the person wrote to: the lead of that number is theirs (not the round robin's)
export const numberOwnerOf = async (contactId: number): Promise<number | null> => {
  const [row] = (await sequelize.query(
    `SELECT w."ownerId" FROM "Tickets" t JOIN "Whatsapps" w ON w.id = t."whatsappId" JOIN "Users" u ON u.id = w."ownerId"
      WHERE t."contactId" = :contactId AND t."isGroup" = false AND w.channel = 'whatsapp' AND w."ownerId" IS NOT NULL AND COALESCE(w."aiFirst", false) = false ORDER BY t."updatedAt" DESC LIMIT 1`,
    { type: QueryTypes.SELECT, replacements: { contactId } }
  )) as any[];
  return row && row.ownerId ? Number(row.ownerId) : null;
};

export const ensureLead = async (contact: Contact, channel: string): Promise<Lead | null> => {
  // groups and people of the team are not candidates
  if (contact.isGroup || contact.isStaff || contact.isPersonal || contact.kind === "channel") return null;
  const existing = await Lead.findOne({ where: { contactId: contact.id } });
  if (existing) return existing;
  // an affiliate writing to the official number is a partner talking to their consultant, not someone who wants to study
  if (contact.number) {
    const { findAffiliateByPhone } = await import("../AffiliateServices/AffiliateLane");
    if (await findAffiliateByPhone(contact.number)) return null;
  }
  if ((await getSetting("crm_autocreate", "true")) === "false") return null;

  const pending = creating.get(contact.id);
  if (pending) return pending;

  const job = (async () => {
    const { channelSource } = await import("./crmOptions");
    const isPhone = ["whatsapp", "whatsapp_cloud"].includes(channel);
    const owner = await numberOwnerOf(contact.id);
    const { lead } = await upsertLead({
      name: contact.name,
      phone: isPhone ? contact.number : null,
      source: channelSource(channel),
      channel,
      contactId: contact.id,
      ...(owner ? { ownerId: owner } : {})
    });
    if (lead) await stampArrival(lead as Lead).catch(err => logger.warn(`CRM arrival of lead ${(lead as Lead).id}: ${err}`));
    return lead as Lead | null;
  })().finally(() => creating.delete(contact.id));
  creating.set(contact.id, job);
  return job;
};

// The person wrote to us at least once (in any conversation of theirs)
const hasWritten = async (contactId: number): Promise<boolean> => {
  const rows = await sequelize.query(
    `SELECT 1 FROM "Messages" m JOIN "Tickets" t ON t.id = m."ticketId" WHERE t."contactId" = :contactId AND m."fromMe" = false LIMIT 1`,
    { type: QueryTypes.SELECT, replacements: { contactId } }
  );
  return rows.length > 0;
};

// A conversation opened by the team (a contact typed by hand, a message sent from the phone or by the system) is not a lead:
// the contact stays in Contatos and in the consultant's portfolio, and becomes a lead when the person writes (hookInbound) or
// when someone puts it in the CRM ("Incluir no CRM" on the new contact, "Criar lead" on the conversation).
export const hookTicketCreated = async (contact: Contact, channel: string): Promise<void> => {
  try {
    if (!(await hasWritten(contact.id))) return;
    await ensureLead(contact, channel);
  } catch (err) {
    logger.warn(`CRM auto-create failed: ${err}`);
  }
};

// Runs for every inbound message, on every channel
export const hookInbound = async (contactId: number, channel?: string, sentPdf = false): Promise<void> => {
  try {
    let lead = await Lead.findOne({ where: { contactId } });
    if (!lead) {
      const contact = await Contact.findByPk(contactId);
      if (!contact) return;
      lead = await ensureLead(contact, channel || contact.channel || "whatsapp");
      if (!lead) return;
    }
    // an affiliate taken out of the funnel stays out when they write again
    if (lead.isHistorical) {
      const contactRow = await Contact.findByPk(contactId, { attributes: ["number"] });
      const { findAffiliateByPhone } = await import("../AffiliateServices/AffiliateLane");
      if (contactRow?.number && (await findAffiliateByPhone(contactRow.number))) return;
    }
    // a student (or a won lead) kept in the history, as the import of students creates them, stays exactly as they are: writing never
    // takes them back to an open column, nor makes them a new lead of the period
    const staysAsStudent = lead.isHistorical && (!!lead.enrolledAt || (await LeadStage.findByPk(lead.stageId, { attributes: ["id", "type"] }))?.type === "won");
    if (lead.isHistorical && !staysAsStudent) {
      // someone from the history wrote again: from now on this is a real lead, counted from this moment
      const first = (await openStages(lead.pipelineId))[0];
      await lead.update({
        isHistorical: false,
        createdAt: new Date(),
        firstContactAt: null,
        slaAlertedAt: null,
        ...(first ? { stageId: first.id } : {}),
        ...(lead.ownerId ? {} : { ownerId: (await numberOwnerOf(contactId)) || (await pickOwner()) })
      } as any);
      await addActivity(lead.id, null, "reopened", "Voltou a escrever: lead reativado a partir do histórico.");
      // the person had written before: an old client of the portfolio, not a new lead of the period
      await stampArrival(lead, { again: true }).catch(() => undefined);
    } else if (!lead.isHistorical && !lead.firstMessageAt) {
      await stampArrival(lead).catch(() => undefined);
    }
    await lead.update({ lastInboundAt: new Date(), lastContactAt: new Date() });
    await rescore(lead);
    // a PDF from the lead is the academic transcript that was asked for (also after the AI handed the conversation to a person)
    if (sentPdf) {
      const { transcriptArrived } = await import("./TaskLifecycle");
      await transcriptArrived(lead.id);
    }
  } catch (err) {
    logger.warn(`CRM inbound hook failed: ${err}`);
  }
};

// Registers contacts that already exist (e.g. from before the CRM was enabled)
export const backfillLeads = async (): Promise<{ created: number; skipped: number }> => {
  // only people who wrote to us: an imported address book is not a list of leads, and neither is a contact the team typed in and
  // talked to first (a conversation opened by the team stays a contact until the person answers, or someone puts it in the CRM)
  const rows: Array<{ contactId: number }> = await sequelize.query(
    `SELECT DISTINCT t."contactId" FROM "Tickets" t WHERE t."isHistorical" = false AND t."isGroup" = false
       AND EXISTS (SELECT 1 FROM "Messages" m WHERE m."ticketId" = t.id AND m."fromMe" = false)`,
    { type: QueryTypes.SELECT }
  );
  const talked = new Set(rows.map(r => Number(r.contactId)));
  const contacts = (await Contact.findAll({ where: { isGroup: false }, order: [["id", "ASC"]] })).filter(c => talked.has(c.id));
  const have = new Set((await Lead.findAll({ attributes: ["contactId"] })).map(l => l.contactId));
  let created = 0;
  let skipped = 0;
  for (const c of contacts) {
    if (have.has(c.id)) {
      skipped += 1;
      continue;
    }
    try {
      // eslint-disable-next-line no-await-in-loop
      const lead = await ensureLead(c, c.channel || "whatsapp");
      if (lead) created += 1;
      else skipped += 1;
    } catch (err) {
      skipped += 1;
    }
  }
  return { created, skipped };
};

export const hookHumanReply = async (contactId: number, userId: number, at?: Date): Promise<void> => {
  try {
    const lead = await Lead.findOne({ where: { contactId } });
    if (!lead) return;
    const now = new Date();
    // the moment of the message (a message typed on the phone may arrive here a little later), never in the future
    const when = at && +at < +now ? at : now;
    // conditional update: only the first concurrent caller "wins" first contact
    const [claimed] = await Lead.update(
      { firstContactAt: when } as any,
      { where: { id: lead.id, firstContactAt: null as any } }
    );
    // a lead nobody owns goes to whoever answers it, decided by a conditional write: two answers at the same time never overwrite each other
    // (the second one finds the owner already set and leaves it)
    if (!lead.ownerId) {
      const [took] = await Lead.update({ ownerId: userId } as any, { where: { id: lead.id, ownerId: { [Op.is]: null } } as any });
      if (took) lead.set("ownerId", userId);
      else await lead.reload();
    }
    await lead.update({ lastContactAt: now });
    // a person answered: "Atender lead encaminhado pelo agente de IA" is done
    import("./TaskLifecycle").then(m => m.closeTasksFor(lead.id, ["handoff"], "replied")).catch(() => undefined);
    if (claimed) {
      await addActivity(lead.id, userId, "whatsapp", "Primeiro contato realizado");
      if ((await getSetting("crm_autoadvance", "true")) !== "false") {
        const [open, lane] = await Promise.all([openStages(lead.pipelineId), affiliateStageId()]);
        // the first reply moves a lead out of the first column (or out of the affiliate column) to the next one
        const waiting = lead.stageId === lane || open.findIndex(s => s.id === lead.stageId) === 0;
        if (waiting && open[1]) await changeStage(lead.id, open[1].id, userId);
      }
    }
    await rescore(lead);
    getIO().emit("lead", { action: "update", lead: await loadLead(lead.id) });
  } catch (err) {
    logger.warn(`CRM reply hook failed: ${err}`);
  }
};

// Which contact + connection to use when we start talking to a lead
export const resolveLeadTarget = async (
  lead: Lead,
  userId: number,
  whatsappId?: number | null,
  options: { commercial?: boolean } = {}
): Promise<{ contact: Contact; whatsapp: Whatsapp }> => {
  const { default: Ticket } = await import("../../models/Ticket");
  const { default: GetDefaultWhatsApp } = await import("../../helpers/GetDefaultWhatsApp");
  const { resolveOutboundContact } = await import("../ChannelServices/ResolveOutboundContact");
  const { default: AppError } = await import("../../errors/AppError");

  let whatsapp: Whatsapp | null = whatsappId ? await Whatsapp.findByPk(whatsappId) : null;
  let contact: Contact | null = lead.contactId ? await Contact.findByPk(lead.contactId) : null;

  // An avulsa/manual lead can have a phone but no contactId. Find the known person BEFORE choosing a default number, otherwise an
  // empty conversation is created on the official number beside the existing history on the consultant's QR number.
  if (!contact && lead.phone && (!whatsapp || ["whatsapp", "whatsapp_cloud"].includes(whatsapp.channel))) {
    const phone = normalizePhone(lead.phone);
    contact = phone ? await Contact.findOne({
      where: { isGroup: false, number: { [Op.in]: brPhoneVariants(phone) }, channel: { [Op.in]: ["whatsapp", "whatsapp_cloud"] } },
      order: [["id", "ASC"]]
    }) : null;
    if (contact) await lead.update({ contactId: contact.id });
  }
  if (contact && !whatsapp) {
    let t: Ticket | null;
    if (!options.commercial) {
      // Retention, documents and the other teams continue on their own latest conversation.
      t = await Ticket.findOne({ where: { contactId: contact.id }, order: [["updatedAt", "DESC"]] });
    } else {
      // A real history wins over a newly created empty thread. Never select a colleague's personal number or the tutoring side.
      const legacy = await legacyInstitutionId();
      const institutionId = lead.institutionId ?? legacy;
      t = await Ticket.findOne({
        where: {
          contactId: contact.id, isGroup: false,
          [Op.and]: [
            { [Op.or]: [{ segment: { [Op.in]: ["sales", "postsale"] } }, { segment: null }] },
            ...(institutionId ? [{ [Op.or]: [{ institutionId }, ...(institutionId === legacy ? [{ institutionId: null }] : [])] }] : [])
          ]
        } as any,
        include: [{ model: Whatsapp, as: "whatsapp", attributes: [], required: true, where: { [Op.or]: [{ ownerId: null }, { ownerId: userId }] } }],
        order: [
          [literal('CASE WHEN EXISTS (SELECT 1 FROM "Messages" m WHERE m."ticketId" = "Ticket"."id" AND m."isDeleted" = false AND m."fromMe" = false) THEN 0 ELSE 1 END'), "ASC"],
          [literal('CASE WHEN EXISTS (SELECT 1 FROM "Messages" m WHERE m."ticketId" = "Ticket"."id" AND m."isDeleted" = false) THEN 0 ELSE 1 END'), "ASC"],
          [literal(`CASE WHEN "whatsapp"."ownerId" = ${Number(userId) || 0} THEN 0 ELSE 1 END`), "ASC"],
          ["updatedAt", "DESC"], ["id", "DESC"]
        ]
      });
    }
    if (t) whatsapp = await Whatsapp.findByPk(t.whatsappId);
  }
  if (!whatsapp) whatsapp = await GetDefaultWhatsApp(userId);

  if (!contact) {
    if (!lead.phone) throw new AppError("ERR_LEAD_NO_PHONE");
    contact = await resolveOutboundContact(whatsapp, lead.phone, lead.name);
    await lead.update({ contactId: contact.id });
  }
  return { contact, whatsapp };
};

// After-sales messages (the satisfaction survey, retention, re-enrollment) go out from the institution's own number, never from
// the tutor's. When the number is chosen but not connected the message is refused with a clear reason (it would otherwise leave
// from the tutor's number, which is what this exists to avoid); when none was chosen yet, the old behaviour stays.
export const resolveRelationshipTarget = async (
  lead: Lead,
  userId: number
): Promise<{ contact: Contact; whatsapp: Whatsapp }> => {
  const { relationshipWhatsappId, relationshipConnection } = await import("../RelationshipServices/Relationship");
  const { resolveOutboundContact } = await import("../ChannelServices/ResolveOutboundContact");
  const { default: AppError } = await import("../../errors/AppError");
  if (!(await relationshipWhatsappId())) return resolveLeadTarget(lead, userId, null);
  const whatsapp = await relationshipConnection();
  if (!whatsapp || whatsapp.status !== "CONNECTED") throw new AppError("ERR_RELATIONSHIP_WAPP_OFFLINE");
  let contact: Contact | null = lead.contactId ? await Contact.findByPk(lead.contactId) : null;
  if (!contact) {
    if (!lead.phone) throw new AppError("ERR_LEAD_NO_PHONE");
    contact = await resolveOutboundContact(whatsapp, lead.phone, lead.name);
    await lead.update({ contactId: contact.id });
  }
  return { contact, whatsapp };
};
