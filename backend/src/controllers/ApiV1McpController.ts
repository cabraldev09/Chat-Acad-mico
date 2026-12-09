import { Request, Response } from "express";

import { tokenCaller } from "../services/McpServices/Catalog";
import { apiCaller } from "../middleware/apiScope";
import { RPC, handleRpc } from "../services/McpServices/Protocol";
import { runTool } from "../services/McpServices/Tools";
import { logger } from "../utils/logger";

// POST /api/v1/mcp: the MCP server (docs/API-V1.md, "Servidor MCP"). A token of the API v1 (its scopes, polos and limit) or a person's
// account through OAuth (their role and polos); one JSON-RPC message per request and one JSON answer (no session, no stream). A
// notification is answered with 202 and no body.
export const handle = async (req: Request, res: Response): Promise<Response> => {
  const body = req.body;
  // one message per request (the batches of JSON-RPC are not part of the current MCP)
  if (Array.isArray(body)) return res.status(400).json({ jsonrpc: "2.0", id: null, error: { code: RPC.INVALID_REQUEST, message: "Envie uma mensagem JSON-RPC por vez." } });
  const caller = (req as any).mcpCaller || tokenCaller(apiCaller(req));
  const answer = await handleRpc(body, { caller, run: runTool(req), log: msg => logger.warn(msg), audit: msg => logger.info(msg) });
  if (answer === null) return res.status(202).end();
  return res.json(answer);
};

// GET /api/v1/mcp: this server does not open a stream of events (Streamable HTTP lets it say 405)
export const noStream = (_req: Request, res: Response): Response => res.set("Allow", "POST").status(405).json({ jsonrpc: "2.0", id: null, error: { code: RPC.METHOD_NOT_FOUND, message: "Use POST: este servidor não abre fluxo de eventos." } });
