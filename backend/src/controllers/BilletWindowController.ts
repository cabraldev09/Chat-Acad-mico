import { Request, Response } from "express";

import AppError from "../errors/AppError";
import { apiCaller } from "../middleware/apiScope";
import BilletCollectWindow from "../models/BilletCollectWindow";
import User from "../models/User";
import { assertPolo, readablePolos } from "../services/BilletServices/Access";
import * as Windows from "../services/BilletServices/CollectWindows";
import { billetsOn } from "../services/BilletServices/Settings";

// ESP-024 part E: the windows of collection in the SIAA and the alert of the second factor. The administrator creates and changes them; the
// approver, the administrator and the coordination (its polos) read them. The agent reports by POST with its own token (S-8).

const windowOf = async (req: Request): Promise<BilletCollectWindow> => {
  const w = await BilletCollectWindow.findByPk(Number(req.params.id));
  if (!w) throw new AppError("ERR_NOT_FOUND", 404);
  await assertPolo(req, w.poloId);
  return w;
};

export const index = async (req: Request, res: Response): Promise<Response> => {
  const polos = await readablePolos(req);
  const where: any = polos === null ? {} : { poloId: polos.length ? polos : [0] };
  const rows = await BilletCollectWindow.findAll({ where, order: [["startsAt", "DESC"], ["id", "DESC"]], limit: 50 });
  return res.json({ settings: await Windows.siaaSettings(), windows: await Promise.all(rows.map(w => Windows.viewOf(w))) });
};

export const show = async (req: Request, res: Response): Promise<Response> => res.json(await Windows.viewOf(await windowOf(req), true));

export const store = async (req: Request, res: Response): Promise<Response> => {
  const me = await User.findByPk(Number(req.user.id), { attributes: ["id", "name"] });
  const w = await Windows.createWindow(Number(req.body?.poloId), req.body, { id: Number(req.user.id), name: me?.name || "" });
  return res.status(201).json(await Windows.viewOf(w, true));
};

export const cancel = async (req: Request, res: Response): Promise<Response> => res.json(await Windows.viewOf(await Windows.cancelWindow(await windowOf(req)), true));

// the button "sessão iniciada" (while there is no agent)
export const started = async (req: Request, res: Response): Promise<Response> => res.json(await Windows.viewOf(await Windows.markStarted(await windowOf(req)), true));

export const saveSettings = async (req: Request, res: Response): Promise<Response> => res.json({ settings: await Windows.saveSiaaSettings(req.body) });

// POST /api/v1/billets/collect/windows/:id/events — the agent says what happened (S-8). Only the field "event": a code of the second factor
// (or any other field) is refused whole and never read, kept or logged. The token has the scope alone and the polo of the window.
export const reportEvent = async (req: Request, res: Response): Promise<Response> => {
  if (!(await billetsOn())) throw new AppError("ERR_NOT_FOUND", 404);
  const body = req.body && typeof req.body === "object" ? req.body : {};
  if (Object.keys(body).some(k => k !== "event")) throw new AppError("ERR_BILLET_EVENT_FIELDS", 400);
  const event = String(body.event || "");
  if (!(Windows.EVENTS as readonly string[]).includes(event)) throw new AppError("ERR_BILLET_EVENT_KIND", 400);
  const id = Number(req.params.id);
  const w = Number.isInteger(id) && id > 0 ? await BilletCollectWindow.findByPk(id) : null;
  const caller = apiCaller(req);
  // another polo's window, or none: the same 403
  if (!w || !caller.poloIds || caller.poloIds.length !== 1 || caller.poloIds[0] !== Number(w.poloId)) throw new AppError("ERR_NO_PERMISSION", 403);
  const done = await Windows.applyEvent(w, event as Windows.CollectEvent);
  return res.json({ id: done.id, status: done.status });
};
