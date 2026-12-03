import { createHash } from "crypto";
import { Op } from "sequelize";

import AppError from "../../errors/AppError";
import { getSetting, setSetting } from "../../helpers/AppSettings";
import { startOfTodayApp } from "../../helpers/AppTime";
import { normalizePhone } from "../../helpers/Phone";
import Course from "../../models/Course";
import Lead from "../../models/Lead";
import LeadMagnetSubmission from "../../models/LeadMagnetSubmission";
import LeadTask from "../../models/LeadTask";
import User from "../../models/User";
import Whatsapp from "../../models/Whatsapp";
import { logger } from "../../utils/logger";

// The public page "/aproveitamento" ("Descubra quantas matérias você aproveita"), for people with a previous degree or a transfer:
// the person sends the transcript in PDF, becomes a lead with the origin "Análise de aproveitamento", the curricular analysis is made by
// the same code the team uses (analysis/Store.createCurricular), and the consultant of the lead receives a task to send the result.
//
// SWITCHED OFF by default (nothing goes public without the owner). Limits against abuse: per IP (in the route), per phone (PHONE_DAILY_MAX
// a day) and in total (aproveitamento_daily_cap a day). The WhatsApp confirmation goes only through an official number with an approved
// template chosen in Configurações (never by QR Code, never a cold message): without it, nothing is sent, as in the other public forms.

export const MAGNET_ENABLED = "aproveitamento_enabled";
export const MAGNET_DAILY_CAP = "aproveitamento_daily_cap";
export const MAGNET_TEMPLATE = "aproveitamento_template";
export const MAGNET_TEMPLATE_LANGUAGE = "aproveitamento_template_language";
export const MAGNET_SOURCE = "Análise de aproveitamento";
export const PHONE_DAILY_MAX = 2;
export const DEFAULT_DAILY_CAP = 50;
export const MAX_FILE_BYTES = 10 * 1024 * 1024;
export const CONSENT_TEXT =
  "Autorizo o uso do meu nome, WhatsApp e histórico acadêmico para a análise de aproveitamento de disciplinas e para receber o resultado e o contato de um consultor, conforme a LGPD. Posso pedir a exclusão dos meus dados a qualquer momento.";

// the first bytes of every PDF ("%PDF-"): the name and the type the browser sends are not trusted
export const isPdfBytes = (bytes: Buffer | null | undefined): boolean =>
  !!bytes && bytes.length >= 5 && bytes.subarray(0, 5).toString("latin1") === "%PDF-";

export const phoneHash = (phone: string): string => createHash("sha256").update(`aproveitamento:${phone}`).digest("hex");

export interface MagnetConfig { enabled: boolean; dailyCap: number; template: string; templateLanguage: string }

export const readMagnetConfig = async (): Promise<MagnetConfig> => {
  const cap = Number(await getSetting(MAGNET_DAILY_CAP, String(DEFAULT_DAILY_CAP)));
  return {
    enabled: String(await getSetting(MAGNET_ENABLED, "false")) === "true",
    dailyCap: Number.isInteger(cap) && cap > 0 ? cap : DEFAULT_DAILY_CAP,
    template: String(await getSetting(MAGNET_TEMPLATE, "")).trim(),
    templateLanguage: String(await getSetting(MAGNET_TEMPLATE_LANGUAGE, "pt_BR")).trim() || "pt_BR"
  };
};

export const magnetView = async () => {
  const cfg = await readMagnetConfig();
  const today = await LeadMagnetSubmission.count({ where: { createdAt: { [Op.gte]: startOfTodayApp() } } });
  return { ...cfg, today, phoneDailyMax: PHONE_DAILY_MAX, maxFileMb: MAX_FILE_BYTES / 1024 / 1024 };
};

export const saveMagnet = async (input: { enabled?: unknown; dailyCap?: unknown; template?: unknown; templateLanguage?: unknown }): Promise<void> => {
  if (input.dailyCap !== undefined) {
    const cap = Number(input.dailyCap);
    if (!(Number.isInteger(cap) && cap >= 1 && cap <= 1000)) throw new AppError("ERR_MAGNET_CAP_INVALID", 400);
    await setSetting(MAGNET_DAILY_CAP, String(cap));
  }
  if (input.template !== undefined) {
    const name = String(input.template || "").trim();
    if (name && !/^[a-z0-9_]{1,512}$/.test(name)) throw new AppError("ERR_MAGNET_TEMPLATE_INVALID", 400);
    await setSetting(MAGNET_TEMPLATE, name);
  }
  if (input.templateLanguage !== undefined) await setSetting(MAGNET_TEMPLATE_LANGUAGE, String(input.templateLanguage || "pt_BR").trim().slice(0, 12) || "pt_BR");
  if (input.enabled !== undefined) await setSetting(MAGNET_ENABLED, input.enabled === true || input.enabled === "true" ? "true" : "false");
};

// the courses offered on the page (the active ones of the catalog)
export const magnetCourses = async () =>
  (await Course.findAll({ where: { active: true }, order: [["name", "ASC"]], attributes: ["id", "name", "modality"] })).map(c => ({ id: c.id, name: c.name, modality: c.modality || null }));

// which daily cap is reached, if any: "phone" (this number already sent PHONE_DAILY_MAX today) or "total"
export const capReached = async (hash: string, cfg: MagnetConfig): Promise<"phone" | "total" | null> => {
  const since = startOfTodayApp();
  if ((await LeadMagnetSubmission.count({ where: { phoneHash: hash, createdAt: { [Op.gte]: since } } })) >= PHONE_DAILY_MAX) return "phone";
  if ((await LeadMagnetSubmission.count({ where: { createdAt: { [Op.gte]: since } } })) >= cfg.dailyCap) return "total";
  return null;
};

// who receives the task: the consultant of the lead; a lead without one goes to the coordination (else the administration)
const taskOwnerOf = async (lead: Lead): Promise<number | null> => {
  if (lead.ownerId) return lead.ownerId;
  const manager = (await User.findOne({ where: { profile: "coordenacao" }, order: [["id", "ASC"]], attributes: ["id"] })) ||
    (await User.findOne({ where: { profile: "admin" }, order: [["id", "ASC"]], attributes: ["id"] }));
  return manager ? manager.id : null;
};

// the confirmation by WhatsApp: only through the institution's official number, with the approved template chosen in Configurações
const sendConfirmation = async (lead: Lead, cfg: MagnetConfig): Promise<"sent" | "skipped" | "failed"> => {
  if (!cfg.template) return "skipped";
  const whatsapp = await Whatsapp.findOne({ where: { channel: "whatsapp_cloud", status: "CONNECTED", ownerId: null } as any, order: [["isDefault", "DESC"], ["id", "ASC"]] });
  if (!whatsapp) return "skipped";
  try {
    const { approvedTemplates } = await import("../CampaignServices/Templates");
    const template = (await approvedTemplates(whatsapp.id)).find(t => t.name === cfg.template && t.language === cfg.templateLanguage);
    // a template that is not approved, or asks for more than the first name, is not used
    if (!template || template.params > 1) return "skipped";
    const { resolveLeadTarget } = await import("../CrmServices/LeadCore");
    const { assertCanSend } = await import("../CrmServices/RetentionLog");
    const { default: SendToContact } = await import("../ChannelServices/SendToContact");
    const { contact } = await resolveLeadTarget(lead, lead.ownerId || 0, whatsapp.id);
    await assertCanSend(contact, whatsapp, { allowTemplate: true });
    const first = (lead.name || "").trim().split(/\s+/)[0] || "";
    const params = template.params === 1 ? [first] : [];
    await SendToContact({ contact, whatsapp, body: template.body.replace(/\{\{1\}\}/g, first), template: { name: template.name, language: template.language, params } });
    return "sent";
  } catch (err) {
    logger.warn(`Aproveitamento: confirmation of lead ${lead.id} not sent: ${(err as Error).message}`);
    return "failed";
  }
};

export interface MagnetInput {
  name: string;
  phone: string;
  courseId: number;
  institution?: string | null;
  utmSource?: string;
  utmMedium?: string;
  utmCampaign?: string;
  file: Buffer;
  fileName: string;
}

// After the route checked the page is on, the caps, the fields and the file: the lead, the analysis, the task and the confirmation.
export const submitMagnet = async (input: MagnetInput): Promise<{ leadId: number; analysisId: number | null; status: "analyzed" | "unreadable" }> => {
  const cfg = await readMagnetConfig();
  const phone = normalizePhone(input.phone) as string;
  const course = await Course.findByPk(input.courseId);
  if (!course || !course.active) throw new AppError("ERR_MAGNET_COURSE", 400);
  const institution = input.institution ? String(input.institution).trim().slice(0, 120) : "";
  const { upsertLead, addActivity } = await import("../CrmServices/LeadCore");
  const { lead } = await upsertLead({
    institutionId: course.institutionId || null,
    name: input.name.slice(0, 120),
    phone,
    courseId: course.id,
    modality: course.modality || undefined,
    admissionType: "Aproveitamento de estudos",
    source: MAGNET_SOURCE,
    channel: "form",
    utmSource: input.utmSource,
    utmMedium: input.utmMedium,
    utmCampaign: input.utmCampaign,
    notes: `Página de aproveitamento: ${course.name}${institution ? `. Instituição atual: ${institution}` : ""}`,
    consentAt: new Date()
  } as any);

  // the analysis, by the same code as the team's (the PDF is kept by it, served only to the team)
  let analysisId: number | null = null;
  let status: "analyzed" | "unreadable" = "analyzed";
  const owner = await taskOwnerOf(lead);
  try {
    const { createCurricular } = await import("../../analysis/Store");
    const row = await createCurricular(owner || 0, input.file, input.fileName || "historico.pdf", {
      leadId: lead.id, contactId: lead.contactId || null, candidateName: lead.name, poloId: lead.poloId || null
    });
    analysisId = row.id;
  } catch (err) {
    // a PDF that is not a transcript (or is scanned): the lead stays, the file is not kept, and the consultant asks for it again
    status = "unreadable";
    logger.info(`Aproveitamento: transcript of lead ${lead.id} not read`);
  }

  if (owner) {
    const task = await LeadTask.create({
      leadId: lead.id,
      userId: owner,
      type: "whatsapp",
      kind: "manual",
      priority: "high",
      title: status === "analyzed"
        ? `Conferir e enviar o resultado da análise de aproveitamento #${analysisId} (página pública)`
        : "Pedir o histórico de novo: o PDF da página de aproveitamento não foi lido",
      dueAt: new Date(Date.now() + 4 * 3600000)
    } as any);
    const { notifyTaskAssigned } = await import("../CrmServices/TaskNotify");
    void notifyTaskAssigned(task, null);
  }
  await addActivity(lead.id, null, "system", status === "analyzed"
    ? `Histórico enviado pela página de aproveitamento: análise curricular #${analysisId} criada.`
    : "Histórico enviado pela página de aproveitamento, mas o PDF não pôde ser lido.");

  const fresh = (await Lead.findByPk(lead.id)) as Lead;
  const confirmation = await sendConfirmation(fresh, cfg);
  await LeadMagnetSubmission.create({ leadId: lead.id, phoneHash: phoneHash(phone), courseId: course.id, analysisId, status, confirmation } as any);
  return { leadId: lead.id, analysisId, status };
};
