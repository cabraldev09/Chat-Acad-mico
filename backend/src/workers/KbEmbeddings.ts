import { BATCH, embedPendingChunks } from "../services/AiServices/Embeddings";
import { logger } from "../utils/logger";

// The passages of the knowledge base that still have no embedding (saved before the search by meaning, or when the key or the caps
// were missing): one batch every two minutes, so an old base is read slowly and never in a burst (about 1.500 passages an hour).
let busy = false;
export const runKbEmbeddingsOnce = async (): Promise<number> => {
  if (busy) return 0;
  busy = true;
  try {
    return await embedPendingChunks({ limit: BATCH });
  } catch (err) {
    logger.info(`Base de conhecimento: leitura do sentido dos trechos adiada (${(err as Error).message})`);
    return 0;
  } finally {
    busy = false;
  }
};

export const startKbEmbeddings = (): void => {
  setInterval(() => { runKbEmbeddingsOnce().catch(() => undefined); }, Number(process.env.KB_EMBEDDINGS_MS) || 2 * 60000).unref?.();
};
