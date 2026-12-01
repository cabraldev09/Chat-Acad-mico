import fs from "fs";
import path from "path";
import { QueryTypes } from "sequelize";

import sequelize from "../../database";
import { PUBLIC_DIR } from "../../config/paths";
import { portable } from "../../helpers/sqlDialect";
import { logger } from "../../utils/logger";

// THE VOICE NOTES OF A CONVERSATION, BEFORE ITS READING. The consultant and the client often decide by audio; a reading that sees only
// "[áudio sem transcrição]" guesses. Each voice note of the conversation (of the last 30 days) with no transcript is turned into text first:
//  - a copied one has no file (the copy of the phone brings only the mark): it is downloaded from the phone (QR Code, up to 60 days);
//  - the text comes from the transcription of OpenAI (the key the system already has), within the daily cap of minutes of the
//    transcription of the conversations between people (ai_transcribe_human_daily_minutes) and the spending caps;
//  - a voice note that can not be heard (no file, too long, an error) is marked as tried and stays "[áudio sem transcrição]": nothing is invented.
// "wait": a cap stopped it; the reading waits for the next round (up to a day, then it is read with what there is).
const WINDOW_DAYS = 30;
const PER_CONVERSATION = 30;
const BYTES_PER_SECOND = 2000;

const rows = async (sql: string, replacements: Record<string, any>): Promise<any[]> =>
  (await sequelize.query(portable(sql), { replacements, type: QueryTypes.SELECT })) as any[];

// takes the voice note (two rounds never send the same audio); a failed one is never tried again
const claim = async (id: string): Promise<boolean> => {
  const [, meta]: any = await sequelize.query(`UPDATE "Messages" SET "transcribeTriedAt" = NOW() WHERE id = :id AND "transcribeTriedAt" IS NULL AND transcript IS NULL`, { replacements: { id }, type: QueryTypes.RAW });
  return Number(meta?.rowCount ?? 0) === 1;
};

export const prepareAudios = async (ticketId: number): Promise<"ready" | "wait"> => {
  const { transcriptionEnabled, transcribeAudio, MAX_BYTES } = await import("../AiServices/Transcribe");
  // no key of OpenAI (or the transcription turned off): the reading goes on with the marks
  if (!(await transcriptionEnabled())) return "ready";
  const { budgetFor, DEFAULTS, HUMAN_KEYS } = await import("../AiServices/HumanTranscription");
  const { getSetting } = await import("../../helpers/AppSettings");
  const maxSeconds = (Number(await getSetting(HUMAN_KEYS.maxMinutes, String(DEFAULTS.maxMinutes))) || DEFAULTS.maxMinutes) * 60;
  const list = await rows(`SELECT m.id, m.mediaUrl FROM Messages m WHERE m.ticketId = :ticketId AND m.isDeleted = false
      AND m.transcript IS NULL AND m.transcribeTriedAt IS NULL AND m.createdAt > :since
      AND (m.mediaType IN ('audio', 'ptt') OR lower(COALESCE(m.mediaUrl, '')) ~ '\\.(ogg|opus|mp3|m4a|wav|oga|aac)$')
    ORDER BY m.createdAt DESC LIMIT ${PER_CONVERSATION}`, { ticketId, since: new Date(Date.now() - WINDOW_DAYS * 864e5) });
  for (const m of list) {
    let file: string | null = m.mediaUrl ? path.basename(String(m.mediaUrl)) : null;
    if (!file) {
      // the copy of the phone brought only the mark of the voice note: the file comes from the phone now
      try {
        const { loadMessageMedia } = await import("../MessageServices/MessageActions");
        // eslint-disable-next-line no-await-in-loop
        const loaded = await loadMessageMedia(String(m.id));
        file = loaded.getDataValue("mediaUrl") ? path.basename(String(loaded.getDataValue("mediaUrl"))) : null;
      } catch (err) {
        file = null;
      }
    }
    // eslint-disable-next-line no-await-in-loop
    const size = file ? await fs.promises.stat(path.join(PUBLIC_DIR, file)).then(st => st.size).catch(() => 0) : 0;
    const seconds = Math.max(1, Math.round(size / BYTES_PER_SECOND));
    if (!size || size > MAX_BYTES || seconds > maxSeconds) {
      // eslint-disable-next-line no-await-in-loop
      await claim(String(m.id));
      continue;
    }
    // eslint-disable-next-line no-await-in-loop
    if ((await budgetFor(seconds)) !== "ok") return "wait";
    // eslint-disable-next-line no-await-in-loop
    if (!(await claim(String(m.id)))) continue;
    // eslint-disable-next-line no-await-in-loop
    const text = await transcribeAudio(file as string, null, { kind: "reading", ticketId }).catch(err => {
      logger.warn(`Leitura: áudio da conversa ${ticketId} não transcrito: ${(err as Error).message}`);
      return null;
    });
    // eslint-disable-next-line no-await-in-loop
    if (text) await sequelize.query(`UPDATE "Messages" SET transcript = :text WHERE id = :id`, { replacements: { text, id: String(m.id) }, type: QueryTypes.UPDATE });
  }
  return "ready";
};
