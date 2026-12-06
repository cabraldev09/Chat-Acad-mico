// ESP-019 parte C: deploy/vps/copia-horaria.sh against a real rclone and openssl, with a destination on the local disk (never a real Google Drive)
// and a fake `docker` that only says where each volume lives. What is checked: off by default; attachments every hour, encrypted, never deleted
// at the destination; the session of a number copied right after its QR Code (only that one, without caches); each client with a key of its
// own; the restore test fails on a damaged copy; no key in any output.
const { test } = require("node:test");
const assert = require("node:assert");
const fs = require("fs");
const os = require("os");
const path = require("path");
const http = require("http");
const { spawn, spawnSync } = require("child_process");

const HERE = __dirname;
const has = cmd => spawnSync("sh", ["-c", `command -v ${cmd}`]).status === 0;
const skip = !has("rclone") || !has("openssl") ? "rclone e openssl são necessários (o CI instala o rclone)" : false;

const FAKE_DOCKER = `#!/usr/bin/env bash
echo "docker $*" >> "$FAKE_LOG"
if [ "$1" = volume ] && [ "$2" = inspect ]; then name="\${@: -1}"; [ -d "$FAKE_VOLUMES/$name" ] || exit 1; echo "$FAKE_VOLUMES/$name"; exit 0; fi
exit 0
`;
const OPS_KEY = "chave-da-operacao-0123456789abcdef";

// a monitor that records the pings (/start, "", /fail)
const monitor = () => new Promise(resolve => {
  const pings = [];
  const srv = http.createServer((req, res) => { pings.push(req.url.replace(/^\/hc/, "")); res.end("OK"); });
  srv.listen(0, "127.0.0.1", () => resolve({ url: `http://127.0.0.1:${srv.address().port}/hc`, pings, close: () => srv.close() }));
});

const setup = (envLines = {}) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "copia-"));
  const bin = path.join(root, "bin"), vols = path.join(root, "volumes"), chat = path.join(root, "chat"), tenants = path.join(root, "clientes");
  const dest = path.join(root, "destino");
  for (const d of [bin, vols, path.join(chat, "deploy/vps"), tenants, dest]) fs.mkdirSync(d, { recursive: true });
  fs.symlinkSync(path.join(HERE, "../tenants"), path.join(chat, "deploy/tenants"));
  fs.writeFileSync(path.join(bin, "docker"), FAKE_DOCKER, { mode: 0o755 });
  fs.writeFileSync(path.join(bin, "flock"), "#!/usr/bin/env bash\nexit 0\n", { mode: 0o755 });
  const env = { BACKUP_PASSPHRASE: OPS_KEY, BACKUP_RCLONE_REMOTE: dest, ...envLines };
  fs.writeFileSync(path.join(chat, "deploy/vps/.env"), Object.entries(env).filter(([, v]) => v !== null).map(([k, v]) => `${k}=${v}`).join("\n") + "\n");
  const vol = (name, files) => {
    for (const [rel, content] of Object.entries(files)) {
      const f = path.join(vols, name, rel);
      fs.mkdirSync(path.dirname(f), { recursive: true });
      fs.writeFileSync(f, content);
    }
    return path.join(vols, name);
  };
  const client = slug => { fs.mkdirSync(path.join(tenants, slug), { recursive: true }); fs.writeFileSync(path.join(tenants, slug, ".env"), "PLANO=basico\n"); };
  const envOf = { ...process.env, PATH: `${bin}:${process.env.PATH}`, CHAT_ROOT: chat, TENANTS_ROOT: tenants, FAKE_LOG: path.join(root, "docker.log"), FAKE_VOLUMES: vols, RCLONE_CONFIG: path.join(root, "rclone.conf"), COPIA_LOCK: path.join(root, "copia.lock") };
  const shAsync = (args = [], extra = {}) => new Promise(resolve => {
    const c = spawn("bash", [path.join(HERE, "copia-horaria.sh"), ...args], { env: { ...envOf, ...extra } });
    let stdout = "", stderr = "";
    c.stdout.on("data", d => { stdout += d; }); c.stderr.on("data", d => { stderr += d; });
    c.on("close", status => resolve({ status, stdout, stderr }));
  });
  const sh = (args = [], extra = {}) => spawnSync("bash", [path.join(HERE, "copia-horaria.sh"), ...args], { env: { ...envOf, ...extra }, encoding: "utf8" });
  // reads the destination back with the key (the way a restore would): { "relative/path": content }
  const restore = (remote, key) => {
    const out = fs.mkdtempSync(path.join(root, "restaurado-"));
    const ob = spawnSync("rclone", ["obscure", "-"], { input: key, encoding: "utf8" }).stdout.trim();
    const r = spawnSync("rclone", ["copy", "CIFRA:", out], { env: { ...envOf, RCLONE_CONFIG_CIFRA_TYPE: "crypt", RCLONE_CONFIG_CIFRA_REMOTE: remote, RCLONE_CONFIG_CIFRA_PASSWORD: ob }, encoding: "utf8" });
    const files = {};
    const walk = d => { for (const n of fs.readdirSync(d)) { const p = path.join(d, n); if (fs.statSync(p).isDirectory()) walk(p); else files[path.relative(out, p)] = fs.readFileSync(p, "utf8"); } };
    if (fs.existsSync(out)) walk(out);
    return { ok: r.status === 0, files };
  };
  const rawDest = () => { const all = []; const walk = d => { if (!fs.existsSync(d)) return; for (const n of fs.readdirSync(d)) { const p = path.join(d, n); if (fs.statSync(p).isDirectory()) walk(p); else all.push(p); } }; walk(dest); return all; };
  return { root, vols, tenants, dest, vol, client, sh, shAsync, restore, rawDest, dockerLog: () => (fs.existsSync(envOf.FAKE_LOG) ? fs.readFileSync(envOf.FAKE_LOG, "utf8") : "") };
};
// the owner's recovery key pair: the public half goes to the server; the private one stays with the owner, outside the server
const recoveryPair = dir => {
  const key = path.join(dir, "recuperacao.key"), pub = path.join(dir, "recuperacao.pub");
  spawnSync("openssl", ["genpkey", "-algorithm", "RSA", "-pkeyopt", "rsa_keygen_bits:2048", "-out", key]);
  spawnSync("openssl", ["pkey", "-in", key, "-pubout", "-out", pub]);
  return { key, pub, open: file => spawnSync("openssl", ["pkeyutl", "-decrypt", "-inkey", key, "-pkeyopt", "rsa_padding_mode:oaep", "-pkeyopt", "rsa_oaep_md:sha256", "-in", file], { encoding: "utf8" }).stdout };
};
const old = f => { const t = new Date(Date.now() - 5 * 3600 * 1000); fs.utimesSync(f, t, t); };

test("desligada sem HEALTHCHECK_URL_FILES: a operação de hoje não muda (nada copiado, docker nem chamado)", { skip }, () => {
  const t = setup();
  t.vol("chat-academico-data", { "public/a.pdf": "anexo" });
  for (const args of [[], ["--sessoes"], ["--testar"]]) {
    const r = t.sh(args);
    assert.strictEqual(r.status, 0, r.stderr);
  }
  assert.deepStrictEqual(t.rawDest(), []);
  assert.strictEqual(t.dockerLog(), "");
});

test("ligada sem destino externo ou sem senha: falha e avisa o monitor (nunca copia sem criptografia)", { skip }, async () => {
  const m = await monitor();
  try {
    for (const missing of ["BACKUP_RCLONE_REMOTE", "BACKUP_PASSPHRASE"]) {
      const t = setup({ HEALTHCHECK_URL_FILES: m.url, [missing]: null });
      t.vol("chat-academico-data", { "public/a.pdf": "anexo" });
      const r = await t.shAsync();
      assert.strictEqual(r.status, 1, `${missing}: ${r.stdout}`);
      assert.match(r.stderr, new RegExp(missing));
      assert.deepStrictEqual(t.rawDest(), []);
    }
    assert.ok(m.pings.filter(p => p === "/fail").length === 2, JSON.stringify(m.pings));
  } finally { m.close(); }
});

test("C1: os anexos saem cifrados toda hora; o apagado na origem continua no destino; o novo entra na rodada seguinte", { skip }, async () => {
  const m = await monitor();
  try {
    const t = setup({ HEALTHCHECK_URL_FILES: m.url });
    const v = t.vol("chat-academico-data", { "public/proposta-texto-claro.pdf": "CONTEUDO-DO-ANEXO-1", "public/sub/foto.jpg": "CONTEUDO-DO-ANEXO-2", "wwebjs/session-bd_1/Default/x": "sessao" });
    const r = await t.shAsync();
    assert.strictEqual(r.status, 0, r.stderr + r.stdout);
    assert.deepStrictEqual(m.pings, ["/start", ""]);
    const raw = t.rawDest();
    assert.ok(raw.length === 2, `esperava 2 anexos no destino: ${raw}`);
    for (const f of raw) {
      assert.ok(!/proposta|foto|texto-claro/.test(f), `nome sem cifra: ${f}`);
      assert.ok(!fs.readFileSync(f, "utf8").includes("CONTEUDO-DO-ANEXO"), "conteúdo sem cifra");
    }
    const back = t.restore(path.join(t.dest, "operacao/anexos"), OPS_KEY);
    assert.deepStrictEqual(back.files, { "proposta-texto-claro.pdf": "CONTEUDO-DO-ANEXO-1", "sub/foto.jpg": "CONTEUDO-DO-ANEXO-2" });
    // deleted at the source: stays; a new one: goes
    fs.rmSync(path.join(v, "public/sub/foto.jpg"));
    fs.writeFileSync(path.join(v, "public/novo.png"), "CONTEUDO-DO-ANEXO-3");
    assert.strictEqual((await t.shAsync()).status, 0);
    assert.deepStrictEqual(Object.keys(t.restore(path.join(t.dest, "operacao/anexos"), OPS_KEY).files).sort(), ["novo.png", "proposta-texto-claro.pdf", "sub/foto.jpg"]);
    assert.ok(!(r.stdout + r.stderr).includes(OPS_KEY), "a senha apareceu na saída");
  } finally { m.close(); }
});

test("C2: a sessão de um número sai logo depois do QR Code: só a dele, sem caches; o aviso é apagado; nome estranho e link são ignorados", { skip }, () => {
  const t = setup({ HEALTHCHECK_URL_FILES: "http://127.0.0.1:9/nao-usado" });
  const v = t.vol("chat-academico-data", {
    "wwebjs/session-bd_7/Default/Local Storage/leveldb/000003.log": "SESSAO-7",
    "wwebjs/session-bd_7/Default/Cache/Cache_Data/f_000001": "CACHE",
    "wwebjs/session-bd_8/Default/Local Storage/leveldb/000003.log": "SESSAO-8",
    "copias-sessao/7": "", "copias-sessao/abc": ""
  });
  fs.mkdirSync(path.join(t.root, "fora"));
  fs.writeFileSync(path.join(t.root, "fora/segredo"), "DO-SERVIDOR");
  fs.symlinkSync(path.join(t.root, "fora"), path.join(v, "wwebjs/session-bd_9"));
  fs.writeFileSync(path.join(v, "copias-sessao/9"), "");
  const r = t.sh(["--sessoes"]);
  assert.strictEqual(r.status, 1, "a sessão que é link devia contar como falha");
  const back = t.restore(path.join(t.dest, "operacao/sessoes"), OPS_KEY);
  assert.deepStrictEqual(back.files, { "session-bd_7/Default/Local Storage/leveldb/000003.log": "SESSAO-7" });
  assert.ok(!fs.existsSync(path.join(v, "copias-sessao/7")), "o aviso da sessão copiada ficou");
  assert.ok(fs.existsSync(path.join(v, "copias-sessao/9")), "o aviso da sessão recusada sumiu (a rodada seguinte não tentaria de novo)");
  assert.ok(fs.existsSync(path.join(v, "copias-sessao/abc")), "mexeu num aviso de nome estranho");
});

test("C3: cada cliente sai com a senha própria para a pasta dele; a senha da operação não abre a cópia de um cliente", { skip }, () => {
  const keys = recoveryPair(fs.mkdtempSync(path.join(os.tmpdir(), "rec-")));
  const t = setup({ HEALTHCHECK_URL_FILES: "http://127.0.0.1:9/nao-usado", BACKUP_RECOVERY_PUBKEY: keys.pub });
  fs.writeFileSync(path.join(t.tenants, "config.env"), "BASE_DOMAIN=clientes.teste.local\n");
  t.client("escola-a"); t.client("escola-b");
  t.vol("chat-academico-data", { "public/op.pdf": "DA-OPERACAO" });
  t.vol("cliente-escola-a-data", { "public/a.pdf": "DA-ESCOLA-A" });
  t.vol("cliente-escola-b-data", { "public/b.pdf": "DA-ESCOLA-B" });
  const r = t.sh();
  assert.strictEqual(r.status, 0, r.stderr + r.stdout);
  const keyOf = s => fs.readFileSync(path.join(t.tenants, s, "backup.env"), "utf8").match(/^BACKUP_PASSPHRASE=(.+)$/m)[1];
  const [ka, kb] = [keyOf("escola-a"), keyOf("escola-b")];
  assert.ok(ka && kb && ka !== kb && ka !== OPS_KEY, "senhas iguais");
  assert.strictEqual((fs.statSync(path.join(t.tenants, "escola-a/backup.env")).mode & 0o777).toString(8), "600");
  assert.deepStrictEqual(t.restore(path.join(t.dest, "clientes/escola-a/anexos"), ka).files, { "a.pdf": "DA-ESCOLA-A" });
  assert.deepStrictEqual(t.restore(path.join(t.dest, "clientes/escola-b/anexos"), kb).files, { "b.pdf": "DA-ESCOLA-B" });
  assert.deepStrictEqual(t.restore(path.join(t.dest, "clientes/escola-a/anexos"), OPS_KEY).files, {}, "a senha da operação abriu a cópia do cliente");
  for (const k of [ka, kb, OPS_KEY]) assert.ok(!(r.stdout + r.stderr).includes(k), "uma senha apareceu na saída");
  // C5: the client's key is outside the server too, readable only with the owner's private key (a lost server does not lose the copies)
  assert.strictEqual(keys.open(path.join(t.dest, "clientes/escola-a/chave-de-backup.rsa")), ka);
  assert.strictEqual(keys.open(path.join(t.dest, "clientes/escola-b/chave-de-backup.rsa")), kb);
});

test("C5: com clientes e sem a chave pública de recuperação, a cópia falha alto (perder o servidor perderia as senhas dos clientes)", { skip }, () => {
  const t = setup({ HEALTHCHECK_URL_FILES: "http://127.0.0.1:9/nao-usado" });
  fs.writeFileSync(path.join(t.tenants, "config.env"), "BASE_DOMAIN=clientes.teste.local\n");
  t.client("escola-a");
  t.vol("chat-academico-data", { "public/op.pdf": "DA-OPERACAO" });
  t.vol("cliente-escola-a-data", { "public/a.pdf": "DA-ESCOLA-A" });
  const r = t.sh();
  assert.strictEqual(r.status, 1, r.stdout);
  assert.match(r.stderr, /BACKUP_RECOVERY_PUBKEY/);
});

test("C4: o teste de restauração confere o hash de uma amostra; uma cópia danificada no destino faz falhar", { skip }, () => {
  const t = setup({ HEALTHCHECK_URL_FILES: "http://127.0.0.1:9/nao-usado" });
  const v = t.vol("chat-academico-data", { "public/a.pdf": "ANEXO-A", "public/b.pdf": "ANEXO-B", "wwebjs/session-bd_3/Default/Preferences": "SESSAO-3", "copias-sessao/3": "" });
  for (const f of ["public/a.pdf", "public/b.pdf", "wwebjs/session-bd_3/Default/Preferences"]) old(path.join(v, f));
  assert.strictEqual(t.sh().status, 0);
  const ok = t.sh(["--testar", "--ambiente", "operacao"]);
  assert.strictEqual(ok.status, 0, ok.stderr + ok.stdout);
  assert.match(ok.stdout, /3 arquivos conferidos/);
  // a damaged byte in one encrypted copy (the authenticated encryption refuses it)
  const raw = t.rawDest().find(f => f.includes(`${path.sep}anexos${path.sep}`));
  const buf = fs.readFileSync(raw); buf[buf.length - 5] ^= 0xff; fs.writeFileSync(raw, buf);
  const bad = t.sh(["--testar", "--ambiente", "operacao"]);
  assert.strictEqual(bad.status, 1, bad.stdout);
  assert.match(bad.stderr, /não confere|não voltou/);
});
