import { tick } from "../services/BilletServices/CollectWindows";
import { billetsOn } from "../services/BilletServices/Settings";
import { logger } from "../utils/logger";

// ESP-024 part E: every minute, the windows of collection that are near, waiting for approval or whose approval expired (the alerts of the second factor)
let running = false;
const run = async (): Promise<void> => {
  if (running) return;
  running = true;
  try {
    if (await billetsOn()) await tick();
  } catch (err) {
    logger.warn(`billet collect alerts: ${(err as Error)?.message || err}`);
  } finally {
    running = false;
  }
};

export const startBilletCollectAlerts = (): void => {
  // the end-to-end tests drive the clock themselves (tick(now)), so they turn the worker off
  if (process.env.SKIP_BILLET_COLLECT_ALERTS === "1") return;
  setInterval(run, 60000).unref();
};
