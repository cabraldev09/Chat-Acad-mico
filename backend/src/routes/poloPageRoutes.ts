import { Router } from "express";

import isAuth from "../middleware/isAuth";
import isManager from "../middleware/isManager";
import * as PoloPages from "../controllers/PoloPageController";

// Configurações > Captação > Páginas dos polos: the administration (every polo) and the coordination (only its polos, checked in the
// service by crmPolosOf). The other profiles never manage them.
const r = Router();
r.get("/polo-pages", isAuth, isManager, PoloPages.index);
r.post("/polo-pages", isAuth, isManager, PoloPages.store);
r.put("/polo-pages/:id", isAuth, isManager, PoloPages.update);
r.delete("/polo-pages/:id", isAuth, isManager, PoloPages.remove);
r.put("/polo-pages/:id/links", isAuth, isManager, PoloPages.links);
r.get("/polo-pages/:id/envios", isAuth, isManager, PoloPages.submissions);
export default r;
