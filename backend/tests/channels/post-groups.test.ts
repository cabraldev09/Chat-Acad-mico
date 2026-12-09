import { Op } from "sequelize";
import { beforeEach, describe, expect, it, vi } from "vitest";

// Publicações para várias redes: uma publicação vira um post por destino (mesmo groupId). Editar e apagar a publicação mexe só no que
// ainda não saiu; o que a fila reservou no meio da edição faz tudo voltar atrás (409). O banco é simulado em memória, com a transação
// desfazendo o que foi gravado quando algo falha.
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
    sequelize: {
      transaction: vi.fn(async (fn: any) => {
        const before = rows.map(r => ({ ...r }));
        try {
          return await fn({});
        } catch (e) {
          rows.length = 0;
          before.forEach(r => rows.push(asRow(r)));
          throw e;
        }
      })
    },
    create: vi.fn(async (v: any) => { const r = asRow({ id: nextId++, claimedAt: null, publishedAt: null, ...v }); rows.push(r); return r; }),
    findByPk: vi.fn(async (id: number) => rows.find(r => r.id === id) || null),
    findAll: vi.fn(async ({ where }: any = {}) => rows.filter(r => matches(r, where))),
    update: vi.fn(async (patch: any, { where }: any) => { const hit = rows.filter(r => matches(r, where)); hit.forEach(r => Object.assign(r, patch)); return [hit.length]; }),
    destroy: vi.fn(async ({ where }: any) => { const hit = rows.filter(r => matches(r, where)); hit.forEach(r => rows.splice(rows.indexOf(r), 1)); return hit.length; })
  }
}));
const CONNS: Record<number, any> = { 7: { id: 7, channel: "instagram", ownerId: null }, 8: { id: 8, channel: "messenger", ownerId: null } };
vi.mock("../../src/models/Whatsapp", () => ({ default: { findByPk: vi.fn(async (id: number) => CONNS[id] || null), findAll: vi.fn(async () => []) } }));
vi.mock("../../src/models/SocialAccount", () => ({ default: { findByPk: vi.fn(async (id: number) => (id === 21 ? { id: 21, network: "tiktok", ownerId: null } : null)), findAll: vi.fn(async () => []) } }));
vi.mock("../../src/models/Polo", () => ({ default: { findByPk: vi.fn(async () => null), findAll: vi.fn(async () => []) } }));
vi.mock("../../src/models/User", () => ({ default: { findByPk: vi.fn(async () => null), findAll: vi.fn(async () => []) } }));
vi.mock("../../src/models/ChatFlow", () => ({ default: { findByPk: vi.fn(async () => ({ id: 3 })) } }));
vi.mock("../../src/models/PoloMember", () => ({ default: { findAll: vi.fn(async () => []), count: vi.fn(async () => 0) } }));
vi.mock("../../src/helpers/AppSettings", () => ({ getSetting: vi.fn(async (_k: string, d: string) => d), setSetting: vi.fn() }));
vi.mock("../../src/services/PostServices/Instagram", () => ({ PUBLISH_PERMISSION: "p", POSTS_IG_ENABLED: "x", instagramEnabled: vi.fn(async () => false), publishingQuota: vi.fn() }));
vi.mock("../../src/services/PostServices/Facebook", () => ({ FB_PUBLISH_PERMISSION: "p", POSTS_FB_ENABLED: "y", facebookEnabled: vi.fn(async () => false) }));

import { removeGroup, store, summary, update, updateGroup } from "../../src/controllers/PostController";

const admin = { id: 1, profile: "admin", role: "admin" };
const res = () => { const r: any = { json: vi.fn(() => r), status: vi.fn(() => r), send: vi.fn(() => r) }; return r; };
const FUTURE = new Date(Date.now() + 86400000).toISOString();
const IMG = [{ file: "1-foto.jpg", name: "foto.jpg" }];
const shared = (over: any = {}) => ({ caption: "Vestibular aberto", media: IMG, scheduledAt: FUTURE, status: "scheduled", ...over });
const IG = { network: "instagram", whatsappId: 7, kind: "image" };
const FB = { network: "facebook", whatsappId: 8, kind: "image" };
const create = async (body: any) => { const r = res(); await store({ user: admin, body, params: {} } as any, r); return r.json.mock.calls[0][0]; };
const groupReq = (key: string, body: any = {}) => ({ user: admin, params: { key }, body } as any);

beforeEach(() => { rows.length = 0; nextId = 1; });

describe("publicação para várias redes: criar", () => {
  it("cria um post por destino, com o mesmo groupId; a legenda própria vale só para a sua rede", async () => {
    const out = await create(shared({ destinations: [IG, { ...FB, caption: "Texto só da Página" }] }));
    expect(out.posts).toHaveLength(2);
    expect(rows.map(r => r.network)).toEqual(["instagram", "facebook"]);
    expect(new Set(rows.map(r => r.groupId)).size).toBe(1);
    expect(rows[0].groupId).toBe(out.groupId);
    expect(rows.map(r => r.caption)).toEqual(["Vestibular aberto", "Texto só da Página"]);
    expect(rows.every(r => r.status === "scheduled" && r.nextAttemptAt)).toBe(true);
  });

  it("um destino com problema impede todos: nada é criado pela metade", async () => {
    // o Instagram não publica texto sem imagem; a Página publicaria
    await expect(create(shared({ media: [], destinations: [{ ...IG, kind: "image" }, { ...FB, kind: "text" }] }))).rejects.toMatchObject({ statusCode: 400, message: "ERR_POST_MEDIA_COUNT" });
    expect(rows).toHaveLength(0);
  });

  it("sem destino, destino repetido ou mais de 10: recusado", async () => {
    await expect(create(shared({ destinations: [] }))).rejects.toMatchObject({ message: "ERR_POST_DESTINATIONS" });
    await expect(create(shared({ destinations: [IG, IG] }))).rejects.toMatchObject({ message: "ERR_POST_DESTINATIONS" });
    await expect(create(shared({ destinations: Array.from({ length: 11 }, (_, i) => ({ ...IG, whatsappId: i + 1 })) }))).rejects.toMatchObject({ message: "ERR_POST_DESTINATIONS" });
    expect(rows).toHaveLength(0);
  });

  it("a automação de comentários vai só para as redes que têm o gatilho; o TikTok não recebe e não bloqueia", async () => {
    const video = [{ file: "2-aula.mp4", name: "aula.mp4" }];
    const tiktok = { network: "tiktok", accountId: 21, kind: "video", options: { privacyLevel: "SELF_ONLY" } };
    await create(shared({ status: "draft", media: video, automation: { keywords: "bolsa", dmText: "Oi", flowId: 3 }, destinations: [{ ...IG, kind: "reel" }, tiktok] }));
    expect(rows.find(r => r.network === "instagram").automation).toMatch(/bolsa/);
    expect(rows.find(r => r.network === "tiktok").automation).toBeNull();
    expect(rows.find(r => r.network === "tiktok").firstComment).toBeNull();
  });
});

describe("publicação para várias redes: editar e apagar", () => {
  it("edita as redes que não saíram, acrescenta e tira redes; a que já saiu fica como está", async () => {
    const { groupId } = await create(shared({ destinations: [IG, FB] }));
    const [ig, fb] = rows;
    Object.assign(fb, { status: "published", publishedAt: new Date() });
    const r = res();
    await updateGroup(groupReq(groupId, shared({ caption: "Novo texto", destinations: [{ ...IG, id: ig.id }] })), r);
    expect(rows.find(x => x.id === ig.id).caption).toBe("Novo texto");
    expect(rows.find(x => x.id === fb.id)).toMatchObject({ status: "published", caption: "Vestibular aberto" });
    // a Página publicada ficou fora da edição e não foi apagada
    expect(rows).toHaveLength(2);
    // tirar o Instagram (não saiu) e pôr o TikTok
    await updateGroup(groupReq(groupId, shared({ status: "draft", media: [{ file: "2-aula.mp4" }], destinations: [{ network: "tiktok", accountId: 21, kind: "video" }] })), res());
    expect(rows.map(x => x.network).sort()).toEqual(["facebook", "tiktok"]);
    expect(rows.every(x => x.groupId === groupId)).toBe(true);
  });

  it("mandar na edição uma rede que está saindo ou já saiu: 409 e nada muda", async () => {
    const { groupId } = await create(shared({ destinations: [IG, FB] }));
    const [ig, fb] = rows;
    Object.assign(fb, { status: "publishing", claimedAt: new Date() });
    await expect(updateGroup(groupReq(groupId, shared({ caption: "x", destinations: [{ ...IG, id: ig.id }, { ...FB, id: fb.id }] })), res())).rejects.toMatchObject({ statusCode: 409, message: "ERR_POST_GROUP_LOCKED" });
    expect(rows.map(x => x.caption)).toEqual(["Vestibular aberto", "Vestibular aberto"]);
  });

  it("a fila reservou uma rede no meio da edição: tudo volta atrás (409), nada fica pela metade", async () => {
    const { groupId } = await create(shared({ destinations: [IG, FB] }));
    const [ig, fb] = rows;
    // entre a leitura da edição e a gravação, a fila pega a Página
    const SocialPost = (await import("../../src/models/SocialPost")).default as any;
    const original = SocialPost.update.getMockImplementation();
    SocialPost.update.mockImplementationOnce(async (patch: any, opts: any) => original(patch, opts));
    SocialPost.update.mockImplementationOnce(async () => { fb.claimedAt = new Date(); fb.status = "publishing"; return [0]; });
    await expect(updateGroup(groupReq(groupId, shared({ caption: "Novo", destinations: [{ ...IG, id: ig.id }, { ...FB, id: fb.id }] })), res())).rejects.toMatchObject({ statusCode: 409 });
    expect(rows.find(x => x.id === ig.id).caption).toBe("Vestibular aberto");
  });

  it("apagar: some com todas as redes; com uma rede saindo agora, 409 e nada é apagado", async () => {
    const { groupId } = await create(shared({ destinations: [IG, FB] }));
    rows[1].status = "publishing";
    rows[1].claimedAt = new Date();
    await expect(removeGroup(groupReq(groupId), res())).rejects.toMatchObject({ statusCode: 409, message: "ERR_POST_GROUP_LOCKED" });
    expect(rows).toHaveLength(2);
    Object.assign(rows[1], { status: "published", claimedAt: null });
    const r = res();
    await removeGroup(groupReq(groupId), r);
    expect(r.status).toHaveBeenCalledWith(204);
    expect(rows).toHaveLength(0);
  });

  it("um post de antes dos grupos é editado como publicação de uma rede e ganha grupo ao receber outra rede", async () => {
    rows.push(asRow({ id: 50, network: "instagram", whatsappId: 7, kind: "image", status: "draft", claimedAt: null, groupId: null, createdBy: 1, poloId: null, caption: "antigo", media: "[]", options: "{}" }));
    nextId = 51;
    await updateGroup(groupReq("50", shared({ status: "draft", destinations: [{ ...IG, id: 50 }, FB] })), res());
    expect(rows).toHaveLength(2);
    expect(rows[0].groupId).toBeTruthy();
    expect(rows[1].groupId).toBe(rows[0].groupId);
  });

  it("de outra pessoa (coordenação sem o polo): não acha", async () => {
    const { groupId } = await create(shared({ destinations: [IG] }));
    rows[0].createdBy = 99;
    rows[0].poloId = 4;
    const coord = { id: 2, profile: "coordenacao", role: "coordenacao" };
    await expect(removeGroup({ user: coord, params: { key: groupId }, body: {} } as any, res())).rejects.toMatchObject({ statusCode: 404 });
    expect(rows).toHaveLength(1);
  });

  it("o PUT de um post só continua valendo para a rede dele", async () => {
    await create(shared({ destinations: [IG, FB] }));
    const r = res();
    await update({ user: admin, params: { id: String(rows[1].id) }, body: { ...FB, ...shared({ caption: "Só a Página" }) } } as any, r);
    expect(rows.map(x => x.caption)).toEqual(["Vestibular aberto", "Só a Página"]);
  });
});

describe("resumo do alto da tela", () => {
  it("conta por publicação, não por rede", async () => {
    await create(shared({ destinations: [IG, FB] }));
    await create(shared({ status: "draft", destinations: [IG] }));
    const g3 = await create(shared({ destinations: [IG, FB] }));
    rows.filter(r => r.groupId === g3.groupId).forEach(r => Object.assign(r, { status: "published", publishedAt: new Date() }));
    rows.push(asRow({ id: 90, status: "failed", groupId: null }));
    const r = res();
    await summary({ user: admin, query: { from: new Date(Date.now() - 86400000).toISOString(), to: new Date(Date.now() + 86400000).toISOString() } } as any, r);
    expect(r.json).toHaveBeenCalledWith({ scheduled: 1, failed: 1, draft: 1, publishedWeek: 1 });
  });
});
