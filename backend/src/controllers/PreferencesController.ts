import { Request, Response } from "express";
import { cleanQueues } from "../services/CrmServices/Stale";

import AppError from "../errors/AppError";
import User from "../models/User";
import { companyWelcome } from "../helpers/OnboardingWelcome";

const parse = (raw: string | null | undefined): Record<string, any> => {
  try {
    const v = raw ? JSON.parse(raw) : {};
    return v && typeof v === "object" ? v : {};
  } catch (e) {
    return {};
  }
};

// Keeps only what the app knows how to use, so a stored value can never grow without limit.
const cleanSound = (input: any) => {
  const contacts: Record<string, string> = {};
  Object.keys(input?.contacts || {})
    .slice(0, 2000)
    .forEach(id => {
      const v = input.contacts[id];
      if (/^\d+$/.test(id) && (v === "alert" || v === "mute")) contacts[id] = v;
    });
  return {
    mode: input?.mode === "alerts" ? "alerts" : "all",
    popup: input?.popup !== false,
    contacts
  };
};

// the keys of the help tips the person dismissed ("não mostrar de novo", ESP-025 T01): short known-looking keys only, no repeats, at most 40
export const cleanHelpKeys = (input: any): string[] => (Array.isArray(input) ? [...new Set(input.filter((k: any) => typeof k === "string" && /^[a-z0-9_-]{1,40}$/.test(k)))].slice(0, 40) as string[] : []);

export const show = async (req: Request, res: Response): Promise<Response> => {
  const user = await User.findByPk(req.user.id, { attributes: ["id", "preferences", "acceptsNewTickets", "maxOpenTickets"] });
  if (!user) throw new AppError("ERR_NO_PERMISSION", 403);
  return res.json({ ...parse(user.preferences), companyWelcome: await companyWelcome(), availability: { acceptsNewTickets: user.acceptsNewTickets, maxOpenTickets: user.maxOpenTickets } });
};

export const update = async (req: Request, res: Response): Promise<Response> => {
  const user = await User.findByPk(req.user.id, { attributes: ["id", "preferences", "acceptsNewTickets", "maxOpenTickets"] });
  if (!user) throw new AppError("ERR_NO_PERMISSION", 403);
  const current = parse(user.preferences);
  if (req.body && req.body.sound !== undefined) current.sound = cleanSound(req.body.sound);
  // the tutor's own welcome text for a newly enrolled student (empty: the text of the company)
  if (typeof req.body?.welcomeTemplate === "string") {
    const text = req.body.welcomeTemplate.trim().slice(0, 1500);
    if (text) current.welcomeTemplate = text; else delete current.welcomeTemplate;
  }
  // the blocks of the Painel do CRM the person hid (short known-looking keys only)
  if (Array.isArray(req.body?.panelHidden)) {
    current.panelHidden = [...new Set(req.body.panelHidden.map((k: any) => String(k)).filter((k: string) => /^[a-z_-]{1,40}$/.test(k)))].slice(0, 30);
  }
  // the person's own saved queues of the board ("Filas"): known filters only, a short name, at most 20
  if (Array.isArray(req.body?.savedFilters)) current.savedFilters = cleanQueues(req.body.savedFilters, 20);
  // "Comece aqui" taken out of the side menu by the person (the screen stays reachable and can bring it back)
  if (typeof req.body?.gettingStartedHidden === "boolean") current.gettingStartedHidden = req.body.gettingStartedHidden;
  // "fazer depois" of the polos at the first access of the administrator (the assistant stops opening by itself; "Comece aqui" keeps asking)
  if (typeof req.body?.polosSetupLater === "boolean") current.polosSetupLater = req.body.polosSetupLater;
  // the help tips (one per screen) the person asked not to see again
  if (Array.isArray(req.body?.helpDismissed)) current.helpDismissed = cleanHelpKeys(req.body.helpDismissed);
  if (typeof req.body?.acceptsNewTickets === "boolean") await user.update({ acceptsNewTickets: req.body.acceptsNewTickets });
  await user.update({ preferences: JSON.stringify(current) });
  return res.json({ ...current, availability: { acceptsNewTickets: user.acceptsNewTickets, maxOpenTickets: user.maxOpenTickets } });
};
