import { Router } from "express";

import isAuth from "../middleware/isAuth";
import isSystemAdmin from "../middleware/isSystemAdmin";
import rateLimit from "../middleware/rateLimit";
import * as Reseller from "../controllers/ResellerController";

// ESP-017: the reseller panel (one environment per client). /revenda/metricas answers the panel with a read-only token of each environment
// (404 where there is none); the rest is only for the administrator of the installation of the operation.
const r = Router();
r.get("/revenda/metricas", rateLimit({ windowMs: 60000, max: 30, key: req => `rv:${req.ip}` }), Reseller.metrics);
r.get("/revenda/clientes", isAuth, isSystemAdmin, Reseller.clients);
r.post("/revenda/clientes", isAuth, isSystemAdmin, Reseller.create);
r.post("/revenda/clientes/:cliente/suspender", isAuth, isSystemAdmin, Reseller.suspend);
r.post("/revenda/clientes/:cliente/reativar", isAuth, isSystemAdmin, Reseller.reactivate);
export default r;
