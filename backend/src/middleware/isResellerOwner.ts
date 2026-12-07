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

const norm = (e: unknown): string => String(e || "").trim().toLowerCase();
const isOwnerEmail = (e: unknown, list = owners()): boolean => !!norm(e) && list.includes(norm(e));

// Segurança S-R3: the list names e-mails, and an administrator can change another one's password and e-mail (UserController). Without this,
// any administrator would take the owner's account, or put the owner's e-mail on their own, and get the panel. So, while the list has someone:
// the account of an owner is changed (or removed) only by itself or another owner, and only an owner gives an e-mail of the list to an account.
// newEmail is the e-mail being saved (undefined when it does not change); target is null when the account is being created.
export const assertMayChangeAccount = async (editorId: number, target: { id: number | string; email?: string } | null, newEmail?: unknown): Promise<void> => {
  const list = owners();
  if (!list.length) return;
  const touchesOwner = !!target && isOwnerEmail(target.email, list);
  const givesOwnerEmail = newEmail !== undefined && newEmail !== null && isOwnerEmail(newEmail, list) && (!target || norm(newEmail) !== norm(target.email));
  if (!touchesOwner && !givesOwnerEmail) return;
  if (touchesOwner && !givesOwnerEmail && Number(target!.id) === Number(editorId)) return;
  const editor = await User.findByPk(Number(editorId), { attributes: ["id", "email"] } as any);
  if (editor && isOwnerEmail((editor as any).email, list)) return;
  throw new AppError("ERR_RESELLER_OWNER_ACCOUNT", 403);
};

// is the person of this request the owner of the resale? Administrator, with the e-mail of their own account (read from the database) in the
// list; an empty list means nobody. The same rule guards the routes and answers GET /revenda/acesso.
export const isOwnerRequest = async (req: Request): Promise<boolean> => {
  const list = owners();
  if (!list.length || roleOf(req.user || {}) !== "admin") return false;
  const user = await User.findByPk(Number((req.user as any)?.id), { attributes: ["id", "email"] } as any);
  return !!user && isOwnerEmail((user as any).email, list);
};

const isResellerOwner = async (req: Request, _res: Response, next: NextFunction): Promise<void> => {
  if (!(await isOwnerRequest(req))) throw new AppError("ERR_RESELLER_OWNER_ONLY", 403);
  return next();
};

export default isResellerOwner;
