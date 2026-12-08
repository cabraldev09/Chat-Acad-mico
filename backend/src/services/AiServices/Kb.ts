import { Op, QueryTypes } from "sequelize";

import sequelize from "../../database";
import AiAgent from "../../models/AiAgent";
import KbDocument from "../../models/KbDocument";
import KbChunk from "../../models/KbChunk";
import { isPg } from "../../helpers/sqlDialect";
import { embedDocumentLater, searchByMeaning } from "./Embeddings";
import { rankHybrid } from "./EmbeddingRank";

// lowercase, no accents: what the index stores and what a question is turned into
export const norm = (s: string): string =>
  String(s || "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/\s+/g, " ")
    .trim();

const TARGET = 800; // characters per chunk, about 200 tokens

// Splits on blank lines and headings, then packs paragraphs up to ~TARGET characters.
export const chunkText = (text: string): string[] => {
  const paragraphs = String(text || "")
    .replace(/\r/g, "")
    .split(/\n{2,}|\n(?=#{1,4}\s)/)
    .map(p => p.trim())
    .filter(Boolean);
  const out: string[] = [];
  let current = "";
  const flush = () => {
    if (current.trim()) out.push(current.trim());
    current = "";
  };
  for (const p of paragraphs) {
    if (p.length > TARGET * 1.5) {
      // a long paragraph: cut at sentence ends
      flush();
      let piece = "";
      for (const sentence of p.split(/(?<=[.!?])\s+/)) {
        if ((piece + " " + sentence).length > TARGET && piece) {
          out.push(piece.trim());
          piece = sentence;
        } else {
          piece = piece ? `${piece} ${sentence}` : sentence;
        }
      }
      if (piece.trim()) out.push(piece.trim());
    } else if ((current + "\n\n" + p).length > TARGET && current) {
      flush();
      current = p;
    } else {
      current = current ? `${current}\n\n${p}` : p;
    }
  }
  flush();
  return out;
};

interface NewDoc {
  title: string;
  content: string;
  kind?: "doc" | "faq";
  source?: "texto" | "arquivo" | "url" | "aprendido";
  keywords?: string | null;
  agentId?: number | null;
  // the subject of the document ("institutional/tutoring", "courses/12/overview") and the course it is about
  topic?: string | null;
  courseId?: number | null;
  // a FAQ only: what happens after the ready answer and the sector that receives it (AiServices/FaqAction)
  faqAction?: string | null;
  faqSector?: string | null;
}

export const indexDocument = async (doc: KbDocument): Promise<number> => {
  await KbChunk.destroy({ where: { documentId: doc.id } });
  // FAQ answers stay whole: they are sent as they are
  const pieces = doc.kind === "faq" ? [doc.title + "\n" + doc.content] : chunkText(`${doc.title}\n\n${doc.content}`);
  await KbChunk.bulkCreate(
    pieces.map((content, position) => ({ documentId: doc.id, position, content, contentNorm: norm(content) }))
  );
  // the meaning of the new passages is read in the background (search by meaning; without the OpenAI key nothing happens)
  embedDocumentLater(doc.id);
  return pieces.length;
};

export const addDocument = async (input: NewDoc): Promise<KbDocument> => {
  const doc = await KbDocument.create({
    title: input.title.trim().slice(0, 250),
    content: input.content,
    kind: input.kind || "doc",
    source: input.source || "texto",
    keywords: input.keywords || null,
    agentId: input.agentId || null,
    topic: input.topic ? String(input.topic).slice(0, 80) : null,
    courseId: input.courseId || null,
    faqAction: input.faqAction || null,
    faqSector: input.faqSector || null
  } as any);
  await indexDocument(doc);
  return doc;
};

// Agents created before the knowledge base had documents keep their pasted text: it becomes a document once.
export const ensureLegacy = async (agent: AiAgent): Promise<void> => {
  if (!agent.knowledgeBase || !agent.knowledgeBase.trim()) return;
  const exists = await KbDocument.count({ where: { agentId: agent.id, source: "texto", title: "Base de conhecimento original" } });
  if (exists) return;
  await addDocument({ title: "Base de conhecimento original", content: agent.knowledgeBase, agentId: agent.id });
};

const STOP = new Set(
  "a o as os um uma uns umas de do da dos das em no na nos nas por para com sem sobre e ou que se eu voce vc me te meu minha seu sua ao aos pra pro ja mais muito quero queria gostaria saber tem ter ha qual quais como quando onde quanto quantos esta estou sao foi ser ficar fazer".split(" ")
);

const tokens = (text: string): string[] =>
  [...new Set(norm(text).replace(/[^a-z0-9 ]/g, " ").split(" ").filter(t => t.length > 2 && !STOP.has(t)))].slice(0, 12);

export interface Hit {
  chunkId?: number;
  documentId: number;
  title: string;
  content: string;
  score: number;
}

export interface SearchOptions {
  // only the documents of these subjects (an exact subject, or the start of one: "courses/12" finds "courses/12/overview")
  topics?: string[];
  // and the documents about this course
  courseId?: number | null;
}

// Best chunks for a question among the agent's documents (and the shared ones). With subjects, only those documents are read: the
// answer comes from the subject of the question, not from the whole base.
export const searchChunks = async (agentId: number, question: string, limit = 4, opts: SearchOptions = {}): Promise<Hit[]> => {
  const words = tokens(question);
  if (!words.length && !(opts.topics && opts.topics.length)) return [];
  const topics = (opts.topics || []).filter(Boolean);
  const scoped = topics.length > 0 || !!opts.courseId;

  if (isPg()) {
    const topicSql = scoped
      ? `AND (${[
          topics.length ? `d.topic IN (:topics) OR ${topics.map((_, i) => `d.topic LIKE :tp${i}`).join(" OR ")}` : null,
          opts.courseId ? `d."courseId" = :courseId` : null,
          // what the team taught the agent has no subject: it is read by its words, besides the documents of the subject
          `d.topic IS NULL`
        ].filter(Boolean).join(" OR ")})`
      : "";
    const replacements: any = { q: words.join(" | "), agentId, limit, topics: topics.length ? topics : [""], courseId: opts.courseId || 0 };
    topics.forEach((t, i) => { replacements[`tp${i}`] = `${t}/%`; });
    // a question with only a subject (no useful words) reads the first passages of that subject
    const textSql = words.length ? "AND c.tsv @@ q.query" : "";
    // how many of the question's words each passage holds (the order of the answer), the title and the keywords of the document (a bonus),
    // and at most two passages of the same document, so one long document does not fill the prompt
    const matchedSql = words.length ? words.map((_, i) => `(CASE WHEN c.tsv @@ to_tsquery('portuguese', :w${i}) THEN 1 ELSE 0 END)`).join(" + ") : "0";
    words.forEach((w, i) => { replacements[`w${i}`] = w; });
    const run = async (minMatched: number, max: number): Promise<any[]> =>
      sequelize.query(
        `SELECT * FROM (
           SELECT c.id, c."documentId", d.title, c.content,
                  ts_rank_cd(c.tsv, q.query, 32) + CASE WHEN to_tsvector('portuguese', d.title || ' ' || COALESCE(d.keywords, '')) @@ q.query THEN 0.3 ELSE 0 END AS score,
                  ${matchedSql} AS matched,
                  ROW_NUMBER() OVER (PARTITION BY c."documentId" ORDER BY ${matchedSql} DESC, ts_rank_cd(c.tsv, q.query, 32) DESC, c.id) AS rn
             FROM "KbChunks" c
             JOIN "KbDocuments" d ON d.id = c."documentId"
             CROSS JOIN (SELECT to_tsquery('portuguese', :q) AS query) q
            WHERE d.kind = 'doc' AND (d."agentId" IS NULL OR d."agentId" = :agentId) ${textSql} ${topicSql}
         ) t
          WHERE rn <= 2 AND matched >= :minMatched
          ORDER BY matched DESC, score DESC, id
          LIMIT :limit`,
        { replacements: { ...(words.length ? replacements : { ...replacements, q: "x" }), minMatched, limit: max }, type: QueryTypes.SELECT }
      );
    // a long question must match at least two of its words; when nothing does, the best partial matches are better than silence
    const strict = words.length >= 3 ? 2 : words.length ? 1 : 0;
    let rows: any[] = await run(strict, limit);
    if (!rows.length && strict > 1) rows = await run(1, Math.min(limit, 2));
    const byWords = rows.map(r => ({ chunkId: Number(r.id), documentId: r.documentId, title: r.title, content: r.content, score: Number(r.score) }));
    if (!words.length) return byWords;
    // and by meaning (OpenAI embeddings): a question with other words for the same thing still finds the passage. Without the key, the
    // embeddings or room in the caps, the answer is the search by words as it was
    const scopeReplacements: Record<string, any> = { topics: replacements.topics, courseId: replacements.courseId };
    topics.forEach((t, i) => { scopeReplacements[`tp${i}`] = `${t}/%`; });
    const byMeaning = await searchByMeaning(agentId, question, { sql: topicSql, replacements: scopeReplacements }, limit * 3);
    if (!byMeaning) return byWords;
    // the order of the words search is its own (how many words matched, then the rank): it enters the mix by position
    return rankHybrid(byWords.map((h, i) => ({ ...h, score: byWords.length - i })), byMeaning, limit);
  }

  // other databases: count how many words each chunk contains
  const docs = (await KbDocument.findAll({ where: { kind: "doc", agentId: { [Op.or]: [agentId, null] } } as any, attributes: ["id", "title", "topic", "courseId"] })).filter(
    d => !scoped || !d.topic || topics.some(t => d.topic === t || String(d.topic || "").startsWith(`${t}/`)) || (!!opts.courseId && d.courseId === opts.courseId)
  );
  const chunks = await KbChunk.findAll({ where: { documentId: docs.map(d => d.id) } });
  return chunks
    .map(c => ({
      documentId: c.documentId,
      title: docs.find(d => d.id === c.documentId)?.title || "",
      content: c.content,
      score: words.filter(w => c.contentNorm.includes(w)).length
    }))
    .filter(h => h.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit);
};

// FAQ answered without calling the model: the message equals the question, or is short and holds a keyword phrase.
export const matchFaq = async (agentId: number, message: string): Promise<KbDocument | null> => {
  const text = norm(message).replace(/[^a-z0-9 ]/g, " ").replace(/\s+/g, " ").trim();
  if (!text) return null;
  const faqs = await KbDocument.findAll({ where: { kind: "faq", agentId: { [Op.or]: [agentId, null] } } as any });
  const short = text.split(" ").length <= 6;
  return (
    faqs.find(f => norm(f.title).replace(/[^a-z0-9 ]/g, " ").replace(/\s+/g, " ").trim() === text) ||
    (short
      ? faqs.find(f =>
          (f.keywords || "")
            .split(",")
            .map(k => norm(k).replace(/[^a-z0-9 ]/g, " ").replace(/\s+/g, " ").trim())
            .filter(Boolean)
            .some(k => text === k || ` ${text} `.includes(` ${k} `))
        )
      : null) ||
    null
  );
};
