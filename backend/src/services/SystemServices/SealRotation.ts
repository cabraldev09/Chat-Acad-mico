import fs from "fs";
import path from "path";

import { SECRET_CONFIG_KEYS, SEAL_PREFIX, lookupHashWith, openBytesWith, openWith, sealBytesWith, sealWith } from "../../helpers/Secrets";

// Everything the system keeps sealed (AES-256-GCM, prefix enc:v1:), in one list: the rotation of the seal key (scripts/rotate-seal-key.js) and
// the check at the start of the server (SealCheck) read the same places. A new sealed column goes here too.
//   kind "text":   the whole column is one sealed value;
//   kind "config": the column is a JSON whose credentials (SECRET_CONFIG_KEYS) are sealed values;
//   hash:          the keyed hash of the digits of the CPF kept next to the sealed column (recalculated with the key that seals).
export interface SealedSource { name: string; label: string; table: string; idColumn: string; column: string; kind: "text" | "config"; hash?: string }
export const SEALED_SOURCES: SealedSource[] = [
  { name: "settings", label: "chaves e senhas salvas em Configurações", table: "Settings", idColumn: "key", column: "value", kind: "text" },
  { name: "ai_agents", label: "chaves dos agentes de IA", table: "AiAgents", idColumn: "id", column: "apiKey", kind: "text" },
  { name: "connections", label: "credenciais das conexões", table: "Whatsapps", idColumn: "id", column: "config", kind: "config" },
  { name: "lead_cpf", label: "CPF dos leads", table: "Leads", idColumn: "id", column: "cpf", kind: "text", hash: "cpfHash" },
  { name: "proposal_cpf", label: "CPF das propostas", table: "Proposals", idColumn: "id", column: "recipientCpf", kind: "text", hash: "recipientCpfHash" },
  { name: "enrollment_forms", label: "dados das fichas de matrícula", table: "EnrollmentForms", idColumn: "id", column: "data", kind: "text" }
];

// the sealed values inside one stored value: [the value itself] for a text column, the sealed credentials for a config
export const sealedValuesOf = (kind: SealedSource["kind"], stored: string): string[] => {
  if (kind === "text") return stored && stored.startsWith(SEAL_PREFIX) ? [stored] : [];
  try {
    const parsed = JSON.parse(stored);
    return SECRET_CONFIG_KEYS.map(k => parsed && parsed[k]).filter(v => typeof v === "string" && v.startsWith(SEAL_PREFIX));
  } catch (e) {
    return [];
  }
};

export interface Resealed { value: string; from: "new" | "old"; changed: boolean }
// Moves one sealed value to the new secret: already opens with it -> untouched; opens with an old one -> sealed again; else null (left as it is).
export const resealValue = (stored: string, newSecret: string, oldSecrets: string[]): Resealed | null => {
  if (openWith(newSecret, stored) !== null) return { value: stored, from: "new", changed: false };
  for (const old of oldSecrets) {
    const plain = openWith(old, stored);
    if (plain !== null) return { value: sealWith(newSecret, plain), from: "old", changed: true };
  }
  return null;
};

// the same for a JSON config: each sealed credential moves; one that opens with no key is only counted (and left as it is)
export const resealConfig = (stored: string, newSecret: string, oldSecrets: string[]): { value: string; moved: number; current: number; lost: number } => {
  let parsed: Record<string, any>;
  try {
    parsed = JSON.parse(stored);
  } catch (e) {
    return { value: stored, moved: 0, current: 0, lost: 0 };
  }
  let moved = 0;
  let current = 0;
  let lost = 0;
  SECRET_CONFIG_KEYS.forEach(k => {
    const v = parsed[k];
    if (typeof v !== "string" || !v.startsWith(SEAL_PREFIX)) return;
    const r = resealValue(v, newSecret, oldSecrets);
    if (!r) {
      lost += 1;
      return;
    }
    if (r.changed) {
      parsed[k] = r.value;
      moved += 1;
    } else current += 1;
  });
  return { value: moved ? JSON.stringify(parsed) : stored, moved, current, lost };
};

export const cpfHashWith = (secret: string, plain: string): string | null => (plain.length === 11 ? lookupHashWith(secret, plain) : null);

// ------------------------------------------------------------------ the rotation
// A minimal view of the database (a Sequelize transaction in the script, a fake in the tests)
export interface SealDb {
  select(sql: string): Promise<Array<Record<string, any>>>;
  update(sql: string, replacements: Record<string, any>): Promise<void>;
}
export interface SourceReport { name: string; label: string; total: number; moved: number; already: number; lost: number; hashes: number; skipped?: boolean }
export interface FilesReport { total: number; moved: number; already: number; lost: number }

const quote = (s: string): string => `"${s.replace(/"/g, '""')}"`;

export const rotateDatabase = async (db: SealDb, newSecret: string, oldSecrets: string[], dryRun: boolean): Promise<SourceReport[]> => {
  const out: SourceReport[] = [];
  for (const src of SEALED_SOURCES) {
    const rep: SourceReport = { name: src.name, label: src.label, total: 0, moved: 0, already: 0, lost: 0, hashes: 0 };
    let rows: Array<Record<string, any>>;
    try {
      const like = src.kind === "text" ? "'enc:v1:%'" : "'%enc:v1:%'";
      rows = await db.select(`SELECT ${quote(src.idColumn)} AS id, ${quote(src.column)} AS v${src.hash ? `, ${quote(src.hash)} AS h` : ""} FROM ${quote(src.table)} WHERE ${quote(src.column)} LIKE ${like}`);
    } catch (e) {
      // a table this database does not have (an older schema): nothing to do there
      rep.skipped = true;
      out.push(rep);
      continue;
    }
    for (const row of rows) {
      const set: string[] = [];
      const values: Record<string, any> = { id: row.id };
      if (src.kind === "text") {
        rep.total += 1;
        const r = resealValue(String(row.v), newSecret, oldSecrets);
        if (!r) {
          rep.lost += 1;
          continue;
        }
        if (r.changed) {
          rep.moved += 1;
          set.push(`${quote(src.column)} = :v`);
          values.v = r.value;
        } else rep.already += 1;
        if (src.hash) {
          const plain = openWith(newSecret, r.value);
          const want = plain === null ? null : cpfHashWith(newSecret, plain);
          if (plain !== null && (row.h || null) !== want) {
            rep.hashes += 1;
            set.push(`${quote(src.hash)} = :h`);
            values.h = want;
          }
        }
      } else {
        const r = resealConfig(String(row.v), newSecret, oldSecrets);
        rep.total += r.moved + r.current + r.lost;
        rep.moved += r.moved;
        rep.already += r.current;
        rep.lost += r.lost;
        if (r.moved) {
          set.push(`${quote(src.column)} = :v`);
          values.v = r.value;
        }
      }
      // eslint-disable-next-line no-await-in-loop
      if (set.length && !dryRun) await db.update(`UPDATE ${quote(src.table)} SET ${set.join(", ")} WHERE ${quote(src.idColumn)} = :id`, values);
    }
    out.push(rep);
  }
  return out;
};

// the pictures of the enrollment form (the volume, folder "fichas"): each file is sealed bytes. Written to a temporary file and renamed, so a
// crash never leaves a half-written picture.
export const rotateFiles = (dir: string, newSecret: string, oldSecrets: string[], dryRun: boolean): FilesReport => {
  const res = { total: 0, moved: 0, already: 0, lost: 0 };
  let names: string[] = [];
  try {
    names = fs.readdirSync(dir).filter(n => /^[a-f0-9]{36}\.bin$/.test(n));
  } catch (e) {
    return res;
  }
  for (const name of names) {
    const full = path.join(dir, name);
    const bytes = fs.readFileSync(full);
    res.total += 1;
    if (openBytesWith(newSecret, bytes)) {
      res.already += 1;
      continue;
    }
    let plain: Buffer | null = null;
    for (const old of oldSecrets) {
      plain = openBytesWith(old, bytes);
      if (plain) break;
    }
    if (!plain) {
      res.lost += 1;
      continue;
    }
    if (!dryRun) {
      const tmp = `${full}.rotating`;
      fs.writeFileSync(tmp, sealBytesWith(newSecret, plain), { mode: 0o600 });
      fs.renameSync(tmp, full);
    }
    res.moved += 1;
  }
  return res;
};
