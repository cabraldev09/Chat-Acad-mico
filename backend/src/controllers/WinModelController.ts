import { Request, Response } from "express";

import { getSetting, setSetting } from "../helpers/AppSettings";
import { runWinModel, winModelStatus } from "../services/CrmServices/WinModel";

// Onda 4: the chance of enrollment and the hot-lead notices. The management reads the state and turns them on and off; running the
// model now (instead of waiting for the next morning) is the administration's.
export const hotAlertsEnabled = async (): Promise<boolean> => (await getSetting("crm_hot_alerts", "true")) !== "false";

export const status = async (_req: Request, res: Response): Promise<Response> =>
  res.json({ ...(await winModelStatus()), hotAlerts: await hotAlertsEnabled() });

export const save = async (req: Request, res: Response): Promise<Response> => {
  const b = req.body || {};
  if (typeof b.enabled === "boolean") await setSetting("crm_win_model_enabled", b.enabled ? "true" : "false");
  if (typeof b.hotAlerts === "boolean") await setSetting("crm_hot_alerts", b.hotAlerts ? "true" : "false");
  // turned off: the numbers go away now (turned on: they come with the next round, or "Calcular agora")
  if (b.enabled === false) await runWinModel();
  return res.json({ ...(await winModelStatus()), hotAlerts: await hotAlertsEnabled() });
};

export const run = async (_req: Request, res: Response): Promise<Response> => {
  const { scored } = await runWinModel();
  return res.json({ ...(await winModelStatus()), hotAlerts: await hotAlertsEnabled(), scored });
};
