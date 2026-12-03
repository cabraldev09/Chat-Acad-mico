import { Request, Response } from "express";

import AppError from "../errors/AppError";
import { companyLogoFile, publicCompany, readCompany, removeCompanyLogo, saveCompany, saveCompanyLogo } from "../helpers/Company";

// GET /company/public: the brand and the contacts (no login: the login page and the public pages read it)
export const showPublic = async (_req: Request, res: Response): Promise<Response> => {
  res.setHeader("Cache-Control", "public, max-age=60");
  return res.json(publicCompany(await readCompany()));
};

// GET /company (administrator): everything the screen edits
export const show = async (_req: Request, res: Response): Promise<Response> => res.json(await readCompany());

// PUT /company (administrator)
export const update = async (req: Request, res: Response): Promise<Response> => res.json(await saveCompany(req.body));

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
