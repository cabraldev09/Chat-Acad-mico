import { resumeDelayedRuns, resumeStaleStageRuns } from "../services/FlowServices/Runner";
import { logger } from "../utils/logger";

// the "wait" blocks of the flows: every 5 seconds the runs whose time came go on (a wait can be of a few seconds); the AI stages whose
// burst was left waiting by a restart are checked every half minute
// a slow round (many runs, a slow model) never overlaps the next one: the same run would be resumed twice
export const FLOW_TICK_MS = 5 * 1000;
const STAGE_EVERY = 6;
let busy = false;
let tick = 0;
export const startFlowRunner = (): void => {
  setInterval(async () => {
    if (busy) return;
    busy = true;
    tick += 1;
    try {
      await resumeDelayedRuns().catch(err => logger.error(`Flow runner: ${err}`));
      if (tick % STAGE_EVERY === 0) await resumeStaleStageRuns().catch(err => logger.error(`Flow runner (AI stages): ${err}`));
    } finally {
      busy = false;
    }
  }, FLOW_TICK_MS);
};
