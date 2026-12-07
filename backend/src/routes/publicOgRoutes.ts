import express, { Request, Response } from "express";

import { previewOf, renderPreview, universityLogoById } from "../services/MarketingServices/PublicPagePreview";

// The link previews of the public pages (/p, /l, /curso of the site): see MarketingServices/PublicPagePreview. Public, read only, mounted in
// app.ts with the publicLimiter. The Vercel sends here only the readers of link previews (frontend/vercel.json).
const router = express.Router();

const htmlHeaders = (res: Response): void => {
  res.setHeader("Content-Type", "text/html; charset=utf-8");
  res.setHeader("X-Content-Type-Options", "nosniff");
  // no script, no style, no frame: only text, tags and the address of the image
  res.setHeader("Content-Security-Policy", "default-src 'none'; img-src https: data:; base-uri 'none'; form-action 'none'; frame-ancestors 'none'");
  res.setHeader("Cache-Control", "public, max-age=600");
};

// the logo of a university, for the image of the preview (only PNG, JPEG or WebP); 404 without one
router.get("/universidade/:id/logo", async (req: Request, res: Response) => {
  const found = await universityLogoById(req.params.id);
  if (!found) return res.status(404).json({ error: "Imagem indisponível" });
  res.setHeader("Content-Type", found.type);
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Content-Security-Policy", "default-src 'none'; sandbox");
  res.setHeader("Cache-Control", "public, max-age=86400");
  return res.sendFile(found.file);
});

router.get("/:kind/:slug", async (req: Request, res: Response) => {
  const preview = await previewOf(req.params.kind, req.params.slug);
  htmlHeaders(res);
  return res.status(preview ? 200 : 404).send(renderPreview(preview));
});

export default router;
