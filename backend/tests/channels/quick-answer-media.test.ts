import { describe, expect, it } from "vitest";

import { QUICK_ANSWER_MEDIA_MAX_BYTES, checkQuickAnswerMedia } from "../../src/services/QuickAnswerService/QuickAnswerMedia";

const pad = (head: number[] | Buffer, size = 64) => Buffer.concat([Buffer.from(head as any), Buffer.alloc(size)]);
const ftyp = (brand: string) => pad(Buffer.concat([Buffer.from([0, 0, 0, 0x18]), Buffer.from(`ftyp${brand}`, "latin1")]));

// the kind of the file is read from its first bytes: the name and the type the browser gives are never trusted
describe("arquivo da resposta rápida", () => {
  it("aceita imagem, áudio, vídeo e PDF pelo conteúdo", () => {
    expect(checkQuickAnswerMedia(pad([0xff, 0xd8, 0xff, 0xe0]), "foto.jpg")).toMatchObject({ mime: "image/jpeg", kind: "image" });
    expect(checkQuickAnswerMedia(pad([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), "a.png")).toMatchObject({ mime: "image/png", kind: "image" });
    expect(checkQuickAnswerMedia(pad(Buffer.from("%PDF-1.7", "latin1")), "edital.pdf")).toMatchObject({ mime: "application/pdf", kind: "document" });
    expect(checkQuickAnswerMedia(pad(Buffer.from("OggS", "latin1")), "audio.ogg")).toMatchObject({ mime: "audio/ogg", kind: "audio" });
    expect(checkQuickAnswerMedia(pad(Buffer.from("ID3", "latin1")), "audio.mp3")).toMatchObject({ mime: "audio/mpeg", kind: "audio" });
    expect(checkQuickAnswerMedia(ftyp("isom"), "video.mp4")).toMatchObject({ mime: "video/mp4", kind: "video" });
    expect(checkQuickAnswerMedia(ftyp("M4A "), "voz.m4a")).toMatchObject({ mime: "audio/mp4", kind: "audio" });
  });

  it("o nome guardado vem do tipo real, nunca da extensão enviada", () => {
    const out = checkQuickAnswerMedia(pad(Buffer.from("%PDF-1.4", "latin1")), "../../x.html");
    expect(out.name).toMatch(/\.pdf$/);
    expect(out.name).not.toMatch(/\//);
  });

  it("recusa o que não é imagem, áudio, vídeo ou PDF, mesmo com extensão de imagem", () => {
    expect(() => checkQuickAnswerMedia(pad(Buffer.from("<html><script>", "latin1")), "foto.jpg")).toThrow(expect.objectContaining({ message: "ERR_QUICK_ANSWER_MEDIA_TYPE" }));
    expect(() => checkQuickAnswerMedia(pad(Buffer.from("PK\u0003\u0004", "latin1")), "planilha.pdf")).toThrow(expect.objectContaining({ message: "ERR_QUICK_ANSWER_MEDIA_TYPE" }));
  });

  it("recusa arquivo vazio e acima de 16 MB", () => {
    expect(QUICK_ANSWER_MEDIA_MAX_BYTES).toBe(16 * 1024 * 1024);
    expect(() => checkQuickAnswerMedia(Buffer.alloc(0), "a.jpg")).toThrow(expect.objectContaining({ message: "ERR_QUICK_ANSWER_MEDIA_EMPTY" }));
    const big = Buffer.alloc(QUICK_ANSWER_MEDIA_MAX_BYTES + 1);
    big[0] = 0xff; big[1] = 0xd8; big[2] = 0xff;
    expect(() => checkQuickAnswerMedia(big, "a.jpg")).toThrow(expect.objectContaining({ message: "ERR_QUICK_ANSWER_MEDIA_TOO_BIG" }));
  });
});
