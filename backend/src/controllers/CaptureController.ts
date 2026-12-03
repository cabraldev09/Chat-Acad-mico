import { Request, Response } from "express";

import AppError from "../errors/AppError";
import { capiView, readCapiConfig, saveCapi, sendTestEvent, eventView } from "../services/MarketingServices/MetaConversions";
import { magnetView, saveMagnet } from "../services/MarketingServices/LeadMagnet";

// Configurações > Captação, the administrator's alone (routes/captureRoutes.ts): the Meta Conversions API (dataset id, sealed token,
// switch, test event, last events) and the public page of the analysis (switch, daily cap, confirmation template).

export const showCapi = async (_req: Request, res: Response): Promise<Response> => res.json(await capiView());

export const updateCapi = async (req: Request, res: Response): Promise<Response> => {
  const b = req.body || {};
  if (b.datasetId !== undefined && b.datasetId !== "" && !/^\d{5,25}$/.test(String(b.datasetId).trim())) throw new AppError("ERR_CAPI_DATASET_INVALID", 400);
  if (typeof b.token === "string" && b.token.trim() && b.token.trim().length < 20 && !b.token.includes("•")) throw new AppError("ERR_CAPI_TOKEN_INVALID", 400);
  await saveCapi({ enabled: b.enabled, datasetId: b.datasetId, token: b.token });
  // switched on without the two values: it stays saved, and the screen says it is not ready (nothing goes out)
  return res.json(await capiView());
};

export const testCapi = async (req: Request, res: Response): Promise<Response> => {
  const code = String((req.body || {}).testEventCode || "").trim();
  if (!/^[A-Za-z0-9_-]{3,40}$/.test(code)) throw new AppError("ERR_CAPI_TEST_CODE_INVALID", 400);
  const cfg = await readCapiConfig();
  if (!cfg.datasetId || !cfg.token) throw new AppError("ERR_CAPI_NOT_CONFIGURED", 400);
  const row = await sendTestEvent(code);
  return res.json(eventView(row));
};

export const showMagnet = async (_req: Request, res: Response): Promise<Response> => res.json(await magnetView());

export const updateMagnet = async (req: Request, res: Response): Promise<Response> => {
  const b = req.body || {};
  await saveMagnet({ enabled: b.enabled, dailyCap: b.dailyCap, template: b.template, templateLanguage: b.templateLanguage });
  return res.json(await magnetView());
};
