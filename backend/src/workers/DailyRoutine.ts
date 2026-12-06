import { Op } from "sequelize";

import LeadTask from "../models/LeadTask";
import PoloMember from "../models/PoloMember";
import TaskTemplate from "../models/TaskTemplate";
import User from "../models/User";
import { getSetting, setSetting } from "../helpers/AppSettings";
import { atTimeOn, getAppTz } from "../helpers/AppTime";
import { getBusinessConfig } from "../helpers/BusinessTime";
import { roleOf } from "../helpers/Roles";
import { logger } from "../utils/logger";

// THE DAILY ROUTINE OF THE TEAM. The management writes in Configurações > Rotina e tarefas padrão what each person must do every day
// (TaskTemplates). Once a day, from 6h of the company time zone, each active template becomes one task with no lead (kind "routine") for
// each person it targets, due that day at its hour. The key routine:<template>:<day>:<person> is unique: a restart, a second run or a
// second instance never creates it twice. A day without business hours (when the company hours are on) gets no routine.
// Who a template targets: the people of its roles (only in its polos, when it has polos), the people it lists, and everyone of its polos
// (when it has polos and no role). Only people who entered the system in the last 30 days: who left the team gets nothing.

export const ACTIVE_DAYS = 30;
const FROM_HOUR = 6;

export const routineKey = (templateId: number, day: string, userId: number): string => `routine:${templateId}:${day}:${userId}`;

export const routineDueAt = (day: string, dueTime: string): Date => atTimeOn(day, /^\d{2}:\d{2}$/.test(dueTime) ? dueTime : "09:00");

type Target = Pick<TaskTemplate, "roles" | "userIds" | "poloIds">;
type Person = { id: number; role?: string; profile?: string; lastSeenAt?: Date | string | null };

export const routineTargets = (t: Target, users: Person[], members: Array<{ userId: number; poloId: number }>, now = new Date()): number[] => {
  const since = now.getTime() - ACTIVE_DAYS * 86400000;
  const active = new Map(users.filter(u => u.lastSeenAt && new Date(u.lastSeenAt).getTime() >= since).map(u => [Number(u.id), u]));
  const roles = (t.roles || []).map(String);
  const polos = new Set((t.poloIds || []).map(Number));
  const inPolos = new Set(members.filter(m => polos.has(Number(m.poloId))).map(m => Number(m.userId)));
  const out = new Set<number>();
  (t.userIds || []).map(Number).forEach(id => out.add(id));
  if (roles.length) active.forEach((u, id) => { if (roles.includes(roleOf(u)) && (!polos.size || inPolos.has(id))) out.add(id); });
  else inPolos.forEach(id => out.add(id));
  return [...out].filter(id => active.has(id)).sort((a, b) => a - b);
};

const weekdayOf = (day: string): number => {
  const [y, m, d] = day.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
};

// creates the routine of `day` (YYYY-MM-DD in the company time zone). Exported for the tests and a manual run.
export const runDailyRoutine = async (day: string, now = new Date()): Promise<{ created: number; skipped: boolean }> => {
  const business = await getBusinessConfig();
  if (business.enabled && !(business.days[String(weekdayOf(day))] || []).length) return { created: 0, skipped: true };
  const templates = await TaskTemplate.findAll({ where: { active: true }, order: [["position", "ASC"], ["id", "ASC"]] });
  if (!templates.length) return { created: 0, skipped: false };
  const users = await User.findAll({ where: { lastSeenAt: { [Op.gte]: new Date(now.getTime() - ACTIVE_DAYS * 86400000) } } as any, attributes: ["id", "role", "profile", "lastSeenAt"] });
  const members = await PoloMember.findAll({ attributes: ["userId", "poloId"] });
  let created = 0;
  for (const t of templates) {
    const dueAt = routineDueAt(day, t.dueTime);
    for (const userId of routineTargets(t, users, members, now)) {
      const automationKey = routineKey(t.id, day, userId);
      // eslint-disable-next-line no-await-in-loop
      const [, isNew] = await LeadTask.findOrCreate({
        where: { automationKey },
        defaults: { automationKey, leadId: null, userId, kind: "routine", title: t.title, note: t.note || null, type: t.type || "outro", priority: t.priority || "normal", dueAt } as any
      });
      if (isNew) created += 1;
    }
  }
  return { created, skipped: false };
};

let busy = false;
const nowInTz = (): { day: string; hour: number } => {
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone: getAppTz(), year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", hourCycle: "h23" }).formatToParts(new Date());
  const part = (t: string) => (parts.find(p => p.type === t) || { value: "" }).value;
  return { day: `${part("year")}-${part("month")}-${part("day")}`, hour: Number(part("hour")) };
};

// the day is saved only after the round ran: a failure is tried again in the next tick (the keys keep it from repeating anything)
export const dailyRoutineTick = async (): Promise<void> => {
  if (busy) return;
  busy = true;
  try {
    const { day, hour } = nowInTz();
    if (hour < FROM_HOUR || (await getSetting("daily_routine_last_run", "")) === day) return;
    const { created } = await runDailyRoutine(day);
    await setSetting("daily_routine_last_run", day);
    if (created) logger.info(`Rotina do dia ${day}: ${created} tarefa(s) criada(s)`);
  } catch (err) {
    logger.warn(`Rotina do dia não rodou: ${(err as Error).message}`);
  } finally {
    busy = false;
  }
};

export const startDailyRoutine = (): void => {
  setInterval(dailyRoutineTick, Number(process.env.DAILY_ROUTINE_MS) || 15 * 60000).unref?.();
};
