import { runDatetimeTriggers } from "../services/FlowServices/ScheduledTriggers";
import { runConnectionDownTriggers } from "../services/FlowServices/ConnectionDown";
import { logger } from "../utils/logger";

// The triggers "Data e hora": every minute, the ones whose time came start their flow. A slow round (many leads on QR Code numbers,
// a few seconds apart) never overlaps the next one; the time slot is claimed in the database, so it never runs twice.
let busy = false;
export const startFlowSchedules = (): void => {
  setInterval(async () => {
    if (busy) return;
    busy = true;
    try {
      await runDatetimeTriggers();
      // A2 "Conexão caiu": once per fall, after the minutes of the trigger
      await runConnectionDownTriggers();
    } catch (err) {
      logger.warn(`Flow schedules: ${err}`);
    } finally {
      busy = false;
    }
  }, Number(process.env.FLOW_SCHEDULES_MS) || 60 * 1000).unref?.();
};
