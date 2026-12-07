import { Op } from "sequelize";
import { describe, expect, it } from "vitest";

import {
  CAPTION_MAX, MEDIA_MAX, automationProblem, canTouch, mediaTypeOf, normalizeAutomation, normalizePost, postProblem, postScope
} from "../../src/services/PostServices/Posts";

const now = new Date("2027-03-10T12:00:00Z");
const later = "2027-03-11T15:00:00.000Z";
const img = (file = "1-a.jpg") => ({ file, type: "image" });
const vid = (file = "1-a.mp4") => ({ file, type: "video" });

describe("publicações: regras do post", () => {
  it("o tipo da mídia vem da extensão: imagem, vídeo ou não aceito", () => {
    expect(mediaTypeOf("123-abc.JPG")).toBe("image");
    expect(mediaTypeOf("123-abc.png")).toBe("image");
    expect(mediaTypeOf("123-abc.mov")).toBe("video");
    expect(mediaTypeOf("123-abc.pdf")).toBeNull();
    expect(mediaTypeOf("../etc/passwd")).toBeNull();
  });

  it("normaliza o que vem da tela: rede, tipo, textos cortados, mídia só com nome de arquivo", () => {
    const p = normalizePost({
      network: "instagram", kind: "carousel", whatsappId: "7", caption: "  Oi  ", firstComment: "",
      media: [{ file: "1-a.jpg", name: "foto.jpg" }, { file: "../x.jpg" }, { file: "2-b.mp4" }], scheduledAt: later, poloId: "3"
    });
    expect(p).toMatchObject({ network: "instagram", kind: "carousel", whatsappId: 7, caption: "Oi", firstComment: null, poloId: 3 });
    expect(p.media).toEqual([{ file: "1-a.jpg", type: "image", name: "foto.jpg" }, { file: "2-b.mp4", type: "video", name: null }]);
    expect(p.scheduledAt?.toISOString()).toBe(later);
  });

  it("rascunho pode ficar incompleto, mas não com rede ou tipo desconhecidos", () => {
    expect(postProblem(normalizePost({ network: "instagram", kind: "image" }), { schedule: false, now })).toBeNull();
    expect(postProblem(normalizePost({ network: "orkut", kind: "image" }), { schedule: false, now })).toBe("ERR_POST_NETWORK");
    expect(postProblem(normalizePost({ network: "instagram", kind: "gif" }), { schedule: false, now })).toBe("ERR_POST_KIND");
    expect(postProblem(normalizePost({ network: "instagram", kind: "image", caption: "x".repeat(CAPTION_MAX + 1) }), { schedule: false, now })).toBe("ERR_POST_CAPTION_LONG");
    expect(postProblem(normalizePost({ network: "instagram", kind: "carousel", media: Array.from({ length: MEDIA_MAX + 1 }, (_, i) => img(`${i}-a.jpg`)) }), { schedule: false, now })).toBe("ERR_POST_MEDIA_COUNT");
  });

  it("mais de 30 hashtags a rede recusa", () => {
    const caption = Array.from({ length: 31 }, (_, i) => `#tag${i}`).join(" ");
    expect(postProblem(normalizePost({ network: "instagram", kind: "image", caption }), { schedule: false, now })).toBe("ERR_POST_HASHTAGS");
  });

  it("para agendar: conta, data futura e a mídia certa para o tipo", () => {
    const base = { network: "instagram", whatsappId: 7, scheduledAt: later };
    const check = (raw: any) => postProblem(normalizePost({ ...base, ...raw }), { schedule: true, now });
    expect(check({ kind: "image", media: [img()] })).toBeNull();
    expect(check({ kind: "image", media: [img()], whatsappId: null })).toBe("ERR_POST_CONNECTION");
    expect(check({ kind: "image", media: [img()], scheduledAt: null })).toBe("ERR_POST_DATE");
    expect(check({ kind: "image", media: [img()], scheduledAt: "2027-03-10T10:00:00Z" })).toBe("ERR_POST_DATE_PAST");
    expect(check({ kind: "image", media: [] })).toBe("ERR_POST_MEDIA_COUNT");
    expect(check({ kind: "image", media: [vid()] })).toBe("ERR_POST_MEDIA_TYPE");
    expect(check({ kind: "reel", media: [vid()] })).toBeNull();
    expect(check({ kind: "reel", media: [img()] })).toBe("ERR_POST_MEDIA_TYPE");
    expect(check({ kind: "story", media: [img()] })).toBeNull();
    expect(check({ kind: "story", media: [vid()] })).toBeNull();
    expect(check({ kind: "story", media: [img(), img("2-b.jpg")] })).toBe("ERR_POST_MEDIA_COUNT");
    expect(check({ kind: "carousel", media: [img()] })).toBe("ERR_POST_MEDIA_COUNT");
    expect(check({ kind: "carousel", media: [img(), vid()] })).toBeNull();
  });
});

describe("publicações: regras da Página do Facebook", () => {
  const base = { network: "facebook", whatsappId: 8, scheduledAt: later };
  const check = (raw: any) => postProblem(normalizePost({ ...base, ...raw }), { schedule: true, now });
  it("texto com ou sem link; foto de 1 a 10; vídeo; nada de carrossel, reels ou story", () => {
    expect(check({ kind: "text", caption: "Oi" })).toBeNull();
    expect(check({ kind: "text", options: { link: "https://escola.test" } })).toBeNull();
    expect(check({ kind: "text" })).toBe("ERR_POST_TEXT_EMPTY");
    expect(check({ kind: "text", caption: "Oi", media: [img()] })).toBe("ERR_POST_MEDIA_COUNT");
    expect(check({ kind: "text", caption: "Oi", options: { link: "javascript:alert(1)" } })).toBe("ERR_POST_LINK");
    expect(check({ kind: "image", media: [img()] })).toBeNull();
    expect(check({ kind: "image", media: [img(), img("2-b.jpg"), img("3-c.jpg")] })).toBeNull();
    expect(check({ kind: "image", media: [img(), vid()] })).toBe("ERR_POST_MEDIA_TYPE");
    expect(check({ kind: "image", media: [] })).toBe("ERR_POST_MEDIA_COUNT");
    expect(check({ kind: "video", media: [vid()] })).toBeNull();
    expect(check({ kind: "video", media: [img()] })).toBe("ERR_POST_MEDIA_TYPE");
    expect(check({ kind: "video", media: [vid(), vid("2-b.mp4")] })).toBe("ERR_POST_MEDIA_COUNT");
    expect(check({ kind: "carousel", media: [img(), img("2-b.jpg")] })).toBe("ERR_POST_KIND");
    expect(check({ kind: "story", media: [img()] })).toBe("ERR_POST_KIND");
    expect(postProblem(normalizePost({ network: "instagram", kind: "text", caption: "Oi" }), { schedule: false, now })).toBe("ERR_POST_KIND");
  });
  it("automação de comentários: vale para texto e fotos da Página, não para o vídeo", () => {
    const a = normalizeAutomation({ enabled: true, publicReplies: "Oi" });
    expect(automationProblem(a, "text", "facebook")).toBeNull();
    expect(automationProblem(a, "image", "facebook")).toBeNull();
    expect(automationProblem(a, "video", "facebook")).toBe("ERR_POST_AUTOMATION_FB_VIDEO");
    expect(automationProblem(a, "video", "tiktok")).toBe("ERR_POST_AUTOMATION_NETWORK");
  });
  it("hashtags só contam no Instagram; opções de outra rede são descartadas", () => {
    const caption = Array.from({ length: 31 }, (_, i) => `#tag${i}`).join(" ");
    expect(check({ kind: "text", caption })).toBeNull();
    expect(normalizePost({ network: "facebook", options: { link: " https://a.test ", shareToFeed: false, x: 1 } }).options).toEqual({ link: "https://a.test" });
    expect(normalizePost({ network: "instagram", options: { link: "https://a.test", shareToFeed: false } }).options).toEqual({ shareToFeed: false });
  });
});

describe("publicações: regras do TikTok", () => {
  const options = { privacyLevel: "SELF_ONLY", allowComment: false, allowDuet: false, allowStitch: false, commercial: { on: false }, durationSec: 30 };
  const base = { network: "tiktok", accountId: 21, scheduledAt: later, kind: "video", media: [vid()], options };
  const check = (raw: any) => postProblem(normalizePost({ ...base, ...raw }), { schedule: true, now });
  it("um vídeo pela conta do TikTok (não por uma conexão), com a privacidade escolhida", () => {
    expect(check({})).toBeNull();
    expect(check({ accountId: null, whatsappId: 7 })).toBe("ERR_POST_CONNECTION");
    expect(check({ kind: "image", media: [img()] })).toBe("ERR_POST_KIND");
    expect(check({ media: [img()] })).toBe("ERR_POST_MEDIA_TYPE");
    expect(check({ options: { ...options, privacyLevel: "" } })).toBe("ERR_TIKTOK_PRIVACY");
    expect(check({ options: { ...options, commercial: { on: true } } })).toBe("ERR_TIKTOK_COMMERCIAL");
    expect(postProblem(normalizePost({ ...base, options: {} }), { schedule: false, now })).toBeNull();
  });
  it("sem primeiro comentário nem conexão, e só as opções do TikTok ficam", () => {
    const p = normalizePost({ ...base, whatsappId: 7, firstComment: "Oi", options: { ...options, link: "https://a.test", privacyLevel: "SELF_ONLY", commercial: { on: false, branded: true } } });
    expect(p).toMatchObject({ whatsappId: null, accountId: 21, firstComment: null });
    expect(p.options).toEqual({ privacyLevel: "SELF_ONLY", allowComment: false, allowDuet: false, allowStitch: false, commercial: { on: false, yourBrand: false, branded: false }, durationSec: 30 });
    expect(normalizePost({ network: "instagram", whatsappId: 7, accountId: 21 }).accountId).toBeNull();
  });
});

describe("publicações: quem vê e quem mexe", () => {
  it("a administração vê tudo; a coordenação, os posts dos seus polos e os que ela criou", () => {
    expect(postScope("admin", 1, null)).toBeNull();
    const where: any = postScope("coordenacao", 5, [2, 3]);
    const or = where[Op.or];
    expect(or[0]).toEqual({ createdBy: 5 });
    expect(or[1].poloId[Op.in]).toEqual([2, 3]);
    expect(postScope("coordenacao", 5, [])[Op.or][1].poloId[Op.in]).toEqual([0]);
    expect(canTouch({ poloId: 9, createdBy: 1 }, "admin", 1, null)).toBe(true);
    expect(canTouch({ poloId: 2, createdBy: 1 }, "coordenacao", 5, [2, 3])).toBe(true);
    expect(canTouch({ poloId: null, createdBy: 5 }, "coordenacao", 5, [2, 3])).toBe(true);
    expect(canTouch({ poloId: 9, createdBy: 1 }, "coordenacao", 5, [2, 3])).toBe(false);
    expect(canTouch({ poloId: null, createdBy: 1 }, "coordenacao", 5, [2, 3])).toBe(false);
  });
});

describe("publicações: imagem que não é JPEG", () => {
  it("vira uma cópia JPEG ao lado da original (o Instagram só aceita JPEG); JPEG vai como está", async () => {
    const fs = await import("fs");
    const os = await import("os");
    const path = await import("path");
    const sharp = (await import("sharp")).default;
    const { toJpeg } = await import("../../src/services/PostServices/Jpeg");
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "posts-"));
    await sharp({ create: { width: 4, height: 4, channels: 4, background: { r: 10, g: 20, b: 30, alpha: 0.5 } } }).png().toFile(path.join(dir, "1-a.png"));
    expect(await toJpeg("1-a.png", dir)).toBe("1-a-ig.jpg");
    expect((await sharp(path.join(dir, "1-a-ig.jpg")).metadata()).format).toBe("jpeg");
    expect(await toJpeg("2-b.jpg", dir)).toBe("2-b.jpg");
    fs.rmSync(dir, { recursive: true, force: true });
  });
});

describe("publicações: automação de comentários do post", () => {
  it("desligada fica nula; ligada guarda só os campos do gatilho de comentário, cortados", () => {
    expect(normalizeAutomation(null)).toBeNull();
    expect(normalizeAutomation({ enabled: false, dmText: "Oi" })).toBeNull();
    const a = normalizeAutomation({ enabled: true, keywords: "bolsa", publicReplies: " Oi \r\n Olá ", dmText: "x".repeat(1200), flowId: "4", extra: "fora" });
    expect(a).toEqual({ keywords: "bolsa", publicReplies: "Oi \n Olá", dmText: "x".repeat(1000), flowId: 4 });
  });
  it("precisa responder em público ou no privado, e story não recebe comentário", () => {
    expect(automationProblem({ keywords: "bolsa", publicReplies: "", dmText: "", flowId: null }, "image")).toBe("ERR_TRIGGER_IG_NO_ACTION");
    expect(automationProblem({ keywords: "", publicReplies: "Oi", dmText: "", flowId: null }, "story")).toBe("ERR_POST_AUTOMATION_STORY");
    expect(automationProblem({ keywords: "", publicReplies: "", dmText: "Oi", flowId: null }, "reel")).toBeNull();
    expect(automationProblem(null, "story")).toBeNull();
  });
});
