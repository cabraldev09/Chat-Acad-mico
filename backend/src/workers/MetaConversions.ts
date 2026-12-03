import { processMetaConversions } from "../services/MarketingServices/MetaConversions";
import { logger } from "../utils/logger";

// The queue of the Meta Conversions API: sends what is due and retries the failures with a growing wait. While the switch is off it does
// nothing (MetaConversions.capiReady).
export const startMetaConversions = (): void => {
  const every = Number(process.env.META_CAPI_POLL_MS) || 30000;
  setInterval(() => {
    processMetaConversions().catch(err => logger.warn(`Meta conversions worker: ${(err as Error).message}`));
  }, every);
};
