import fs from "fs";
import http from "http";
import os from "os";
import path from "path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { webHeaders, withTenantWeb } from "../../src/helpers/TenantWeb";

// As telas de um ambiente de cliente saem do próprio servidor dele, no endereço das telas (dados fictícios)
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "tenant-web-"));
const api: http.RequestListener = (_req, res) => { res.statusCode = 200; res.end("API"); };
let server: http.Server;
let port = 0;
const env = { SERVE_WEB_DIR: dir, FRONTEND_URL: "https://escola.app.exemplo.test", PUBLIC_URL: "https://escola.clientes.exemplo.test" } as any;

const get = (host: string, url: string) => new Promise<{ status: number; body: string; headers: http.IncomingHttpHeaders }>((resolve, reject) => {
  http.get({ port, path: url, headers: { Host: host } }, res => { let body = ""; res.on("data", d => (body += d)); res.on("end", () => resolve({ status: res.statusCode || 0, body, headers: res.headers })); }).on("error", reject);
});

beforeAll(async () => {
  fs.mkdirSync(path.join(dir, "assets"));
  fs.writeFileSync(path.join(dir, "index.html"), '<!doctype html><head><script type="module" src="/assets/app.js"></script></head>');
  fs.writeFileSync(path.join(dir, "assets", "app.js"), "console.log(1)");
  fs.writeFileSync(path.join(dir, "headers.json"), JSON.stringify({ headers: [{ source: "/(.*)", headers: [{ key: "X-Frame-Options", value: "SAMEORIGIN" }, { key: "Content-Security-Policy", value: "connect-src 'self' https://1-2-3-4.sslip.io wss://1-2-3-4.sslip.io" }] }] }));
  server = http.createServer(withTenantWeb(api, env));
  await new Promise<void>(r => server.listen(0, () => { port = (server.address() as any).port; r(); }));
});
afterAll(() => { server.close(); fs.rmSync(dir, { recursive: true, force: true }); });

describe("telas do ambiente do cliente", () => {
  it("no endereço das telas: a página (com /env.js apontando para a API do cliente), os arquivos e qualquer rota de tela", async () => {
    const home = await get("escola.app.exemplo.test", "/");
    expect(home.body).toContain('<script src="/env.js"></script>');
    expect(home.headers["x-frame-options"]).toBe("SAMEORIGIN");
    expect(home.headers["content-security-policy"]).toBe("connect-src 'self' https://escola.clientes.exemplo.test wss://escola.clientes.exemplo.test");
    // a operação num endereço próprio (não sslip): o do cliente entra do mesmo jeito; sem o arquivo, os cabeçalhos básicos
    const own = webHeaders(JSON.stringify({ headers: [{ source: "/(.*)", headers: [{ key: "Content-Security-Policy", value: "default-src 'self'; connect-src 'self' https://api.operacao.test; frame-src 'self' blob:" }] }] }), new URL(env.PUBLIC_URL));
    expect(own["Content-Security-Policy"]).toBe("default-src 'self'; connect-src 'self' https://api.operacao.test https://escola.clientes.exemplo.test wss://escola.clientes.exemplo.test; frame-src 'self' blob: https://escola.clientes.exemplo.test");
    expect(webHeaders("", new URL(env.PUBLIC_URL))["X-Frame-Options"]).toBe("SAMEORIGIN");
    const cfg = await get("escola.app.exemplo.test", "/env.js");
    expect(cfg.body).toBe('window.ENV={"VITE_BACKEND_URL":"https://escola.clientes.exemplo.test/"};\n');
    expect((await get("escola.app.exemplo.test", "/assets/app.js")).body).toBe("console.log(1)");
    expect((await get("escola.app.exemplo.test", "/assets/nao-existe.js")).status).toBe(404);
    expect((await get("escola.app.exemplo.test", "/tickets")).body).toContain("/env.js");
  });

  it("no endereço da API (e em qualquer outro) continua a API", async () => {
    for (const host of ["escola.clientes.exemplo.test", "localhost", "outro.app.exemplo.test"]) expect((await get(host, "/tickets")).body).toBe("API");
  });

  it("sem SERVE_WEB_DIR (a operação), ou com tela e API no mesmo endereço, nada muda", () => {
    expect(withTenantWeb(api, { ...env, SERVE_WEB_DIR: "" })).toBe(api);
    expect(withTenantWeb(api, { ...env, FRONTEND_URL: env.PUBLIC_URL })).toBe(api);
    expect(withTenantWeb(api, { ...env, SERVE_WEB_DIR: path.join(dir, "nada") })).toBe(api);
  });
});
