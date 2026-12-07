import { Request, Response } from "express";

import AppError from "../errors/AppError";
import { catalog, planChanges, publicPlans, savePlan } from "../services/ResellerServices/PlanCatalog";

// GET /revenda/planos and PUT /revenda/planos/:id (only the owner of the resale)
export const index = async (_req: Request, res: Response): Promise<Response> => res.json({ plans: await catalog(), changes: await planChanges() });
export const update = async (req: Request, res: Response): Promise<Response> => {
  await savePlan(req.params.id, req.body, Number(req.user.id));
  return index(req, res);
};

// GET /public/planos (no login, read only): only where there is an owner of the resale (the operation); a client's installation has no prices
export const publicList = async (_req: Request, res: Response): Promise<Response> => {
  if (!String(process.env.RESELLER_OWNER_EMAILS || "").trim()) throw new AppError("ERR_NOT_FOUND", 404);
  res.setHeader("Cache-Control", "public, max-age=60");
  return res.json({ plans: await publicPlans() });
};
