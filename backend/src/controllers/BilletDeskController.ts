import { Request, Response } from "express";

import AppError from "../errors/AppError";
import * as Desk from "../services/BilletServices/Desk";

// ESP-024 6a: the desk ("secretaria") of the slips. The panel of the conversation (read only, no PDF, no amount) and "pedir ao tutor". The
// permission is read from the database on every request (services/BilletServices/Desk.billetDesk); the polo of the student is checked inside.
const ticketOf = (req: Request): number => {
  const id = Number(req.params.ticketId);
  if (!Number.isInteger(id) || id <= 0) throw new AppError("ERR_NOT_FOUND", 404);
  return id;
};

export const panel = async (req: Request, res: Response): Promise<Response> => res.json(await Desk.panelOf(req, ticketOf(req)));
export const askTutor = async (req: Request, res: Response): Promise<Response> => res.json(await Desk.askTutor(req, ticketOf(req)));

// the administrator chooses the official number of a polo for the desk (one, or none)
export const savePoloDesk = async (req: Request, res: Response): Promise<Response> =>
  res.json(await Desk.setPoloDesk(req.body?.poloId, req.body?.whatsappId, Number(req.user.id)));
