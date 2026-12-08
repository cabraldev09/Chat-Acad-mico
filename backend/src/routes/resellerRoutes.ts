import { Router } from "express";

import isAuth from "../middleware/isAuth";
import isSystemAdmin from "../middleware/isSystemAdmin";
import isResellerOwner from "../middleware/isResellerOwner";
import rateLimit from "../middleware/rateLimit";
import * as Reseller from "../controllers/ResellerController";
import * as Plans from "../controllers/ResellerPlansController";

// ESP-017: the reseller panel (one environment per client). /revenda/metricas answers the panel with a read-only token of each environment
// (404 where there is none); the rest is only for the owner of the resale (an administrator named in RESELLER_OWNER_EMAILS, isResellerOwner).
const r = Router();
r.get("/revenda/metricas", rateLimit({ windowMs: 60000, max: 30, key: req => `rv:${req.ip}` }), Reseller.metrics);
r.get("/revenda/cobranca", rateLimit({ windowMs: 60000, max: 30, key: req => `rvc:${req.ip}` }), Reseller.statement);
r.get("/revenda/acesso", isAuth, rateLimit({ windowMs: 60000, max: 30, key: req => `rva:${(req as any).user?.id || req.ip}` }), Reseller.access);
r.get("/revenda/clientes", isAuth, isSystemAdmin, isResellerOwner, Reseller.clients);
r.post("/revenda/clientes", isAuth, isSystemAdmin, isResellerOwner, Reseller.create);
r.post("/revenda/clientes/:cliente/suspender", isAuth, isSystemAdmin, isResellerOwner, Reseller.suspend);
r.post("/revenda/clientes/:cliente/reativar", isAuth, isSystemAdmin, isResellerOwner, Reseller.reactivate);
r.post("/revenda/clientes/:cliente/plano", isAuth, isSystemAdmin, isResellerOwner, Reseller.changePlan);
// ESP-018: the billing of the clients (monthly fee + the platform's fees), only the owner of the resale (isResellerOwner)
r.get("/revenda/clientes/:cliente/cobranca", isAuth, isSystemAdmin, isResellerOwner, Reseller.billingShow);
r.put("/revenda/clientes/:cliente/cobranca", isAuth, isSystemAdmin, isResellerOwner, Reseller.billingSave);
r.get("/revenda/apuracao", isAuth, isSystemAdmin, isResellerOwner, Reseller.statementReport);
r.post("/revenda/faturas/gerar", isAuth, isSystemAdmin, isResellerOwner, Reseller.invoicesGenerate);
r.post("/revenda/faturas/verificar", isAuth, isSystemAdmin, isResellerOwner, Reseller.invoicesCheck);
r.post("/revenda/faturas/:id/suspender", isAuth, isSystemAdmin, isResellerOwner, Reseller.invoiceSuspend);
r.get("/revenda/aviso-atraso", isAuth, isSystemAdmin, isResellerOwner, Reseller.lateMailShow);
r.put("/revenda/aviso-atraso", isAuth, isSystemAdmin, isResellerOwner, Reseller.lateMailSave);
// "Planos e preços": the owner of the resale edits (anyone reads the prices at /public/planos: routes/plansPublicRoutes)
r.get("/revenda/planos", isAuth, isSystemAdmin, isResellerOwner, Plans.index);
r.put("/revenda/planos/:id", isAuth, isSystemAdmin, isResellerOwner, Plans.update);
r.post("/revenda/planos/:id/aplicar", isAuth, isSystemAdmin, isResellerOwner, Reseller.applyPlan);
export default r;
