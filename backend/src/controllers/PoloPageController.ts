import { Request, Response } from "express";

import { crmPolosOf } from "../middleware/scope";
import {
  allowedPolos, createPage, deletePage, listPages, listSubmissions, saveLinks, updatePage
} from "../services/MarketingServices/PoloPages";

// Configurações > Captação > Páginas dos polos (routes/poloPageRoutes.ts, isManager): the administration manages the pages of every polo,
// the coordination only those of the polos it belongs to (crmPolosOf: null = every polo).

export const index = async (req: Request, res: Response): Promise<Response> => {
  const scope = await crmPolosOf(req);
  const [pages, polos] = await Promise.all([listPages(scope), allowedPolos(scope)]);
  return res.json({ pages, polos });
};

export const store = async (req: Request, res: Response): Promise<Response> => res.status(201).json(await createPage(req.body || {}, await crmPolosOf(req)));

export const update = async (req: Request, res: Response): Promise<Response> => res.json(await updatePage(req.params.id, req.body || {}, await crmPolosOf(req)));

export const remove = async (req: Request, res: Response): Promise<Response> => {
  await deletePage(req.params.id, await crmPolosOf(req));
  return res.status(204).send();
};

export const links = async (req: Request, res: Response): Promise<Response> =>
  res.json(await saveLinks(req.params.id, (req.body || {}).links, await crmPolosOf(req)));

export const submissions = async (req: Request, res: Response): Promise<Response> => res.json(await listSubmissions(req.params.id, await crmPolosOf(req)));
