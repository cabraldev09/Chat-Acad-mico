import express, { NextFunction, Request, Response } from "express";

import { makeThrottle } from "../helpers/RateWindow";
import { countClick, publicCapture, publicLinks, submitCapture } from "../services/MarketingServices/PoloPages";

// The public pages of a polo (the pages live in the site: /p/<endereço> and /l/<endereço>). No login. Mounted in app.ts with the
// publicLimiter; a page switched off (or of an inactive polo) answers 404, as if it did not exist.
const router = express.Router();

// per IP: a few submissions in 10 minutes; clicks are counted at most 30 per 10 minutes per IP (the rest is answered, not counted)
const sends = makeThrottle(Number(process.env.POLO_PAGE_IP_MAX) || 6, 600000);
const clicks = makeThrottle(30, 600000);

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
  const out = await submitCapture(req.params.slug, req.body || {});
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

export default router;
