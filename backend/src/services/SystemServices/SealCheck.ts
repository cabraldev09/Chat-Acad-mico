import { QueryTypes } from "sequelize";

import Setting from "../../models/Setting";
import { hasOwnSealKey, sealStateOf } from "../../helpers/Secrets";
import { logger } from "../../utils/logger";
import { SEALED_SOURCES, sealedValuesOf } from "./SealRotation";

// By sample, does every sealed value still open with a key this server has? A value that opens with none was sealed with another key (the
// JWT_SECRET or the SEAL_KEY was changed): what it protected (AI key, e-mail, Efí, Meta, CPF) is lost until typed again. Only counts and the
// kind of data are reported, never a value.
const SAMPLE = 25;

export interface SealSource { name: string; label: string; sampled: number; unreadable: number; oldKey: number }
export interface SealSummary { ownKey: boolean; sources: SealSource[]; unreadable: number; oldKey: number }

export const sealSummary = async (): Promise<SealSummary> => {
  const sources: SealSource[] = [];
  for (const src of SEALED_SOURCES) {
    const s: SealSource = { name: src.name, label: src.label, sampled: 0, unreadable: 0, oldKey: 0 };
    try {
      const like = src.kind === "text" ? "'enc:v1:%'" : "'%enc:v1:%'";
      // eslint-disable-next-line no-await-in-loop
      const rows = (await Setting.sequelize!.query(`SELECT "${src.column}" AS v FROM "${src.table}" WHERE "${src.column}" LIKE ${like} ORDER BY random() LIMIT ${SAMPLE}`, { type: QueryTypes.SELECT })) as Array<{ v: string }>;
      rows.forEach(r => sealedValuesOf(src.kind, String(r.v)).forEach(v => {
        s.sampled += 1;
        const state = sealStateOf(v);
        if (state === "none") s.unreadable += 1;
        else if (state === "old") s.oldKey += 1;
      }));
    } catch (e) {
      // the table is not there yet (first start, before the migrations): nothing to check
    }
    sources.push(s);
  }
  return { ownKey: hasOwnSealKey(), sources, unreadable: sources.reduce((n, s) => n + s.unreadable, 0), oldKey: sources.reduce((n, s) => n + s.oldKey, 0) };
};

export const unreadableText = (sum: SealSummary): string => sum.sources.filter(s => s.unreadable).map(s => `${s.label} (${s.unreadable} de ${s.sampled} conferidos)`).join("; ");

// at the start of the server: one line in the log when something does not open (no value in it)
export const checkSealAtStart = async (): Promise<SealSummary | null> => {
  try {
    const sum = await sealSummary();
    if (sum.unreadable) logger.warn(`Segredos selados que nenhuma chave deste servidor abre: ${unreadableText(sum)}. A SEAL_KEY ou o JWT_SECRET mudou? Veja docs/MIGRACAO.md.`);
    return sum;
  } catch (err) {
    logger.warn(`Conferência dos segredos selados não rodou: ${(err as Error).message}`);
    return null;
  }
};
