import { Request, Response, NextFunction } from "express";

import AppError from "../errors/AppError";
import Whatsapp from "../models/Whatsapp";
import { isManagerRole, roleOf } from "../helpers/Roles";
import { coordinationReachesConnection } from "../helpers/PoloAccess";

// Administrators and coordinators manage every connection. A consultant or tutor reaches only the QR Code number the management gave
// them: they read its QR Code on their own phone, reconnect it and choose which of its groups become conversations.
// The coordination reaches only the connections of people of its polos (helpers/PoloAccess); a connection with no owner is the administration's.
export const connectionInScope = async (req: Request, _res: Response, next: NextFunction): Promise<void> => {
  const w = await Whatsapp.findByPk(req.params.whatsappId, { attributes: ["id", "ownerId"] });
  if (!w) throw new AppError("ERR_NO_WAPP_FOUND", 404);
  if (!(await coordinationReachesConnection(req, w.ownerId))) throw new AppError("ERR_NO_PERMISSION", 403);
  return next();
};

const canManageWhatsapp = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  if (isManagerRole(roleOf(req.user || {}))) return connectionInScope(req, res, next);
  const w = await Whatsapp.findByPk(req.params.whatsappId, { attributes: ["id", "ownerId", "channel"] });
  if (!w) throw new AppError("ERR_NO_WAPP_FOUND", 404);
  if (!w.ownerId || w.ownerId !== Number(req.user.id) || (w.channel || "whatsapp") !== "whatsapp") {
    throw new AppError("ERR_NO_PERMISSION", 403);
  }
  return next();
};

export default canManageWhatsapp;

// WHO USES AN INSTAGRAM CONNECTION (its "Comentários"): the management that reaches it (the coordination only of the connections of its
// polos, as above) and the team that answers its conversations: the consultants on a sales connection (team "atendimento" or none),
// the tutors on a tutoring one. A connection that belongs to another person is not theirs; the relationship team does not use Instagram.
export const instagramUserAllowed = (role: string, me: number, w: { ownerId?: number | null; team?: string | null }): boolean => {
  if (w.ownerId && w.ownerId !== me) return false;
  if (role === "consultor") return !w.team || w.team === "atendimento";
  if (role === "tutor") return w.team === "tutoria";
  return false;
};

export const canUseInstagramConnection = async (req: Request, _res: Response, next: NextFunction): Promise<void> => {
  const w = await Whatsapp.findByPk(req.params.whatsappId, { attributes: ["id", "ownerId", "channel", "team"] });
  if (!w || w.channel !== "instagram") throw new AppError("ERR_NO_WAPP_FOUND", 404);
  const role = roleOf(req.user || {});
  if (isManagerRole(role)) {
    if (!(await coordinationReachesConnection(req, w.ownerId))) throw new AppError("ERR_NO_PERMISSION", 403);
    return next();
  }
  if (!instagramUserAllowed(role, Number(req.user.id), w)) throw new AppError("ERR_NO_PERMISSION", 403);
  return next();
};
