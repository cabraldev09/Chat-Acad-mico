import companyRoutes from "./companyRoutes";
import operationsRoutes from "./operationsRoutes";
import dataRetentionRoutes from "./dataRetentionRoutes";
import captureRoutes from "./captureRoutes";
import poloPageRoutes from "./poloPageRoutes";
import siteRoutes from "./siteRoutes";
import billetRoutes from "./billetRoutes";
import catalogRoutes from "./catalogRoutes";
import postRoutes from "./postRoutes";
import starterPackRoutes from "./starterPackRoutes";
import { Router } from "express";

import userRoutes from "./userRoutes";
import authRoutes from "./authRoutes";
import settingRoutes from "./settingRoutes";
import contactRoutes from "./contactRoutes";
import ticketRoutes from "./ticketRoutes";
import whatsappRoutes from "./whatsappRoutes";
import messageRoutes from "./messageRoutes";
import whatsappSessionRoutes from "./whatsappSessionRoutes";
import queueRoutes from "./queueRoutes";
import quickAnswerRoutes from "./quickAnswerRoutes";
import apiRoutes from "./apiRoutes";
import extraRoutes from "./extraRoutes";
import analysisRoutes from "./analysisRoutes";
import apiV1Routes from "./apiV1Routes";
import oauthRoutes from "./oauthRoutes";
import resellerRoutes from "./resellerRoutes";
import { clearCacheOnChange } from "../middleware/refCache";
import isAuth from "../middleware/isAuth";
import rateLimit from "../middleware/rateLimit";
import isSystemAdmin from "../middleware/isSystemAdmin";
import * as ClientErrors from "../controllers/ClientErrorController";

const routes = Router();

// a saved change anywhere clears the short-lived cache of reference data
routes.use(clearCacheOnChange);

// A screen that fails to draw in someone's browser is reported here and kept in the database (see Configurações > Erros de tela)
routes.post("/client-errors", isAuth, rateLimit({ windowMs: 60000, max: 20, key: req => `ce:${(req as any).user?.id || req.ip}` }), ClientErrors.store);
routes.get("/client-errors", isAuth, isSystemAdmin, ClientErrors.index);
routes.get("/client-errors/summary", isAuth, isSystemAdmin, ClientErrors.summary);
routes.put("/client-errors/resolve", isAuth, isSystemAdmin, ClientErrors.resolve);
routes.delete("/client-errors", isAuth, isSystemAdmin, ClientErrors.clear);

routes.use(operationsRoutes);
routes.use(dataRetentionRoutes);
// the company of this installation: its public brand comes before every router that asks for a login
routes.use(companyRoutes);
routes.use(captureRoutes);
routes.use(poloPageRoutes);
routes.use(siteRoutes);
routes.use(billetRoutes);
routes.use(catalogRoutes);
routes.use(postRoutes);
routes.use(analysisRoutes);

routes.use(userRoutes);
routes.use("/auth", authRoutes);
routes.use(settingRoutes);
routes.use(contactRoutes);
routes.use(ticketRoutes);
routes.use(whatsappRoutes);
routes.use(messageRoutes);
routes.use(whatsappSessionRoutes);
routes.use(queueRoutes);
routes.use(quickAnswerRoutes);
routes.use("/api/messages", apiRoutes);
routes.use("/api/v1", apiV1Routes);
// "Conectar um assistente de IA": the OAuth 2.1 of the MCP server (metadata, registration, consent, tokens, connected assistants)
routes.use(oauthRoutes);
routes.use(resellerRoutes);
routes.use(starterPackRoutes);
routes.use(extraRoutes);

export default routes;
