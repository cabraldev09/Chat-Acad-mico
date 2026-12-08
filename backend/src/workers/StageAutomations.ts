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

// the funnel's ready-made automations (CrmServices/FunnelPack): once a funnel, checked at start and every hour (a funnel created later gets them)
const pack = (): void => {
  import("../services/CrmServices/FunnelPack").then(m => m.installFunnelPack()).catch(err => logger.warn(`funnel pack: ${err}`));
};

export const startStageAutomations = (): void => {
  setInterval(tick, 60000);
  setTimeout(pack, 30000);
  setInterval(pack, 60 * 60000);
};
