import Lead from "../../models/Lead";
import Whatsapp from "../../models/Whatsapp";
import { logger } from "../../utils/logger";

// The first message to a person who filled a public form (aproveitamento, capture page of a polo): only through an OFFICIAL number
// (never a QR Code, never a cold free text) and only with an approved template that asks for at most the first name. Without one of
// these, nothing is sent. The log says only the lead id, never the phone or the name.
export const sendApprovedTemplate = async (
  lead: Lead,
  whatsapp: Whatsapp | null,
  name: string,
  language: string,
  label: string
): Promise<"sent" | "skipped" | "failed"> => {
  if (!name || !whatsapp || whatsapp.channel !== "whatsapp_cloud") return "skipped";
  try {
    const { approvedTemplates } = await import("../CampaignServices/Templates");
    const template = (await approvedTemplates(whatsapp.id)).find(t => t.name === name && t.language === language);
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
    logger.warn(`${label}: message to lead ${lead.id} not sent: ${(err as Error).message}`);
    return "failed";
  }
};
