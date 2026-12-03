import { Request, Response, NextFunction } from "express";
import AppError from "../errors/AppError";
import User from "../models/User";
import { roleOf } from "../helpers/Roles";

// ESP-017: the reseller panel (Configurações > Clientes da revenda) and its buttons are only for the owner of the resale, not for every
// administrator of the operation: each button becomes a request that the server runs as root (a new environment takes up to 1.5 GB of the
// server; suspending stops a paying client). The owner is named in RESELLER_OWNER_EMAILS (the .env of the server, e-mails separated by commas);
// while it is empty, nobody gets in.
const owners = (): string[] =>
  String(process.env.RESELLER_OWNER_EMAILS || "").split(",").map(e => e.trim().toLowerCase()).filter(Boolean);

const isResellerOwner = async (req: Request, _res: Response, next: NextFunction): Promise<void> => {
  const list = owners();
  if (!list.length || roleOf(req.user || {}) !== "admin") throw new AppError("ERR_RESELLER_OWNER_ONLY", 403);
  const user = await User.findByPk(Number((req.user as any)?.id), { attributes: ["id", "email"] } as any);
  if (!user || !list.includes(String((user as any).email || "").trim().toLowerCase())) throw new AppError("ERR_RESELLER_OWNER_ONLY", 403);
  return next();
};

export default isResellerOwner;
