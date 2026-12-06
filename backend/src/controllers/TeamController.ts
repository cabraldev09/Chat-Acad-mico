import { Request, Response } from "express";

import AppError from "../errors/AppError";
import { roleOf } from "../helpers/Roles";
import Lead from "../models/Lead";
import Polo from "../models/Polo";
import PoloMember from "../models/PoloMember";
import User from "../models/User";
import Whatsapp from "../models/Whatsapp";
import { logger } from "../utils/logger";
import {
  assertPoloInScope, monthPeriod, openPortfolioWhere, poloFunnel, poloStats, teamScopeOf, teamStats, visibleUserIds
} from "../services/TeamServices/TeamOverview";

// Gestão da equipe e dos polos (Configurações → Usuários e Polos e equipes). The rules and the numbers: services/TeamServices/TeamOverview.ts.

const plain = (s: any): string => String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

// GET /team?month=YYYY-MM&poloId=<id|none>&role=<perfil>&search=: the team with polos, profile, status and the numbers of the month
export const index = async (req: Request, res: Response): Promise<Response> => {
  const scope = await teamScopeOf(req.user);
  const period = monthPeriod(req.query.month);
  const [users, members, polos] = await Promise.all([
    User.findAll({
      attributes: ["id", "name", "email", "phone", "profile", "role", "coordArea", "acceptsNewTickets", "lastSeenAt", "createdAt"],
      include: [{ model: Whatsapp, as: "whatsapp", attributes: ["id", "name"] }],
      order: [["name", "ASC"]],
      limit: 2000
    }),
    PoloMember.findAll({ attributes: ["userId", "poloId", "role"], raw: true }) as unknown as Promise<Array<{ userId: number; poloId: number; role: string }>>,
    Polo.findAll({ attributes: ["id", "name"], order: [["name", "ASC"]], raw: true }) as unknown as Promise<Array<{ id: number; name: string }>>
  ]);
  const visible = new Set(visibleUserIds(scope, members, users.map(u => u.id)));
  const poloName = new Map(polos.map(p => [Number(p.id), p.name]));
  const polosOf = new Map<number, Array<{ id: number; name: string; role: string }>>();
  members.forEach(m => {
    const list = polosOf.get(Number(m.userId)) || [];
    if (!list.some(p => p.id === Number(m.poloId))) list.push({ id: Number(m.poloId), name: poloName.get(Number(m.poloId)) || "", role: m.role });
    polosOf.set(Number(m.userId), list);
  });

  const poloFilter = String(req.query.poloId || "");
  const roleFilter = String(req.query.role || "");
  const words = plain(req.query.search).split(/\s+/).filter(Boolean);
  const rows = users.filter(u => {
    if (!visible.has(u.id)) return false;
    const mine = polosOf.get(u.id) || [];
    if (poloFilter === "none" && mine.length) return false;
    if (poloFilter && poloFilter !== "none" && !mine.some(p => p.id === Number(poloFilter))) return false;
    if (roleFilter && roleOf(u) !== roleFilter) return false;
    const text = plain(`${u.name} ${u.email}`);
    return words.every(w => text.includes(w));
  });

  const stats = await teamStats(rows.map(u => u.id), period, scope.polos);
  return res.json({
    month: period.key,
    // the polos the filter offers: every one (administration) or the coordination's own
    polos: polos.filter(p => !scope.polos || scope.polos.includes(Number(p.id))).map(p => ({ id: Number(p.id), name: p.name })),
    users: rows.map(u => ({
      ...(u.toJSON() as any),
      role: roleOf(u),
      polos: polosOf.get(u.id) || [],
      stats: stats.get(u.id)
    }))
  });
};

// GET /team/polos?month=YYYY-MM: each polo with the goal of the month, enrollments, fee paid, consultants and leads without owner
export const polos = async (req: Request, res: Response): Promise<Response> => {
  const scope = await teamScopeOf(req.user);
  const period = monthPeriod(req.query.month);
  const { buildPoloBoard } = await import("./GoalController");
  const [list, stats, board] = await Promise.all([
    Polo.findAll({
      ...(scope.polos ? { where: { id: scope.polos.length ? scope.polos : [0] } } : {}),
      attributes: ["id", "code", "name", "city", "state", "active"],
      order: [["name", "ASC"]]
    }),
    poloStats(period, scope.polos),
    buildPoloBoard(0, period.key).catch((err: any) => {
      logger.warn(`Team polos: goals not read: ${err}`);
      return null;
    })
  ]);
  // the goal of the month of the polo semester that covers it (null when there is no goal for the month)
  const goalRows = new Map(((board && board.month === period.key ? board.rows : []) as any[]).map(r => [Number(r.poloId), r.month]));
  return res.json({
    month: period.key,
    polos: list.map(p => {
      const s = stats.get(p.id);
      const g = goalRows.get(p.id);
      return {
        ...(p.toJSON() as any),
        enrollments: s?.enrollments || 0,
        feePaid: s?.feePaid || 0,
        feeCount: s?.feeCount || 0,
        consultants: s?.consultants || 0,
        unowned: s?.unowned || 0,
        goal: g && g.target !== null && g.target !== undefined ? { target: g.target, done: g.done, pct: g.pct, status: g.status } : null
      };
    })
  });
};

// GET /team/polos/:id?month=YYYY-MM: the ranking of the polo's consultants (only the leads of the polo count) and its open leads by stage
export const polo = async (req: Request, res: Response): Promise<Response> => {
  const scope = await teamScopeOf(req.user);
  const id = Number(req.params.id);
  assertPoloInScope(scope, id);
  const found = await Polo.findByPk(id, { attributes: ["id", "name"] });
  if (!found) throw new AppError("ERR_NO_POLO_FOUND", 404);
  const period = monthPeriod(req.query.month);
  const team = (await PoloMember.findAll({ where: { poloId: id, role: "comercial" }, attributes: ["userId"] })).map(m => Number(m.userId));
  const [people, stats, funnel] = await Promise.all([
    team.length ? User.findAll({ where: { id: team }, attributes: ["id", "name", "acceptsNewTickets"] }) : Promise.resolve([] as User[]),
    teamStats(team, period, [id]),
    poloFunnel(id)
  ]);
  const ranking = people
    .map(u => ({ userId: u.id, name: u.name, paused: u.acceptsNewTickets === false, ...(stats.get(u.id) || { enrollments: 0, feePaid: 0, feeCount: 0, portfolio: 0 }) }))
    .sort((a, b) => b.enrollments - a.enrollments || b.feePaid - a.feePaid || a.name.localeCompare(b.name));
  return res.json({ month: period.key, polo: { id: found.id, name: found.name }, ranking, funnel });
};

// POST /team/:userId/transfer { toUserId }: hands every open lead of a person to another (the coordination: only the leads of its polos,
// between people it sees). Each lead goes through the same steps of a change of owner in the lead (LeadController.update): the polo of
// the wallet, the open tasks and the history of the lead.
export const transfer = async (req: Request, res: Response): Promise<Response> => {
  const scope = await teamScopeOf(req.user);
  const from = Number(req.params.userId);
  const to = Number(req.body?.toUserId);
  if (!Number.isInteger(to) || to <= 0) throw new AppError("ERR_TEAM_TRANSFER_TARGET", 400);
  if (from === to) throw new AppError("ERR_TEAM_TRANSFER_SAME", 400);
  const people = await User.findAll({ where: { id: [from, to] }, attributes: ["id", "name"] });
  if (people.length < 2) throw new AppError("ERR_NO_USER_FOUND", 404);
  const members = (await PoloMember.findAll({ attributes: ["userId", "poloId"], raw: true })) as unknown as Array<{ userId: number; poloId: number }>;
  if (visibleUserIds(scope, members, [from, to]).length < 2) throw new AppError("ERR_NO_PERMISSION", 403);
  const target = people.find(p => p.id === to) as User;

  const { settleLeadPolo } = await import("../services/PoloServices/LeadPolo");
  const { syncHandoffTasks } = await import("../services/CrmServices/HandoffTasks");
  const { logChanges } = await import("../services/CrmServices/ChangeLog");
  let moved = 0;
  // in batches: a moved lead leaves the condition, so the next batch reads the ones still left
  for (let round = 0; round < 40; round += 1) {
    const batch = await Lead.findAll({ where: openPortfolioWhere(from, scope.polos), order: [["id", "ASC"]], limit: 500 });
    if (!batch.length) break;
    for (const lead of batch) {
      await lead.update({ ownerId: to });
      await settleLeadPolo(lead).catch(err => logger.warn(`Polo of lead ${lead.id} was not decided: ${err}`));
      await syncHandoffTasks(lead.contactId, from).catch(() => undefined);
      await logChanges(lead.id, Number(req.user.id), { ownerId: { from, to } }, "pessoa", `Responsável: ${target.name} (carteira transferida)`).catch(() => undefined);
      moved += 1;
    }
  }
  logger.info(`Team: ${moved} open leads moved from user ${from} to user ${to} by user ${req.user.id}`);
  return res.json({ moved });
};
