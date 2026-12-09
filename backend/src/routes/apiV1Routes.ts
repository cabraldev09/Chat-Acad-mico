import express from "express";
import isAuthApi from "../middleware/isAuthApi";
import isAuthMcp from "../middleware/isAuthMcp";
import { canReadConnections, canReadContacts, canReadIndicators, canReadLeads, canReadTickets, canSendMessages, canWorkReadings, canWriteInsights, canWriteContacts, canWriteLeads, canReadTasks, canWriteTasks, canReadNotes, canWriteNotes, canReadEvents, canReportCollect } from "../middleware/apiScope";
import * as Crm from "../controllers/ApiV1CrmController";
import * as ApiV1 from "../controllers/ApiV1Controller";
import * as Windows from "../controllers/BilletWindowController";
import * as Mcp from "../controllers/ApiV1McpController";
import rateLimit from "../middleware/rateLimit";

// requests per token (after the token is known): a leaked or looping integration cannot take the server. 429 with Retry-After.
const tokenKey = (req: express.Request): string => {
  const caller = (req as any).apiToken;
  if (caller && caller.id) return `token:${caller.id}`;
  // a person connected through OAuth (the MCP): the limit is per connection
  const mcp = (req as any).mcpCaller;
  return mcp && mcp.kind === "user" ? `oauth:${mcp.grantId}` : "legacy";
};
export const perToken = rateLimit({ windowMs: 60000, max: Number(process.env.API_V1_RATE_MAX || 120), key: req => `api-v1:${tokenKey(req)}` });
// the consolidated indicators cost more: a lower limit of their own
const perTokenIndicators = rateLimit({ windowMs: 60000, max: Number(process.env.API_V1_INDICATORS_RATE_MAX || 20), key: req => `api-v1-ind:${tokenKey(req)}` });

// the recommendations of the OpenBot for the management: a few per hour (the panel holds at most 20 in force)
const perTokenInsights = rateLimit({ windowMs: 3600000, max: Number(process.env.API_V1_INSIGHTS_RATE_MAX || 30), key: req => `api-v1-insights:${tokenKey(req)}` });

// many leads at once: each call counts for up to 100 leads, so a few per minute
const perTokenBatch = rateLimit({ windowMs: 60000, max: Number(process.env.API_V1_BATCH_RATE_MAX || 10), key: req => `api-v1-batch:${tokenKey(req)}` });

// the collection agent of the boletos (ESP-024, S-8): few events per minute (billets collect rate)
const perTokenCollect = rateLimit({ windowMs: 60000, max: Number(process.env.BILLET_COLLECT_RATE_MAX || 30), key: req => `api-v1-collect:${tokenKey(req)}` });

// every route asks for its own scope of the token (docs/API-V1.md)
const router = express.Router();

router.post("/messages/send", isAuthApi, perToken, canSendMessages, ApiV1.sendMessage);
router.post("/insights", isAuthApi, perToken, perTokenInsights, canWriteInsights, ApiV1.createInsight);
router.get("/tickets", isAuthApi, perToken, canReadTickets, ApiV1.tickets);
router.get("/contacts", isAuthApi, perToken, canReadContacts, ApiV1.contacts);
router.post("/contacts", isAuthApi, perToken, canWriteContacts, ApiV1.upsertContact);
router.get("/connections", isAuthApi, perToken, canReadConnections, ApiV1.connections);
router.get("/leads", isAuthApi, perToken, canReadLeads, ApiV1.leads);
router.post("/leads", isAuthApi, perToken, canWriteLeads, ApiV1.createLead);
router.post("/leads/lote", isAuthApi, perToken, perTokenBatch, canWriteLeads, Crm.batch);
router.patch("/leads/:id", isAuthApi, perToken, canWriteLeads, Crm.updateLead);
router.post("/leads/:id/etapa", isAuthApi, perToken, canWriteLeads, Crm.moveStage);
router.get("/leads/:id/tarefas", isAuthApi, perToken, canReadTasks, Crm.tasks);
router.post("/leads/:id/tarefas", isAuthApi, perToken, canWriteTasks, Crm.addTask);
router.post("/leads/:id/tarefas/:taskId/concluir", isAuthApi, perToken, canWriteTasks, Crm.doneTask);
router.get("/leads/:id/notas", isAuthApi, perToken, canReadNotes, Crm.notes);
router.post("/leads/:id/notas", isAuthApi, perToken, canWriteNotes, Crm.addNote);
router.get("/eventos", isAuthApi, perToken, canReadEvents, Crm.events);
// the queue of readings: an outside worker (OpenBot) takes masked conversations and gives back the codes (docs/API-V1.md)
router.get("/leituras", isAuthApi, perToken, canWorkReadings, ApiV1.takeReadings);
router.post("/leituras/:id", isAuthApi, perToken, canWorkReadings, ApiV1.answerReading);
// ESP-024 (S-8): the scope NAMED in the token (never the full access) and the polo of the window; it reads nothing
router.post("/billets/collect/windows/:id/events", isAuthApi, perTokenCollect, canReportCollect, Windows.reportEvent);
// The MCP server ("Conectar um assistente de IA"): a token of the API v1 (each tool asks for the scope of the route that does the same thing)
// or a person's own account through OAuth (each tool asks for the role, and the data is limited as in the app). tools/list shows only the
// tools the caller may use (services/McpServices/Catalog, docs/API-V1.md)
router.post("/mcp", isAuthMcp, perToken, Mcp.handle);
router.get("/mcp", isAuthMcp, perToken, Mcp.noStream);
router.get("/indicadores", isAuthApi, perToken, perTokenIndicators, canReadIndicators, ApiV1.indicators);

export default router;
