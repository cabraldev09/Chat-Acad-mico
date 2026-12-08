import { Op } from "sequelize";

import AppError from "../../errors/AppError";
import { isManagerRole } from "../../helpers/Roles";
import { brPhoneVariants } from "../../helpers/PhoneVariants";
import Contact from "../../models/Contact";
import { addActivity } from "./LeadCore";

// The import of leads (CRM > Importar): besides the columns of the lead, the custom fields by their code and, for a base of companies
// that will receive a campaign, the legal basis of the contact. The legal basis is written on the contact (Contacts.consentAt and
// consentSource), which is what the campaign checks before sending (SafetyServices/SendGuard.checkCampaignSend). Who asked to leave
// (Contacts.optOut) is never touched: the import never makes that person receive a campaign again.

export const LEGAL_BASES = {
  legitimo_interesse: { source: "import_interesse", label: "contato profissional com legítimo interesse" },
  consentimento: { source: "import_consentimento", label: "consentimento" }
} as const;
export type LegalBasis = keyof typeof LEGAL_BASES;

export const legalBasisOf = (raw: any): LegalBasis | null => {
  const v = String(raw ?? "").trim();
  if (!v) return null;
  if (!Object.prototype.hasOwnProperty.call(LEGAL_BASES, v)) throw new AppError("ERR_IMPORT_LEGAL_BASIS", 400);
  return v as LegalBasis;
};

// a non-manager imports only in their own name (as before) and never marks a legal basis: saying that a whole base may receive
// campaigns is the management's decision
export const assertImportAllowed = (role: string | undefined, userId: number, body: any): void => {
  if (isManagerRole(role)) return;
  if (body?.ownerId && Number(body.ownerId) !== Number(userId)) throw new AppError("ERR_NO_PERMISSION", 403);
  if (String(body?.legalBasis ?? "").trim()) throw new AppError("ERR_NO_PERMISSION", 403);
};

interface ImportedLead {
  id: number;
  name?: string | null;
  phone?: string | null;
  contactId?: number | null;
  consentAt?: Date | null;
  set: (patch: any) => any;
  save: () => Promise<any>;
}

// recorded: the contact may now receive the campaign; kept: it already had a consent (the first source stays); optout: the person asked to
// leave and nothing was written; none: no phone, so no WhatsApp contact
export const recordImportLegalBasis = async (lead: ImportedLead, basis: LegalBasis, actorId: number | null): Promise<"recorded" | "kept" | "optout" | "none"> => {
  const variants = brPhoneVariants(String(lead.phone || ""));
  if (!lead.contactId && !variants.length) return "none";
  let contact: Contact | null = lead.contactId ? await Contact.findByPk(lead.contactId) : null;
  if (!contact && variants.length) contact = await Contact.findOne({ where: { number: { [Op.in]: variants } } as any, order: [["id", "ASC"]] });
  const { source, label } = LEGAL_BASES[basis];
  if (contact?.optOut) {
    await addActivity(lead.id, actorId, "system", "Importado sem base legal para campanhas: o contato pediu para não receber mensagens.").catch(() => undefined);
    return "optout";
  }
  const now = new Date();
  let out: "recorded" | "kept" = "recorded";
  if (!contact) {
    if (!variants.length) return "none";
    contact = await Contact.create({ name: lead.name || variants[0], number: variants[0], email: "", channel: "whatsapp", optOut: false, consentAt: now, consentSource: source } as any);
  } else if (contact.consentAt) {
    out = "kept";
  } else {
    await contact.update({ consentAt: now, consentSource: source } as any);
  }
  const patch: Record<string, any> = {};
  if (!lead.contactId && contact) patch.contactId = contact.id;
  // consent of the person also goes on the lead; legitimate interest does not (the lead's consent opens other uses, like the ads of the Meta)
  if (basis === "consentimento" && !lead.consentAt) patch.consentAt = now;
  if (Object.keys(patch).length) {
    lead.set(patch);
    await lead.save();
  }
  await addActivity(lead.id, actorId, "system", `Importado com base legal: ${label}.`).catch(() => undefined);
  return out;
};
