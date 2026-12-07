import { NextFunction, Request, Response } from "express";

import AppError from "../../errors/AppError";
import { roleOf } from "../../helpers/Roles";
import PoloMember from "../../models/PoloMember";
import User from "../../models/User";
import { billetsOn, isApproverEmail } from "./Settings";

// ESP-021, permissions: "admin" here is only the role admin (isSystemAdmin), never isAdmin/isManager (they let the coordination in).
// The area: the administrator (every polo), the coordination (only its polos, read-only), an approver (BILLET_APPROVER_EMAILS). Consultant
// and tutor: 403. The polo is checked in the queries: an id of another polo answers 404.

// the area off: every route answers 404, as if it did not exist
export const billetsArea = async (_req: Request, _res: Response, next: NextFunction): Promise<void> => {
  if (!(await billetsOn())) return next(new AppError("ERR_NOT_FOUND", 404));
  return next();
};

const emailOf = async (req: Request): Promise<string | null> => {
  const cached = (req as any).billetEmail;
  if (cached !== undefined) return cached;
  const u = await User.findByPk(req.user.id, { attributes: ["email"] });
  (req as any).billetEmail = u?.email || null;
  return (req as any).billetEmail;
};
export const callerIsApprover = async (req: Request): Promise<boolean> => isApproverEmail(await emailOf(req));

export const billetReader = async (req: Request, _res: Response, next: NextFunction): Promise<void> => {
  const role = roleOf(req.user as any);
  if (role === "admin" || role === "coordenacao" || (await callerIsApprover(req))) return next();
  return next(new AppError("ERR_NO_PERMISSION", 403));
};

export const billetApprover = async (req: Request, _res: Response, next: NextFunction): Promise<void> => {
  if (await callerIsApprover(req)) return next();
  return next(new AppError("ERR_BILLET_NOT_APPROVER", 403));
};

// the polos the caller reads: null = every polo (administrator and approver); the coordination, only the polos it is a member of
export const readablePolos = async (req: Request): Promise<number[] | null> => {
  const role = roleOf(req.user as any);
  if (role === "admin" || (await callerIsApprover(req))) return null;
  if (role === "coordenacao") return (await PoloMember.findAll({ where: { userId: Number(req.user.id) }, attributes: ["poloId"] })).map(m => m.poloId);
  return [];
};
export const assertPolo = async (req: Request, poloId: number | null | undefined): Promise<void> => {
  const polos = await readablePolos(req);
  if (polos !== null && !polos.includes(Number(poloId))) throw new AppError("ERR_NOT_FOUND", 404);
};

// ESP-024 D.2: the consultant does not receive, see or send the slips of the SIAA: 403 in every route of the area (also "mine", which only
// the tutor uses: it answered 200 with an empty list to anyone logged in)
export const billetTutor = async (req: Request, _res: Response, next: NextFunction): Promise<void> => {
  if (roleOf(req.user as any) === "tutor") return next();
  return next(new AppError("ERR_NO_PERMISSION", 403));
};
