import { Request, Response } from "express";

import AppError from "../errors/AppError";
import { setupStatus } from "../services/SystemServices/SetupStatus";
import { inviteOptions, inviteStaff, resendInvite } from "../services/UserServices/InviteStaff";
import { getIO } from "../libs/socket";

// GET /setup/status (administrator): the five steps of the setup assistant
export const status = async (_req: Request, res: Response): Promise<Response> => res.json(await setupStatus());

// POST /invites (administration and coordination): a person of the team, by a single-use link
export const invite = async (req: Request, res: Response): Promise<Response> => {
  const result = await inviteStaff(req.user, req.body || {}, req.ip || "");
  getIO().emit("user", { action: "create", user: { id: result.userId, name: result.name } });
  return res.status(201).json(result);
};

// POST /invites/:userId/resend: a new link (the old one stops working)
export const resend = async (req: Request, res: Response): Promise<Response> => {
  const userId = Number(req.params.userId);
  if (!Number.isInteger(userId) || userId < 1) throw new AppError("ERR_NO_USER_FOUND", 404);
  return res.json(await resendInvite(req.user, userId, req.ip || ""));
};

// GET /invites (administration and coordination): the roles and polos to invite into and the open invites, cut by who asks
export const options = async (req: Request, res: Response): Promise<Response> => res.json(await inviteOptions(req.user));
