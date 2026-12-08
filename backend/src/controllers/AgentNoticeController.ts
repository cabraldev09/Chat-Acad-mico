import { Request, Response } from "express";
import { Op } from "sequelize";

import { polosOfCoordination } from "../helpers/PoloAccess";
import Polo from "../models/Polo";
import { createNotice, endNotice, listNotices, noticesForUser } from "../services/AiServices/AgentNotices";
import { outageView, readOutage } from "../services/AiServices/Outage";

// Agentes de IA > Avisos gerais (the administration and the coordination: isManager on the routes; the coordination only for its polos)
export const index = async (req: Request, res: Response): Promise<Response> => {
  const scope = await polosOfCoordination(req);
  const polos = await Polo.findAll({ where: { active: true, ...(scope === null ? {} : { id: { [Op.in]: scope.length ? scope : [0] } }) }, attributes: ["id", "name"], order: [["name", "ASC"]] } as any);
  return res.json({ notices: await listNotices(scope), polos: polos.map(p => ({ id: p.id, name: p.name })), allPolos: scope === null });
};

export const store = async (req: Request, res: Response): Promise<Response> => {
  const notice = await createNotice(req.body || {}, Number(req.user.id), await polosOfCoordination(req));
  return res.status(201).json(notice);
};

export const end = async (req: Request, res: Response): Promise<Response> =>
  res.json(await endNotice(req.params.id, Number(req.user.id), await polosOfCoordination(req)));

// the bar of the inbox: the notices valid now for the polos of the person who asks (any profile; nothing in the request chooses whose)
export const active = async (req: Request, res: Response): Promise<Response> => res.json(await noticesForUser(req.user as any));

// the red banner of the management: is the AI out of service and why (never the key)
export const outage = async (_req: Request, res: Response): Promise<Response> => res.json(outageView(await readOutage()));
