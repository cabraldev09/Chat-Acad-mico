import fs from "fs";
import { Request, Response } from "express";

import AppError from "../errors/AppError";
import { logger } from "../utils/logger";
import { buildCatalogExport, importCatalog, loadCatalogZip } from "../services/SystemServices/CatalogBackup";

// Configurações > Backup do catálogo (administrator only): the zip with the catalog (courses, grades, polos, sectors, agents, flows,
// proposal models, settings without secrets) and its import in another database. Logs carry only counts, never content.

export const exportCatalog = async (req: Request, res: Response): Promise<void> => {
  const { zip, counts, missing } = await buildCatalogExport();
  const day = new Date().toISOString().slice(0, 10);
  res.setHeader("Content-Type", "application/zip");
  res.setHeader("Content-Disposition", `attachment; filename="catalogo-${day}.zip"`);
  res.setHeader("Cache-Control", "no-store");
  const total = Object.values(counts).reduce((a, b) => a + b, 0);
  logger.info(`Catálogo exportado pelo usuário #${req.user.id}: ${total} registros, ${missing.length} arquivos ausentes`);
  const stream = zip.generateNodeStream({ type: "nodebuffer", streamFiles: true });
  stream.on("error", err => {
    logger.warn(`Exportação do catálogo interrompida: ${(err as Error).message}`);
    res.destroy(err as Error);
  });
  stream.pipe(res);
};

export const importCatalogZip = async (req: Request, res: Response): Promise<Response> => {
  const file = (req as any).file as Express.Multer.File | undefined;
  if (!file) throw new AppError("ERR_CATALOG_INVALID", 400);
  const dryRun = ["1", "true", "sim"].includes(String(req.query.dryRun || "").toLowerCase());
  let buffer: Buffer;
  try {
    buffer = file.path ? fs.readFileSync(file.path) : file.buffer;
  } finally {
    if (file.path) fs.rmSync(file.path, { force: true });
  }
  const zip = await loadCatalogZip(buffer);
  const summary = await importCatalog(zip, dryRun);
  const created = Object.values(summary.tables).reduce((a, s) => a + s.created, 0);
  const errors = Object.values(summary.tables).reduce((a, s) => a + s.errors.length, 0);
  logger.info(`Catálogo ${dryRun ? "simulado" : "importado"} pelo usuário #${req.user.id}: ${created} criados, ${errors} erros, ${summary.files.copied} arquivos`);
  return res.json(summary);
};
