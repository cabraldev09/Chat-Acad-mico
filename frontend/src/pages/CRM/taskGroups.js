// The open tasks of the list in fixed groups: late, today, the next days, no date. Inside each group the priority comes first (high,
// normal, low), then the hour. The same order as the server (backend services/CrmServices/TaskRules).
export const TASK_GROUPS = [["overdue", "Atrasadas"], ["today", "Hoje"], ["upcoming", "Próximos dias"], ["none", "Sem data"]];
export const PRIORITY_RANK = { high: 0, normal: 1, low: 2 };
export const PRIORITY_LABEL = { high: "Alta", normal: "Normal", low: "Baixa" };

const sameDay = (a, b) => a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();

export const taskGroupOf = (task, now = new Date()) => {
  if (!task.dueAt) return "none";
  const d = new Date(task.dueAt);
  if (d < now) return "overdue";
  return sameDay(d, now) ? "today" : "upcoming";
};

export const byPriorityThenTime = (a, b) =>
  (PRIORITY_RANK[a.priority] ?? 1) - (PRIORITY_RANK[b.priority] ?? 1) ||
  (a.dueAt ? new Date(a.dueAt).getTime() : Infinity) - (b.dueAt ? new Date(b.dueAt).getTime() : Infinity);

// only the groups that have something, each with its tasks in order
export const groupOpenTasks = (rows, now = new Date()) =>
  TASK_GROUPS.map(([key, label]) => ({ key, label, items: rows.filter((t) => taskGroupOf(t, now) === key).sort(byPriorityThenTime) })).filter((g) => g.items.length);

// a task of today's routine: shown in "Rotina de hoje", not in the list below
export const isTodayRoutine = (task, now = new Date()) => task.kind === "routine" && !!task.dueAt && sameDay(new Date(task.dueAt), now);
