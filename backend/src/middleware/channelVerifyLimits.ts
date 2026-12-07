import { Request, RequestHandler } from "express";

import rateLimit from "./rateLimit";

// T02 "Verificar": each check calls the provider from our server, so every person of the management has two ceilings: a few per minute and a
// number per day (in memory: a restart of the API starts the count again).
export const VERIFY_PER_MINUTE = 20;
export const VERIFY_PER_DAY = 200;

const byUser = (prefix: string) => (req: Request) => `${prefix}:${(req as any).user?.id || req.ip}`;

const channelVerifyLimits = (): RequestHandler[] => [
  rateLimit({ windowMs: 60000, max: VERIFY_PER_MINUTE, key: byUser("chverify") }),
  rateLimit({ windowMs: 24 * 60 * 60000, max: VERIFY_PER_DAY, key: byUser("chverify-dia") })
];

export default channelVerifyLimits;
