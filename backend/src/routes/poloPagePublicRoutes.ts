import express, { NextFunction, Request, Response } from "express";

import { makeThrottle } from "../helpers/RateWindow";
import { countClick, countVisit, coverFileOf, publicCapture, publicLinks, submitCapture } from "../services/MarketingServices/PoloPages";

// The public pages of a polo (the pages live in the site: /p/<endereço> and /l/<endereço>). No login. Mounted in app.ts with the
// publicLimiter; a page switched off (or of an inactive polo) answers 404, as if it did not exist.
const router = express.Router();

// per IP: a few submissions in 10 minutes; clicks are counted at most 30 per 10 minutes per IP (the rest is answered, not counted)
const sends = makeThrottle(Number(process.env.POLO_PAGE_IP_MAX) || 6, 600000);
const clicks = makeThrottle(30, 600000);
// visits: at most 10 counted per 10 minutes per IP (a reload does not inflate the number much; nothing about the visitor is stored)
const visits = makeThrottle(10, 600000);

const OFF = { error: "Página indisponível" };

const perIp = (req: Request, res: Response, next: NextFunction) => {
  if (sends(req.ip || "")) return res.status(429).json({ error: "Muitas tentativas. Aguarde alguns minutos e tente de novo." });
  return next();
};

router.get("/:slug/captura", async (req: Request, res: Response) => {
  const data = await publicCapture(req.params.slug);
  return data ? res.json(data) : res.status(404).json(OFF);
});

router.post("/:slug/captura", perIp, express.json({ limit: "16kb" }), async (req: Request, res: Response) => {
  const out = await submitCapture(req.params.slug, req.body || {}, { userAgent: req.get("user-agent") || null });
  return res.status(out.status).json(out.error ? { error: out.error } : { message: out.message });
});

router.get("/:slug/links", async (req: Request, res: Response) => {
  const data = await publicLinks(req.params.slug);
  return data ? res.json(data) : res.status(404).json(OFF);
});

// the click of a link (sent by the browser as a beacon, with no body): only a counter
router.post("/:slug/links/:linkId/clique", async (req: Request, res: Response) => {
  if (!clicks(req.ip || "")) await countClick(req.params.slug, req.params.linkId);
  return res.status(204).send();
});

// one visit of the capture page (a beacon with no body): only a counter
router.post("/:slug/visita", async (req: Request, res: Response) => {
  if (!visits(req.ip || "")) await countVisit(req.params.slug);
  return res.status(204).send();
});

// the cover photo of the page (no login, like the logo of the company): only PNG, JPEG or WebP saved by the editor
router.get("/:slug/capa", async (req: Request, res: Response) => {
  const found = await coverFileOf(req.params.slug);
  if (!found) return res.status(404).json(OFF);
  res.setHeader("Content-Type", found.type);
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Content-Security-Policy", "default-src 'none'; sandbox");
  res.setHeader("Cache-Control", "public, max-age=86400");
  return res.sendFile(found.file);
});

export default router;
