import { QueryTypes } from "sequelize";

import sequelize from "../../database";
import AppError from "../../errors/AppError";
import LeadTask from "../../models/LeadTask";
import { isManagerRole, roleOf } from "../../helpers/Roles";

// The rules of a task shared by the CRM, the conversation and the list of tasks: the note, the priority, the order of the open ones,
// the next task shown on the card of a lead and who may touch a task.

export const PRIORITIES = ["high", "normal", "low"] as const;
export const NOTE_MAX = 1000;
export const NOTE_PREVIEW = 120;

// undefined = not sent (keeps what there is); empty = no note
export const cleanTaskNote = (v: any): string | null | undefined => {
  if (v === undefined) return undefined;
  const s = String(v ?? "").trim();
  if (!s) return null;
  if (s.length > NOTE_MAX) throw new AppError("ERR_TASK_NOTE_TOO_LONG");
  return s;
};

export const cleanTaskPriority = (v: any, fallback?: string): string | undefined => {
  if (v === undefined || v === null || v === "") return fallback;
  if (!(PRIORITIES as readonly string[]).includes(String(v))) throw new AppError("ERR_TASK_PRIORITY");
  return String(v);
};

export const previewNote = (s: string | null | undefined): string | null => {
  const text = String(s || "").trim();
  if (!text) return null;
  return text.length <= NOTE_PREVIEW ? text : `${text.slice(0, NOTE_PREVIEW - 1).trimEnd()}…`;
};

// who may touch a task that is not theirs: the management; anybody else only the tasks given to them, created by them or without a person
export const canTouchTask = (req: { user: any }, task: Pick<LeadTask, "userId" | "createdById">): boolean => {
  const me = Number(req.user.id);
  return isManagerRole(roleOf(req.user)) || !task.userId || Number(task.userId) === me || Number(task.createdById) === me;
};

// ---- the order of the open tasks: late, today, the next days, no date; inside each, high > normal > low, then the hour
export type TaskGroup = "overdue" | "today" | "upcoming" | "none";
const GROUP_RANK: Record<TaskGroup, number> = { overdue: 0, today: 1, upcoming: 2, none: 3 };
const PRIORITY_RANK: Record<string, number> = { high: 0, normal: 1, low: 2 };

export const taskGroupOf = (dueAt: Date | string | null | undefined, now: Date, endOfToday: Date): TaskGroup => {
  if (!dueAt) return "none";
  const t = new Date(dueAt).getTime();
  if (t < now.getTime()) return "overdue";
  return t <= endOfToday.getTime() ? "today" : "upcoming";
};

export const compareOpenTasks = (now: Date, endOfToday: Date) => (a: { dueAt?: any; priority?: string }, b: { dueAt?: any; priority?: string }): number =>
  GROUP_RANK[taskGroupOf(a.dueAt, now, endOfToday)] - GROUP_RANK[taskGroupOf(b.dueAt, now, endOfToday)] ||
  (PRIORITY_RANK[a.priority || "normal"] ?? 1) - (PRIORITY_RANK[b.priority || "normal"] ?? 1) ||
  (a.dueAt ? new Date(a.dueAt).getTime() : Infinity) - (b.dueAt ? new Date(b.dueAt).getTime() : Infinity);

export const prioritySql = (col: string): string => `CASE ${col} WHEN 'high' THEN 0 WHEN 'low' THEN 2 ELSE 1 END`;

// the same order in SQL (the dates are made by the server, never typed by a person). It ends with the due date and no direction: the
// order of Sequelize adds "ASC" (in Postgres a null comes last in ASC)
export const openTaskOrderSql = (now: Date, endOfToday: Date, alias = '"LeadTask"'): string =>
  `CASE WHEN ${alias}."dueAt" IS NULL THEN 3 WHEN ${alias}."dueAt" < '${now.toISOString()}' THEN 0 WHEN ${alias}."dueAt" <= '${endOfToday.toISOString()}' THEN 1 ELSE 2 END, ` +
  `${prioritySql(`${alias}."priority"`)}, ${alias}."dueAt"`;

// ---- the next open task of each lead of a page of the CRM, in ONE query; the card of the queue (helpers/LeadQueue) does not keep it
export interface NextTask { id: number; title: string; note: string | null; dueAt: string | Date | null; priority: string }

export const attachNextTasks = async (leads: Array<{ id: number; setDataValue: (...a: any[]) => void }>): Promise<void> => {
  const ids = [...new Set(leads.map(l => Number(l.id)).filter(Boolean))];
  if (!ids.length) return;
  const rows = (await sequelize.query(
    `SELECT DISTINCT ON (t."leadId") t.id, t."leadId", t.title, LEFT(t.note, ${NOTE_PREVIEW + 1}) AS note, t."dueAt", t.priority
       FROM "LeadTasks" t
      WHERE t."leadId" IN (:ids) AND t."doneAt" IS NULL
      ORDER BY t."leadId", t."dueAt" ASC NULLS LAST, ${prioritySql("t.priority")}, t.id`,
    { replacements: { ids }, type: QueryTypes.SELECT }
  )) as any[];
  const byLead = new Map<number, NextTask>(
    rows.map(r => [Number(r.leadId), { id: Number(r.id), title: r.title, note: previewNote(r.note), dueAt: r.dueAt, priority: r.priority || "normal" }])
  );
  leads.forEach(l => (l.setDataValue as (k: string, v: any) => void)("nextTask", byLead.get(Number(l.id)) || null));
};

// ---- the open tasks of a lead shown in its conversation: only the ones this person may touch, the earliest first
export const touchableOpenTasks = async (req: { user: any }, leadId: number, limit = 3): Promise<NextTask[]> => {
  const rows = await LeadTask.findAll({
    where: { leadId, doneAt: null } as any,
    attributes: ["id", "title", "note", "dueAt", "priority", "userId", "createdById"],
    order: [["dueAt", "ASC"], ["id", "ASC"]],
    limit: 50
  });
  return rows
    .filter(t => canTouchTask(req, t))
    .slice(0, limit)
    .map(t => ({ id: t.id, title: t.title, note: t.note || null, dueAt: t.dueAt, priority: t.priority || "normal" }));
};
