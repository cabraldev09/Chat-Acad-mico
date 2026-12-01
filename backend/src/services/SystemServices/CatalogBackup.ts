import fs from "fs";
import path from "path";
import JSZip from "jszip";
import { QueryTypes, Transaction } from "sequelize";

import sequelize from "../../database";
import { PUBLIC_DIR } from "../../config/paths";
import AppError from "../../errors/AppError";
import {
  CATALOG_FORMAT, CATALOG_TABLES, CATALOG_VERSION, TableSpec, IdMap, exportableRows, findSame, mapId, safeFileName, translateRefs, translateSetting, isSealed
} from "./CatalogRules";

// Configurações > Backup do catálogo (administrator only). The export is a zip with catalog.json and the files of the catalog (grades,
// prints of the courses, logos): what would have to be uploaded again on a new host and a new database. No person goes in it (users,
// leads, contacts, conversations, fichas, payments) and no secret (keys of the AI, of e-mail, of Efí, of Meta). The import creates only
// what is missing, never changes a row that is there, and with dryRun it says what it would do without writing anything.

const MAX_ENTRIES = 20000;
const MAX_JSON_BYTES = 200 * 1024 * 1024;

const q = (name: string): string => `"${name.replace(/"/g, "")}"`;

const appInfo = () => ({
  commit: String(process.env.GIT_SHA || process.env.RAILWAY_GIT_COMMIT_SHA || "").slice(0, 40) || null,
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  version: (() => { try { return require("../../../package.json").version || null; } catch (e) { return null; } })()
});

const tableExists = async (table: string, transaction?: Transaction): Promise<boolean> => {
  const rows = await sequelize.query<{ n: number }>(
    `SELECT COUNT(*)::int AS n FROM information_schema.tables WHERE table_schema = current_schema() AND table_name = :table`,
    { replacements: { table }, type: QueryTypes.SELECT, transaction }
  );
  return Number(rows[0]?.n) > 0;
};

interface ColumnInfo { name: string; type: string; nullable: boolean; hasDefault: boolean }
const columnsOf = async (table: string, transaction?: Transaction): Promise<ColumnInfo[]> => {
  const rows = await sequelize.query<{ column_name: string; data_type: string; is_nullable: string; column_default: string | null }>(
    `SELECT column_name, data_type, is_nullable, column_default FROM information_schema.columns WHERE table_schema = current_schema() AND table_name = :table`,
    { replacements: { table }, type: QueryTypes.SELECT, transaction }
  );
  return rows.map(r => ({ name: r.column_name, type: r.data_type, nullable: r.is_nullable === "YES", hasDefault: r.column_default !== null }));
};

const fileOnDisk = (spec: TableSpec, name: string): string => path.join(PUBLIC_DIR, spec.file!.dir, name);

// ------------------------------------------------------------------ export
export interface CatalogExport { zip: JSZip; counts: Record<string, number>; missing: Array<{ table: string; id: unknown; file: string }> }

export const buildCatalogExport = async (): Promise<CatalogExport> => {
  const zip = new JSZip();
  const tables: Record<string, Array<Record<string, unknown>>> = {};
  const counts: Record<string, number> = {};
  const missing: Array<{ table: string; id: unknown; file: string }> = [];
  const files: Array<{ table: string; id: unknown; path: string }> = [];

  for (const spec of CATALOG_TABLES) {
    if (!(await tableExists(spec.table))) { tables[spec.table] = []; counts[spec.table] = 0; continue; }
    const order = spec.serial ? ` ORDER BY "id"` : "";
    const raw = await sequelize.query<Record<string, unknown>>(`SELECT * FROM ${q(spec.table)}${spec.where ? ` WHERE ${spec.where}` : ""}${order}`, { type: QueryTypes.SELECT });
    const rows = exportableRows(spec, raw);
    if (spec.file) {
      for (const row of rows) {
        const name = safeFileName(row[spec.file.column]);
        if (!row[spec.file.column]) continue;
        const full = name ? fileOnDisk(spec, name) : "";
        if (!name || !fs.existsSync(full)) {
          missing.push({ table: spec.table, id: row.id ?? null, file: String(row[spec.file.column]).slice(0, 200) });
          continue;
        }
        const inZip = `${spec.file.zipDir}/${name}`;
        if (!zip.file(inZip)) {
          // the file is read when the zip is written (a stream): a big catalog never sits whole in memory
          zip.file(inZip, fs.createReadStream(full) as any, { binary: true, compression: "STORE" });
          files.push({ table: spec.table, id: row.id ?? null, path: inZip });
        }
      }
    }
    tables[spec.table] = rows;
    counts[spec.table] = rows.length;
  }

  const catalog = {
    format: CATALOG_FORMAT,
    version: CATALOG_VERSION,
    exportedAt: new Date().toISOString(),
    app: appInfo(),
    counts,
    files,
    missing,
    tables
  };
  zip.file("catalog.json", JSON.stringify(catalog, null, 1), { compression: "DEFLATE" });
  return { zip, counts, missing };
};

// ------------------------------------------------------------------ import
export interface TableSummary { created: number; skipped: number; errors: string[] }
export interface ImportSummary {
  dryRun: boolean;
  exportedAt: string | null;
  tables: Record<string, TableSummary>;
  files: { copied: number; skipped: number; missing: number };
}

class DryRunDone extends Error {}

const valueFor = (col: ColumnInfo, value: unknown): unknown => {
  if (value === undefined) return null;
  if (value !== null && typeof value === "object" && (col.type === "json" || col.type === "jsonb")) return JSON.stringify(value);
  if (value !== null && typeof value === "object" && !(value instanceof Date)) return JSON.stringify(value);
  return value;
};

const readCatalog = async (zip: JSZip): Promise<any> => {
  const entry = zip.file("catalog.json");
  if (!entry) throw new AppError("ERR_CATALOG_INVALID", 400);
  const size = Number((entry as any)._data?.uncompressedSize || 0);
  if (size > MAX_JSON_BYTES) throw new AppError("ERR_FILE_TOO_LARGE", 413);
  let parsed: any;
  try { parsed = JSON.parse(await entry.async("string")); } catch (e) { throw new AppError("ERR_CATALOG_INVALID", 400); }
  if (!parsed || parsed.format !== CATALOG_FORMAT || typeof parsed.tables !== "object") throw new AppError("ERR_CATALOG_INVALID", 400);
  if (Number(parsed.version) > CATALOG_VERSION) throw new AppError("ERR_CATALOG_VERSION", 400);
  return parsed;
};

export const loadCatalogZip = async (buffer: Buffer): Promise<JSZip> => {
  let zip: JSZip;
  try { zip = await JSZip.loadAsync(buffer); } catch (e) { throw new AppError("ERR_CATALOG_INVALID", 400); }
  if (Object.keys(zip.files).length > MAX_ENTRIES) throw new AppError("ERR_FILE_TOO_LARGE", 413);
  return zip;
};

export const importCatalog = async (zip: JSZip, dryRun: boolean): Promise<ImportSummary> => {
  const catalog = await readCatalog(zip);
  const summary: ImportSummary = { dryRun, exportedAt: typeof catalog.exportedAt === "string" ? catalog.exportedAt : null, tables: {}, files: { copied: 0, skipped: 0, missing: 0 } };
  const ids: IdMap = new Map();
  const toCopy: Array<{ zipPath: string; dest: string }> = [];
  const newDocs: number[] = [];
  const err = (s: TableSummary, msg: string) => { if (s.errors.length < 50) s.errors.push(msg); };

  const t = await sequelize.transaction();
  try {
    for (const spec of CATALOG_TABLES) {
      const s: TableSummary = { created: 0, skipped: 0, errors: [] };
      summary.tables[spec.table] = s;
      ids.set(spec.table, new Map());
      const rows: Array<Record<string, any>> = Array.isArray(catalog.tables[spec.table]) ? catalog.tables[spec.table] : [];
      if (!rows.length) continue;
      if (!(await tableExists(spec.table, t))) { err(s, "Tabela não existe neste banco."); continue; }
      const columns = await columnsOf(spec.table, t);
      const byName = new Map(columns.map(c => [c.name, c]));
      let existing = await sequelize.query<Record<string, any>>(`SELECT * FROM ${q(spec.table)}`, { type: QueryTypes.SELECT, transaction: t });
      const selfLinks: Array<{ newId: number; column: string; oldTarget: unknown }> = [];

      for (const source of rows) {
        const label = spec.serial ? `id ${source.id}` : spec.keys[0].map(c => String(source[c] ?? "")).join("/").slice(0, 80);
        // a row of the file is never trusted: secrets and people columns are dropped again
        const [clean] = exportableRows(spec, [source]);
        if (!clean) { s.skipped += 1; continue; }
        const { row, missing } = translateRefs(spec, clean, ids);
        const required = missing.filter(c => byName.get(c) && !byName.get(c)!.nullable);
        if (required.length) { err(s, `${label}: depende de um registro que não foi importado (${required.join(", ")}).`); continue; }
        if (spec.table === "Settings" || spec.table === "InstitutionSettings") {
          const value = translateSetting(String(row.key), String(row.value ?? ""), ids);
          if (value === null) { err(s, `${row.key}: aponta para um registro que não está no catálogo.`); continue; }
          row.value = value;
        }
        const same = findSame(spec, row, existing);
        if (same) {
          s.skipped += 1;
          if (spec.serial) ids.get(spec.table)!.set(Number(source.id), Number(same.id));
          continue;
        }
        Object.assign(row, spec.importAs || {});
        // only one row may be the default one: the new database keeps its own
        (spec.single || []).forEach(flag => { if (row[flag] && existing.some(e => e[flag])) row[flag] = false; });
        // two sectors cannot have the same color
        if (spec.table === "Queues" && row.color && existing.some(e => e.color === row.color)) {
          let n = 0;
          let color = String(row.color);
          while (existing.some(e => e.color === color) && n < 50) { n += 1; color = `#${Math.floor(Math.random() * 0xffffff).toString(16).padStart(6, "0")}`; }
          row.color = color;
        }
        const cols = Object.keys(row).filter(c => byName.has(c) && !(spec.serial && c === "id") && !isSealed(row[c]));
        // a NOT NULL column of the new database without a value and without a default cannot be created
        const lacking = columns.filter(c => !c.nullable && !c.hasDefault && !(spec.serial && c.name === "id") && (row[c.name] === null || row[c.name] === undefined) && !["createdAt", "updatedAt"].includes(c.name));
        if (lacking.length) { err(s, `${label}: falta ${lacking.map(c => c.name).join(", ")}.`); continue; }
        const now = new Date();
        if (byName.has("createdAt") && !cols.includes("createdAt")) { cols.push("createdAt"); row.createdAt = now; }
        if (byName.has("updatedAt") && !cols.includes("updatedAt")) { cols.push("updatedAt"); row.updatedAt = now; }
        const bind = cols.map(c => valueFor(byName.get(c)!, row[c]));
        try {
          await sequelize.query("SAVEPOINT catalog_row", { transaction: t });
          const [inserted] = await sequelize.query<Record<string, any>>(
            `INSERT INTO ${q(spec.table)} (${cols.map(q).join(", ")}) VALUES (${cols.map((_, i) => `$${i + 1}`).join(", ")}) RETURNING *`,
            { bind, type: QueryTypes.SELECT, transaction: t }
          );
          await sequelize.query("RELEASE SAVEPOINT catalog_row", { transaction: t });
          s.created += 1;
          if (spec.table === "KbDocuments") newDocs.push(Number(inserted.id));
          existing = [...existing, inserted];
          if (spec.serial) ids.get(spec.table)!.set(Number(source.id), Number(inserted.id));
          Object.entries(spec.refs || {}).forEach(([column, table]) => {
            if (table === spec.table && clean[column]) selfLinks.push({ newId: Number(inserted.id), column, oldTarget: clean[column] });
          });
          if (spec.file && row[spec.file.column]) {
            const name = safeFileName(row[spec.file.column]);
            const zipPath = name ? `${spec.file.zipDir}/${name}` : "";
            if (!name || !zip.file(zipPath)) summary.files.missing += 1;
            else toCopy.push({ zipPath, dest: fileOnDisk(spec, name) });
          }
        } catch (e) {
          await sequelize.query("ROLLBACK TO SAVEPOINT catalog_row", { transaction: t });
          const unique = (e as Error).name === "SequelizeUniqueConstraintError";
          if (unique) {
            // written meanwhile by the system itself (the default grades, for example): the same row is there now
            existing = await sequelize.query<Record<string, any>>(`SELECT * FROM ${q(spec.table)}`, { type: QueryTypes.SELECT, transaction: t });
            const hit = findSame(spec, row, existing);
            if (hit) {
              s.skipped += 1;
              if (spec.serial) ids.get(spec.table)!.set(Number(source.id), Number(hit.id));
              continue;
            }
          }
          err(s, `${label}: ${unique ? "já existe um registro com um dos valores únicos desta linha." : String((e as Error).message || e).slice(0, 160)}`);
        }
      }
      // links inside the same table (the polo that enrolls for another polo), once every row exists
      for (const link of selfLinks) {
        const target = mapId(ids, spec.table, link.oldTarget);
        if (target) await sequelize.query(`UPDATE ${q(spec.table)} SET ${q(link.column)} = :target WHERE "id" = :id`, { replacements: { target, id: link.newId }, transaction: t });
      }
    }
    if (dryRun) throw new DryRunDone();
    await t.commit();
  } catch (e) {
    await t.rollback();
    if (!(e instanceof DryRunDone)) throw e;
  }

  // the knowledge base is searched by its pieces (KbChunks, not in the file): the documents created are cut again here
  if (!dryRun && newDocs.length) {
    const { default: KbDocument } = await import("../../models/KbDocument");
    const { indexDocument } = await import("../AiServices/Kb");
    for (const doc of await KbDocument.findAll({ where: { id: newDocs } as any })) await indexDocument(doc);
  }

  // the files go after the rows are saved; a file that is already there is kept as it is
  for (const item of toCopy) {
    if (fs.existsSync(item.dest)) { summary.files.skipped += 1; continue; }
    if (dryRun) { summary.files.copied += 1; continue; }
    fs.mkdirSync(path.dirname(item.dest), { recursive: true });
    const data = await zip.file(item.zipPath)!.async("nodebuffer");
    fs.writeFileSync(item.dest, data, { flag: "wx" });
    summary.files.copied += 1;
  }
  return summary;
};
