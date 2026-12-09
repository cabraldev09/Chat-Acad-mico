import { Request, Response } from "express";

import AppError from "../errors/AppError";
import { isSalesInstall, keepers, overview } from "../services/ProspectServices/Prospect";

// "Prospecção" (only the installation Ingressa Vendas: INSTALL_KIND=ingressa_vendas; elsewhere 404, the screen does not exist)
const only = (): void => { if (!isSalesInstall()) throw new AppError("ERR_NOT_FOUND", 404); };

// GET /prospeccao: what is ready, what is missing and the results (counts only)
export const show = async (_req: Request, res: Response): Promise<Response> => { only(); return res.json(await overview()); };

// GET /prospeccao/mantenedores?stageId=&page=: the keepers of the funnel Mantenedores and the next demonstrations
export const list = async (req: Request, res: Response): Promise<Response> => { only(); return res.json(await keepers(req.query as any)); };

// POST /prospeccao/preparar (administration): the funnel, the fields, the agent (off) and its knowledge, once; sends nothing
export const prepare = async (_req: Request, res: Response): Promise<Response> => {
  only();
  const { seedIngressaVendas } = await import("../services/SystemServices/IngressaVendas");
  const out = await seedIngressaVendas().catch(err => {
    // the agent speaks for the company: without it configured, nothing is made
    if (/empresa/i.test(String(err?.message || ""))) throw new AppError("ERR_PROSPECT_COMPANY", 409);
    throw err;
  });
  return res.json({ criados: out.created, ...(await overview()) });
};
