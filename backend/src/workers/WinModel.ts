import { getSetting, setSetting } from "../helpers/AppSettings";
import { getAppTz } from "../helpers/AppTime";
import { logger } from "../utils/logger";
import { runWinModel, winModelEnabled } from "../services/CrmServices/WinModel";

// Once a day, early in the morning of the company's time zone: the chance of enrollment of the open leads is trained again and written
// (CrmServices/WinModel). The day is saved only after the round, so a failure is tried again in the next tick and a restart does not run
// it twice (the same pattern as RiskTasks).
let busy = false;

const nowInTz = (): { day: string; hour: number } => {
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone: getAppTz(), year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", hourCycle: "h23" }).formatToParts(new Date());
  const part = (t: string) => (parts.find(p => p.type === t) || { value: "" }).value;
  return { day: `${part("year")}-${part("month")}-${part("day")}`, hour: Number(part("hour")) };
};

export const winModelTick = async (): Promise<void> => {
  if (busy) return;
  busy = true;
  try {
    const { day, hour } = nowInTz();
    if (hour < Number(process.env.WIN_MODEL_FROM_HOUR ?? 5) || (await getSetting("crm_win_model_last_run", "")) === day) return;
    if (!(await winModelEnabled())) return;
    await runWinModel();
    await setSetting("crm_win_model_last_run", day);
  } catch (err) {
    logger.warn(`Chance de matrícula não calculada: ${(err as Error).message}`);
  } finally {
    busy = false;
  }
};

export const startWinModel = (): void => {
  setInterval(winModelTick, Number(process.env.WIN_MODEL_MS) || 30 * 60000).unref?.();
};
