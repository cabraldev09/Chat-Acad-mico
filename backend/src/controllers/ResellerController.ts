import { Request, Response } from "express";

import { assertMetricsToken, environmentMetrics, probe, readEntries, readRequests, writeRequest, RequestAction } from "../services/ResellerServices/Panel";

// GET /revenda/metricas (every environment; the read-only token of the panel): counts only, no person
export const metrics = async (req: Request, res: Response): Promise<Response> => {
  assertMetricsToken(req.headers.authorization);
  return res.json(await environmentMetrics());
};

// GET /revenda/clientes (only the administrator of the operation): the clients, their health and numbers, and the latest requests
export const clients = async (_req: Request, res: Response): Promise<Response> => {
  const entries = await readEntries();
  const rows = await Promise.all(entries.map(async e => {
    const { saude, metricas } = await probe(e);
    return { cliente: e.slug, dominio: e.dominio, plano: e.plano, estado: e.estado, criadoEm: e.criadoEm, saude, metricas };
  }));
  return res.json({ ativo: !!process.env.RESELLER_PANEL_DIR, clientes: rows, pedidos: await readRequests() });
};

// POST /revenda/clientes { cliente, email, nome, plano } · POST /revenda/clientes/:cliente/suspender | /reativar
const ask = (acao: RequestAction) => async (req: Request, res: Response): Promise<Response> => {
  const b = req.body || {};
  const id = await writeRequest({
    acao,
    cliente: String(acao === "criar" ? b.cliente || "" : req.params.cliente || ""),
    email: b.email,
    nome: b.nome,
    plano: b.plano,
    por: String((req.user as any)?.id || "")
  });
  return res.status(202).json({ pedido: id, aviso: "Pedido registrado: o servidor executa em até um minuto." });
};
export const create = ask("criar");
export const suspend = ask("suspender");
export const reactivate = ask("reativar");
