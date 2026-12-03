import axios from "axios";

import AppError from "../../errors/AppError";
import { logger } from "../../utils/logger";
import { renderPages, visionMaxPages } from "../../analysis/services/pdf/vision";
import { anthropicAccess, openaiAccess } from "./Keys";
import { withGlobalReservation } from "./Budget";
import { logUsage, priceOf } from "./Usage";

// A PDF of the knowledge base that has no text (scanned, or the letters saved as shapes) is read by the AI like a person reads it: each
// page goes as a picture to the vision model (the same model and key as the curricular analysis: Anthropic first, else OpenAI), at most
// `ai_vision_max_pages` pages (6 by default), inside the daily caps of the AI (reserved before each page, written to the usage after).
// The text that comes back goes through the same path as a PDF with text (passages, search). A CPF printed on it is masked before it is
// stored: the base is read by the agents and sent to the search by meaning, and a CPF never belongs there.

const ANTHROPIC_URL = (): string => process.env.ANTHROPIC_API_URL || "https://api.anthropic.com";
const OPENAI_URL = (): string => process.env.OPENAI_API_URL || "https://api.openai.com";
const MODEL = (): string => process.env.ANALYSIS_VISION_MODEL || "claude-sonnet-5-5";
const OPENAI_MODEL = (): string => process.env.ANALYSIS_VISION_OPENAI_MODEL || "gpt-4o";
const MAX_OUT = 4000;
// a page as a picture is about 1.600 tokens in
const PAGE_TOKENS = 1600 + 400;

const INSTRUCTION =
  "Transcreva todo o texto desta página de documento, na ordem de leitura, sem resumir, sem traduzir e sem comentar. " +
  "Mantenha títulos em linhas próprias e tabelas como linhas de texto com as colunas separadas por \" | \". " +
  "Se a página não tiver texto, responda só: [página sem texto].";

export const maskCpfs = (text: string): string => String(text || "").replace(/\b\d{3}\.?\d{3}\.?\d{3}-?\d{2}\b/g, "[cpf]");

const readPage = async (page: Buffer | null, whole: Buffer, keys: { anthropic: string; openai: string }): Promise<string> => {
  const model = keys.anthropic ? MODEL() : OPENAI_MODEL();
  const price = await priceOf(model);
  const inTokens = page ? PAGE_TOKENS : Math.ceil(whole.length / 3000) * 1600 + 400;
  const usd = price ? (inTokens * price.in + MAX_OUT * price.out) / 1e6 : 0;
  try {
    return await withGlobalReservation(inTokens + MAX_OUT, usd, async () => {
      if (keys.anthropic) {
        const part = page
          ? { type: "image", source: { type: "base64", media_type: "image/png", data: page.toString("base64") } }
          : { type: "document", source: { type: "base64", media_type: "application/pdf", data: whole.toString("base64") } };
        const { data } = await axios.post(
          `${ANTHROPIC_URL()}/v1/messages`,
          { model, max_tokens: MAX_OUT, messages: [{ role: "user", content: [part, { type: "text", text: INSTRUCTION }] }] },
          { headers: { "x-api-key": keys.anthropic, "anthropic-version": "2023-06-01", "content-type": "application/json" }, timeout: 120000, maxBodyLength: Infinity }
        );
        await logUsage({ model, kind: "reading", usage: data?.usage }).catch(() => undefined);
        return (data?.content || []).filter((b: any) => b.type === "text").map((b: any) => b.text).join("\n");
      }
      const part = page
        ? { type: "image_url", image_url: { url: `data:image/png;base64,${page.toString("base64")}`, detail: "high" } }
        : { type: "file", file: { filename: "documento.pdf", file_data: `data:application/pdf;base64,${whole.toString("base64")}` } };
      const { data } = await axios.post(
        `${OPENAI_URL()}/v1/chat/completions`,
        { model, max_tokens: MAX_OUT, temperature: 0, messages: [{ role: "user", content: [part, { type: "text", text: INSTRUCTION }] }] },
        { headers: { Authorization: `Bearer ${keys.openai}`, "content-type": "application/json" }, timeout: 120000, maxBodyLength: Infinity }
      );
      await logUsage({ model, kind: "reading", usage: data?.usage }).catch(() => undefined);
      return String(data?.choices?.[0]?.message?.content || "");
    });
  } catch (err) {
    if ((err as Error)?.message === "ERR_AI_TOKEN_CAP") throw new AppError("ERR_KB_SCANNED_CAP", 429);
    const status = Number((err as any)?.response?.status || 0);
    logger.warn(`Base de conhecimento: leitura do PDF sem texto falhou (${status || "sem resposta"})`);
    throw new AppError("ERR_KB_SCANNED_FAILED", 502);
  }
};

// the text of a PDF with no text layer; `pageCount` comes from the reader that found no text
export const readScannedPdf = async (bytes: Buffer, pageCount: number): Promise<string> => {
  const maxPages = await visionMaxPages();
  if (pageCount > maxPages) throw new AppError("ERR_KB_SCANNED_TOO_MANY_PAGES", 400);
  const anthropic = (await anthropicAccess()).apiKey;
  const openai = anthropic ? "" : (await openaiAccess()).apiKey;
  if (!anthropic && !openai) throw new AppError("ERR_KB_SCANNED_NO_KEY", 400);
  const keys = { anthropic, openai };
  const pages = await renderPages(bytes);
  const texts: string[] = [];
  if (pages && pages.length) {
    // one page at a time: a cap reached in the middle stops the reading instead of paying for pages that will not be used
    for (const page of pages.slice(0, maxPages)) {
      // eslint-disable-next-line no-await-in-loop
      texts.push(await readPage(page, bytes, keys));
    }
  } else {
    texts.push(await readPage(null, bytes, keys));
  }
  return maskCpfs(texts.map(t => t.replace(/\[página sem texto\]/g, "").trim()).filter(Boolean).join("\n\n"));
};
