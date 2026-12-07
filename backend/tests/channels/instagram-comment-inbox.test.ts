import { beforeEach, describe, expect, it, vi } from "vitest";

// the comments and messages endpoints of the Meta are simulated
const post = vi.fn();
vi.mock("axios", () => ({ default: { post: (...a: any[]) => post(...a), get: vi.fn() } }));
vi.mock("../../src/database", () => ({ default: { query: vi.fn(), getDialect: () => "postgres", transaction: vi.fn() } }));
vi.mock("../../src/utils/logger", () => ({ logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() } }));
const row: any = {};
const update = vi.fn();
vi.mock("../../src/models/InstagramComment", () => ({ default: { findOne: async () => row.current, update: (...a: any[]) => update(...a), findAll: vi.fn() } }));
const actionCount = vi.fn();
vi.mock("../../src/models/InstagramCommentAction", () => ({ default: { count: (...a: any[]) => actionCount(...a), findAll: vi.fn(async () => []) } }));
const whatsappRow: any = { current: null };
vi.mock("../../src/models/Whatsapp", () => ({ default: { findByPk: async () => whatsappRow.current } }));
const reaches = vi.fn();
vi.mock("../../src/helpers/PoloAccess", () => ({ coordinationReachesConnection: (...a: any[]) => reaches(...a) }));

import { privateStateOf, replyInPrivate, replyInPublic } from "../../src/services/ChannelServices/InstagramCommentInbox";
import { canUseInstagramConnection, instagramUserAllowed } from "../../src/middleware/canManageWhatsapp";

const DAY = 86400000;
const conn = { id: 4, config: JSON.stringify({ accessToken: "tok", mode: "oauth" }) };
const comment = (patch: any = {}) => ({ id: 8, commentId: "c1", createdAt: new Date(Date.now() - DAY), privateReplyAt: null, set(v: any) { Object.assign(this, v); }, save: vi.fn(), ...patch });

describe("comentários: resposta privada (uma por comentário, até 7 dias)", () => {
  beforeEach(() => {
    post.mockReset(); update.mockReset(); actionCount.mockReset();
    post.mockResolvedValue({ data: { message_id: "m1" } });
    update.mockResolvedValue([1]);
    actionCount.mockResolvedValue(0);
    row.current = comment();
  });

  it("estado: disponível até 7 dias, depois expirada; enviada vence tudo", () => {
    const now = Date.now();
    expect(privateStateOf(new Date(now - 6 * DAY), false, now)).toBe("available");
    expect(privateStateOf(new Date(now - 8 * DAY), false, now)).toBe("expired");
    expect(privateStateOf(new Date(now - DAY), true, now)).toBe("sent");
  });

  it("envia pela resposta privada da Meta e trava o comentário", async () => {
    await replyInPrivate(conn as any, "c1", " Oi, te chamei aqui ", 3);
    const [url, body, opts] = post.mock.calls[0];
    expect(url).toMatch(/graph\.instagram\.com.*\/me\/messages$/);
    expect(body).toEqual({ recipient: { comment_id: "c1" }, message: { text: "Oi, te chamei aqui" } });
    expect(opts.params.access_token).toBe("tok");
    expect(update.mock.calls[0][1]).toEqual({ where: { id: 8, privateReplyAt: null } });
  });

  it("já usada pela tela, por um gatilho ou por outro clique ao mesmo tempo: recusa sem chamar a Meta", async () => {
    row.current = comment({ privateReplyAt: new Date() });
    await expect(replyInPrivate(conn as any, "c1", "Oi", 3)).rejects.toThrow("ERR_IG_PRIVATE_REPLY_USED");
    row.current = comment();
    actionCount.mockResolvedValue(1);
    await expect(replyInPrivate(conn as any, "c1", "Oi", 3)).rejects.toThrow("ERR_IG_PRIVATE_REPLY_USED");
    actionCount.mockResolvedValue(0);
    update.mockResolvedValue([0]);
    await expect(replyInPrivate(conn as any, "c1", "Oi", 3)).rejects.toThrow("ERR_IG_PRIVATE_REPLY_USED");
    expect(post).not.toHaveBeenCalled();
  });

  it("depois de 7 dias: recusa", async () => {
    row.current = comment({ createdAt: new Date(Date.now() - 8 * DAY) });
    await expect(replyInPrivate(conn as any, "c1", "Oi", 3)).rejects.toThrow("ERR_IG_PRIVATE_REPLY_EXPIRED");
  });

  it("a Meta recusou: a trava volta e a equipe pode tentar de novo", async () => {
    post.mockRejectedValue({ response: { data: { error: { message: "x" } } } });
    await expect(replyInPrivate(conn as any, "c1", "Oi", 3)).rejects.toThrow("ERR_IG_REPLY_FAILED");
    expect(update).toHaveBeenCalledTimes(2);
    expect(update.mock.calls[1][0]).toEqual({ privateReplyAt: null });
  });

  it("texto vazio ou longo demais", async () => {
    await expect(replyInPrivate(conn as any, "c1", "  ", 3)).rejects.toThrow("ERR_IG_REPLY_TEXT");
    await expect(replyInPublic(conn as any, "c1", "x".repeat(1001), 3)).rejects.toThrow("ERR_IG_REPLY_TEXT");
  });

  it("resposta pública vai para /replies e fica guardada", async () => {
    const r: any = await replyInPublic(conn as any, "c1", "Te chamei no direct", 3);
    expect(post.mock.calls[0][0]).toMatch(/\/c1\/replies$/);
    expect(post.mock.calls[0][2].params.message).toBe("Te chamei no direct");
    expect(r.publicReply).toBe("Te chamei no direct");
    expect(r.save).toHaveBeenCalled();
  });
});

describe("comentários: quem usa a conexão", () => {
  it("consultor na conexão de atendimento; tutor na de tutoria; nunca a conexão de outra pessoa", () => {
    expect(instagramUserAllowed("consultor", 5, { ownerId: null, team: null })).toBe(true);
    expect(instagramUserAllowed("consultor", 5, { ownerId: null, team: "tutoria" })).toBe(false);
    expect(instagramUserAllowed("tutor", 5, { ownerId: null, team: "tutoria" })).toBe(true);
    expect(instagramUserAllowed("tutor", 5, { ownerId: null, team: null })).toBe(false);
    expect(instagramUserAllowed("consultor", 5, { ownerId: 6, team: null })).toBe(false);
    expect(instagramUserAllowed("consultor", 5, { ownerId: 5, team: null })).toBe(true);
    expect(instagramUserAllowed("relacionamento", 5, { ownerId: null, team: null })).toBe(false);
  });

  it("coordenação só a conexão dos seus polos; conexão que não é do Instagram não existe aqui", async () => {
    const run = async (user: any) => {
      const next = vi.fn();
      await canUseInstagramConnection({ params: { whatsappId: "4" }, user } as any, {} as any, next);
      return next;
    };
    whatsappRow.current = { id: 4, channel: "instagram", ownerId: 9, team: null };
    reaches.mockResolvedValueOnce(false);
    await expect(run({ id: 2, profile: "user", role: "coordenacao" })).rejects.toThrow("ERR_NO_PERMISSION");
    reaches.mockResolvedValueOnce(true);
    expect(await run({ id: 2, profile: "user", role: "coordenacao" })).toHaveBeenCalled();
    await expect(run({ id: 5, profile: "user", role: "consultor" })).rejects.toThrow("ERR_NO_PERMISSION");
    whatsappRow.current = { id: 4, channel: "whatsapp", ownerId: null, team: null };
    await expect(run({ id: 1, profile: "admin" })).rejects.toThrow("ERR_NO_WAPP_FOUND");
  });
});
