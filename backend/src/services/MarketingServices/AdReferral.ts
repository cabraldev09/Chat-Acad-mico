import Contact from "../../models/Contact";
import Lead from "../../models/Lead";
import { logger } from "../../utils/logger";

// The ad that brought a person. A Click-to-WhatsApp ad of the Meta sends, with the first message, a `referral`
// ({ source_url, source_id, source_type, headline, body, ctwa_clid }); Instagram and Messenger ads send one too
// ({ ad_id, source: "ADS", type, ads_context_data: { ad_title, ... } }). The ad is only stored on the lead: nothing goes back to the Meta.
export interface AdInfo {
  sourceId: string | null;
  headline: string | null;
  sourceUrl: string | null;
  sourceType: string | null;
  ctwaClid: string | null;
}

const clip = (v: unknown, n: number): string | null => {
  const s = typeof v === "string" || typeof v === "number" ? String(v).trim().slice(0, n) : "";
  return s || null;
};
const has = (ad: AdInfo): boolean => !!(ad.sourceId || ad.headline || ad.sourceUrl || ad.ctwaClid);

// the referral of a WhatsApp Cloud message
export const adOfCloudReferral = (r: any): AdInfo | null => {
  if (!r || typeof r !== "object") return null;
  const ad: AdInfo = {
    sourceId: clip(r.source_id, 120),
    headline: clip(r.headline, 255) || clip(r.body, 255),
    sourceUrl: /^https?:\/\//i.test(String(r.source_url || "")) ? clip(r.source_url, 1000) : null,
    sourceType: clip(r.source_type, 40),
    ctwaClid: clip(r.ctwa_clid, 255)
  };
  return has(ad) ? ad : null;
};

// the referral of an Instagram or Messenger message (only an ad: a link m.me/?ref= is not one)
export const adOfSocialReferral = (r: any): AdInfo | null => {
  if (!r || typeof r !== "object") return null;
  if (!r.ad_id && String(r.source || "").toUpperCase() !== "ADS") return null;
  const ctx = r.ads_context_data || {};
  const ad: AdInfo = {
    sourceId: clip(r.ad_id, 120),
    headline: clip(ctx.ad_title, 255),
    sourceUrl: null,
    sourceType: "ad",
    ctwaClid: null
  };
  return has(ad) ? ad : null;
};

export const AD_SOURCE = "Anúncio no WhatsApp";
// an origin that says nothing about how the person came (the ad tells more)
const GENERIC_SOURCES = ["", "WhatsApp", "Outro"];

type LeadAdFields = Pick<Lead, "source" | "utmSource" | "utmMedium" | "utmCampaign" | "adSourceId" | "adHeadline" | "adSourceUrl" | "adSourceType" | "ctwaClid" | "adAt">;

// What changes on the lead (pure): nothing when it already has an ad (the first one wins); the origin and the UTM only when empty or generic.
export const adPatch = (lead: Partial<LeadAdFields>, ad: AdInfo, channel: string, now: Date = new Date()): Partial<LeadAdFields> | null => {
  if (lead.adAt || lead.adSourceId || lead.ctwaClid) return null;
  const patch: Partial<LeadAdFields> = {
    adSourceId: ad.sourceId as any,
    adHeadline: ad.headline as any,
    adSourceUrl: ad.sourceUrl as any,
    adSourceType: ad.sourceType as any,
    ctwaClid: ad.ctwaClid as any,
    adAt: now
  };
  const cloud = channel === "whatsapp_cloud";
  if (cloud && GENERIC_SOURCES.includes(String(lead.source || "").trim())) patch.source = AD_SOURCE;
  if (!lead.utmSource) patch.utmSource = "meta";
  if (!lead.utmMedium) patch.utmMedium = cloud ? "anuncio_whatsapp" : channel === "instagram" ? "anuncio_instagram" : "anuncio_messenger";
  if (!lead.utmCampaign && ad.headline) patch.utmCampaign = ad.headline.slice(0, 255);
  return patch;
};

// After the message is stored: the lead of the person (made now when needed) keeps the ad. Never breaks the message (errors are only logged).
export const recordAdReferral = async (contactId: number | null | undefined, channel: string, ad: AdInfo | null): Promise<void> => {
  if (!ad || !contactId) return;
  try {
    const contact = await Contact.findByPk(contactId);
    if (!contact) return;
    const { ensureLead, addActivity } = await import("../CrmServices/LeadCore");
    const found = await ensureLead(contact, channel);
    if (!found) return;
    const lead = await Lead.findByPk(found.id);
    if (!lead) return;
    const patch = adPatch(lead, ad, channel);
    if (!patch) return;
    lead.set(patch as any);
    await lead.update(patch as any);
    await addActivity(lead.id, null, "system", `Chegou pelo anúncio: ${ad.headline || ad.sourceId || "sem título"}`);
    // a person from a Click-to-WhatsApp ad: the Meta receives the "Lead" event (switched off by default)
    if (patch.ctwaClid) {
      const { queueConversion } = await import("./MetaConversions");
      await queueConversion("Lead", lead.id);
    }
  } catch (err) {
    logger.warn(`Ad of the contact ${contactId} not stored: ${err}`);
  }
};
