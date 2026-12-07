import { beforeEach, describe, expect, it, vi } from "vitest";

// Comentário na Página do Facebook vira conversa no Messenger: the webhook "feed" of the Page, with the Graph API simulated.
const settings: Record<string, string> = {};
const calls: Array<{ method: string; url: string; params: any; body: any }> = [];
let graph: (method: string, path: string, body: any) => any = () => ({});
const actions: any[] = [];
const triggers: any[] = [];

vi.mock("axios", () => {
  const handle = async (method: string, url: string, body: any, params: any) => {
    calls.push({ method, url, params: params || {}, body });
    return { data: await graph(method, url.replace(/^https:\/\/[^/]+\/(v\d+\.\d+\/)?/, ""), body) };
  };
  return { default: { get: vi.fn((url: string, cfg: any) => handle("GET", url, null, cfg?.params)), post: vi.fn((url: string, body: any, cfg: any) => handle("POST", url, body, cfg?.params)) } };
});
vi.mock("../../src/helpers/AppSettings", () => ({
  getSetting: vi.fn(async (k: string, fallback: string) => (k in settings ? settings[k] : fallback)),
  setSetting: vi.fn(async (k: string, v: string) => { settings[k] = v; })
}));
vi.mock("../../src/channels/types", () => ({ getConfig: (w: any) => w.cfg }));
vi.mock("../../src/utils/logger", () => ({ logger: { warn: vi.fn(), error: vi.fn(), info: vi.fn() } }));
vi.mock("../../src/models/AutomationTrigger", () => ({
  default: {
    findAll: vi.fn(async ({ where }: any) => triggers.filter(t => t.event === where.event && t.active === where.active)),
    // the delivery step reads the config of the trigger that answered (links and follow rule)
    findByPk: vi.fn(async (id: number) => triggers.find(t => t.id === id) || null)
  }
}));
vi.mock("../../src/models/InstagramCommentAction", () => ({
  default: {
    create: vi.fn(async (v: any) => {
      if (actions.some(a => a.commentId === v.commentId)) throw Object.assign(new Error("unique"), { name: "SequelizeUniqueConstraintError" });
      const a: any = { id: actions.length + 1, createdAt: new Date(), flowStartedAt: null, ...v };
      a.update = vi.fn(async (p: any) => Object.assign(a, p));
      actions.push(a);
      return a;
    }),
    findOne: vi.fn(async ({ where }: any) => actions.find(a => a.whatsappId === where.whatsappId && a.fromId === where.fromId && a.dmStatus === "sent" && a.flowId && !a.flowStartedAt) || null),
    update: vi.fn(async (patch: any, { where }: any) => {
      const hit = actions.filter(a => a.id === where.id && !a.flowStartedAt);
      hit.forEach(a => Object.assign(a, patch));
      return [hit.length];
    })
  }
}));
vi.mock("../../src/models/ChatFlow", () => ({ default: { findByPk: vi.fn(async (id: number) => ({ id, status: "published" })) } }));
const startFlow = vi.fn(async () => true);
vi.mock("../../src/services/FlowServices/Runner", () => ({ startFlowForTicket: (...a: any[]) => (startFlow as any)(...a) }));

import { FB_COMMENT_EVENT, FB_COMMENTS_ENABLED, handleFacebookFeed } from "../../src/services/ChannelServices/FacebookComments";
import { runCommentFlow } from "../../src/services/ChannelServices/InstagramComments";
import { facebookScopes, facebookWebhookFields } from "../../src/helpers/FacebookApp";

const page = { id: 8, channel: "messenger", cfg: { mode: "fb_login", pageId: "901", accessToken: "page-tok" } } as any;
const trigger = (over: any = {}) => {
  const t: any = { id: 30 + triggers.length, event: FB_COMMENT_EVENT, active: true, flowId: 4, runCount: 0, config: JSON.stringify({ keywords: "bolsa", publicReplies: "Te chamei no Messenger!", dmText: "Oi! Quer saber da bolsa?" }), ...over };
  t.update = vi.fn(async (p: any) => Object.assign(t, p));
  triggers.push(t);
  return t;
};
const comment = (over: any = {}) => ({ item: "comment", verb: "add", comment_id: "901_555_1", post_id: "901_555", parent_id: "901_555", message: "Quero a BOLSA", from: { id: "4321", name: "Ana" }, ...over });
const happy = (over: Record<string, any> = {}) => (method: string, path: string) => {
  const key = `${method} ${path}`;
  if (key in over) { const v = over[key]; return typeof v === "function" ? v() : v; }
  if (/^POST 901_555_\d+\/comments$/.test(key)) return { id: "r1" };
  if (key === "POST me/messages") return { recipient_id: "PSID-77", message_id: "m1" };
  throw new Error(`rota não simulada: ${key}`);
};
const only = (method: string, path: string) => calls.filter(c => c.method === method && c.url.endsWith(path));

beforeEach(() => {
  calls.length = 0;
  actions.length = 0;
  triggers.length = 0;
  startFlow.mockClear();
  Object.keys(settings).forEach(k => delete settings[k]);
  settings[FB_COMMENTS_ENABLED] = "true";
  graph = happy();
});

describe("comentário da Página: o gatilho responde", () => {
  it("desligado: nada acontece e o login não pede as permissões de comentários", async () => {
    settings[FB_COMMENTS_ENABLED] = "false";
    trigger();
    await handleFacebookFeed(page, "901", comment());
    expect(calls).toHaveLength(0);
    expect(actions).toHaveLength(0);
    expect(await facebookScopes()).not.toContain("pages_manage_engagement");
    expect(await facebookWebhookFields()).not.toContain("feed");
    settings[FB_COMMENTS_ENABLED] = "true";
    expect(await facebookScopes()).toEqual(expect.arrayContaining(["pages_read_engagement", "pages_manage_engagement"]));
    expect(await facebookWebhookFields()).toContain("feed");
  });

  it("palavra encontrada: responde em público, manda uma resposta privada pelo comentário e guarda quem é no Messenger", async () => {
    const t = trigger();
    await handleFacebookFeed(page, "901", comment());
    expect(only("POST", "901_555_1/comments")[0].params).toMatchObject({ message: "Te chamei no Messenger!", access_token: "page-tok" });
    const dm = only("POST", "me/messages")[0];
    expect(dm.body).toEqual({ recipient: { comment_id: "901_555_1" }, message: { text: "Oi! Quer saber da bolsa?" } });
    expect(dm.params.access_token).toBe("page-tok");
    expect(actions[0]).toMatchObject({ whatsappId: 8, triggerId: t.id, commentId: "901_555_1", mediaId: "901_555", fromId: "PSID-77", publicStatus: "sent", dmStatus: "sent", flowId: 4 });
    expect(t.runCount).toBe(1);
  });

  it("o mesmo comentário entregue duas vezes: uma resposta privada só", async () => {
    trigger();
    await handleFacebookFeed(page, "901", comment());
    await handleFacebookFeed(page, "901", comment());
    expect(only("POST", "me/messages")).toHaveLength(1);
    expect(actions).toHaveLength(1);
  });

  it("ignora o comentário da própria Página, edições, remoções e o que não é comentário", async () => {
    trigger();
    await handleFacebookFeed(page, "901", comment({ from: { id: "901", name: "Escola" } }));
    await handleFacebookFeed(page, "901", comment({ verb: "edited" }));
    await handleFacebookFeed(page, "901", comment({ verb: "remove" }));
    await handleFacebookFeed(page, "901", { item: "reaction", verb: "add", post_id: "901_555", from: { id: "1" } });
    expect(calls).toHaveLength(0);
  });

  it("sem a palavra, de outra Página ou de outro post: não responde", async () => {
    trigger({ config: JSON.stringify({ whatsappId: 99, publicReplies: "Oi" }) });
    trigger({ config: JSON.stringify({ keywords: "matrícula", publicReplies: "Oi" }) });
    trigger({ config: JSON.stringify({ mediaId: "901_999", publicReplies: "Oi" }) });
    await handleFacebookFeed(page, "901", comment());
    expect(calls).toHaveLength(0);
  });

  it("o gatilho do post escolhido vence o geral", async () => {
    trigger({ config: JSON.stringify({ publicReplies: "geral" }) });
    const specific = trigger({ config: JSON.stringify({ mediaId: "901_555", publicReplies: "deste post" }) });
    await handleFacebookFeed(page, "901", comment());
    expect(actions[0].triggerId).toBe(specific.id);
    expect(only("POST", "901_555_1/comments")[0].params.message).toBe("deste post");
  });

  it("resposta privada recusada: fica registrada, sem token no erro", async () => {
    trigger();
    graph = happy({ "POST me/messages": () => { throw Object.assign(new Error("fail"), { response: { data: { error: { message: "(#10) access_token=page-tok sem pages_messaging" } } } }); } });
    await handleFacebookFeed(page, "901", comment());
    expect(actions[0]).toMatchObject({ publicStatus: "sent", dmStatus: "failed", fromId: "4321" });
    expect(actions[0].error).toMatch(/mensagem privada/);
    expect(actions[0].error).not.toContain("page-tok");
  });

  it("quando a pessoa responde no Messenger, o fluxo do gatilho começa uma vez", async () => {
    trigger();
    await handleFacebookFeed(page, "901", comment());
    const ticket: any = { id: 70, whatsappId: 8, contact: { number: "fb_PSID-77" } };
    expect(await runCommentFlow(ticket)).toBe(true);
    expect(startFlow).toHaveBeenCalledWith(4, 70);
    expect(await runCommentFlow(ticket)).toBe(false);
    expect(startFlow).toHaveBeenCalledTimes(1);
  });
});
