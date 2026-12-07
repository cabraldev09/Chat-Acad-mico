import { Router } from "express";
import multer from "multer";

import isAuth from "../middleware/isAuth";
import isManager from "../middleware/isManager";
import * as PoloPages from "../controllers/PoloPageController";
import { MAX_COVER_BYTES } from "../services/MarketingServices/PoloPages";

// Configurações > Captação > Páginas dos polos: the administration (every polo) and the coordination (only its polos, checked in the
// service by crmPolosOf). The other profiles never manage them.
// the cover photo: in memory (the service checks the type by the first bytes and the size before writing anything), like the company logo
const coverUpload = multer({ storage: multer.memoryStorage(), limits: { fileSize: MAX_COVER_BYTES + 1, files: 1 } });
const r = Router();
r.get("/polo-pages", isAuth, isManager, PoloPages.index);
r.post("/polo-pages", isAuth, isManager, PoloPages.store);
r.put("/polo-pages/:id", isAuth, isManager, PoloPages.update);
r.delete("/polo-pages/:id", isAuth, isManager, PoloPages.remove);
r.put("/polo-pages/:id/links", isAuth, isManager, PoloPages.links);
r.get("/polo-pages/:id/envios", isAuth, isManager, PoloPages.submissions);
r.post("/polo-pages/:id/cover", isAuth, isManager, coverUpload.single("file"), PoloPages.uploadCover);
r.delete("/polo-pages/:id/cover", isAuth, isManager, PoloPages.deleteCover);
export default r;
