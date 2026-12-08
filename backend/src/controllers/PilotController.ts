import { Request, Response } from "express";

import AppError from "../errors/AppError";
import { roleOf } from "../helpers/Roles";
import Lead from "../models/Lead";
import { bestTimeOf } from "../services/AnalyticsServices/ReplyHours";
import { cleanPilot, pilotStatus, readPilot, savePilot, stopAllPilots } from "../services/CrmServices/Pilot";

// Onda 4, itens 4 e 5: the best time of a lead and the automatic follow-up ("Retorno automático").

// GET /leads/:id/best-time (who may read the lead): "Costuma responder: terça e quinta, das 19h às 21h", and from where it came
export const bestTime = async (req: Request, res: Response): Promise<Response> => {
  const lead = await Lead.findByPk(Number(req.params.id), { attributes: ["id", "contactId", "courseId"] });
  if (!lead) throw new AppError("ERR_LEAD_NOT_FOUND", 404);
  return res.json(await bestTimeOf({ contactId: lead.contactId, courseId: lead.courseId }));
};

const isOwner = (req: Request): boolean => roleOf(req.user || {}) === "admin";

// GET /crm/pilot (management): the sequence, how it is going, and whether this person may turn it on
export const show = async (req: Request, res: Response): Promise<Response> =>
  res.json({ config: await readPilot(), status: await pilotStatus(), canEnable: isOwner(req) });

// PUT /crm/pilot (management): the management edits the steps; turning it on or off is the administration's alone, because it writes to
// real leads. Turned off, the runs in progress stop now.
export const save = async (req: Request, res: Response): Promise<Response> => {
  const current = await readPilot();
  const next = cleanPilot({ ...current, ...(req.body || {}) });
  if (typeof req.body?.enabled === "boolean" && req.body.enabled !== current.enabled && !isOwner(req)) throw new AppError("ERR_PILOT_ADMIN_ONLY", 403);
  if (!isOwner(req)) next.enabled = current.enabled;
  if (next.enabled && !next.steps.length) throw new AppError("ERR_PILOT_NO_STEPS", 400);
  await savePilot(next);
  if (current.enabled && !next.enabled) await stopAllPilots();
  return res.json({ config: next, status: await pilotStatus(), canEnable: isOwner(req) });
};
