import { Router } from "express";

import isAuth from "../middleware/isAuth";
import isSystemAdmin from "../middleware/isSystemAdmin";
import isResellerOwner from "../middleware/isResellerOwner";
import rateLimit from "../middleware/rateLimit";
import * as Reseller from "../controllers/ResellerController";

// ESP-017: the reseller panel (one environment per client). /revenda/metricas answers the panel with a read-only token of each environment
// (404 where there is none); the rest is only for the owner of the resale (an administrator named in RESELLER_OWNER_EMAILS, isResellerOwner).
const r = Router();
r.get("/revenda/metricas", rateLimit({ windowMs: 60000, max: 30, key: req => `rv:${req.ip}` }), Reseller.metrics);
r.get("/revenda/clientes", isAuth, isSystemAdmin, isResellerOwner, Reseller.clients);
r.post("/revenda/clientes", isAuth, isSystemAdmin, isResellerOwner, Reseller.create);
r.post("/revenda/clientes/:cliente/suspender", isAuth, isSystemAdmin, isResellerOwner, Reseller.suspend);
r.post("/revenda/clientes/:cliente/reativar", isAuth, isSystemAdmin, isResellerOwner, Reseller.reactivate);
export default r;
