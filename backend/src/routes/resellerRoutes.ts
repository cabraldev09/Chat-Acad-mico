import { Router } from "express";

import isAuth from "../middleware/isAuth";
import isSystemAdmin from "../middleware/isSystemAdmin";
import rateLimit from "../middleware/rateLimit";
import * as Reseller from "../controllers/ResellerController";

// ESP-017: the reseller panel (one environment per client). /revenda/metricas answers the panel with a read-only token of each environment
// (404 where there is none); the rest is only for the administrator of the installation of the operation.
const r = Router();
r.get("/revenda/metricas", rateLimit({ windowMs: 60000, max: 30, key: req => `rv:${req.ip}` }), Reseller.metrics);
r.get("/revenda/cobranca", rateLimit({ windowMs: 60000, max: 30, key: req => `rvc:${req.ip}` }), Reseller.statement);
r.get("/revenda/clientes", isAuth, isSystemAdmin, Reseller.clients);
r.post("/revenda/clientes", isAuth, isSystemAdmin, Reseller.create);
r.post("/revenda/clientes/:cliente/suspender", isAuth, isSystemAdmin, Reseller.suspend);
r.post("/revenda/clientes/:cliente/reativar", isAuth, isSystemAdmin, Reseller.reactivate);
// ESP-018: the billing of the clients (monthly fee + the platform's fees), only the administrator of the reseller's installation
r.get("/revenda/clientes/:cliente/cobranca", isAuth, isSystemAdmin, Reseller.billingShow);
r.put("/revenda/clientes/:cliente/cobranca", isAuth, isSystemAdmin, Reseller.billingSave);
r.get("/revenda/apuracao", isAuth, isSystemAdmin, Reseller.statementReport);
r.post("/revenda/faturas/gerar", isAuth, isSystemAdmin, Reseller.invoicesGenerate);
r.post("/revenda/faturas/verificar", isAuth, isSystemAdmin, Reseller.invoicesCheck);
r.post("/revenda/faturas/:id/suspender", isAuth, isSystemAdmin, Reseller.invoiceSuspend);
export default r;
