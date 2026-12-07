import { Request, Response } from "express";

import AppError from "../errors/AppError";
import { contractedModules } from "../helpers/Plan";
import { readUiFlags } from "../helpers/UiFlags";
import { planBars, planUsage } from "../services/PlanServices/Usage";
import { roleOf } from "../helpers/Roles";
import { companyIsCurrentOperation, companyLogoFile, mecRulesOn, publicCompany, readCompany, removeCompanyLogo, saveCompany, saveCompanyLogo } from "../helpers/Company";

// GET /company/public: the brand and the contacts (no login: the login page and the public pages read it)
export const showPublic = async (_req: Request, res: Response): Promise<Response> => {
  res.setHeader("Cache-Control", "public, max-age=60");
  // mecRules: whether the educational content of the current operation is on (the screens hide what depends on it)
  // legacy: the installation that existed before (its slogan and its public pages keep what they always showed)
  // modules: the modules of the plan of this installation (null = all; helpers/Plan): the menu hides the others
  // uiV2: only the four switches of the new screens, as booleans (ESP-025); off when never saved (the screen of always)
  return res.json({ ...publicCompany(await readCompany()), mecRules: mecRulesOn(), legacy: companyIsCurrentOperation(), modules: contractedModules(), uiV2: await readUiFlags() });
};

// GET /company/plan (administrator): the plan of this installation and what is in use (read only; the reseller changes it in the .env)
export const plan = async (_req: Request, res: Response): Promise<Response> => res.json(await planUsage());

// GET /company/plan-usage (administration and coordination): the bars of "Planos e uso". The coordination sees only the use (no money) and
// only while the new screen is on for the company; the administrator may also preview it with the switch off
export const planBarsOf = async (req: Request, res: Response): Promise<Response> => {
  const admin = roleOf(req.user as any) === "admin";
  if (!admin) {
    const flags = await readUiFlags();
    if (!(flags.config || flags.all)) throw new AppError("ERR_NOT_FOUND", 404);
  }
  return res.json(await planBars(admin));
};

// GET /company (administrator): everything the screen edits
export const show = async (_req: Request, res: Response): Promise<Response> => res.json({ ...(await readCompany()), mecRules: mecRulesOn() });

// PUT /company (administrator)
export const update = async (req: Request, res: Response): Promise<Response> => res.json({ ...(await saveCompany(req.body)), mecRules: mecRulesOn() });

// POST /company/logo (administrator, one PNG, JPEG or WebP up to 1 MB) and DELETE /company/logo
export const uploadLogo = async (req: Request, res: Response): Promise<Response> => {
  await saveCompanyLogo(req.file?.buffer);
  return res.json(publicCompany(await readCompany()));
};
export const deleteLogo = async (_req: Request, res: Response): Promise<Response> => {
  await removeCompanyLogo();
  return res.json(publicCompany(await readCompany()));
};

// GET /company/logo: the image itself (no login); 404 when there is none
export const logo = async (_req: Request, res: Response): Promise<void> => {
  const found = await companyLogoFile();
  if (!found) throw new AppError("ERR_NOT_FOUND", 404);
  res.setHeader("Content-Type", found.type);
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Cache-Control", "public, max-age=300");
  res.sendFile(found.file);
};
