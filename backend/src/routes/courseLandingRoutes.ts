import express, { Request, Response } from "express";

import { getSetting } from "../helpers/AppSettings";
import rateLimit from "../middleware/rateLimit";
import { normalizeEmail, normalizePhone } from "../helpers/Phone";
import Course from "../models/Course";
import { upsertLead } from "../services/CrmServices/LeadCore";
import { institutionById } from "../helpers/Institution";
import { getFrontendUrl } from "../helpers/PublicUrl";
import { queueWebsiteLead } from "../services/MarketingServices/MetaConversions";

// The public page of one course, for the site and for the ads: the course (never its price) and a form that opens a lead
// already tied to it, with the origin (UTM) of the visit. Public: no login.
const router = express.Router();

// "12-pedagogia" -> the course 12
const courseOf = async (slug: string): Promise<Course | null> => {
  const m = String(slug || "").match(/^(\d+)(?:-.*)?$/);
  if (!m) return null;
  const course = await Course.findByPk(Number(m[1]));
  return course && course.active ? course : null;
};

router.get("/:slug", async (req: Request, res: Response) => {
  const course = await courseOf(req.params.slug);
  if (!course) return res.status(404).json({ error: "Curso indisponível" });
  return res.json({
    course: { id: course.id, name: course.name, modality: course.modality, category: course.category, semesters: course.semesters },
    // the color and the name of the university of the course (else the ones of the group)
    color: (course.institutionId && (await institutionById(course.institutionId))?.brandColor) || (await getSetting("crm_form_color", "#0B4279")),
    // a course of another university shows its name in place of the group's logo
    institution: course.institutionId ? await institutionById(course.institutionId).then(i => (i && !i.isDefault ? { name: i.shortName || i.name, site: i.site } : null)) : null,
    thanks: await getSetting("crm_form_thanks", "Recebemos seus dados! Em breve um consultor entra em contato.")
  });
});

const submitLimiter = rateLimit({ windowMs: 10 * 60 * 1000, max: 20 });

router.post("/:slug/lead", submitLimiter, express.json(), async (req: Request, res: Response) => {
  const course = await courseOf(req.params.slug);
  if (!course) return res.status(404).json({ error: "Curso indisponível" });
  const b = req.body || {};
  // honeypot: a robot fills the hidden field; it is told everything went well
  if (b.website) return res.json({ message: "Recebido" });
  const name = String(b.name || "").trim();
  if (name.length < 2) return res.status(400).json({ error: "Informe seu nome." });
  if (!normalizePhone(b.phone)) return res.status(400).json({ error: "Informe um WhatsApp válido com DDD." });
  if (b.email && !normalizeEmail(b.email)) return res.status(400).json({ error: "E-mail inválido." });
  if (b.consent !== true) return res.status(400).json({ error: "É preciso aceitar o contato para continuar." });
  const clip = (v: any, n = 120) => (v ? String(v).slice(0, n) : undefined);
  const { lead } = await upsertLead({
    institutionId: course.institutionId || null,
    name: clip(name, 120),
    phone: b.phone,
    email: b.email,
    courseId: course.id,
    modality: course.modality || undefined,
    source: "Site / formulário",
    channel: "form",
    utmSource: clip(b.utm_source),
    utmMedium: clip(b.utm_medium),
    utmCampaign: clip(b.utm_campaign),
    utmContent: clip(b.utm_content),
    utmTerm: clip(b.utm_term),
    fbclid: clip(b.fbclid),
    gclid: clip(b.gclid),
    notes: `Página do curso: ${course.name}`,
    consentAt: new Date()
  });
  // the Meta learns of the lead of the site (only with the API of Conversions on; never the IP address)
  await queueWebsiteLead(lead.id, { sourceUrl: `${getFrontendUrl()}/curso/${encodeURIComponent(req.params.slug)}`, userAgent: req.get("user-agent") || null });
  return res.json({ message: await getSetting("crm_form_thanks", "Recebemos seus dados! Em breve um consultor entra em contato.") });
});

export default router;
