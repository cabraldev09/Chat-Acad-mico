import { getSetting, setSetting } from "../helpers/AppSettings";
import { getAppTz } from "../helpers/AppTime";
import { logger } from "../utils/logger";
import { readAutoTaskThreshold, runRiskTasks } from "../services/RetentionServices/Risk";

// Once a day, in the morning of the company's time zone (not the server's clock): a task for the tutor of every student whose dropout
// risk score reached the setting risk_auto_task_threshold (default 70; 0 turns it off). Never a second open task for the same student
// (RetentionServices/Risk.createRiskTask). The day is saved only once the round ran, so a failure is tried again in the next tick and a
// restart does not run it twice.
let busy = false;

const nowInTz = (): { day: string; hour: number } => {
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone: getAppTz(), year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", hourCycle: "h23" }).formatToParts(new Date());
  const part = (t: string) => (parts.find(p => p.type === t) || { value: "" }).value;
  return { day: `${part("year")}-${part("month")}-${part("day")}`, hour: Number(part("hour")) };
};

export const riskTasksTick = async (): Promise<void> => {
  if (busy) return;
  busy = true;
  try {
    const { day, hour } = nowInTz();
    const fromHour = Number(process.env.RISK_TASKS_FROM_HOUR ?? 7);
    if (hour < fromHour || (await getSetting("risk_auto_task_last_run", "")) === day) return;
    // off: nothing to do, and the day is not marked (turning it on later the same day still runs)
    if (!(await readAutoTaskThreshold())) return;
    const { threshold, created } = await runRiskTasks();
    await setSetting("risk_auto_task_last_run", day);
    if (created) logger.info(`Risco de evasão: ${created} tarefas criadas para os tutores (nota a partir de ${threshold})`);
  } catch (err) {
    logger.warn(`Tarefas de risco de evasão não rodaram: ${(err as Error).message}`);
  } finally {
    busy = false;
  }
};

export const startRiskTasks = (): void => {
  setInterval(riskTasksTick, Number(process.env.RISK_TASKS_MS) || 30 * 60000).unref?.();
};
