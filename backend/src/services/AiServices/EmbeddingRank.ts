// The arithmetic of the search by meaning in the knowledge base, with no database and no network (tested on its own).
// An embedding is a list of numbers that says what a text is about: two texts about the same thing have embeddings that point the same
// way (cosine close to 1), even with different words ("mensalidade" and "quanto custa por mês").

// stored as float32 in base64: 512 numbers are 2 KB, a third of the same list written as JSON
export const encodeEmbedding = (v: number[]): string => Buffer.from(new Float32Array(v).buffer).toString("base64");

export const decodeEmbedding = (raw: string | null | undefined): Float32Array | null => {
  if (!raw) return null;
  try {
    const buf = Buffer.from(raw, "base64");
    if (!buf.length || buf.length % 4) return null;
    // a copy aligned to 4 bytes (the Buffer may start anywhere in its pool)
    const copy = new ArrayBuffer(buf.length);
    new Uint8Array(copy).set(buf);
    return new Float32Array(copy);
  } catch (e) {
    return null;
  }
};

export const cosine = (a: ArrayLike<number>, b: ArrayLike<number>): number => {
  if (!a || !b || a.length !== b.length || !a.length) return 0;
  let dot = 0;
  let na = 0;
  let nb = 0;
  for (let i = 0; i < a.length; i += 1) {
    dot += a[i] * b[i];
    na += a[i] * a[i];
    nb += b[i] * b[i];
  }
  return na && nb ? dot / Math.sqrt(na * nb) : 0;
};

export interface RankCandidate {
  chunkId: number;
  documentId: number;
  title: string;
  content: string;
}

export interface RankedHit extends RankCandidate {
  score: number;
}

// a passage found only by its meaning must be really close to the question; one found by the words too needs less
export const MIN_SIMILARITY = 0.3;
export const MIN_SIMILARITY_ALONE = 0.4;
const WEIGHT_MEANING = 0.6;
const WEIGHT_WORDS = 0.4;

// The words and the meaning together: the score of the words (the current search) is brought to 0..1 by the best one, the similarity
// counts from MIN_SIMILARITY on, and the two are added with fixed weights. At most two passages of the same document, like the search
// by words, so one long document does not fill the prompt.
export const rankHybrid = (
  byWords: Array<RankCandidate & { score: number }>,
  byMeaning: Array<RankCandidate & { similarity: number }>,
  limit: number
): RankedHit[] => {
  const best = Math.max(0, ...byWords.map(h => Number(h.score) || 0));
  const all = new Map<number, { c: RankCandidate; words: number; meaning: number }>();
  byWords.forEach(h => all.set(h.chunkId, { c: h, words: best > 0 ? Math.max(0, Number(h.score) || 0) / best : 0, meaning: 0 }));
  byMeaning.forEach(h => {
    const row = all.get(h.chunkId) || { c: h, words: 0, meaning: 0 };
    row.meaning = h.similarity;
    all.set(h.chunkId, row);
  });
  const ranked = [...all.values()]
    .filter(r => r.words > 0 || r.meaning >= MIN_SIMILARITY_ALONE)
    .map(r => ({ ...r.c, score: WEIGHT_MEANING * (r.meaning >= MIN_SIMILARITY ? r.meaning : 0) + WEIGHT_WORDS * r.words }))
    .sort((a, b) => b.score - a.score || a.chunkId - b.chunkId);
  const perDoc = new Map<number, number>();
  const out: RankedHit[] = [];
  for (const h of ranked) {
    const n = perDoc.get(h.documentId) || 0;
    if (n >= 2) continue;
    perDoc.set(h.documentId, n + 1);
    out.push(h);
    if (out.length >= limit) break;
  }
  return out;
};

// the closest passages to the question among the ones that already have an embedding (the caller caps how many are read)
export const nearest = (question: ArrayLike<number>, pool: Array<{ chunkId: number; vector: ArrayLike<number> }>, max: number): Array<{ chunkId: number; similarity: number }> =>
  pool
    .map(p => ({ chunkId: p.chunkId, similarity: cosine(question, p.vector) }))
    .filter(p => p.similarity >= MIN_SIMILARITY)
    .sort((a, b) => b.similarity - a.similarity)
    .slice(0, max);
