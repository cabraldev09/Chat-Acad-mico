import { createHash } from "crypto";

import AppError from "../../errors/AppError";
import { getSetting, setSetting } from "../../helpers/AppSettings";

// ESP-021 2C, item 4: the pace of the slips on each QR number of a tutor (anti-block). The defaults are a conservative estimate (the real
// safe limits of WhatsApp are not public). Every value has a floor and a ceiling; outside them the administrator gets 400.
export interface QrPace {
  gapMinS: number; gapMaxS: number; dailyLimit: number; hourlyLimit: number; pauseAfterFailures: number;
  // days of the week (0 = Sunday) and the window, in the company's time zone
  days: number[]; start: string; end: string;
}
export const DEFAULT_PACE: QrPace = { gapMinS: 45, gapMaxS: 120, dailyLimit: 60, hourlyLimit: 15, pauseAfterFailures: 3, days: [1, 2, 3, 4, 5], start: "09:00", end: "18:00" };
const KEY = "billets_qr_pace";

const intIn = (v: unknown, min: number, max: number, code: string): number => {
  const n = Number(v);
  if (!Number.isInteger(n) || n < min || n > max) throw new AppError(code, 400, { min, max });
  return n;
};
const hhmm = (v: unknown): string => {
  const t = String(v ?? "").trim();
  if (!/^([01][0-9]|2[0-3]):[0-5][0-9]$/.test(t)) throw new AppError("ERR_BILLET_QR_HOURS", 400);
  return t;
};

// pure: the input checked against the limits of the ESP (gap 30–600 s with min < max; day 10–150; hour 5–30; failures 2–10)
export const cleanPace = (input: any, base: QrPace = DEFAULT_PACE): QrPace => {
  const v = { ...base, ...(input && typeof input === "object" ? input : {}) };
  const out: QrPace = {
    gapMinS: intIn(v.gapMinS, 30, 600, "ERR_BILLET_QR_GAP"),
    gapMaxS: intIn(v.gapMaxS, 30, 600, "ERR_BILLET_QR_GAP"),
    dailyLimit: intIn(v.dailyLimit, 10, 150, "ERR_BILLET_QR_DAILY"),
    hourlyLimit: intIn(v.hourlyLimit, 5, 30, "ERR_BILLET_QR_HOURLY"),
    pauseAfterFailures: intIn(v.pauseAfterFailures, 2, 10, "ERR_BILLET_QR_FAILURES"),
    days: Array.isArray(v.days) ? ([...new Set((v.days as unknown[]).map(Number))] as number[]).filter(d => Number.isInteger(d) && d >= 0 && d <= 6).sort() : [],
    start: hhmm(v.start),
    end: hhmm(v.end)
  };
  if (out.gapMinS >= out.gapMaxS) throw new AppError("ERR_BILLET_QR_GAP", 400, { min: 30, max: 600 });
  if (!out.days.length) throw new AppError("ERR_BILLET_QR_HOURS", 400);
  if (out.start >= out.end) throw new AppError("ERR_BILLET_QR_HOURS", 400);
  return out;
};

export const qrPace = async (): Promise<QrPace> => {
  try {
    const raw = await getSetting(KEY, "");
    return raw ? cleanPace(JSON.parse(raw)) : DEFAULT_PACE;
  } catch (e) {
    return DEFAULT_PACE;
  }
};
export const saveQrPace = async (input: unknown): Promise<QrPace> => {
  const pace = cleanPace(input, await qrPace());
  await setSetting(KEY, JSON.stringify(pace));
  return pace;
};

// ---- item 3: the 3 to 5 variants of the text of the slip on the QR number (only greeting and order of sentences change). Approved with
// the batch (they enter its contentHash); one is drawn per student. The same rules of content of the templates: a neutral first line,
// no CPF, RGM or digitable line (no 8 digits or more in a row), only the known variables, no invisible characters.
const VARIANTS_KEY = "billets_qr_variants";
export const VARIABLES = ["nome", "mes", "valor", "vencimento", "polo"] as const;
const ALARM = /(d[eé]bito|atras|vencid|d[ií]vida|cobran[cç]a|inadimpl|protesto|negativ)/i;
// zero-width and other invisible characters (never used to dodge a filter)
const INVISIBLE = /[​-‏‪-‮⁠-⁤﻿­]/;

export const DRAFT_VARIANTS = [
  "Olá, {{nome}}! Tudo bem?\nSeu tutor está enviando, por este número que já conversa com você, o boleto de {{mes}} do polo {{polo}}: {{valor}}, com vencimento em {{vencimento}}.\nAntes de pagar, confira no app do seu banco se o beneficiário é a instituição.",
  "Oi, {{nome}}, tudo certo?\nAqui é do seu tutor, no número que você já conhece. Segue o boleto de {{mes}} ({{valor}}), que vence em {{vencimento}}.\nNa hora de pagar, confira o beneficiário no app do banco.",
  "Bom dia, {{nome}}!\nSegue o boleto de {{mes}} do polo {{polo}}, enviado pelo seu tutor neste número que já conversa com você. Valor: {{valor}}. Vencimento: {{vencimento}}.\nConfira o beneficiário no app do seu banco antes de pagar."
];

// pure: the reason a variant cannot be saved (a code), or null
export const variantProblem = (text: unknown): string | null => {
  const t = String(text ?? "");
  if (!t.trim() || t.length > 1000) return "tamanho";
  if (INVISIBLE.test(t)) return "caractere_invisivel";
  if (/[0-9]{8,}/.test(t)) return "numero_longo";
  const first = t.split("\n")[0];
  if (ALARM.test(first)) return "primeira_linha";
  const vars = [...t.matchAll(/\{\{\s*([^}]*?)\s*\}\}/g)].map(m => m[1]);
  if (vars.some(v => !(VARIABLES as readonly string[]).includes(v))) return "variavel";
  return null;
};

export const qrVariants = async (): Promise<string[]> => {
  try {
    const raw = await getSetting(VARIANTS_KEY, "");
    const list = raw ? JSON.parse(raw) : DRAFT_VARIANTS;
    return Array.isArray(list) && list.length ? list.map(String) : DRAFT_VARIANTS;
  } catch (e) {
    return DRAFT_VARIANTS;
  }
};
export const saveQrVariants = async (input: unknown): Promise<string[]> => {
  if (!Array.isArray(input) || input.length < 3 || input.length > 5) throw new AppError("ERR_BILLET_QR_VARIANTS_COUNT", 400);
  const list = input.map(v => String(v ?? "").replace(/\r\n?/g, "\n").trim());
  list.forEach((v, i) => {
    const problem = variantProblem(v);
    if (problem) throw new AppError("ERR_BILLET_QR_VARIANT", 400, { index: i, problem });
  });
  await setSetting(VARIANTS_KEY, JSON.stringify(list));
  // the batches that saw other variants are read again: an approved one goes back to "rascunho" (criterion 65)
  const { openBatchesChanged } = await import("./Batch");
  await openBatchesChanged(null, "as variantes do texto do QR mudaram");
  return list;
};
export const variantsHash = (list: string[]): string => createHash("sha256").update(JSON.stringify(list)).digest("hex");

// pure: the text of one variant with the values of one student
export const fillVariant = (text: string, v: { nome: string; mes: string; valor: string; vencimento: string; polo: string }): string =>
  text.replace(/\{\{\s*([a-z]+)\s*\}\}/g, (_m, k) => String((v as any)[k] ?? ""));
