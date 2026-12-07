import { Request, Response } from "express";
import { getIO } from "../libs/socket";

import AppError from "../errors/AppError";
import User from "../models/User";
import { isManagerRole, roleOf } from "../helpers/Roles";
import { poloIdsOf } from "../middleware/scope";
import { assertMayChangeAccount } from "../middleware/isResellerOwner";

// the target is in no polo, or in one of mine
export const sharesPoloOrNone = async (me: number, target: number): Promise<boolean> => {
  const theirs = await poloIdsOf(target);
  if (!theirs.length) return true;
  const mine = await poloIdsOf(me);
  return theirs.some(p => mine.includes(p));
};

import CreateUserService from "../services/UserServices/CreateUserService";
import ListUsersService from "../services/UserServices/ListUsersService";
import UpdateUserService from "../services/UserServices/UpdateUserService";
import ShowUserService from "../services/UserServices/ShowUserService";
import DeleteUserService from "../services/UserServices/DeleteUserService";

type IndexQuery = {
  searchParam: string;
  pageNumber: string;
};

// Administrators manage everyone. Coordinators manage the team (create, edit, set sectors and roles) but can neither
// create or promote administrators nor change an administrator. Nobody else manages users.
const assertMayManage = async (req: Request, wanted: { role?: string; profile?: string }, target?: User | null): Promise<void> => {
  const me = roleOf(req.user);
  if (me === "admin") return;
  if (me !== "coordenacao") throw new AppError("ERR_NO_PERMISSION", 403);
  if (wanted.role === "admin" || wanted.profile === "admin") throw new AppError("ERR_NO_PERMISSION", 403);
  if (target && roleOf(target) === "admin") throw new AppError("ERR_NO_PERMISSION", 403);
  // the coordination of a polo manages its own team: a person of another polo (whose password or e-mail it could change and then enter
  // as that person) is the administrator's. Someone with no polo yet (just created) can be managed, to be placed in a polo.
  if (target && Number(target.id) !== Number(req.user.id) && !(await sharesPoloOrNone(Number(req.user.id), Number(target.id)))) {
    throw new AppError("ERR_NO_PERMISSION", 403);
  }
};

import { frontBase, notify } from "../services/MailServices/Notify";
import { staffWelcomeMail } from "../services/MailServices/Templates";

const ROLE_LABEL: Record<string, string> = { admin: "Administrador", coordenacao: "Coordenação", consultor: "Consultor", tutor: "Tutor" };

export const index = async (req: Request, res: Response): Promise<Response> => {
  const { searchParam, pageNumber } = req.query as IndexQuery;

  const { users, count, hasMore } = await ListUsersService({
    searchParam,
    pageNumber
  });

  // only the management sees the team's contact details (e-mail, phone); the other roles get just what the
  // selectors need (who exists and their function), never the staff directory's personal data
  if (!isManagerRole(roleOf(req.user))) {
    const slim = users.map(u => {
      const { email, phone, ...rest } = u.toJSON() as any;
      return rest;
    });
    return res.json({ users: slim, count, hasMore });
  }

  return res.json({ users, count, hasMore });
};

export const store = async (req: Request, res: Response): Promise<Response> => {
  const { email, password, name, profile, role, queueIds, whatsappId, coordArea, phone } = req.body;
  // people are created by the administration only (there is no public sign-up)
  await assertMayManage(req, { role, profile });
  await assertMayChangeAccount(Number(req.user.id), null, email);

  const actor = await User.findByPk(req.user.id, { attributes: ["email"] });
  const user = await CreateUserService({ email, password, name, profile, role, queueIds, whatsappId, coordArea, phone, actorEmail: actor?.email || "" });

  notify(user.email, staffWelcomeMail(user.name, ROLE_LABEL[String(role || "")] || "Equipe", user.email, `${frontBase()}/login`), "staff welcome");

  const io = getIO();
  io.emit("user", {
    action: "create",
    user
  });

  return res.status(200).json(user);
};

export const show = async (req: Request, res: Response): Promise<Response> => {
  const { userId } = req.params;

  const user = await ShowUserService(userId);

  // the form shows the effective role: an administrator is "admin" even when the stored role was left at the default
  const { tokenVersion, ...safe } = user.toJSON() as any;
  // the team's contact details (e-mail, phone) are the management's to see (and each person's own); other roles get the rest
  if (!isManagerRole(roleOf(req.user)) && Number(userId) !== Number(req.user.id)) {
    delete safe.email;
    delete safe.phone;
  }
  return res.status(200).json({ ...safe, role: roleOf(user) });
};

export const update = async (
  req: Request,
  res: Response
): Promise<Response> => {
  const { userId } = req.params;
  let userData = req.body;
  const target = await User.findByPk(userId, { attributes: ["id", "profile", "role", "email"] });
  if (isManagerRole(roleOf(req.user))) {
    await assertMayManage(req, { role: userData.role, profile: userData.profile }, target);
  } else {
    // a person editing their own profile (canEditUser lets nobody else through): only the name, the phone and the password.
    // Role, sectors, number, e-mail (the login) and the limits of attendance stay with the management.
    const { name, phone, password } = req.body || {};
    userData = { name, phone, password };
  }

  // one's own password changes only with the current one: an open session (or a stolen access token) is not enough to take the account
  if (Number(userId) === Number(req.user.id) && String(userData.password || "").trim()) {
    const me = await User.findByPk(userId);
    if (!me || !(await me.checkPassword(String(req.body.currentPassword || "")))) throw new AppError("ERR_CURRENT_PASSWORD", 400);
  }
  if (userData && typeof userData === "object") delete userData.currentPassword;
  // the owner of the resale (RESELLER_OWNER_EMAILS): their account is theirs to change, and their e-mail goes on no other account
  await assertMayChangeAccount(Number(req.user.id), target, userData?.email);
  const actor = await User.findByPk(req.user.id, { attributes: ["email"] });
  const user = await UpdateUserService({ userData, userId, actorEmail: actor?.email || "", actorId: Number(req.user.id) });

  const io = getIO();
  io.emit("user", {
    action: "update",
    user
  });

  return res.status(200).json(user);
};

export const remove = async (
  req: Request,
  res: Response
): Promise<Response> => {
  const { userId } = req.params;

  // the administration removes anyone; the coordination removes the team, never an administrator
  const target = await User.findByPk(userId);
  await assertMayManage(req, {}, target);
  await assertMayChangeAccount(Number(req.user.id), target);

  const actor = await User.findByPk(req.user.id, { attributes: ["email"] });
  await DeleteUserService(userId, actor?.email || "");

  const io = getIO();
  io.emit("user", {
    action: "delete",
    userId
  });

  return res.status(200).json({ message: "User deleted" });
};
