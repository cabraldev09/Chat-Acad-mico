import os from "os";
import path from "path";
import { randomBytes } from "crypto";
import { Router } from "express";
import multer from "multer";

import AppError from "../errors/AppError";
import isAuth from "../middleware/isAuth";
import isSystemAdmin from "../middleware/isSystemAdmin";
import * as Catalog from "../controllers/CatalogController";

// Backup do catálogo: the administrator alone (the file has every setting of the system, without the secrets).
// The upload goes to a temporary file, not to memory while it arrives. 100 MB is what the entrance of the server (Caddy) accepts.
export const CATALOG_MAX_BYTES = 100 * 1024 * 1024;
const upload = multer({
  storage: multer.diskStorage({ destination: os.tmpdir(), filename: (_req, _file, cb) => cb(null, `catalogo-${Date.now()}-${randomBytes(8).toString("hex")}.zip`) }),
  limits: { fileSize: CATALOG_MAX_BYTES, files: 1 },
  fileFilter: (_req, file, cb) => (path.extname(file.originalname || "").toLowerCase() === ".zip" ? cb(null, true) : cb(new AppError("ERR_UPLOAD_TYPE", 400) as unknown as Error))
});

const r = Router();
r.get("/catalog/export", isAuth, isSystemAdmin, Catalog.exportCatalog);
r.post("/catalog/import", isAuth, isSystemAdmin, upload.single("file"), Catalog.importCatalogZip);
export default r;
