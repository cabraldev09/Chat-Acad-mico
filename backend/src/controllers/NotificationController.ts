import { Request, Response } from "express";
import { Op } from "sequelize";

import Notification from "../models/Notification";
import { mutedKindsOfUser, noticeKindLabel, setMutedKinds, shownWhere } from "../services/NotificationServices/Preferences";

// The bell's "Avisos": always the notices of the person who asks (nothing in the request chooses whose). The ones the person cleared and the
// non-urgent ones of a kind they silenced stay out of the list and of the count (services/NotificationServices/Preferences).
const me = (req: Request): number => Number(req.user.id);

const unreadOf = (userId: number, muted: string[]) => Notification.count({ where: { ...shownWhere(userId, muted), readAt: { [Op.is]: null } } as any });

export const index = async (req: Request, res: Response): Promise<Response> => {
  const onlyUnread = req.query.unread === "1" || req.query.unread === "true";
  const muted = await mutedKindsOfUser(me(req));
  const rows = await Notification.findAll({
    where: { ...shownWhere(me(req), muted), ...(onlyUnread ? { readAt: { [Op.is]: null } } : {}) } as any,
    order: [["createdAt", "DESC"]],
    limit: Math.min(100, Math.max(1, Number(req.query.limit) || 50))
  });
  return res.json({ notifications: rows, unread: await unreadOf(me(req), muted) });
};

export const count = async (req: Request, res: Response): Promise<Response> =>
  res.json({ unread: await unreadOf(me(req), await mutedKindsOfUser(me(req))) });

export const read = async (req: Request, res: Response): Promise<Response> => {
  const [n] = await Notification.update({ readAt: new Date() } as any, { where: { id: Number(req.params.id), userId: me(req), readAt: null } as any });
  return res.json({ updated: n });
};

export const readAll = async (req: Request, res: Response): Promise<Response> => {
  const [n] = await Notification.update({ readAt: new Date() } as any, { where: { userId: me(req), readAt: { [Op.is]: null } } as any });
  return res.json({ updated: n });
};

// "Limpar": hides the person's own notices already read. Nothing is deleted (the row stays, with clearedAt); the unread ones stay.
export const clear = async (req: Request, res: Response): Promise<Response> => {
  const [n] = await Notification.update({ clearedAt: new Date() } as any, { where: { userId: me(req), readAt: { [Op.ne]: null }, clearedAt: { [Op.is]: null } } as any });
  return res.json({ cleared: n });
};

// the kinds the person can silence: the ones they already received and the ones already silenced, with the name they read
const preferencesOf = async (userId: number, muted: string[]) => {
  const received = (await Notification.findAll({ where: { userId } as any, attributes: ["kind"], group: ["kind"], raw: true })) as unknown as Array<{ kind: string }>;
  const kinds = [...new Set([...received.map(r => r.kind).filter(Boolean), ...muted])];
  return {
    kinds: kinds.map(kind => ({ kind, label: noticeKindLabel(kind), muted: muted.includes(kind) })).sort((a, b) => a.label.localeCompare(b.label, "pt-BR"))
  };
};

export const preferences = async (req: Request, res: Response): Promise<Response> =>
  res.json(await preferencesOf(me(req), await mutedKindsOfUser(me(req))));

// body: { muted: ["proposal_viewed", ...] } — replaces the person's silenced kinds
export const setPreferences = async (req: Request, res: Response): Promise<Response> =>
  res.json(await preferencesOf(me(req), await setMutedKinds(me(req), req.body?.muted)));
