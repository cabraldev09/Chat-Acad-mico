import { promises as fs } from "fs";
import path from "path";

import { WWEBJS_AUTH_DIR } from "../config/paths";
import { logger } from "../utils/logger";

// ESP-019 C2: the session of a number by QR Code is copied out of the server right after it is ready, so that losing the server does not mean
// reading every QR Code again. The API only leaves a mark (an empty file named after the id, beside the sessions: /data/copias-sessao/<id>);
// deploy/vps/copia-horaria.sh, run by the server's cron, copies that session encrypted and removes the mark. Nothing is copied while the
// copy is off on the server (HEALTHCHECK_URL_FILES empty): the marks just stay, one per number.
export const SESSION_COPY_DIR = process.env.SESSION_COPY_DIR || path.join(path.dirname(WWEBJS_AUTH_DIR), "copias-sessao");

export const markSessionForCopy = async (whatsappId: number | string, dir = SESSION_COPY_DIR): Promise<void> => {
  const id = String(whatsappId);
  if (!/^[0-9]{1,9}$/.test(id)) return;
  try {
    await fs.mkdir(dir, { recursive: true });
    await fs.writeFile(path.join(dir, id), `${new Date().toISOString()}\n`);
  } catch (err) {
    logger.warn(`Cópia da sessão ${id}: aviso não gravado (${(err as Error).message})`);
  }
};
