import { Op } from "sequelize";
import { beforeEach, describe, expect, it, vi } from "vitest";

// Publicações: the Instagram publisher and its queue, with the Graph API simulated (no real call ever leaves the test).
process.env.PUBLIC_URL = "https://api.escola.test";

const settings: Record<string, string> = {};
const rows: any[] = [];
const calls: Array<{ method: string; url: string; params: any }> = [];
let graph: (method: string, url: string, params: any) => any = () => ({});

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
    return { data: await graph(method, url, params || {}) };
  };
  return { default: { get: vi.fn((url: string, cfg: any) => handle("GET", url, cfg?.params)), post: vi.fn((url: string, _b: any, cfg: any) => handle("POST", url, cfg?.params)) } };
});
vi.mock("../../src/helpers/AppSettings", () => ({
  getSetting: vi.fn(async (k: string, fallback: string) => (k in settings ? settings[k] : fallback)),
  setSetting: vi.fn(async (k: string, v: string) => { settings[k] = v; })
}));
vi.mock("../../src/helpers/MetaApp", () => ({ IG_GRAPH: "https://ig.test" }));
vi.mock("../../src/channels/types", () => ({ getConfig: (w: any) => w.cfg }));
const emits = vi.hoisted(() => [] as Array<{ event: string; data: any }>);
vi.mock("../../src/libs/socket", () => ({ getIO: () => ({ emit: (event: string, data: any) => { emits.push({ event, data }); return true; } }) }));
vi.mock("../../src/services/PostServices/Jpeg", () => ({ toJpeg: vi.fn(async (f: string) => (/\.jpe?g$/i.test(f) ? f : f.replace(/\.\w+$/, "-ig.jpg"))) }));
const notify = vi.fn(async () => 1);
vi.mock("../../src/services/NotificationServices/Notify", () => ({ notify: (...a: any[]) => (notify as any)(...a), managerIdsOfPolos: async () => [1] }));
vi.mock("../../src/models/Whatsapp", () => ({
  default: { findByPk: vi.fn(async (id: number) => (id === 7 ? { id: 7, channel: "instagram", status: "CONNECTED", cfg: { mode: "oauth", accessToken: "tok-de-teste", igUserId: "777" } } : null)) }
}));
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

import { setAppTz } from "../../src/helpers/AppTime";
import { MAX_ATTEMPTS, POSTS_IG_ENABLED, processDuePosts, publishBackoffMs } from "../../src/services/PostServices/PublishQueue";

const NOW = new Date("2027-03-10T12:00:00Z");
const later = (ms: number) => new Date(NOW.getTime() + ms);
const noSleep = async () => undefined;
const run = (now = NOW) => processDuePosts({ now, sleep: noSleep });

const post = (over: any = {}) => {
  const p = {
    id: rows.length + 1, network: "instagram", whatsappId: 7, kind: "image", caption: "Vestibular aberto", firstComment: null,
    media: JSON.stringify([{ file: "1-foto.png", type: "image", name: "foto.png" }]), options: "{}", status: "scheduled",
    scheduledAt: NOW, nextAttemptAt: NOW, attempts: 0, claimedAt: null, progress: "{}", publishedAt: null, externalId: null,
    permalink: null, error: null, firstCommentStatus: "none", poloId: 2, createdBy: 5, ...over
  };
  rows.push(p);
  return p;
};
const metaError = (code: number, message: string, subcode?: number) => Object.assign(new Error(message), { response: { status: 400, data: { error: { code, message, error_subcode: subcode } } } });
const quota = (used: number, total = 100) => ({ data: [{ quota_usage: used, config: { quota_total: total } }] });

// a Graph that answers the usual way; `over` changes one route
const happy = (over: Record<string, any> = {}) => {
  let n = 0;
  return (method: string, url: string) => {
    const key = `${method} ${url.replace("https://ig.test", "")}`;
    if (key in over) { const v = over[key]; if (typeof v === "function") return v(); return v; }
    if (key === "GET /777/content_publishing_limit") return quota(3);
    if (key === "POST /777/media") { n += 1; return { id: `c${n}` }; }
    if (/^GET \/c\d+$/.test(key)) return { status_code: "FINISHED" };
    if (key === "POST /777/media_publish") return { id: "m1" };
    if (key === "GET /m1") return { permalink: "https://instagram.com/p/abc" };
    if (key === "POST /m1/comments") return { id: "k1" };
    throw new Error(`rota não simulada: ${key}`);
  };
};
const only = (method: string, path: string) => calls.filter(c => c.method === method && c.url.endsWith(path));

beforeEach(() => {
  triggers.length = 0;
  emits.length = 0;
  setAppTz("America/Sao_Paulo");
  rows.length = 0;
  calls.length = 0;
  notify.mockClear();
  Object.keys(settings).forEach(k => delete settings[k]);
  settings[POSTS_IG_ENABLED] = "true";
  graph = happy();
});

describe("publicação no Instagram: o caminho do contêiner", () => {
  it("desligada: nada é enviado e o post continua agendado", async () => {
    settings[POSTS_IG_ENABLED] = "false";
    const p = post();
    await run();
    expect(calls).toHaveLength(0);
    expect(p.status).toBe("scheduled");
  });

  it("imagem: contêiner com endereço público https, espera ficar pronto, publica e depois o primeiro comentário", async () => {
    let checks = 0;
    graph = happy({ "GET /c1": () => ({ status_code: (checks += 1) < 2 ? "IN_PROGRESS" : "FINISHED" }) });
    const p = post({ firstComment: "#vestibular" });
    await run();
    const create = only("POST", "/777/media")[0];
    expect(create.params.image_url).toMatch(/^https:\/\/api\.escola\.test\/public\/1-foto-ig\.jpg\?access=/);
    expect(create.params.caption).toBe("Vestibular aberto");
    expect(create.params.access_token).toBe("tok-de-teste");
    expect(only("POST", "/777/media_publish")[0].params.creation_id).toBe("c1");
    expect(only("POST", "/m1/comments")[0].params.message).toBe("#vestibular");
    expect(p).toMatchObject({ status: "published", externalId: "m1", permalink: "https://instagram.com/p/abc", firstCommentStatus: "sent", claimedAt: null, error: null });
    expect(p.publishedAt).toEqual(NOW);
  });

  it("carrossel: um contêiner por item, na ordem, e um do carrossel com os filhos", async () => {
    const p = post({ kind: "carousel", media: JSON.stringify([{ file: "1-a.jpg", type: "image" }, { file: "2-b.mp4", type: "video" }, { file: "3-c.jpg", type: "image" }]) });
    await run();
    const creates = only("POST", "/777/media");
    expect(creates).toHaveLength(4);
    expect(creates[0].params).toMatchObject({ is_carousel_item: true });
    expect(creates[0].params.image_url).toContain("/public/1-a.jpg?access=");
    expect(creates[1].params).toMatchObject({ is_carousel_item: true, media_type: "VIDEO" });
    expect(creates[1].params.video_url).toContain("/public/2-b.mp4?access=");
    expect(creates[3].params).toMatchObject({ media_type: "CAROUSEL", children: "c1,c2,c3", caption: "Vestibular aberto" });
    expect(only("POST", "/777/media_publish")[0].params.creation_id).toBe("c4");
    expect(p.status).toBe("published");
  });

  it("reels e story levam o tipo certo; story não leva legenda", async () => {
    const reel = post({ kind: "reel", media: JSON.stringify([{ file: "1-v.mp4", type: "video" }]) });
    await run();
    expect(only("POST", "/777/media")[0].params).toMatchObject({ media_type: "REELS", share_to_feed: true, caption: "Vestibular aberto" });
    expect(reel.status).toBe("published");
    calls.length = 0;
    graph = happy();
    const story = post({ kind: "story", media: JSON.stringify([{ file: "2-s.jpg", type: "image" }]) });
    await run();
    const create = only("POST", "/777/media")[0].params;
    expect(create.media_type).toBe("STORIES");
    expect(create.caption).toBeUndefined();
    expect(story.status).toBe("published");
  });

  it("vídeo ainda processando: volta depois sem criar outro contêiner e publica quando fica pronto", async () => {
    let ready = false;
    graph = happy({ "GET /c1": () => ({ status_code: ready ? "FINISHED" : "IN_PROGRESS" }) });
    const p = post({ kind: "reel", media: JSON.stringify([{ file: "1-v.mp4", type: "video" }]) });
    await run();
    expect(p.status).toBe("publishing");
    expect(p.claimedAt).toBeNull();
    expect(new Date(p.nextAttemptAt).getTime()).toBeGreaterThan(NOW.getTime());
    expect(only("POST", "/777/media_publish")).toHaveLength(0);
    ready = true;
    await run(later(60000));
    expect(only("POST", "/777/media")).toHaveLength(1);
    expect(only("POST", "/777/media_publish")).toHaveLength(1);
    expect(p.status).toBe("published");
  });
});

describe("publicação no Instagram: falhas, limite e nunca publicar duas vezes", () => {
  it("contêiner com erro: tenta de novo com espera crescente e, na última, falha e avisa no sino", async () => {
    graph = happy({ "GET /c1": { status_code: "ERROR", status: "Formato não suportado" }, "GET /c2": { status_code: "ERROR" }, "GET /c3": { status_code: "ERROR" }, "GET /c4": { status_code: "ERROR" } });
    const p = post();
    let now = NOW;
    for (let i = 1; i < MAX_ATTEMPTS; i += 1) {
      // eslint-disable-next-line no-await-in-loop
      await run(now);
      expect(p.status).toBe("scheduled");
      expect(p.attempts).toBe(i);
      expect(new Date(p.nextAttemptAt).getTime()).toBe(now.getTime() + publishBackoffMs(i));
      expect(JSON.parse(p.progress).containerId).toBeUndefined();
      now = new Date(p.nextAttemptAt);
    }
    expect(notify).not.toHaveBeenCalled();
    await run(now);
    expect(p.status).toBe("failed");
    expect(p.attempts).toBe(MAX_ATTEMPTS);
    expect(p.error).toMatch(/Instagram/);
    expect(notify).toHaveBeenCalledTimes(1);
    const [ids, notice] = notify.mock.calls[0] as any;
    expect(ids).toEqual(expect.arrayContaining([5, 1]));
    expect(notice).toMatchObject({ kind: "post_failed", link: "/publicacoes" });
    expect(only("POST", "/777/media_publish")).toHaveLength(0);
  });

  it("falta a permissão de publicar: falha na hora, sem novas tentativas", async () => {
    graph = happy({ "POST /777/media": () => { throw metaError(10, "Application does not have permission for this action"); } });
    const p = post();
    await run();
    expect(p.status).toBe("failed");
    expect(p.attempts).toBe(1);
    expect(p.error).toMatch(/instagram_business_content_publish/);
    expect(notify).toHaveBeenCalledTimes(1);
  });

  it("limite diário atingido: não cria contêiner, adia uma hora e não conta tentativa", async () => {
    graph = happy({ "GET /777/content_publishing_limit": quota(100, 100) });
    const p = post();
    await run();
    expect(only("POST", "/777/media")).toHaveLength(0);
    expect(p.status).toBe("scheduled");
    expect(p.attempts).toBe(0);
    expect(new Date(p.nextAttemptAt).getTime()).toBe(NOW.getTime() + 3600000);
    expect(p.error).toMatch(/limite/i);
  });

  it("contêiner que já foi publicado (a volta anterior caiu depois de publicar): não publica de novo", async () => {
    graph = happy({ "GET /c9": { status_code: "PUBLISHED" } });
    const p = post({ status: "publishing", progress: JSON.stringify({ containerId: "c9", containerAt: NOW.toISOString(), publishStartedAt: NOW.toISOString() }) });
    await run();
    expect(only("POST", "/777/media_publish")).toHaveLength(0);
    expect(only("POST", "/777/media")).toHaveLength(0);
    expect(p.status).toBe("published");
  });

  it("a rede não respondeu ao publicar: falha pedindo para conferir, sem tentar sozinho", async () => {
    graph = happy({ "POST /777/media_publish": () => { throw new Error("timeout of 15000ms exceeded"); } });
    const p = post();
    await run();
    expect(p.status).toBe("failed");
    expect(p.error).toMatch(/Confira no Instagram/);
    await run(later(3 * 3600000));
    expect(only("POST", "/777/media_publish")).toHaveLength(1);
  });

  it("duas voltas ao mesmo tempo publicam uma vez só; o publicado não volta para a fila", async () => {
    const p = post();
    await Promise.all([run(), run()]);
    expect(only("POST", "/777/media_publish")).toHaveLength(1);
    expect(p.status).toBe("published");
    await run(later(60000));
    expect(only("POST", "/777/media_publish")).toHaveLength(1);
  });

  it("post que passou mais de 24 h do horário (publicação estava desligada) não sai sozinho", async () => {
    const p = post({ scheduledAt: later(-25 * 3600000), nextAttemptAt: later(-25 * 3600000) });
    await run();
    expect(calls).toHaveLength(0);
    expect(p.status).toBe("failed");
    expect(p.error).toMatch(/24 h/);
  });

  it("espera entre tentativas: 2, 8 e 32 minutos, no máximo 2 horas", () => {
    expect(publishBackoffMs(1)).toBe(2 * 60000);
    expect(publishBackoffMs(2)).toBe(8 * 60000);
    expect(publishBackoffMs(3)).toBe(32 * 60000);
    expect(publishBackoffMs(9)).toBe(2 * 3600000);
  });
});

describe("automação ligada ao post agendado", () => {
  const automation = JSON.stringify({ keywords: "bolsa, matrícula", publicReplies: "Te chamei no direct!", dmText: "Oi! Aqui está o link da bolsa.", flowId: 3 });
  it("quando o post sai, o gatilho de comentário nasce ativo para o id novo do post", async () => {
    const p = post({ automation, triggerId: null });
    await run();
    expect(p.status).toBe("published");
    expect(triggers).toHaveLength(1);
    const t = triggers[0];
    expect(t).toMatchObject({ event: "instagram.comment", active: true, flowId: 3, createdBy: 5 });
    expect(JSON.parse(t.config)).toEqual({ whatsappId: 7, mediaId: "m1", keywords: "bolsa, matrícula", publicReplies: "Te chamei no direct!", dmText: "Oi! Aqui está o link da bolsa." });
    expect(t.name).toMatch(/Vestibular aberto/);
    expect(p.triggerId).toBe(t.id);
  });
  it("sem automação, nenhum gatilho; e o post publicado não cria outro numa nova volta", async () => {
    post();
    await run();
    expect(triggers).toHaveLength(0);
    const q = post({ automation, triggerId: null });
    await run();
    await run(later(120000));
    expect(triggers).toHaveLength(1);
    expect(q.triggerId).toBe(triggers[0].id);
  });
  it("publicado sem o id do post (contêiner já publicado antes): não dá para ligar a automação e a tela diz", async () => {
    graph = happy({ "GET /c9": { status_code: "PUBLISHED" } });
    const p = post({ automation, status: "publishing", progress: JSON.stringify({ containerId: "c9", containerAt: NOW.toISOString() }) });
    await run();
    expect(p.status).toBe("published");
    expect(triggers).toHaveLength(0);
    expect(p.error).toMatch(/automação/);
  });
});

describe("melhorias da fila: fuso, incerto, sem id e o aviso da tela", () => {
  it("o aviso do sino mostra o horário no fuso da empresa, não no do servidor", async () => {
    setAppTz("America/Rio_Branco");
    graph = happy({ "POST /777/media": () => { throw metaError(10, "Application does not have permission for this action"); } });
    post({ scheduledAt: new Date("2027-03-10T15:30:00Z") });
    await run();
    const [, notice] = notify.mock.calls[0] as any;
    // 15:30 UTC = 10:30 no Acre (UTC-5)
    expect(notice.body).toMatch(/10\/03,? 10:30/);
  });

  it("o nome do gatilho criado leva a data do fuso da empresa", async () => {
    setAppTz("Pacific/Kiritimati");
    const p = post({ automation: JSON.stringify({ keywords: "bolsa", publicReplies: "Oi", dmText: "", flowId: null }), triggerId: null });
    await run(new Date("2027-03-10T12:00:00Z"));
    expect(p.status).toBe("published");
    // 12:00 UTC já é dia 11 em Kiritimati (UTC+14)
    expect(triggers[0].name).toMatch(/^Post de 11\/03/);
  });

  it("falha sem resposta da rede fica marcada como incerta (pode ter saído)", async () => {
    graph = happy({ "POST /777/media_publish": () => { throw new Error("socket hang up"); } });
    const p = post();
    await run();
    expect(p.status).toBe("failed");
    expect(JSON.parse(p.progress).uncertain).toBe(true);
    const q = post({ id: 99 });
    graph = happy({ "POST /777/media": () => { throw metaError(10, "Application does not have permission for this action"); } });
    await run();
    expect(JSON.parse(q.progress).uncertain).toBeUndefined();
  });

  it("publicado sem o id devolvido pela rede: marca, explica e avisa no sino", async () => {
    graph = happy({ "GET /c9": { status_code: "PUBLISHED" } });
    const p = post({ status: "publishing", firstComment: "#vestibular", progress: JSON.stringify({ containerId: "c9", containerAt: NOW.toISOString() }) });
    await run();
    expect(p.status).toBe("published");
    expect(JSON.parse(p.progress).missingId).toBe(true);
    expect(p.error).toMatch(/não devolveu o id/);
    const kinds = notify.mock.calls.map((c: any) => c[1].kind);
    expect(kinds).toContain("post_no_id");
  });

  it("o aviso de tempo real leva o polo e quem criou (para filtrar quem recebe)", async () => {
    post();
    await run();
    const e = emits.find(x => x.event === "socialPost");
    expect(e?.data).toMatchObject({ id: 1, status: "published", poloId: 2, createdBy: 5 });
  });
});

describe("Instagram: texto alternativo e capa do Reels", () => {
  it("imagem leva o alt_text; Reels leva a capa (cover_url) e o mostrar no feed escolhido", async () => {
    post({ options: JSON.stringify({ altText: "Aluna na biblioteca" }) });
    await run();
    expect(only("POST", "/777/media")[0].params.alt_text).toBe("Aluna na biblioteca");
    calls.length = 0;
    graph = happy();
    post({ kind: "reel", media: JSON.stringify([{ file: "1-v.mp4", type: "video" }]), options: JSON.stringify({ coverFile: "9-capa.png", shareToFeed: false, altText: "x" }) });
    await run();
    const create = only("POST", "/777/media")[0].params;
    expect(create).toMatchObject({ media_type: "REELS", share_to_feed: false });
    expect(create.cover_url).toMatch(/^https:\/\/api\.escola\.test\/public\/9-capa-ig\.jpg\?access=/);
    expect(create.alt_text).toBeUndefined();
  });
});
