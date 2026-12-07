import { Op } from "sequelize";
import { beforeEach, describe, expect, it, vi } from "vitest";

// Publicações: the publisher of the Facebook Page and the queue, with the Graph API simulated (no real call ever leaves the test).
process.env.PUBLIC_URL = "https://api.escola.test";

const settings: Record<string, string> = {};
const rows: any[] = [];
const calls: Array<{ method: string; url: string; params: any }> = [];
let graph: (method: string, path: string, params: any) => any = () => ({});

const matches = (row: any, where: any): boolean => Object.entries(where || {}).every(([k, cond]) => {
  const v = row[k];
  if (cond === null) return v === null || v === undefined;
  if (cond && typeof cond === "object" && !(cond instanceof Date)) {
    const c: any = cond;
    if (c[Op.in]) return c[Op.in].includes(v);
    if (c[Op.lte]) return v !== null && v !== undefined && new Date(v).getTime() <= new Date(c[Op.lte]).getTime();
    if (c[Op.lt]) return v !== null && v !== undefined && new Date(v).getTime() < new Date(c[Op.lt]).getTime();
    return false;
  }
  return v === cond;
});

vi.mock("axios", () => {
  const handle = async (method: string, url: string, params: any) => {
    calls.push({ method, url, params: params || {} });
    return { data: await graph(method, url.replace(/^https:\/\/[^/]+\/(v\d+\.\d+\/)?/, ""), params || {}) };
  };
  return { default: { get: vi.fn((url: string, cfg: any) => handle("GET", url, cfg?.params)), post: vi.fn((url: string, _b: any, cfg: any) => handle("POST", url, cfg?.params)) } };
});
vi.mock("../../src/helpers/AppSettings", () => ({
  getSetting: vi.fn(async (k: string, fallback: string) => (k in settings ? settings[k] : fallback)),
  setSetting: vi.fn(async (k: string, v: string) => { settings[k] = v; })
}));
vi.mock("../../src/channels/types", () => ({ getConfig: (w: any) => w.cfg }));
vi.mock("../../src/libs/socket", () => ({ getIO: () => ({ emit: vi.fn() }) }));
const notify = vi.fn(async () => 1);
vi.mock("../../src/services/NotificationServices/Notify", () => ({ notify: (...a: any[]) => (notify as any)(...a), managerIdsOfPolos: async () => [1] }));
const PERMS = ["pages_show_list", "pages_messaging", "pages_manage_metadata", "pages_manage_posts", "pages_read_engagement"];
const pages: Record<number, any> = {};
vi.mock("../../src/models/Whatsapp", () => ({ default: { findByPk: vi.fn(async (id: number) => pages[id] || null) } }));
const triggers: any[] = [];
vi.mock("../../src/models/AutomationTrigger", () => ({
  default: { create: vi.fn(async (v: any) => { const t = { id: 100 + triggers.length, ...v, destroy: vi.fn() }; triggers.push(t); return t; }) }
}));
vi.mock("../../src/models/SocialPost", () => ({
  default: {
    findAll: vi.fn(async ({ where, limit }: any) => rows.filter(r => matches(r, where)).slice(0, limit || 100)),
    findByPk: vi.fn(async (id: number) => rows.find(r => r.id === id) || null),
    update: vi.fn(async (patch: any, { where }: any) => {
      const hit = rows.filter(r => matches(r, where));
      hit.forEach(r => Object.assign(r, patch));
      return [hit.length];
    })
  }
}));

import { MAX_ATTEMPTS, processDuePosts, publishBackoffMs } from "../../src/services/PostServices/PublishQueue";
import { POSTS_FB_ENABLED } from "../../src/services/PostServices/Facebook";
import { facebookScopes } from "../../src/helpers/FacebookApp";

const NOW = new Date("2027-03-10T12:00:00Z");
const later = (ms: number) => new Date(NOW.getTime() + ms);
const run = (now = NOW) => processDuePosts({ now, sleep: async () => undefined });

const post = (over: any = {}) => {
  const p = {
    id: rows.length + 1, network: "facebook", whatsappId: 8, kind: "text", caption: "Vestibular aberto", firstComment: null,
    media: "[]", options: "{}", status: "scheduled", scheduledAt: NOW, nextAttemptAt: NOW, attempts: 0, claimedAt: null, progress: "{}",
    publishedAt: null, externalId: null, permalink: null, error: null, firstCommentStatus: "none", poloId: 2, createdBy: 5, ...over
  };
  rows.push(p);
  return p;
};
const metaError = (code: number, message: string) => Object.assign(new Error(message), { response: { status: 400, data: { error: { code, message } } } });
const happy = (over: Record<string, any> = {}) => {
  let photo = 0;
  return (method: string, path: string, params: any) => {
    const key = `${method} ${path}`;
    if (key in over) { const v = over[key]; return typeof v === "function" ? v(params) : v; }
    if (key === "POST 901/feed") return { id: "901_555" };
    if (key === "POST 901/photos") { photo += 1; return params.published === false ? { id: `ph${photo}` } : { id: `ph${photo}`, post_id: "901_777" }; }
    if (key === "POST 901/videos") return { id: "v1" };
    if (key === "GET v1") return params.fields === "status" ? { status: { video_status: "ready" } } : { permalink_url: "/escola/videos/v1" };
    if (/^GET 901_\d+$/.test(key)) return { permalink_url: "https://www.facebook.com/901/posts/555" };
    if (/^POST (901_\d+|v1)\/comments$/.test(key)) return { id: "k1" };
    if (key === "POST me/feed") return { id: "333_1" };
    if (key === "GET 333_1") return { permalink_url: "https://www.facebook.com/333/posts/1" };
    throw new Error(`rota não simulada: ${key}`);
  };
};
const only = (method: string, path: string) => calls.filter(c => c.method === method && c.url.endsWith(path));

beforeEach(() => {
  triggers.length = 0;
  rows.length = 0;
  calls.length = 0;
  notify.mockClear();
  Object.keys(settings).forEach(k => delete settings[k]);
  settings[POSTS_FB_ENABLED] = "true";
  pages[8] = { id: 8, channel: "messenger", cfg: { mode: "fb_login", pageId: "901", accessToken: "page-tok", permissions: PERMS } };
  pages[9] = { id: 9, channel: "messenger", cfg: { accessToken: "colado" } };
  pages[7] = { id: 7, channel: "instagram", cfg: { mode: "oauth", accessToken: "ig", igUserId: "777" } };
  graph = happy();
});

describe("publicação na Página do Facebook: os tipos", () => {
  it("desligada: nada é enviado e o post continua agendado; ligada, o login pede pages_manage_posts", async () => {
    settings[POSTS_FB_ENABLED] = "false";
    const p = post();
    await run();
    expect(calls).toHaveLength(0);
    expect(p.status).toBe("scheduled");
    expect(await facebookScopes()).not.toContain("pages_manage_posts");
    settings[POSTS_FB_ENABLED] = "true";
    expect(await facebookScopes()).toEqual(expect.arrayContaining(["pages_manage_posts", "pages_read_engagement"]));
  });

  it("texto com link: /feed com o token da Página, depois o primeiro comentário e o endereço do post", async () => {
    const p = post({ options: JSON.stringify({ link: "https://escola.test/vestibular" }), firstComment: "Inscrições no link" });
    await run();
    const feed = only("POST", "901/feed")[0].params;
    expect(feed).toMatchObject({ message: "Vestibular aberto", link: "https://escola.test/vestibular", access_token: "page-tok" });
    expect(only("POST", "901_555/comments")[0].params.message).toBe("Inscrições no link");
    expect(p).toMatchObject({ status: "published", externalId: "901_555", permalink: "https://www.facebook.com/901/posts/555", firstCommentStatus: "sent", error: null });
  });

  it("uma foto: /photos com o endereço público https e a legenda", async () => {
    const p = post({ kind: "image", media: JSON.stringify([{ file: "1-foto.png", type: "image" }]) });
    await run();
    const photo = only("POST", "901/photos")[0].params;
    expect(photo.url).toMatch(/^https:\/\/api\.escola\.test\/public\/1-foto\.png\?access=/);
    expect(photo.message).toBe("Vestibular aberto");
    expect(p).toMatchObject({ status: "published", externalId: "901_777" });
  });

  it("várias fotos: cada uma sem publicar e um post no /feed com as fotos, na ordem", async () => {
    const p = post({ kind: "image", media: JSON.stringify([{ file: "1-a.jpg", type: "image" }, { file: "2-b.jpg", type: "image" }]) });
    await run();
    const photos = only("POST", "901/photos");
    expect(photos.map(c => c.params.published)).toEqual([false, false]);
    expect(JSON.parse(only("POST", "901/feed")[0].params.attached_media)).toEqual([{ media_fbid: "ph1" }, { media_fbid: "ph2" }]);
    expect(p).toMatchObject({ status: "published", externalId: "901_555" });
  });

  it("vídeo: /videos com o endereço do arquivo; espera o Facebook processar e publica uma vez só", async () => {
    let ready = false;
    graph = happy({ "GET v1": (params: any) => (params.fields === "status" ? { status: { video_status: ready ? "ready" : "processing" } } : { permalink_url: "/escola/videos/v1" }) });
    const p = post({ kind: "video", media: JSON.stringify([{ file: "1-v.mp4", type: "video" }]) });
    await run();
    expect(only("POST", "901/videos")[0].params.file_url).toContain("/public/1-v.mp4?access=");
    expect(only("POST", "901/videos")[0].params.description).toBe("Vestibular aberto");
    expect(p.status).toBe("publishing");
    ready = true;
    await run(later(60000));
    expect(only("POST", "901/videos")).toHaveLength(1);
    expect(p).toMatchObject({ status: "published", externalId: "v1", permalink: "https://www.facebook.com/escola/videos/v1" });
  });

  it("Messenger por token colado (sem o id da Página): publica em me/feed", async () => {
    const p = post({ whatsappId: 9 });
    await run();
    expect(only("POST", "me/feed")[0].params.access_token).toBe("colado");
    expect(p.status).toBe("published");
  });

  it("conta de outra rede (Instagram) não serve para a Página", async () => {
    const p = post({ whatsappId: 7 });
    await run();
    expect(calls).toHaveLength(0);
    expect(p.status).toBe("failed");
    expect(p.error).toMatch(/não existe mais/);
  });
});

describe("publicação na Página do Facebook: falhas e nunca publicar duas vezes", () => {
  it("falta pages_manage_posts na conexão pelo login: falha na hora, sem chamar a rede nem tentar de novo", async () => {
    pages[8].cfg.permissions = PERMS.filter(p => p !== "pages_manage_posts");
    const p = post();
    await run();
    expect(calls).toHaveLength(0);
    expect(p).toMatchObject({ status: "failed", attempts: 1 });
    expect(p.error).toMatch(/pages_manage_posts/);
    expect(notify).toHaveBeenCalledTimes(1);
  });

  it("a Meta recusa por permissão (código 200): falha sem novas tentativas", async () => {
    graph = happy({ "POST 901/feed": () => { throw metaError(200, "(#200) The user hasn't authorized the application to perform this action"); } });
    const p = post();
    await run();
    expect(p).toMatchObject({ status: "failed", attempts: 1 });
    expect(p.error).toMatch(/pages_manage_posts/);
  });

  it("erro passageiro: tenta de novo com espera crescente e falha na última, avisando no sino", async () => {
    graph = happy({ "POST 901/feed": () => { throw metaError(2, "Service temporarily unavailable"); } });
    const p = post();
    let now = NOW;
    for (let i = 1; i < MAX_ATTEMPTS; i += 1) {
      // eslint-disable-next-line no-await-in-loop
      await run(now);
      expect(p).toMatchObject({ status: "scheduled", attempts: i });
      expect(new Date(p.nextAttemptAt).getTime()).toBe(now.getTime() + publishBackoffMs(i));
      now = new Date(p.nextAttemptAt);
    }
    await run(now);
    expect(p).toMatchObject({ status: "failed", attempts: MAX_ATTEMPTS });
    expect(only("POST", "901/feed")).toHaveLength(MAX_ATTEMPTS);
    expect(notify).toHaveBeenCalledTimes(1);
  });

  it("limite de chamadas (código 32): adia uma hora sem contar tentativa", async () => {
    graph = happy({ "POST 901/feed": () => { throw metaError(32, "Page request limit reached"); } });
    const p = post();
    await run();
    expect(p).toMatchObject({ status: "scheduled", attempts: 0 });
    expect(new Date(p.nextAttemptAt).getTime()).toBe(NOW.getTime() + 3600000);
  });

  it("o Facebook não respondeu ao pedido de publicação: falha pedindo para conferir e nunca tenta sozinho", async () => {
    graph = happy({ "POST 901/feed": () => { throw new Error("timeout of 20000ms exceeded"); } });
    const p = post();
    await run();
    expect(p.status).toBe("failed");
    expect(p.error).toMatch(/Confira na Página/);
    await run(later(3 * 3600000));
    expect(only("POST", "901/feed")).toHaveLength(1);
  });

  it("a volta anterior caiu no meio da publicação: não publica de novo, pede para conferir", async () => {
    const p = post({ status: "publishing", progress: JSON.stringify({ publishStartedAt: NOW.toISOString() }) });
    await run();
    expect(calls).toHaveLength(0);
    expect(p.status).toBe("failed");
    expect(p.error).toMatch(/Confira na Página/);
  });

  it("já publicado (o id ficou guardado): só marca como publicado", async () => {
    const p = post({ status: "publishing", progress: JSON.stringify({ postId: "901_555", publishStartedAt: NOW.toISOString() }) });
    await run();
    expect(only("POST", "901/feed")).toHaveLength(0);
    expect(p).toMatchObject({ status: "published", externalId: "901_555" });
  });

  it("vídeo que o Facebook não conseguiu processar: tenta de novo com um envio novo", async () => {
    let n = 0;
    graph = happy({ "GET v1": () => { n += 1; return { status: { video_status: n === 1 ? "error" : "ready" } }; } });
    const p = post({ kind: "video", media: JSON.stringify([{ file: "1-v.mp4", type: "video" }]) });
    await run();
    expect(p).toMatchObject({ status: "scheduled", attempts: 1 });
    expect(JSON.parse(p.progress).videoId).toBeUndefined();
    await run(new Date(p.nextAttemptAt));
    expect(only("POST", "901/videos")).toHaveLength(2);
    expect(p.status).toBe("published");
  });

  it("duas voltas ao mesmo tempo publicam uma vez só", async () => {
    const p = post();
    await Promise.all([run(), run()]);
    expect(only("POST", "901/feed")).toHaveLength(1);
    expect(p.status).toBe("published");
  });

  it("primeiro comentário recusado: o post fica publicado com o aviso", async () => {
    graph = happy({ "POST 901_555/comments": () => { throw metaError(200, "(#200) Permissions error"); } });
    const p = post({ firstComment: "oi" });
    await run();
    expect(p).toMatchObject({ status: "published", firstCommentStatus: "failed" });
    expect(p.error).toMatch(/primeiro comentário/);
  });
});

describe("publicação na Página do Facebook: automação de comentários do post", () => {
  it("quando o post sai, cria o gatilho de comentário da Página com o id do post (uma vez)", async () => {
    const p = post({ automation: JSON.stringify({ keywords: "bolsa", publicReplies: "Oi", dmText: "Te chamei", flowId: 4 }), triggerId: null });
    await run();
    expect(p.status).toBe("published");
    expect(triggers).toHaveLength(1);
    expect(triggers[0]).toMatchObject({ event: "facebook.comment", flowId: 4, active: true });
    expect(JSON.parse(triggers[0].config)).toMatchObject({ whatsappId: 8, mediaId: "901_555", keywords: "bolsa", dmText: "Te chamei" });
    expect(p.triggerId).toBe(triggers[0].id);
  });
});
