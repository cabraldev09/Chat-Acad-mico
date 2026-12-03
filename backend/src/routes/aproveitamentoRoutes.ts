import express, { NextFunction, Request, Response } from "express";
import multer from "multer";

import { getSetting } from "../helpers/AppSettings";
import { normalizePhone } from "../helpers/Phone";
import { makeThrottle } from "../helpers/RateWindow";
import {
  CONSENT_TEXT, MAX_FILE_BYTES, capReached, isPdfBytes, magnetCourses, phoneHash, readMagnetConfig, submitMagnet
} from "../services/MarketingServices/LeadMagnet";

// The public page "Descubra quantas matérias você aproveita" (/aproveitamento on the site). No login. While the page is off (the
// default) every route answers 404, as if it did not exist. Mounted in app.ts with the publicLimiter.
const router = express.Router();

// per IP: a few submissions an hour (each one reads a PDF)
const throttled = makeThrottle(Number(process.env.APROVEITAMENTO_IP_MAX) || 5, 3600000);
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: MAX_FILE_BYTES, files: 1, fields: 20, fieldSize: 4096 } });

const OFF = { error: "Página indisponível" };

const isOn = async (_req: Request, res: Response, next: NextFunction) => {
  if (!(await readMagnetConfig()).enabled) return res.status(404).json(OFF);
  return next();
};

const perIp = (req: Request, res: Response, next: NextFunction) => {
  if (throttled(req.ip || "")) return res.status(429).json({ error: "Muitas tentativas. Aguarde um pouco e tente de novo." });
  return next();
};

// the file, read in memory: too big or more than one is refused with a clear message
const takeFile = (req: Request, res: Response, next: NextFunction) =>
  upload.single("file")(req, res, (err: any) => {
    if (!err) return next();
    if (err.code === "LIMIT_FILE_SIZE") return res.status(413).json({ error: `O arquivo passa de ${MAX_FILE_BYTES / 1024 / 1024} MB.` });
    return res.status(400).json({ error: "Envie um único arquivo PDF." });
  });

router.get("/", isOn, async (_req: Request, res: Response) => {
  res.json({
    courses: await magnetCourses(),
    consent: CONSENT_TEXT,
    color: await getSetting("crm_form_color", "#0B4279"),
    maxFileMb: MAX_FILE_BYTES / 1024 / 1024
  });
});

const clip = (v: any, n = 120) => (v ? String(v).trim().slice(0, n) : undefined);

router.post("/", isOn, perIp, takeFile, async (req: Request, res: Response) => {
  const b = req.body || {};
  // honeypot: a robot fills the hidden field; it is told everything went well
  if (b.website) return res.json({ message: "Recebido" });
  const name = String(b.name || "").trim();
  if (name.length < 2) return res.status(400).json({ error: "Informe seu nome." });
  const phone = normalizePhone(b.phone);
  if (!phone || phone.length < 12) return res.status(400).json({ error: "Informe um WhatsApp válido com DDD." });
  if (!Number(b.courseId)) return res.status(400).json({ error: "Escolha o curso que você quer fazer." });
  if (String(b.consent) !== "true") return res.status(400).json({ error: "É preciso aceitar o uso dos dados para a análise." });
  const file = (req as any).file as Express.Multer.File | undefined;
  if (!file || !file.buffer || !file.buffer.length) return res.status(400).json({ error: "Envie o histórico em PDF." });
  if (!isPdfBytes(file.buffer)) return res.status(400).json({ error: "O arquivo precisa ser um PDF." });
  const cfg = await readMagnetConfig();
  const cap = await capReached(phoneHash(phone), cfg);
  if (cap === "phone") return res.status(429).json({ error: "Este WhatsApp já enviou o histórico hoje. Um consultor vai falar com você." });
  if (cap === "total") return res.status(429).json({ error: "Recebemos muitos pedidos hoje. Tente de novo amanhã." });
  try {
    const out = await submitMagnet({
      name, phone, courseId: Number(b.courseId), institution: clip(b.institution),
      utmSource: clip(b.utm_source), utmMedium: clip(b.utm_medium), utmCampaign: clip(b.utm_campaign),
      file: file.buffer, fileName: clip(file.originalname, 200) || "historico.pdf"
    });
    return res.json({
      message: out.status === "analyzed"
        ? "Recebemos seu histórico! Um consultor confere a análise e envia o resultado pelo seu WhatsApp."
        : "Recebemos seus dados! Não conseguimos ler este PDF automaticamente: um consultor vai falar com você pelo WhatsApp."
    });
  } catch (err) {
    if ((err as any)?.message === "ERR_MAGNET_COURSE") return res.status(400).json({ error: "Este curso não está disponível." });
    throw err;
  }
});

export default router;
