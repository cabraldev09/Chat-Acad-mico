import { Router } from "express";

import isAuth from "../middleware/isAuth";
import isSystemAdmin from "../middleware/isSystemAdmin";
import * as Capture from "../controllers/CaptureController";

// Configurações > Captação: the Meta Conversions API (a token sent to the Meta) and the public page "/aproveitamento" are switched on
// by the administrator alone, like the other integration secrets (isSystemAdmin).
const r = Router();
r.get("/capture/meta-capi", isAuth, isSystemAdmin, Capture.showCapi);
r.put("/capture/meta-capi", isAuth, isSystemAdmin, Capture.updateCapi);
r.post("/capture/meta-capi/test", isAuth, isSystemAdmin, Capture.testCapi);
r.get("/capture/aproveitamento", isAuth, isSystemAdmin, Capture.showMagnet);
r.put("/capture/aproveitamento", isAuth, isSystemAdmin, Capture.updateMagnet);
export default r;
