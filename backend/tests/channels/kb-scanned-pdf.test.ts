import { beforeEach, describe, expect, it, vi } from "vitest";

const st = vi.hoisted(() => ({
  anthropic: "",
  openai: "",
  pages: null as Buffer[] | null,
  maxPages: 6,
  room: true,
  calls: [] as any[],
  usage: [] as any[]
}));

vi.mock("../../src/analysis/services/pdf/vision", () => ({
  renderPages: vi.fn(async () => st.pages),
  visionMaxPages: vi.fn(async () => st.maxPages)
}));
vi.mock("../../src/services/AiServices/Keys", () => ({
  anthropicAccess: vi.fn(async () => ({ apiKey: st.anthropic, model: "claude-sonnet-5-5" })),
  openaiAccess: vi.fn(async () => ({ apiKey: st.openai }))
}));
vi.mock("../../src/services/AiServices/Budget", () => ({
  withGlobalReservation: vi.fn(async (_t: number, _u: number, call: () => any) => {
    if (!st.room) throw new Error("ERR_AI_TOKEN_CAP");
    return call();
  })
}));
vi.mock("../../src/services/AiServices/Usage", () => ({
  logUsage: vi.fn(async (u: any) => { st.usage.push(u); }),
  priceOf: vi.fn(async () => ({ in: 2, out: 10 }))
}));
// the vision client: each page answers with its own text
vi.mock("axios", () => ({
  default: {
    post: vi.fn(async (url: string, body: any) => {
      st.calls.push({ url, body });
      const n = st.calls.length;
      if (/\/v1\/messages$/.test(url)) return { data: { content: [{ type: "text", text: n === 1 ? "Regulamento do estágio\nCPF do responsável: 123.456.789-09" : "Página 2: prazos de entrega" }], usage: { input_tokens: 1600, output_tokens: 200 } } };
      return { data: { choices: [{ message: { content: `Texto da página ${n}` } }], usage: { prompt_tokens: 1600, completion_tokens: 100 } } };
    })
  }
}));

import { readScannedPdf } from "../../src/services/AiServices/ScannedPdf";

beforeEach(() => {
  st.anthropic = "";
  st.openai = "";
  st.pages = [Buffer.from("p1"), Buffer.from("p2")];
  st.maxPages = 6;
  st.room = true;
  st.calls = [];
  st.usage = [];
});

const codeOf = async (p: Promise<any>): Promise<string> => p.then(() => "ok", (e: any) => e.message);

describe("PDF escaneado na base de conhecimento", () => {
  it("lê cada página como imagem e devolve o texto, com o CPF mascarado e o uso registrado", async () => {
    st.anthropic = "sk-ant-test-only";
    const text = await readScannedPdf(Buffer.from("%PDF"), 2);
    expect(st.calls).toHaveLength(2);
    expect(st.calls[0].body.messages[0].content[0].type).toBe("image");
    expect(text).toContain("Regulamento do estágio");
    expect(text).toContain("Página 2: prazos de entrega");
    expect(text).not.toContain("123.456.789-09");
    expect(text).toContain("[cpf]");
    expect(st.usage.map(u => u.kind)).toEqual(["reading", "reading"]);
  });

  it("sem a chave da Anthropic usa a da OpenAI", async () => {
    st.openai = "sk-test-only";
    const text = await readScannedPdf(Buffer.from("%PDF"), 2);
    expect(st.calls.every(c => /chat\/completions$/.test(c.url))).toBe(true);
    expect(text).toContain("Texto da página 1");
  });

  it("páginas demais: recusa antes de chamar a IA", async () => {
    st.anthropic = "sk-ant-test-only";
    st.maxPages = 6;
    expect(await codeOf(readScannedPdf(Buffer.from("%PDF"), 7))).toBe("ERR_KB_SCANNED_TOO_MANY_PAGES");
    expect(st.calls).toHaveLength(0);
  });

  it("sem nenhuma chave: diz o que fazer", async () => {
    expect(await codeOf(readScannedPdf(Buffer.from("%PDF"), 1))).toBe("ERR_KB_SCANNED_NO_KEY");
  });

  it("limite diário de IA atingido: erro claro e nada é enviado", async () => {
    st.anthropic = "sk-ant-test-only";
    st.room = false;
    expect(await codeOf(readScannedPdf(Buffer.from("%PDF"), 2))).toBe("ERR_KB_SCANNED_CAP");
    expect(st.calls).toHaveLength(0);
  });

  it("sem conseguir desenhar as páginas, manda o PDF inteiro uma vez", async () => {
    st.anthropic = "sk-ant-test-only";
    st.pages = null;
    await readScannedPdf(Buffer.from("%PDF"), 2);
    expect(st.calls).toHaveLength(1);
    expect(st.calls[0].body.messages[0].content[0].type).toBe("document");
  });
});
