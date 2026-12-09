import { Op } from "sequelize";
import { beforeEach, describe, expect, it, vi } from "vitest";

// Publicações, as melhorias: o post "incerto" (pode ter saído) só é editado ou reenviado com confirmação; o primeiro comentário na Página
// só com a permissão; a conferência dos arquivos por rede (proporção, duração, tamanho); o texto alternativo e a capa do Reels; as listas
// paginadas. O banco é simulado em memória.
const rows: any[] = [];
let nextId = 1;

const test1 = (v: any, cond: any): boolean => {
  if (cond === null) return v === null || v === undefined;
  if (Array.isArray(cond)) return cond.includes(v);
  if (cond && typeof cond === "object" && !(cond instanceof Date)) {
    if (cond[Op.in]) return cond[Op.in].includes(v);
    if (cond[Op.notIn]) return !cond[Op.notIn].includes(v);
    if (cond[Op.ne] !== undefined) return v !== cond[Op.ne];
    if (cond[Op.gte] !== undefined || cond[Op.lt] !== undefined) {
      if (v === null || v === undefined) return false;
      const t = new Date(v).getTime();
      return (cond[Op.gte] === undefined || t >= new Date(cond[Op.gte]).getTime()) && (cond[Op.lt] === undefined || t < new Date(cond[Op.lt]).getTime());
    }
    return false;
  }
  return v === cond;
};
const matches = (row: any, where: any): boolean => {
  if (!where) return true;
  if (where[Op.or] && !where[Op.or].some((w: any) => matches(row, w))) return false;
  if (where[Op.and] && !where[Op.and].every((w: any) => matches(row, w))) return false;
  return Object.entries(where).every(([k, cond]) => test1(row[k], cond));
};
const asRow = (v: any) => ({ ...v, toJSON() { return { ...this }; } });

vi.mock("../../src/models/SocialPost", () => ({
  default: {
    sequelize: { transaction: vi.fn(async (fn: any) => fn({})) },
    create: vi.fn(async (v: any) => { const r = asRow({ id: nextId++, claimedAt: null, publishedAt: null, ...v }); rows.push(r); return r; }),
    findByPk: vi.fn(async (id: number) => rows.find(r => r.id === id) || null),
    findAll: vi.fn(async ({ where, limit, offset }: any = {}) => rows.filter(r => matches(r, where)).slice(offset || 0, limit ? (offset || 0) + limit : undefined)),
    update: vi.fn(async (patch: any, { where }: any) => { const hit = rows.filter(r => matches(r, where)); hit.forEach(r => Object.assign(r, patch)); return [hit.length]; }),
    destroy: vi.fn(async ({ where }: any) => { const hit = rows.filter(r => matches(r, where)); hit.forEach(r => rows.splice(rows.indexOf(r), 1)); return hit.length; })
  }
}));
// 7: Instagram; 8: Página pelo login SEM a permissão de comentar; 9: Página pelo login COM ela; 10: Página por token colado
const CONNS: Record<number, any> = {
  7: { id: 7, channel: "instagram", ownerId: null, cfg: { mode: "oauth" } },
  8: { id: 8, channel: "messenger", ownerId: null, cfg: { mode: "fb_login", permissions: ["pages_manage_posts"] } },
  9: { id: 9, channel: "messenger", ownerId: null, cfg: { mode: "fb_login", permissions: ["pages_manage_posts", "pages_manage_engagement"] } },
  10: { id: 10, channel: "messenger", ownerId: null, cfg: { accessToken: "x" } }
};
vi.mock("../../src/channels/types", () => ({ getConfig: (w: any) => w.cfg || {} }));
vi.mock("../../src/models/Whatsapp", () => ({ default: { findByPk: vi.fn(async (id: number) => CONNS[id] || null), findAll: vi.fn(async () => Object.values(CONNS)) } }));
vi.mock("../../src/models/SocialAccount", () => ({ default: { findByPk: vi.fn(async () => null), findAll: vi.fn(async () => []) } }));
vi.mock("../../src/models/Polo", () => ({ default: { findByPk: vi.fn(async () => null), findAll: vi.fn(async () => []) } }));
vi.mock("../../src/models/User", () => ({ default: { findByPk: vi.fn(async () => null), findAll: vi.fn(async () => []) } }));
vi.mock("../../src/models/ChatFlow", () => ({ default: { findByPk: vi.fn(async () => ({ id: 3 })) } }));
vi.mock("../../src/models/PoloMember", () => ({ default: { findAll: vi.fn(async () => []), count: vi.fn(async () => 0) } }));
vi.mock("../../src/helpers/AppSettings", () => ({ getSetting: vi.fn(async (_k: string, d: string) => d), setSetting: vi.fn() }));
vi.mock("../../src/helpers/TiktokApp", () => ({
  POSTS_TIKTOK_ENABLED: "t", TIKTOK_PUBLISH_SCOPE: "video.publish", getTiktokApp: vi.fn(async () => ({})), isTiktokAppReady: () => false, tiktokAudited: vi.fn(async () => false), tiktokEnabled: vi.fn(async () => false)
}));
vi.mock("../../src/services/PostServices/Instagram", () => ({ PUBLISH_PERMISSION: "p", POSTS_IG_ENABLED: "x", instagramEnabled: vi.fn(async () => false), publishingQuota: vi.fn() }));
vi.mock("../../src/services/PostServices/Facebook", () => ({ FB_PUBLISH_PERMISSION: "pages_manage_posts", POSTS_FB_ENABLED: "y", facebookEnabled: vi.fn(async () => false) }));

import { index, overview, retry, store, summary, update, updateGroup } from "../../src/controllers/PostController";
import { mediaRuleProblem } from "../../src/services/PostServices/MediaRules";
import { normalizePost, postProblem } from "../../src/services/PostServices/Posts";

const admin = { id: 1, profile: "admin", role: "admin" };
const res = () => { const r: any = { json: vi.fn(() => r), status: vi.fn(() => r), send: vi.fn(() => r), set: vi.fn(() => r) }; return r; };
const FUTURE = new Date(Date.now() + 86400000).toISOString();
const IMG = [{ file: "1-foto.jpg", name: "foto.jpg", width: 1080, height: 1080 }];
const shared = (over: any = {}) => ({ caption: "Vestibular aberto", media: IMG, scheduledAt: FUTURE, status: "scheduled", ...over });
const IG = { network: "instagram", whatsappId: 7, kind: "image" };
const create = async (body: any) => { const r = res(); await store({ user: admin, body, params: {} } as any, r); return r.json.mock.calls[0][0]; };

beforeEach(() => { rows.length = 0; nextId = 1; });

const uncertainPost = (over: any = {}) => {
  const p = asRow({
    id: nextId++, network: "instagram", whatsappId: 7, kind: "image", status: "failed", claimedAt: null, groupId: null, createdBy: 1, poloId: null, caption: "oi", attempts: 1,
    media: JSON.stringify([{ file: "1-foto.jpg", type: "image" }]), options: "{}", error: "O Instagram não respondeu",
    progress: JSON.stringify({ containerId: "c1", publishStartedAt: "2027-03-10T12:00:00.000Z", uncertain: true }), ...over
  });
  rows.push(p);
  return p;
};

describe("post incerto (pode ter saído): editar e reenviar pedem confirmação", () => {
  it("a tela sabe que o post é incerto", async () => {
    const p = uncertainPost();
    const r = res();
    await index({ user: admin, query: {} } as any, r);
    expect(r.json.mock.calls[0][0].find((x: any) => x.id === p.id)).toMatchObject({ uncertain: true });
  });

  it("tentar de novo sem confirmar: 409 com código traduzido; nada muda", async () => {
    const p = uncertainPost();
    await expect(retry({ user: admin, params: { id: String(p.id) }, body: {} } as any, res())).rejects.toMatchObject({ statusCode: 409, message: "ERR_POST_UNCERTAIN" });
    expect(p.status).toBe("failed");
  });

  it("tentar de novo confirmando: volta para a fila e esquece só a marca de incerto (o contêiner continua para ser conferido)", async () => {
    const p = uncertainPost();
    await retry({ user: admin, params: { id: String(p.id) }, body: { confirm: true } } as any, res());
    expect(p.status).toBe("scheduled");
    const progress = JSON.parse(p.progress);
    expect(progress.uncertain).toBeUndefined();
    expect(progress.publishStartedAt).toBeUndefined();
    expect(progress.containerId).toBe("c1");
  });

  it("editar (PUT de um post) sem confirmar: 409; confirmando, grava", async () => {
    const p = uncertainPost();
    const body = { ...IG, ...shared() };
    await expect(update({ user: admin, params: { id: String(p.id) }, body } as any, res())).rejects.toMatchObject({ statusCode: 409, message: "ERR_POST_UNCERTAIN" });
    expect(p.status).toBe("failed");
    await update({ user: admin, params: { id: String(p.id) }, body: { ...body, confirm: true } } as any, res());
    expect(p.status).toBe("scheduled");
  });

  it("editar a publicação (grupo) com uma rede incerta: 409 sem confirmar", async () => {
    const p = uncertainPost();
    const req = (extra: any = {}) => ({ user: admin, params: { key: String(p.id) }, body: shared({ destinations: [{ ...IG, id: p.id }], ...extra }) } as any);
    await expect(updateGroup(req(), res())).rejects.toMatchObject({ statusCode: 409, message: "ERR_POST_UNCERTAIN" });
    await updateGroup(req({ confirm: true }), res());
    expect(p.status).toBe("scheduled");
  });

  it("um post que falhou com certeza (a rede recusou) não pede confirmação", async () => {
    const p = uncertainPost({ progress: "{}" });
    await retry({ user: admin, params: { id: String(p.id) }, body: {} } as any, res());
    expect(p.status).toBe("scheduled");
  });
});

describe("primeiro comentário na Página: só com a permissão", () => {
  const FB = (id: number) => ({ network: "facebook", whatsappId: id, kind: "image" });
  it("Página pelo login sem pages_manage_engagement: recusado", async () => {
    await expect(create(shared({ firstComment: "Link na bio", destinations: [FB(8)] }))).rejects.toMatchObject({ statusCode: 400, message: "ERR_POST_FIRST_COMMENT_PERMISSION" });
    expect(rows).toHaveLength(0);
  });
  it("com a permissão, ou por token colado (não dá para saber), aceita", async () => {
    await create(shared({ firstComment: "Link na bio", destinations: [FB(9)] }));
    await create(shared({ firstComment: "Link na bio", destinations: [FB(10)] }));
    expect(rows.map(r => r.firstComment)).toEqual(["Link na bio", "Link na bio"]);
  });
  it("o destino pode ir sem o comentário comum (a tela tira da Página sem permissão)", async () => {
    await create(shared({ firstComment: "Link na bio", destinations: [IG, { ...FB(8), firstComment: "" }] }));
    expect(rows.map(r => [r.network, r.firstComment])).toEqual([["instagram", "Link na bio"], ["facebook", null]]);
  });
  it("o overview diz quais Páginas podem comentar", async () => {
    const r = res();
    await overview({ user: admin, query: {} } as any, r);
    const out = r.json.mock.calls[0][0].connections;
    expect(out.find((c: any) => c.id === 8).canComment).toBe("missing");
    expect(out.find((c: any) => c.id === 9).canComment).toBe("ok");
    expect(out.find((c: any) => c.id === 10).canComment).toBe("unknown");
  });
});

describe("conferência dos arquivos antes de agendar (uma tabela por rede)", () => {
  const img = (w: number, h: number, extra: any = {}) => ({ file: "1-a.jpg", type: "image", name: null, width: w, height: h, ...extra });
  const vid = (sec: number, extra: any = {}) => ({ file: "1-a.mp4", type: "video", name: null, durationSec: sec, width: 1080, height: 1920, ...extra });
  it("proporção do feed do Instagram: de 4:5 a 1,91:1", () => {
    expect(mediaRuleProblem("instagram", "image", [img(1080, 1350)])).toBeNull();
    expect(mediaRuleProblem("instagram", "image", [img(1080, 1920)])).toBe("ERR_POST_MEDIA_RATIO");
    expect(mediaRuleProblem("instagram", "image", [img(3000, 1000)])).toBe("ERR_POST_MEDIA_RATIO");
    // Story aceita em pé
    expect(mediaRuleProblem("instagram", "story", [img(1080, 1920)])).toBeNull();
  });
  it("duração: Reels de 3 s a 15 min; vídeo de carrossel e de Story até 60 s; TikTok a partir de 3 s", () => {
    expect(mediaRuleProblem("instagram", "reel", [vid(2)])).toBe("ERR_POST_MEDIA_DURATION");
    expect(mediaRuleProblem("instagram", "reel", [vid(120)])).toBeNull();
    expect(mediaRuleProblem("instagram", "story", [vid(61)])).toBe("ERR_POST_MEDIA_DURATION");
    expect(mediaRuleProblem("instagram", "carousel", [img(1080, 1080), vid(90, { width: 1080, height: 1080 })])).toBe("ERR_POST_MEDIA_DURATION");
    expect(mediaRuleProblem("tiktok", "video", [vid(2)])).toBe("ERR_POST_MEDIA_DURATION");
  });
  it("tamanho: imagem do Instagram até 8 MB, foto da Página até 10 MB", () => {
    expect(mediaRuleProblem("instagram", "image", [img(1080, 1080, { size: 9 * 1024 * 1024 })])).toBe("ERR_POST_MEDIA_SIZE");
    expect(mediaRuleProblem("facebook", "image", [img(1080, 1080, { size: 9 * 1024 * 1024 })])).toBeNull();
  });
  it("sem as medidas (post antigo, arquivo que a tela não leu): não bloqueia", () => {
    expect(mediaRuleProblem("instagram", "image", [{ file: "1-a.jpg", type: "image", name: null } as any])).toBeNull();
  });
  it("as medidas ficam guardadas com o arquivo e o agendamento confere", async () => {
    const p = normalizePost({ network: "instagram", kind: "image", whatsappId: 7, media: [{ file: "1-a.jpg", width: "1080", height: 1920, size: 100, durationSec: -1 }], scheduledAt: FUTURE });
    expect(p.media[0]).toEqual({ file: "1-a.jpg", type: "image", name: null, width: 1080, height: 1920, size: 100 });
    expect(postProblem(p, { schedule: true })).toBe("ERR_POST_MEDIA_RATIO");
    expect(postProblem(p, { schedule: false })).toBeNull();
    await expect(create(shared({ media: [{ file: "1-a.jpg", width: 1080, height: 1920 }], destinations: [IG] }))).rejects.toMatchObject({ statusCode: 400, message: "ERR_POST_MEDIA_RATIO" });
  });
});

describe("Instagram: texto alternativo, capa do Reels e mostrar no feed", () => {
  it("guarda o texto alternativo, a capa (uma imagem) e o mostrar no feed", () => {
    const p = normalizePost({ network: "instagram", kind: "reel", options: { shareToFeed: false, altText: "  Aluna na biblioteca ", coverFile: "9-capa.png", other: 1 } });
    expect(p.options).toEqual({ shareToFeed: false, altText: "Aluna na biblioteca", coverFile: "9-capa.png" });
    expect(normalizePost({ network: "instagram", options: { coverFile: "../x.png" } }).options.coverFile).toBeUndefined();
  });
  it("capa que não é imagem: recusada ao agendar", () => {
    const p = normalizePost({ network: "instagram", kind: "reel", whatsappId: 7, media: [{ file: "1-a.mp4" }], options: { coverFile: "2-b.mp4" }, scheduledAt: FUTURE });
    expect(postProblem(p, { schedule: true })).toBe("ERR_POST_COVER");
  });
});

describe("listas paginadas, sem o corte fixo", () => {
  it("com page, devolve uma página e se há mais", async () => {
    for (let i = 0; i < 5; i += 1) await create(shared({ status: "draft", destinations: [IG] }));
    const r = res();
    await index({ user: admin, query: { page: "1", pageSize: "2" } } as any, r);
    expect(r.json.mock.calls[0][0]).toMatchObject({ page: 1, hasMore: true });
    expect(r.json.mock.calls[0][0].posts).toHaveLength(2);
    const r3 = res();
    await index({ user: admin, query: { page: "3", pageSize: "2" } } as any, r3);
    expect(r3.json.mock.calls[0][0]).toMatchObject({ page: 3, hasMore: false });
    expect(r3.json.mock.calls[0][0].posts).toHaveLength(1);
  });
  it("o resumo conta tudo, sem limite de linhas", async () => {
    for (let i = 0; i < 3; i += 1) await create(shared({ status: "draft", destinations: [IG] }));
    const SocialPost = (await import("../../src/models/SocialPost")).default as any;
    SocialPost.findAll.mockClear();
    const r = res();
    await summary({ user: admin, query: {} } as any, r);
    expect(r.json).toHaveBeenCalledWith({ scheduled: 0, failed: 0, draft: 3, publishedWeek: 0 });
    expect(SocialPost.findAll.mock.calls[0][0].limit).toBeUndefined();
  });
});

describe("a tabela de regras é uma só", () => {
  it("a tela usa exatamente a mesma tabela do servidor", async () => {
    const { MEDIA_RULES } = await import("../../src/services/PostServices/MediaRules");
    // @ts-ignore the screen is plain JavaScript
    const screen = await import("../../../frontend/src/pages/Posts/mediaRules.js");
    expect(screen.MEDIA_RULES).toEqual(MEDIA_RULES);
  });
});
