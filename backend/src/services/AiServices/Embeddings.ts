import axios from "axios";
import { Op, QueryTypes } from "sequelize";

import sequelize from "../../database";
import { getSetting } from "../../helpers/AppSettings";
import KbChunk from "../../models/KbChunk";
import { logger } from "../../utils/logger";
import { maskPii } from "./ChatExport";
import { decodeEmbedding, encodeEmbedding, nearest } from "./EmbeddingRank";

// Search by meaning in the knowledge base (OpenAI embeddings). Every passage of a document gets its embedding when the document is
// saved (and a background job reads the old ones, a few at a time); a question is turned into an embedding and compared with the
// passages of the agent in Node (the database has no pgvector). Without the OpenAI key, with the switch off (ai_kb_semantic = "0") or
// with the daily AI caps reached, nothing is sent and the search stays by words.
// What goes to OpenAI: the passages of the base (institutional texts) and the question of the person with CPF, e-mail and phone masked.

export const EMBEDDING_MODEL = process.env.OPENAI_EMBEDDING_MODEL || "text-embedding-3-small";
export const EMBEDDING_DIMENSIONS = 512;
const OPENAI_URL = (): string => process.env.OPENAI_API_URL || "https://api.openai.com";
// passages sent in one call (and read by the background job per round)
export const BATCH = 50;

const enabled = async (): Promise<boolean> => (await getSetting("ai_kb_semantic", "1")) !== "0";

const keyOf = async (): Promise<string> => (await import("./Transcribe")).openaiKey();

// one call to OpenAI for several texts, inside the daily caps (reserved before, usage written after)
export const embedTexts = async (texts: string[], apiKey: string): Promise<number[][]> => {
  const input = texts.map(t => String(t || "").slice(0, 6000) || " ");
  const { withGlobalReservation } = await import("./Budget");
  const { logUsage, priceOf } = await import("./Usage");
  // about 3 characters a token for Portuguese: a bound above the real count
  const tokens = Math.ceil(input.reduce((n, t) => n + t.length, 0) / 3) + 16;
  const price = await priceOf(EMBEDDING_MODEL);
  const usd = price ? (tokens * price.in) / 1e6 : 0;
  return withGlobalReservation(tokens, usd, async () => {
    const { data } = await axios.post(
      `${OPENAI_URL()}/v1/embeddings`,
      { model: EMBEDDING_MODEL, input, dimensions: EMBEDDING_DIMENSIONS },
      { headers: { Authorization: `Bearer ${apiKey}`, "content-type": "application/json" }, timeout: texts.length > 1 ? 30000 : 6000 }
    );
    await logUsage({ model: EMBEDDING_MODEL, kind: "reading", usage: data?.usage }).catch(() => undefined);
    const rows = Array.isArray(data?.data) ? [...data.data].sort((a: any, b: any) => a.index - b.index) : [];
    if (rows.length !== input.length) throw new Error("embeddings: answer of the wrong size");
    return rows.map((r: any) => r.embedding as number[]);
  });
};

// the passages of the documents that still have no embedding (all of the base, or only some documents)
export const embedPendingChunks = async (opts: { documentIds?: number[]; limit?: number } = {}): Promise<number> => {
  if (!(await enabled())) return 0;
  const apiKey = await keyOf();
  if (!apiKey) return 0;
  const where: any = { embedding: { [Op.is]: null } };
  if (opts.documentIds) where.documentId = opts.documentIds;
  let done = 0;
  const limit = opts.limit ?? BATCH;
  while (done < limit) {
    // eslint-disable-next-line no-await-in-loop
    const chunks = await KbChunk.findAll({ where, attributes: ["id", "content"], order: [["id", "ASC"]], limit: Math.min(BATCH, limit - done) });
    if (!chunks.length) break;
    // eslint-disable-next-line no-await-in-loop
    const vectors = await embedTexts(chunks.map(c => c.content), apiKey);
    for (let i = 0; i < chunks.length; i += 1) {
      // eslint-disable-next-line no-await-in-loop
      await KbChunk.update({ embedding: encodeEmbedding(vectors[i]) } as any, { where: { id: chunks[i].id } });
    }
    done += chunks.length;
  }
  return done;
};

// a document saved: its passages are read in the background (the save does not wait for OpenAI, and a failure only leaves the
// document searchable by words until the background job tries again)
export const embedDocumentLater = (documentId: number): void => {
  setImmediate(() => {
    embedPendingChunks({ documentIds: [documentId], limit: 400 }).catch(err => logger.info(`Base de conhecimento: o documento ${documentId} fica só com a busca por palavras por enquanto (${(err as Error).message})`));
  });
};

// ------------------------------------------------------------------ search

// the embeddings read from the database stay in memory (a passage never changes: a document saved again gets new passages)
const vectors = new Map<number, Float32Array>();
const MAX_CACHED = 30000;
// the same question asked again in a few minutes is not paid for twice
const questions = new Map<string, { at: number; v: number[] }>();
const QUESTION_MS = 10 * 60000;

const questionVector = async (text: string, apiKey: string): Promise<number[]> => {
  const hit = questions.get(text);
  if (hit && Date.now() - hit.at < QUESTION_MS) return hit.v;
  const [v] = await embedTexts([text], apiKey);
  if (questions.size > 500) questions.clear();
  questions.set(text, { at: Date.now(), v });
  return v;
};

export interface MeaningHit {
  chunkId: number;
  documentId: number;
  title: string;
  content: string;
  similarity: number;
}

// The passages closest in meaning to the question, among the ones of the agent (and the shared ones) in the given scope. Gives back null
// when the search by meaning is not possible now (off, no key, no passage with embedding, cap reached or OpenAI failed): the caller
// keeps the search by words.
export const searchByMeaning = async (
  agentId: number,
  question: string,
  scope: { sql: string; replacements: Record<string, any> },
  max: number
): Promise<MeaningHit[] | null> => {
  try {
    if (!(await enabled())) return null;
    const apiKey = await keyOf();
    if (!apiKey) return null;
    const cap = Math.max(50, Number(await getSetting("ai_kb_semantic_max_chunks", "2000")) || 2000);
    const pool: Array<{ id: number; documentId: number }> = (await sequelize.query(
      `SELECT c.id, c."documentId" FROM "KbChunks" c JOIN "KbDocuments" d ON d.id = c."documentId"
        WHERE d.kind = 'doc' AND (d."agentId" IS NULL OR d."agentId" = :agentId) AND c.embedding IS NOT NULL ${scope.sql}
        ORDER BY c.id DESC LIMIT :cap`,
      { replacements: { ...scope.replacements, agentId, cap }, type: QueryTypes.SELECT }
    )) as any;
    if (!pool.length) return null;
    const missing = pool.map(p => Number(p.id)).filter(id => !vectors.has(id));
    for (let i = 0; i < missing.length; i += 500) {
      // eslint-disable-next-line no-await-in-loop
      const rows = await KbChunk.findAll({ where: { id: missing.slice(i, i + 500) }, attributes: ["id", "embedding"] });
      if (vectors.size + rows.length > MAX_CACHED) vectors.clear();
      rows.forEach(r => { const v = decodeEmbedding(r.embedding); if (v) vectors.set(r.id, v); });
    }
    const q = await questionVector(maskPii(String(question || "")).slice(0, 2000), apiKey);
    const near = nearest(q, pool.filter(p => vectors.has(Number(p.id))).map(p => ({ chunkId: Number(p.id), vector: vectors.get(Number(p.id)) as Float32Array })), max);
    if (!near.length) return [];
    const texts = await KbChunk.findAll({ where: { id: near.map(n => n.chunkId) }, attributes: ["id", "documentId", "content"], include: [{ association: "document", attributes: ["title"] }] });
    const byId = new Map(texts.map(t => [t.id, t]));
    return near
      .filter(n => byId.has(n.chunkId))
      .map(n => {
        const t = byId.get(n.chunkId) as KbChunk;
        return { chunkId: n.chunkId, documentId: t.documentId, title: t.document?.title || "", content: t.content, similarity: n.similarity };
      });
  } catch (err) {
    logger.info(`Base de conhecimento: busca por sentido indisponível, segue por palavras (${(err as Error).message})`);
    return null;
  }
};
