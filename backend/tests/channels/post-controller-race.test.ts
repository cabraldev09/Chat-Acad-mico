import { Op } from "sequelize";
import { beforeEach, describe, expect, it, vi } from "vitest";

// Publicações: editar, apagar ou tentar de novo no instante em que a fila reserva o post não pode reenfileirá-lo (ele sairia duas vezes).
// The write is conditional (status and claim in the WHERE): when the queue got there first, the answer is 409 and nothing is changed.
const posts: any[] = [];
const { postUpdate, postDestroy } = vi.hoisted(() => ({ postUpdate: vi.fn(), postDestroy: vi.fn() }));
vi.mock("../../src/models/SocialPost", () => ({
  default: { findByPk: vi.fn(async (id: number) => posts.find(p => p.id === id) || null), update: postUpdate, destroy: postDestroy }
}));
vi.mock("../../src/models/Whatsapp", () => ({ default: { findByPk: vi.fn(async () => null), findAll: vi.fn(async () => []) } }));
vi.mock("../../src/models/SocialAccount", () => ({ default: { findByPk: vi.fn(async () => null), findAll: vi.fn(async () => []) } }));
vi.mock("../../src/models/Polo", () => ({ default: { findByPk: vi.fn(async () => null), findAll: vi.fn(async () => []) } }));
vi.mock("../../src/models/User", () => ({ default: { findByPk: vi.fn(async () => null), findAll: vi.fn(async () => []) } }));
vi.mock("../../src/models/ChatFlow", () => ({ default: { findByPk: vi.fn(async () => null) } }));
vi.mock("../../src/models/PoloMember", () => ({ default: { findAll: vi.fn(async () => []), count: vi.fn(async () => 0) } }));
vi.mock("../../src/helpers/AppSettings", () => ({ getSetting: vi.fn(async (_k: string, d: string) => d), setSetting: vi.fn() }));
vi.mock("../../src/services/PostServices/Instagram", () => ({ PUBLISH_PERMISSION: "p", POSTS_IG_ENABLED: "x", instagramEnabled: vi.fn(async () => false), publishingQuota: vi.fn() }));
vi.mock("../../src/services/PostServices/Facebook", () => ({ FB_PUBLISH_PERMISSION: "p", POSTS_FB_ENABLED: "y", facebookEnabled: vi.fn(async () => false) }));

import { remove, retry, update } from "../../src/controllers/PostController";

const admin = { id: 1, profile: "admin", role: "admin" };
const post = (v: any = {}) => {
  const p: any = { id: 5, status: "scheduled", claimedAt: null, network: "instagram", kind: "image", media: "[]", options: "{}", createdBy: 1, poloId: null, caption: "oi", attempts: 0, toJSON: () => ({ ...p }) };
  Object.assign(p, v);
  posts.push(p);
  return p;
};
const res = () => { const r: any = { json: vi.fn(() => r), status: vi.fn(() => r), send: vi.fn(() => r) }; return r; };
const req = (body: any = {}) => ({ user: admin, params: { id: "5" }, body: { network: "instagram", kind: "image", caption: "novo texto", ...body } } as any);

beforeEach(() => {
  posts.length = 0;
  postUpdate.mockReset();
  postDestroy.mockReset();
});

describe("publicações: a fila reservou o post no meio da edição (post duplicado)", () => {
  it("editar: a gravação só vale se o post ainda não foi reservado nem saiu; se a fila chegou antes, 409 e nada muda", async () => {
    post();
    postUpdate.mockResolvedValueOnce([0]);
    await expect(update(req(), res())).rejects.toMatchObject({ statusCode: 409, message: "ERR_POST_LOCKED" });
    const [, options] = postUpdate.mock.calls[0] as any;
    expect(options.where).toMatchObject({ id: 5, claimedAt: null });
    expect(options.where.status[Op.notIn]).toEqual(["publishing", "published"]);
  });

  it("editar sem corrida: grava e devolve o post", async () => {
    const p = post();
    postUpdate.mockResolvedValueOnce([1]);
    const r = res();
    await update(req(), r);
    expect(postUpdate).toHaveBeenCalledTimes(1);
    expect(r.json).toHaveBeenCalled();
    expect(p.status).toBe("scheduled");
  });

  it("apagar: com o post sendo publicado (ou reservado) na hora, 409 e nada é apagado", async () => {
    post();
    postDestroy.mockResolvedValueOnce(0);
    await expect(remove(req(), res())).rejects.toMatchObject({ statusCode: 409, message: "ERR_POST_LOCKED" });
    const [options] = postDestroy.mock.calls[0] as any;
    expect(options.where).toMatchObject({ id: 5, claimedAt: null });
    expect(options.where.status[Op.ne]).toBe("publishing");
  });

  it("apagar sem corrida: 204", async () => {
    post({ status: "published" });
    postDestroy.mockResolvedValueOnce(1);
    const r = res();
    await remove(req(), r);
    expect(r.status).toHaveBeenCalledWith(204);
  });

  it("tentar de novo: só volta para a fila quem ainda está falhado e sem reserva; se a fila chegou antes, 409", async () => {
    post({ status: "failed", whatsappId: 3, network: "instagram", kind: "image", media: JSON.stringify([{ file: "a.jpg", type: "image" }]) });
    postUpdate.mockResolvedValueOnce([0]);
    await expect(retry(req(), res())).rejects.toMatchObject({ statusCode: 409 });
    const [values, options] = postUpdate.mock.calls[0] as any;
    expect(values).toMatchObject({ status: "scheduled", attempts: 0, claimedAt: null, error: null });
    expect(options.where).toMatchObject({ id: 5, status: "failed", claimedAt: null });
  });

  it("tentar de novo num post que não falhou continua recusado", async () => {
    post({ status: "published" });
    await expect(retry(req(), res())).rejects.toMatchObject({ statusCode: 409, message: "ERR_POST_NOT_FAILED" });
    expect(postUpdate).not.toHaveBeenCalled();
  });
});
