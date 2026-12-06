import { processDuePosts } from "../services/PostServices/PublishQueue";
import { beat } from "../helpers/WorkerBeat";
import { logger } from "../utils/logger";

// Publicações: every 30 seconds, the posts that are due go to their network (services/PostServices/PublishQueue.ts). While the switch of a
// network is off, its posts just wait, scheduled.
export const startPostPublisher = (): void => {
  const every = Number(process.env.POSTS_POLL_MS) || 30000;
  setInterval(() => {
    processDuePosts()
      .then(() => beat("publicacoes", every))
      .catch(err => logger.warn(`Post publisher: ${(err as Error).message}`));
  }, every);
};
