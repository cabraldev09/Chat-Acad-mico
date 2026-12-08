import { NextFunction, Request, Response } from "express";

import AppError from "../errors/AppError";
import { roleOf } from "../helpers/Roles";
import { assertTicketAccess } from "./canAccessTicket";
import { assertLead } from "./scope";

// "Rodar automação" (POST /flows/:id/run): the management and the people who attend (consultant, tutor), only on a conversation they may
// write in (its sector, its polo, theirs or unassigned; the management not over another attendant) or on a lead of their scope. The same
// roles that see the list of published automations (GET /flows/published).
const RUN_ROLES = ["admin", "coordenacao", "consultor", "tutor"];

const canRunFlow = async (req: Request, _res: Response, next: NextFunction): Promise<void> => {
  if (!RUN_ROLES.includes(roleOf(req.user as any))) throw new AppError("ERR_NO_PERMISSION", 403);
  const b = req.body || {};
  const ticketId = Number(b.ticketId) || 0;
  const leadId = Number(b.leadId) || 0;
  if (ticketId) await assertTicketAccess(req, ticketId, "send");
  else if (leadId) await assertLead(req, leadId);
  else throw new AppError("ERR_FLOW_RUN_TARGET", 400);
  next();
};

export default canRunFlow;
