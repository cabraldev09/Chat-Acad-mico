import { beforeEach, describe, expect, it, vi } from "vitest";

// the comments endpoint of the Meta is simulated
const post = vi.fn();
vi.mock("axios", () => ({ default: { post: (...a: any[]) => post(...a), get: vi.fn() } }));
vi.mock("../../src/database", () => ({ default: { query: vi.fn(), getDialect: () => "postgres", transaction: vi.fn() } }));
vi.mock("../../src/utils/logger", () => ({ logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() } }));
const created: any[] = [];
const create = vi.fn();
vi.mock("../../src/models/InstagramComment", () => ({ default: { create: (...a: any[]) => create(...a), findAll: vi.fn() } }));
const notify = vi.fn();
vi.mock("../../src/services/NotificationServices/Notify", () => ({
  notify: (...a: any[]) => notify(...a),
  adminIds: async () => [1],
  managerIdsOfUser: async () => [1, 2]
}));

import { cleanModeration, moderationOf, moderationReason, recordComment } from "../../src/services/ChannelServices/InstagramModeration";

const on = cleanModeration({ enabled: true, words: "golpe\nfraude" });
const conn = (rule: any, ownerId: number | null = null) => ({ id: 4, name: "Instagram do polo", ownerId, config: JSON.stringify({ accessToken: "tok", mode: "oauth", commentModeration: rule }) });
const comment = (text: string, id = "c1") => ({ commentId: id, mediaId: "m1", fromId: "f1", username: "pessoa", text });

describe("moderação: o que é dado pessoal", () => {
  it("desligada por padrão; ligada, os três tipos de dado começam marcados", () => {
    expect(moderationOf({})).toEqual({ enabled: false, phone: true, cpf: true, email: true, words: "" });
    expect(moderationReason("meu zap 11 98765-4321", moderationOf({}))).toBeNull();
  });
  it("telefone, CPF, e-mail e palavras da lista", () => {
    expect(moderationReason("me chama no (11) 98765-4321", on)).toBe("telefone");
    expect(moderationReason("+55 69 9 9999 8888", on)).toBe("telefone");
    expect(moderationReason("liga 98765.4321", on)).toBe("telefone");
    expect(moderationReason("meu cpf 529.982.247-25", on)).toBe("cpf");
    expect(moderationReason("52998224725", on)).toBe("cpf");
    expect(moderationReason("escreve pra ana.souza@exemplo.com.br", on)).toBe("email");
    expect(moderationReason("isso é GOLPE", on)).toBe("palavra");
    expect(moderationReason("golpeado", on)).toBeNull();
    expect(moderationReason("quanto custa? R$ 1.500,00 em 2026", on)).toBeNull();
    expect(moderationReason("quero saber da bolsa", on)).toBeNull();
  });
  it("cada tipo pode ser desligado", () => {
    expect(moderationReason("(11) 98765-4321", cleanModeration({ enabled: true, phone: false }))).toBeNull();
    expect(moderationReason("529.982.247-25", cleanModeration({ enabled: true, cpf: false }))).toBeNull();
  });
});

describe("moderação: ocultar e avisar a equipe (endpoint da Meta simulado)", () => {
  beforeEach(() => {
    post.mockReset(); notify.mockReset(); create.mockReset(); created.length = 0;
    create.mockImplementation(async (data: any) => {
      const row: any = { ...data, hideStatus: "none", hiddenReason: null, set(v: any) { Object.assign(this, v); }, save: vi.fn() };
      created.push(row);
      return row;
    });
    post.mockResolvedValue({ data: { success: true } });
  });

  it("oculta o comentário com telefone e o aviso não copia o dado", async () => {
    const row: any = await recordComment(conn({ enabled: true }, 9) as any, comment("me liga (11) 98765-4321"));
    expect(post).toHaveBeenCalledTimes(1);
    const [url, body, opts] = post.mock.calls[0];
    expect(url).toMatch(/graph\.instagram\.com.*\/c1$/);
    expect(body).toBeNull();
    expect(opts.params).toMatchObject({ hide: true, access_token: "tok" });
    expect(row.hideStatus).toBe("hidden");
    expect(row.hiddenReason).toBe("telefone");
    const [users, notice] = notify.mock.calls[0];
    expect(users).toEqual([1, 2]);
    expect(notice.dedupeKey).toBe("ig-moderation:c1");
    expect(JSON.stringify(notice)).not.toMatch(/98765|4321|pessoa/);
    expect(notice.body).toMatch(/um telefone/);
  });

  it("sem regra ligada, o comentário só é guardado", async () => {
    await recordComment(conn(undefined) as any, comment("(11) 98765-4321"));
    expect(create).toHaveBeenCalledTimes(1);
    expect(post).not.toHaveBeenCalled();
    expect(notify).not.toHaveBeenCalled();
  });

  it("webhook repetido: nada é ocultado nem avisado de novo", async () => {
    create.mockRejectedValueOnce({ name: "SequelizeUniqueConstraintError" });
    expect(await recordComment(conn({ enabled: true }) as any, comment("(11) 98765-4321"))).toBeNull();
    expect(post).not.toHaveBeenCalled();
    expect(notify).not.toHaveBeenCalled();
  });

  it("a Meta recusou: fica como falha e a administração é avisada para conferir a permissão", async () => {
    post.mockRejectedValue({ response: { data: { error: { message: "permission" } } } });
    const row: any = await recordComment(conn({ enabled: true }) as any, comment("ana@exemplo.com"));
    expect(row.hideStatus).toBe("failed");
    expect(notify.mock.calls[0][0]).toEqual([1]);
    expect(notify.mock.calls[0][1].level).toBe("warning");
    expect(notify.mock.calls[0][1].body).not.toMatch(/ana@/);
  });
});
