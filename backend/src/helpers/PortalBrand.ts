// The brand on top of the student portal and of the affiliate portal. A person of another university of the group (not the default one)
// sees the name and the logo of that university; the default one, a university with no logo (or whose file is gone), or no university at
// all keep the brand of the company (null here: the screen shows its own BrandLogo). The same rule as the e-mails (MailServices/Brand.ts).
export interface PortalBrand { name: string; logo: string }
interface BrandSource { name: string; shortName: string | null; logoFile: string | null; isDefault: boolean; active: boolean }

export const portalBrandOf = (inst: BrandSource | null | undefined, logoOf: (file?: string | null) => string | null): PortalBrand | null => {
  if (!inst || inst.isDefault || !inst.active || !inst.logoFile) return null;
  const logo = logoOf(inst.logoFile);
  return logo ? { name: inst.shortName || inst.name, logo } : null;
};

// the university of a polo, only when it serves exactly one (PoloInstitutions); a polo of several universities keeps the company brand
export const singleInstitutionOf = (ids: number[]): number | null => {
  const unique = [...new Set(ids.map(Number))];
  return unique.length === 1 ? unique[0] : null;
};

// the student: the university of their lead (the same that signs their e-mails)
export const portalBrandForLead = async (leadId?: number | null): Promise<PortalBrand | null> => {
  if (!leadId) return null;
  const { institutionFor } = await import("./Institution");
  const { logoDataUri } = await import("./LogoFile");
  return portalBrandOf(await institutionFor({ leadId }), logoDataUri);
};

// the affiliate: the university of their polo
export const portalBrandForPolo = async (poloId?: number | null): Promise<PortalBrand | null> => {
  if (!poloId) return null;
  const PoloInstitution = (await import("../models/PoloInstitution")).default;
  const id = singleInstitutionOf((await PoloInstitution.findAll({ where: { poloId }, attributes: ["institutionId"], raw: true })).map((r: any) => r.institutionId));
  if (!id) return null;
  const { allInstitutions } = await import("./Institution");
  const { logoDataUri } = await import("./LogoFile");
  return portalBrandOf((await allInstitutions()).find(i => i.id === id) || null, logoDataUri);
};
