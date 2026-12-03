import express, { Request, Response } from "express";

import { whatsappProvider } from "../providers/WhatsApp";
import { providerCallHandler } from "../internal/ProviderServer";
import { apiHealth, receiveEvent, runChannel, runHook, sessionHealth } from "../internal/Handlers";
import { isLeader } from "../internal/state";

// ROTAS INTERNAS: nunca entram no app público (app.ts) nem passam pelo Caddy. Ficam em servidores próprios, numa porta que só a rede interna do compose
// alcança (internal/InternalServer.ts), e TODAS exigem o segredo interno (INTERNAL_API_SECRET no cabeçalho x-internal-secret, comparado em tempo
// constante) antes de qualquer coisa: requireInternalSecret. Não têm login de usuário: quem chama é o outro contêiner.

// contêiner "whatsapp" (APP_ROLE=whatsapp): o que a API pede às sessões QR Code
export const sessionRoutes = express.Router();

const loadWhatsapp = async (id: number) => (await import("../models/Whatsapp")).default.findByPk(id);
const historyMark = (id: number, on: boolean) => { import("../services/WbotServices/ImportHistoryService").then(m => m.markExternalHistory(id, on)).catch(() => undefined); };
const callProvider = (req: Request, res: Response) => providerCallHandler({ provider: whatsappProvider as any, isLeader, loadWhatsapp, historyMark })(req, res);

sessionRoutes.post("/provider/:method", callProvider);
sessionRoutes.post("/hook/:name", runHook);
sessionRoutes.post("/channel/:action", runChannel);
sessionRoutes.get("/health", sessionHealth);
sessionRoutes.post("/health", sessionHealth);

// contêiner "api" (APP_ROLE=api): o que as sessões e as tarefas de fundo dizem às telas
export const eventRoutes = express.Router();

eventRoutes.post("/events", receiveEvent);
eventRoutes.get("/health", apiHealth);
eventRoutes.post("/health", apiHealth);
