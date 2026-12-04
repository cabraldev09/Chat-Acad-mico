import { runDue } from "../services/CrmServices/StageAutomations";
import { logger } from "../utils/logger";

// the triggers of the columns that wait for their time ("depois de 2 horas na etapa") and the ones applied to who was already there
let running = false;
const tick = async (): Promise<void> => {
  if (running) return;
  running = true;
  try {
    await runDue(100);
  } catch (err) {
    logger.warn(`stage automations: ${err}`);
  } finally {
    running = false;
  }
};

export const startStageAutomations = (): void => { setInterval(tick, 60000); };
