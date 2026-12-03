import { beforeEach, describe, expect, it, vi } from "vitest";

const st = vi.hoisted(() => ({
  words: [] as any[],
  meaning: null as any,
  settings: {} as Record<string, string>,
  key: "",
  pool: [] as any[],
  embeddings: new Map<number, string>(),
  texts: new Map<number, { documentId: number; content: string; title: string }>(),
  posted: [] as any[],
  vectors: {} as Record<string, number[]>
}));

vi.mock("../../src/helpers/sqlDialect", () => ({ isPg: () => true }));
vi.mock("../../src/database", () => ({
  default: {
    getDialect: () => "postgres",
    query: vi.fn(async (sql: string) => (/c\.embedding IS NOT NULL/.test(sql) ? st.pool : st.words))
  }
}));
vi.mock("../../src/models/AiAgent", () => ({ default: {} }));
vi.mock("../../src/models/KbDocument", () => ({ default: {} }));
vi.mock("../../src/models/KbChunk", () => ({
  default: {
    findAll: vi.fn(async (opts: any) => {
      const ids: number[] = opts.where.id;
      if (opts.attributes.includes("embedding")) return ids.map(id => ({ id, embedding: st.embeddings.get(id) || null }));
      return ids.filter(id => st.texts.has(id)).map(id => ({ id, documentId: st.texts.get(id)!.documentId, content: st.texts.get(id)!.content, document: { title: st.texts.get(id)!.title } }));
    })
  }
}));
vi.mock("../../src/helpers/AppSettings", () => ({ getSetting: vi.fn(async (k: string, d: string) => st.settings[k] ?? d) }));
vi.mock("../../src/services/AiServices/Transcribe", () => ({ openaiKey: vi.fn(async () => st.key) }));
vi.mock("../../src/services/AiServices/Budget", () => ({ withGlobalReservation: vi.fn(async (_t: number, _u: number, call: () => any) => call()) }));
vi.mock("../../src/services/AiServices/Usage", () => ({ logUsage: vi.fn(async () => undefined), priceOf: vi.fn(async () => ({ in: 0.02, out: 0 })) }));
vi.mock("axios", () => ({
  default: {
    post: vi.fn(async (url: string, body: any) => {
      st.posted.push({ url, body });
      return { data: { data: body.input.map((t: string, index: number) => ({ index, embedding: st.vectors[t] || [0, 0, 1] })), usage: { prompt_tokens: 5, total_tokens: 5 } } };
    })
  }
}));

import { cosine, decodeEmbedding, encodeEmbedding, rankHybrid } from "../../src/services/AiServices/EmbeddingRank";
import { searchChunks } from "../../src/services/AiServices/Kb";

beforeEach(() => {
  st.words = [];
  st.meaning = null;
  st.settings = {};
  st.key = "";
  st.pool = [];
  st.embeddings.clear();
  st.texts.clear();
  st.posted = [];
  st.vectors = {};
});

describe("busca por sentido: a conta", () => {
  it("guarda e lê o embedding sem perder os números", () => {
    const v = [0.5, -0.25, 1, 0];
    expect(Array.from(decodeEmbedding(encodeEmbedding(v)) as Float32Array)).toEqual(v);
    expect(decodeEmbedding(null)).toBeNull();
    expect(cosine([1, 0], [1, 0])).toBeCloseTo(1);
    expect(cosine([1, 0], [0, 1])).toBeCloseTo(0);
    expect(cosine([1, 0], [1, 0, 0])).toBe(0);
  });

  it("junta palavra e sentido: o trecho com outras palavras para a mesma coisa sobe, e o sem relação fica de fora", () => {
    const words = [
      { chunkId: 1, documentId: 10, title: "Financeiro", content: "Formas de pagamento do boleto", score: 2 },
      { chunkId: 2, documentId: 11, title: "Calendário", content: "Datas de prova", score: 1 }
    ];
    const meaning = [
      // "quanto custa por mês" found "mensalidade" only by the meaning
      { chunkId: 3, documentId: 12, title: "Mensalidade", content: "A mensalidade do curso", similarity: 0.82 },
      { chunkId: 1, documentId: 10, title: "Financeiro", content: "Formas de pagamento do boleto", similarity: 0.5 },
      // close enough to count with words, not alone
      { chunkId: 4, documentId: 13, title: "Polos", content: "Endereços", similarity: 0.35 }
    ];
    const out = rankHybrid(words, meaning, 4);
    expect(out.map(h => h.chunkId)).toEqual([1, 3, 2]);
    expect(out[0].score).toBeCloseTo(0.6 * 0.5 + 0.4 * 1);
    expect(out[1].score).toBeCloseTo(0.6 * 0.82);
  });

  it("no máximo dois trechos do mesmo documento", () => {
    const meaning = [1, 2, 3].map(i => ({ chunkId: i, documentId: 9, title: "Longo", content: `parte ${i}`, similarity: 0.9 - i / 100 }));
    expect(rankHybrid([], meaning, 4).map(h => h.chunkId)).toEqual([1, 2]);
  });
});

describe("busca na base de conhecimento", () => {
  const wordsRows = [
    { id: 1, documentId: 10, title: "Financeiro", content: "Formas de pagamento da mensalidade", score: 0.4 },
    { id: 2, documentId: 11, title: "Calendário", content: "Datas da mensalidade", score: 0.1 }
  ];

  it("sem chave da OpenAI: só por palavra, como era, e nada é enviado", async () => {
    st.words = wordsRows;
    const hits = await searchChunks(1, "qual a mensalidade do curso", 4);
    expect(hits.map(h => h.chunkId)).toEqual([1, 2]);
    expect(hits[0].score).toBeCloseTo(0.4);
    expect(st.posted).toHaveLength(0);
  });

  it("com a chave mas desligada (ai_kb_semantic = 0): só por palavra", async () => {
    st.words = wordsRows;
    st.key = "sk-test-only";
    st.settings.ai_kb_semantic = "0";
    const hits = await searchChunks(1, "qual a mensalidade do curso", 4);
    expect(hits.map(h => h.chunkId)).toEqual([1, 2]);
    expect(st.posted).toHaveLength(0);
  });

  it("com a chave mas sem nenhum trecho lido ainda: só por palavra", async () => {
    st.words = wordsRows;
    st.key = "sk-test-only";
    const hits = await searchChunks(1, "qual a mensalidade do curso", 4);
    expect(hits.map(h => h.chunkId)).toEqual([1, 2]);
    expect(st.posted).toHaveLength(0);
  });

  it("com embeddings: o trecho achado pelo sentido entra, e o CPF da pergunta não vai para a OpenAI", async () => {
    st.words = wordsRows;
    st.key = "sk-test-only";
    st.pool = [{ id: 1, documentId: 10 }, { id: 3, documentId: 12 }, { id: 5, documentId: 14 }];
    st.embeddings.set(1, encodeEmbedding([0.6, 0.8, 0]));
    st.embeddings.set(3, encodeEmbedding([1, 0, 0]));
    st.embeddings.set(5, encodeEmbedding([0, 0, 1]));
    st.texts.set(1, { documentId: 10, title: "Financeiro", content: "Formas de pagamento da mensalidade" });
    st.texts.set(3, { documentId: 12, title: "Valores", content: "Quanto custa por mês" });
    const question = "qual a mensalidade do curso? meu cpf 123.456.789-09";
    st.vectors["qual a mensalidade do curso? meu cpf [cpf]"] = [1, 0, 0];
    const hits = await searchChunks(1, question, 3);
    expect(st.posted).toHaveLength(1);
    expect(st.posted[0].url).toMatch(/\/v1\/embeddings$/);
    expect(st.posted[0].body.model).toBe("text-embedding-3-small");
    expect(JSON.stringify(st.posted[0].body)).not.toContain("123.456.789-09");
    // chunk 3 (only by meaning, similarity 1) and chunk 1 (words and meaning) lead; chunk 5 (unrelated) is out
    expect(hits.map(h => h.chunkId)).toEqual([1, 3, 2]);
  });

  it("a OpenAI falhou: a busca não cai, volta a ser por palavra", async () => {
    st.words = wordsRows;
    st.key = "sk-test-only";
    st.pool = [{ id: 1, documentId: 10 }];
    st.embeddings.set(1, encodeEmbedding([1, 0, 0]));
    const axios = (await import("axios")).default as any;
    axios.post.mockRejectedValueOnce(new Error("timeout"));
    const hits = await searchChunks(1, "outra pergunta sobre a mensalidade", 4);
    expect(hits.map(h => h.chunkId)).toEqual([1, 2]);
  });
});
