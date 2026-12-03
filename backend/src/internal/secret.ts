import { createHash, timingSafeEqual } from "crypto";
import { NextFunction, Request, Response } from "express";

import { MIN_SECRET_LENGTH } from "../config/appRole";

// O segredo que os dois contêineres (api e whatsapp) usam entre si. Nunca vai para log, resposta ou erro.
export const INTERNAL_HEADER = "x-internal-secret";

export const internalSecret = (): string => String(process.env.INTERNAL_API_SECRET || "");
export const secretIsValid = (value: string | undefined | null): boolean => String(value || "").length >= MIN_SECRET_LENGTH;

// compara pelo resumo dos dois lados: tempo constante, também quando os tamanhos são diferentes; vazio nunca confere
export const safeEqual = (a: string, b: string): boolean => {
  if (typeof a !== "string" || typeof b !== "string" || !a || !b) return false;
  return timingSafeEqual(createHash("sha256").update(a).digest(), createHash("sha256").update(b).digest());
};

// o servidor interno recusa tudo que não traz o segredo: 401 e nada mais
export const requireInternalSecret = (req: Request, res: Response, next: NextFunction): void => {
  const mine = internalSecret();
  if (!secretIsValid(mine) || !safeEqual(String(req.headers[INTERNAL_HEADER] || ""), mine)) {
    res.status(401).json({ error: "ERR_INTERNAL_UNAUTHORIZED" });
    return;
  }
  next();
};
