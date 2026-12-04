import { Request, Response, NextFunction } from "express";
import AppError from "../errors/AppError";
import { isManagerRole, roleOf } from "../helpers/Roles";

// Despite the name, this lets the coordination through too: it is the same as isManager (administrator OR coordination).
// For what is the administrator's alone (credentials, integration secrets, deleting data) use isSystemAdmin.
const isAdmin = (req: Request, res: Response, next: NextFunction): void => {
  if (!isManagerRole(roleOf(req.user || {}))) {
    throw new AppError("ERR_NO_PERMISSION", 403);
  }
  return next();
};

export default isAdmin;
