import { Request, Response } from "express";

import AppError from "../errors/AppError";
import { acceptNotLead, dismiss, pendingOf } from "../services/CrmServices/StageSuggestions";

// The AI's suggestion for a lead (CrmServices/StageJudge): read by who may read the lead; ignored or confirmed by who may work on it. A
// suggestion to move is confirmed by moving the lead the usual way (PUT /leads/:id/stage, with every check of a move): it then counts as
// accepted. "Not a lead" is confirmed here.
export const show = async (req: Request, res: Response): Promise<Response> =>
  res.json({ suggestion: await pendingOf(Number(req.params.id)) });

export const ignore = async (req: Request, res: Response): Promise<Response> => {
  if (!(await dismiss(Number(req.params.id), Number(req.user.id)))) throw new AppError("ERR_SUGGESTION_NOT_FOUND", 404);
  return res.json({ ok: true });
};

export const notLead = async (req: Request, res: Response): Promise<Response> => {
  if (!(await acceptNotLead(Number(req.params.id), Number(req.user.id)))) throw new AppError("ERR_SUGGESTION_NOT_FOUND", 404);
  return res.json({ ok: true });
};
