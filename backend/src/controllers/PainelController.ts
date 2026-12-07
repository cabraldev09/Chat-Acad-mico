import { Request, Response } from "express";

import { logger } from "../utils/logger";
import { activities, attendance, exportCsv, viewerOf } from "../services/PainelServices/Painel";

// T03, o painel (tela /painel, chave ui_v2_dashboard). Cada pessoa lê só o seu escopo (services/PainelServices/Painel.ts).
export const atendimento = async (req: Request, res: Response): Promise<Response> => res.json(await attendance(viewerOf(req.user), req.query));

export const atividades = async (req: Request, res: Response): Promise<Response> => res.json(await activities(viewerOf(req.user), req.query));

// só o administrador (isSystemAdmin na rota); a planilha só tem números agregados, e cada exportação fica registrada no log, sem dado pessoal
export const exportar = async (req: Request, res: Response): Promise<void> => {
  const file = await exportCsv(viewerOf(req.user), req.query);
  logger.info(`Painel exportado pelo usuário ${req.user.id}: ${req.query.aba === "atividades" ? "atividades" : "atendimento"}`);
  res.setHeader("Content-Type", "text/csv; charset=utf-8");
  res.setHeader("Content-Disposition", `attachment; filename="${file.name}"`);
  res.send(file.body);
};
