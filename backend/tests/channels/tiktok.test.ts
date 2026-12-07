import fs from "fs";
import os from "os";
import path from "path";
import { Op } from "sequelize";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

// TikTok (Login Kit + Content Posting API, Direct Post): the login, the refresh of the token and the publisher with its queue, with the
// TikTok API simulated (no real call ever leaves the test).
process.env.PUBLIC_URL = "https://api.escola.test";

const settings: Record<string, string> = {};
const rows: any[] = [];
const accounts: any[] = [];
const calls: Array<{ method: string; url: string; body: any; headers: any }> = [];
let api: (method: string, path: string, body: any) => any = () => ({});
const logs: string[] = [];
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "tiktok-"));
const video = path.join(dir, "1-v.mp4");
fs.writeFileSync(video, Buffer.alloc(1234, 7));
afterAll(() => fs.rmSync(dir, { recursive: true, force: true }));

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
  const handle = async (method: string, url: string, body: any, cfg: any) => {
    calls.push({ method, url, body, headers: cfg?.headers || {} });
    const short = url.replace(/^https:\/\/[^/]+/, "");
    return { data: await api(method, short, body) };
  };
  return {
    default: {
      get: vi.fn((url: string, cfg: any) => handle("GET", url, null, cfg)),
      post: vi.fn((url: string, body: any, cfg: any) => handle("POST", url, body, cfg)),
      put: vi.fn((url: string, body: any, cfg: any) => handle("PUT", url, body, cfg))
    }
  };
});
vi.mock("../../src/helpers/AppSettings", () => ({
  getSetting: vi.fn(async (k: string, fallback: string) => (k in settings ? settings[k] : fallback)),
  setSetting: vi.fn(async (k: string, v: string) => { settings[k] = v; })
}));
vi.mock("../../src/helpers/PublicFile", () => ({ publicFile: vi.fn(() => video) }));
vi.mock("../../src/utils/logger", () => ({ logger: { warn: (m: string) => logs.push(m), error: (m: string) => logs.push(m), info: (m: string) => logs.push(m) } }));
vi.mock("../../src/libs/socket", () => ({ getIO: () => ({ emit: vi.fn() }) }));
const notify = vi.fn(async () => 1);
vi.mock("../../src/services/NotificationServices/Notify", () => ({ notify: (...a: any[]) => (notify as any)(...a), managerIdsOfPolos: async () => [1] }));
vi.mock("../../src/models/Whatsapp", () => ({ default: { findByPk: vi.fn(async () => null) } }));
vi.mock("../../src/models/AutomationTrigger", () => ({ default: { create: vi.fn() } }));
// 1 = administrator; 7 and 9 = coordination of polo 10; 8 = coordination of polo 20 (with the real `role`, as in the database)
vi.mock("../../src/models/User", () => ({ default: { findByPk: vi.fn(async (id: number) => ({ id, profile: id === 1 ? "admin" : "user", role: id === 1 ? "admin" : "coordenacao" })) } }));
const members: Record<number, number[]> = { 7: [10], 9: [10], 8: [20] };
vi.mock("../../src/models/PoloMember", () => ({
  default: {
    findAll: vi.fn(async ({ where }: any) => (members[where.userId] || []).map(poloId => ({ poloId }))),
    count: vi.fn(async ({ where }: any) => (members[where.userId] || []).filter(p => (where.poloId[Object.getOwnPropertySymbols(where.poloId)[0]] as number[]).includes(p)).length)
  }
}));
const account = (v: any) => {
  const a: any = { id: 20 + accounts.length, network: "tiktok", status: "CONNECTED", ownerId: null, ...v };
  a.update = vi.fn(async (p: any) => Object.assign(a, p));
  accounts.push(a);
  return a;
};
vi.mock("../../src/models/SocialAccount", () => ({
  default: {
    findByPk: vi.fn(async (id: number) => accounts.find(a => a.id === id) || null),
    findOne: vi.fn(async ({ where }: any) => accounts.find(a => a.network === where.network && a.externalId === where.externalId) || null),
    create: vi.fn(async (v: any) => account(v))
  }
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

import { sealConfig, openConfig } from "../../src/helpers/Secrets";
import { readState } from "../../src/helpers/MetaApp";
import { POSTS_TIKTOK_ENABLED, TIKTOK_UPLOAD_MODE } from "../../src/helpers/TiktokApp";
import { connectTiktok, creatorInfo, tiktokAuthorizeUrl, tiktokOptionsProblem } from "../../src/services/PostServices/Tiktok";
import { MAX_ATTEMPTS, processDuePosts } from "../../src/services/PostServices/PublishQueue";

const NOW = new Date("2027-03-10T12:00:00Z");
const later = (ms: number) => new Date(NOW.getTime() + ms);
const run = (now = NOW) => processDuePosts({ now, sleep: async () => undefined });
const cfgOf = (a: any) => openConfig(JSON.parse(a.config));

const CREATOR = {
  creator_avatar_url: "https://p16.tiktokcdn.test/a.jpg", creator_username: "escola", creator_nickname: "Escola Centro",
  privacy_level_options: ["PUBLIC_TO_EVERYONE", "MUTUAL_FOLLOW_FRIENDS", "SELF_ONLY"], comment_disabled: false, duet_disabled: true, stitch_disabled: false, max_video_post_duration_sec: 600
};
const ok = (data: any) => ({ data, error: { code: "ok", message: "" } });
const tkError = (code: string, message = code, status = 400) => Object.assign(new Error(message), { response: { status, data: { error: { code, message } } } });
const happy = (over: Record<string, any> = {}) => (method: string, p: string, body: any) => {
  const key = `${method} ${p}`;
  if (key in over) { const v = over[key]; return typeof v === "function" ? v(body) : v; }
  if (key === "POST /v2/oauth/token/") {
    const form = new URLSearchParams(String(body));
    return form.get("grant_type") === "refresh_token"
      ? { access_token: "acc-novo", expires_in: 86400, refresh_token: "ref-novo", refresh_expires_in: 31536000, open_id: "open-1", scope: "user.info.basic,video.publish" }
      : { access_token: "acc-1", expires_in: 86400, refresh_token: "ref-1", refresh_expires_in: 31536000, open_id: "open-1", scope: "user.info.basic,video.publish" };
  }
  if (key.startsWith("GET /v2/user/info/")) return ok({ user: { open_id: "open-1", display_name: "Escola Centro", avatar_url: "https://p16.tiktokcdn.test/a.jpg" } });
  if (key === "POST /v2/post/publish/creator_info/query/") return ok(CREATOR);
  if (key === "POST /v2/post/publish/video/init/") return ok({ publish_id: "pub-1", upload_url: "https://upload.tiktok.test/video/?token=x" });
  if (key === "PUT /video/?token=x") return {};
  if (key === "POST /v2/post/publish/status/fetch/") return ok({ status: "PUBLISH_COMPLETE", publicaly_available_post_id: [7400000001] });
  throw new Error(`rota não simulada: ${key}`);
};
const only = (method: string, p: string) => calls.filter(c => c.method === method && c.url.includes(p));

const connected = (over: any = {}) => account({
  externalId: "open-1", name: "Escola Centro",
  config: sealConfig(JSON.stringify({ accessToken: "acc-1", refreshToken: "ref-1", tokenExpiresAt: later(3600000).toISOString(), refreshExpiresAt: later(300 * 86400000).toISOString(), scopes: ["user.info.basic", "video.publish", "video.upload"], ...over }))
});
const OPTIONS = { privacyLevel: "SELF_ONLY", allowComment: false, allowDuet: false, allowStitch: false, commercial: { on: false, yourBrand: false, branded: false }, durationSec: 30 };
const post = (over: any = {}) => {
  const p = {
    id: rows.length + 1, network: "tiktok", whatsappId: null, accountId: 20, kind: "video", caption: "Vestibular aberto #ead", firstComment: null,
    media: JSON.stringify([{ file: "1-v.mp4", type: "video" }]), options: JSON.stringify(OPTIONS), status: "scheduled", scheduledAt: NOW, nextAttemptAt: NOW,
    attempts: 0, claimedAt: null, progress: "{}", publishedAt: null, externalId: null, permalink: null, error: null, firstCommentStatus: "none", poloId: 2, createdBy: 5, ...over
  };
  rows.push(p);
  return p;
};

beforeEach(() => {
  rows.length = 0;
  accounts.length = 0;
  calls.length = 0;
  logs.length = 0;
  notify.mockClear();
  Object.keys(settings).forEach(k => delete settings[k]);
  settings.tiktok_client_key = "chave-cliente";
  settings.tiktok_client_secret = "segredo-cliente";
  settings[POSTS_TIKTOK_ENABLED] = "true";
  api = happy();
});

describe("TikTok: login e tokens", () => {
  it("o endereço do login pede só os dois escopos que o sistema usa (A-3), com o retorno assinado e com finalidade (A-6)", async () => {
    const url = new URL(await tiktokAuthorizeUrl(7));
    expect(url.origin + url.pathname).toBe("https://www.tiktok.com/v2/auth/authorize/");
    expect(url.searchParams.get("client_key")).toBe("chave-cliente");
    expect(url.searchParams.get("scope")).toBe("user.info.basic,video.publish");
    expect(url.searchParams.get("redirect_uri")).toBe("https://api.escola.test/oauth/tiktok/callback");
    expect(readState(url.searchParams.get("state")!, "tiktok")).toMatchObject({ userId: 7 });
    expect(readState(url.searchParams.get("state")!, "instagram")).toBeNull();
  });
  it("sem o app cadastrado: avisa", async () => {
    delete settings.tiktok_client_secret;
    await expect(tiktokAuthorizeUrl(7)).rejects.toMatchObject({ message: "ERR_TIKTOK_APP_NOT_CONFIGURED" });
  });

  it("o código vira a conta com os tokens lacrados; entrar de novo atualiza a mesma conta", async () => {
    const r = await connectTiktok("codigo", { userId: 1, whatsappId: null, exp: Date.now() + 60000 });
    expect(r).toMatchObject({ name: "Escola Centro", missing: [] });
    const form = new URLSearchParams(String(only("POST", "/v2/oauth/token/")[0].body));
    expect(Object.fromEntries(form)).toMatchObject({ client_key: "chave-cliente", client_secret: "segredo-cliente", code: "codigo", grant_type: "authorization_code", redirect_uri: "https://api.escola.test/oauth/tiktok/callback" });
    expect(only("GET", "/v2/user/info/")[0].headers.Authorization).toBe("Bearer acc-1");
    expect(accounts).toHaveLength(1);
    expect(accounts[0]).toMatchObject({ network: "tiktok", externalId: "open-1", name: "Escola Centro", ownerId: null, status: "CONNECTED" });
    expect(accounts[0].config).not.toContain("acc-1");
    expect(accounts[0].config).not.toContain("ref-1");
    expect(cfgOf(accounts[0])).toMatchObject({ accessToken: "acc-1", refreshToken: "ref-1", scopes: ["user.info.basic", "video.publish"] });
    await connectTiktok("codigo2", { userId: 1, whatsappId: null, exp: Date.now() + 60000 });
    expect(accounts).toHaveLength(1);
  });

  it("A-2: a coordenação que conecta fica como dona da conta; o administrador deixa sem dono", async () => {
    await connectTiktok("codigo", { userId: 9, whatsappId: null, exp: Date.now() + 60000 });
    expect(accounts[0].ownerId).toBe(9);
    accounts.length = 0;
    await connectTiktok("codigo", { userId: 1, whatsappId: null, exp: Date.now() + 60000 });
    expect(accounts[0].ownerId).toBeNull();
  });

  it("A-1: a coordenação de outro polo não sobrescreve a conta que é de outro polo ou da instituição", async () => {
    const theirs = account({ externalId: "open-1", ownerId: 9, name: "Conta do polo 10" });
    await expect(connectTiktok("codigo", { userId: 8, whatsappId: null, exp: Date.now() + 60000 })).rejects.toThrow(/permissão|outro polo/);
    expect(theirs.update).not.toHaveBeenCalled();
    accounts.length = 0;
    const institution = account({ externalId: "open-1", ownerId: null });
    await expect(connectTiktok("codigo", { userId: 8, whatsappId: null, exp: Date.now() + 60000 })).rejects.toThrow(/permissão|outro polo/);
    expect(institution.update).not.toHaveBeenCalled();
  });

  it("A-1: o mesmo polo e o administrador entram de novo na conta e ela é atualizada", async () => {
    const theirs = account({ externalId: "open-1", ownerId: 9, name: "Antigo" });
    await connectTiktok("codigo", { userId: 7, whatsappId: null, exp: Date.now() + 60000 });
    expect(theirs.name).toBe("Escola Centro");
    const institution = account({ externalId: "open-2", ownerId: null, name: "Antigo" });
    api = happy({ "POST /v2/oauth/token/": { access_token: "acc-2", expires_in: 86400, refresh_token: "ref-2", refresh_expires_in: 31536000, open_id: "open-2", scope: "user.info.basic,video.publish" } });
    await connectTiktok("codigo", { userId: 1, whatsappId: null, exp: Date.now() + 60000 });
    expect(institution.name).toBe("Escola Centro");
  });

  it("escopo de publicar deixado de fora: conecta e diz qual faltou", async () => {
    api = happy({ "POST /v2/oauth/token/": { access_token: "acc-1", expires_in: 86400, refresh_token: "ref-1", refresh_expires_in: 31536000, open_id: "open-1", scope: "user.info.basic" } });
    const r = await connectTiktok("codigo", { userId: 1, whatsappId: null, exp: Date.now() + 60000 });
    expect(r.missing).toEqual(["video.publish"]);
  });

  it("acesso perto de vencer: renova com o refresh token antes de consultar o criador, e guarda os novos lacrados", async () => {
    const a = connected({ tokenExpiresAt: later(60000).toISOString() });
    const info = await creatorInfo(a, NOW);
    expect(info.creator_nickname).toBe("Escola Centro");
    const refresh = new URLSearchParams(String(only("POST", "/v2/oauth/token/")[0].body));
    expect(refresh.get("grant_type")).toBe("refresh_token");
    expect(refresh.get("refresh_token")).toBe("ref-1");
    expect(only("POST", "creator_info")[0].headers.Authorization).toBe("Bearer acc-novo");
    expect(cfgOf(a)).toMatchObject({ accessToken: "acc-novo", refreshToken: "ref-novo" });
    expect(a.config).not.toContain("acc-novo");
  });

  it("refresh recusado: a conta fica desconectada e pede para entrar de novo", async () => {
    const a = connected({ tokenExpiresAt: later(-1000).toISOString() });
    api = happy({ "POST /v2/oauth/token/": () => { throw Object.assign(new Error("bad"), { response: { status: 400, data: { error: "invalid_grant", error_description: "Refresh token is invalid or expired." } } }); } });
    await expect(creatorInfo(a, NOW)).rejects.toThrow(/Entre de novo/);
    expect(a.status).toBe("DISCONNECTED");
    expect(logs.join("\n")).not.toContain("ref-1");
  });
});

describe("TikTok: as regras da tela (o servidor confere também)", () => {
  it("privacidade é obrigatória e não tem valor padrão", () => {
    expect(tiktokOptionsProblem({ ...OPTIONS, privacyLevel: "" })).toBe("ERR_TIKTOK_PRIVACY");
    expect(tiktokOptionsProblem({ ...OPTIONS, privacyLevel: "QUALQUER" })).toBe("ERR_TIKTOK_PRIVACY");
    expect(tiktokOptionsProblem(OPTIONS)).toBeNull();
  });
  it("conteúdo comercial ligado exige marcar sua marca ou conteúdo de marca; conteúdo de marca não pode ser privado", () => {
    expect(tiktokOptionsProblem({ ...OPTIONS, commercial: { on: true, yourBrand: false, branded: false } })).toBe("ERR_TIKTOK_COMMERCIAL");
    expect(tiktokOptionsProblem({ ...OPTIONS, privacyLevel: "PUBLIC_TO_EVERYONE", commercial: { on: true, yourBrand: true, branded: false } })).toBeNull();
    expect(tiktokOptionsProblem({ ...OPTIONS, commercial: { on: true, yourBrand: false, branded: true } })).toBe("ERR_TIKTOK_BRANDED_PRIVATE");
  });
  it("antes da auditoria, só privado", () => {
    expect(tiktokOptionsProblem({ ...OPTIONS, privacyLevel: "PUBLIC_TO_EVERYONE" }, { audited: false })).toBe("ERR_TIKTOK_PRIVATE_ONLY");
    expect(tiktokOptionsProblem({ ...OPTIONS, privacyLevel: "PUBLIC_TO_EVERYONE" }, { audited: true })).toBeNull();
  });
});

describe("TikTok: publicar (Direct Post)", () => {
  it("desligado: nada é enviado e o post continua agendado", async () => {
    settings[POSTS_TIKTOK_ENABLED] = "false";
    connected();
    const p = post();
    await run();
    expect(calls).toHaveLength(0);
    expect(p.status).toBe("scheduled");
  });

  it("envio do arquivo: consulta o criador, inicia com as opções escolhidas, envia o vídeo inteiro e confirma a publicação", async () => {
    connected();
    const p = post({ options: JSON.stringify({ ...OPTIONS, allowComment: true, allowDuet: true }) });
    await run();
    expect(only("POST", "creator_info")).toHaveLength(1);
    const init = only("POST", "/video/init/")[0];
    expect(init.headers.Authorization).toBe("Bearer acc-1");
    expect(init.body.post_info).toEqual({
      title: "Vestibular aberto #ead", privacy_level: "SELF_ONLY", disable_comment: false, disable_duet: true, disable_stitch: true,
      brand_content_toggle: false, brand_organic_toggle: false
    });
    expect(init.body.source_info).toEqual({ source: "FILE_UPLOAD", video_size: 1234, chunk_size: 1234, total_chunk_count: 1 });
    const put = only("PUT", "upload.tiktok.test")[0];
    expect(put.headers["Content-Range"]).toBe("bytes 0-1233/1234");
    expect(put.headers["Content-Type"]).toBe("video/mp4");
    expect(only("POST", "/status/fetch/")[0].body).toEqual({ publish_id: "pub-1" });
    expect(p).toMatchObject({ status: "published", externalId: "7400000001", error: null });
  });

  it("pelo endereço (domínio verificado): PULL_FROM_URL com o endereço público https", async () => {
    settings[TIKTOK_UPLOAD_MODE] = "url";
    connected();
    post();
    await run();
    const init = only("POST", "/video/init/")[0];
    expect(init.body.source_info.source).toBe("PULL_FROM_URL");
    expect(init.body.source_info.video_url).toMatch(/^https:\/\/api\.escola\.test\/public\/1-v\.mp4\?access=/);
    expect(only("PUT", "upload")).toHaveLength(0);
  });

  it("conteúdo comercial vai nos campos do TikTok", async () => {
    connected();
    settings.tiktok_audited = "true";
    post({ options: JSON.stringify({ ...OPTIONS, privacyLevel: "PUBLIC_TO_EVERYONE", commercial: { on: true, yourBrand: true, branded: true } }) });
    await run();
    expect(only("POST", "/video/init/")[0].body.post_info).toMatchObject({ brand_content_toggle: true, brand_organic_toggle: true, privacy_level: "PUBLIC_TO_EVERYONE" });
  });

  it("ainda processando: volta depois sem iniciar outro envio e publica quando o TikTok termina", async () => {
    connected();
    let done = false;
    api = happy({ "POST /v2/post/publish/status/fetch/": () => ok(done ? { status: "PUBLISH_COMPLETE", publicaly_available_post_id: [] } : { status: "PROCESSING_UPLOAD" }) });
    const p = post();
    await run();
    expect(p.status).toBe("publishing");
    done = true;
    await run(later(60000));
    expect(only("POST", "/video/init/")).toHaveLength(1);
    expect(p).toMatchObject({ status: "published", externalId: "pub-1" });
  });

  it("o TikTok diz que falhou: tenta de novo com um envio novo (o que falhou não aparece)", async () => {
    connected();
    let n = 0;
    api = happy({ "POST /v2/post/publish/status/fetch/": () => { n += 1; return ok(n === 1 ? { status: "FAILED", fail_reason: "file_format_check_failed" } : { status: "PUBLISH_COMPLETE", publicaly_available_post_id: [1] }); } });
    const p = post();
    await run();
    expect(p).toMatchObject({ status: "scheduled", attempts: 1 });
    expect(p.error).toMatch(/file_format_check_failed/);
    await run(new Date(p.nextAttemptAt));
    expect(only("POST", "/video/init/")).toHaveLength(2);
    expect(p.status).toBe("published");
  });

  it("a privacidade escolhida não está nas opções do criador: falha na hora sem enviar", async () => {
    connected();
    settings.tiktok_audited = "true";
    const p = post({ options: JSON.stringify({ ...OPTIONS, privacyLevel: "FOLLOWER_OF_CREATOR" }) });
    await run();
    expect(only("POST", "/video/init/")).toHaveLength(0);
    expect(p).toMatchObject({ status: "failed", attempts: 1 });
    expect(p.error).toMatch(/privacidade/i);
  });

  it("vídeo mais longo que o permitido para a conta: falha sem enviar", async () => {
    connected();
    const p = post({ options: JSON.stringify({ ...OPTIONS, durationSec: 900 }) });
    await run();
    expect(only("POST", "/video/init/")).toHaveLength(0);
    expect(p.status).toBe("failed");
    expect(p.error).toMatch(/600 segundos/);
  });

  it("interações que o criador desligou não são ligadas pelo sistema", async () => {
    connected();
    post({ options: JSON.stringify({ ...OPTIONS, allowDuet: true }) });
    await run();
    expect(only("POST", "/video/init/")[0].body.post_info.disable_duet).toBe(true);
  });

  it("conta sem o escopo video.publish: falha na hora sem chamar o TikTok", async () => {
    connected({ scopes: ["user.info.basic"] });
    const p = post();
    await run();
    expect(calls).toHaveLength(0);
    expect(p).toMatchObject({ status: "failed", attempts: 1 });
    expect(p.error).toMatch(/video\.publish/);
  });

  it("app sem auditoria publicando em conta pública: explica e não tenta de novo", async () => {
    connected();
    api = happy({ "POST /v2/post/publish/video/init/": () => { throw tkError("unaudited_client_can_only_post_to_private_accounts"); } });
    const p = post();
    await run();
    expect(p).toMatchObject({ status: "failed", attempts: 1 });
    expect(p.error).toMatch(/auditoria/);
  });

  it("limite de posts do criador: adia uma hora sem contar tentativa", async () => {
    connected();
    api = happy({ "POST /v2/post/publish/creator_info/query/": () => { throw tkError("spam_risk_too_many_posts"); } });
    const p = post();
    await run();
    expect(p).toMatchObject({ status: "scheduled", attempts: 0 });
    expect(new Date(p.nextAttemptAt).getTime()).toBe(NOW.getTime() + 3600000);
  });

  it("erro passageiro: tenta de novo até o limite e avisa no sino", async () => {
    connected();
    api = happy({ "POST /v2/post/publish/video/init/": () => { throw tkError("internal_error", "internal", 500); } });
    const p = post();
    let now = NOW;
    for (let i = 1; i <= MAX_ATTEMPTS; i += 1) {
      // eslint-disable-next-line no-await-in-loop
      await run(now);
      now = new Date(p.nextAttemptAt || now);
    }
    expect(p).toMatchObject({ status: "failed", attempts: MAX_ATTEMPTS });
    expect(only("POST", "/video/init/")).toHaveLength(MAX_ATTEMPTS);
    expect(notify).toHaveBeenCalledTimes(1);
  });

  it("o TikTok não respondeu ao iniciar: falha pedindo para conferir e nunca envia sozinho de novo", async () => {
    connected();
    api = happy({ "POST /v2/post/publish/video/init/": () => { throw new Error("timeout of 30000ms exceeded"); } });
    const p = post();
    await run();
    expect(p.status).toBe("failed");
    expect(p.error).toMatch(/Confira no TikTok/);
    await run(later(3 * 3600000));
    expect(only("POST", "/video/init/")).toHaveLength(1);
  });

  it("a volta anterior caiu depois de iniciar: só consulta a situação, sem iniciar outro envio", async () => {
    connected();
    const p = post({ status: "publishing", progress: JSON.stringify({ publishStartedAt: NOW.toISOString(), publishId: "pub-1", uploaded: true }) });
    await run();
    expect(only("POST", "/video/init/")).toHaveLength(0);
    expect(p.status).toBe("published");
  });

  it("duas voltas ao mesmo tempo enviam uma vez só", async () => {
    connected();
    const p = post();
    await Promise.all([run(), run()]);
    expect(only("POST", "/video/init/")).toHaveLength(1);
    expect(p.status).toBe("published");
  });

  it("acesso recusado pelo TikTok no meio: renova uma vez e segue", async () => {
    connected();
    let first = true;
    api = happy({ "POST /v2/post/publish/creator_info/query/": () => { if (first) { first = false; throw tkError("access_token_invalid", "invalid", 401); } return ok(CREATOR); } });
    const p = post();
    await run();
    expect(only("POST", "/v2/oauth/token/")).toHaveLength(1);
    expect(p.status).toBe("published");
  });

  it("conta removida: falha pedindo outra conta", async () => {
    const p = post({ accountId: 999 });
    await run();
    expect(p.status).toBe("failed");
    expect(p.error).toMatch(/não existe mais/);
  });
});
