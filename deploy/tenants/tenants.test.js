// The scripts of the clients' environments (ESP-017) without Docker: a fake `docker` records what would run and answers like the real one, so these
// tests check what the scripts decide (names, files, permissions, secrets never printed, --dry-run changes nothing, one failure stops the update).
// The real run, with Docker, two clients and the operation, is the CI job "ambientes por cliente" (deploy/tenants/e2e.sh).
const { test } = require("node:test");
const assert = require("node:assert");
const fs = require("fs");
const os = require("os");
const path = require("path");
const { spawnSync } = require("child_process");

const HERE = __dirname;
const FAKE_DOCKER = `#!/usr/bin/env bash
# fake docker: logs every call (one line) and the stdin of "exec -i" (where the SQL with the password goes)
echo "docker $*" >> "$FAKE_LOG"
case "$1" in
  network) exit 0 ;;
  inspect)
    fmt="$3"; name="$4"
    case "$fmt" in
      *State.Running*) echo true ;;
      *State.Health.Status*) if [ -f "$FAKE_DIR/unhealthy-$name" ]; then echo unhealthy; else echo healthy; fi ;;
      *.Image*) echo "sha256:abc" ;;
    esac
    exit 0 ;;
  exec) if [[ "$*" == *pg_dump* ]]; then echo "DUMP-DO-BANCO $*"; else cat > "$FAKE_DIR/last-stdin"; fi; exit 0 ;;
  run) if [[ "$*" == *" tar "* ]]; then echo "TAR-DOS-ARQUIVOS"; fi; exit 0 ;;
  compose)
    # what the shell hands to compose (it would win over the client's compose.env)
    echo "compose-shell-env GIT_SHA=\${GIT_SHA:-} TENANT_IMAGE=\${TENANT_IMAGE:-}" >> "$FAKE_LOG"
    envfile=""; for a in "$@"; do [ -n "$prev" ] && [ "$prev" = "--env-file" ] && envfile="$a"; prev="$a"; done
    slug=$(sed -n 's/^TENANT_SLUG=//p' "$envfile" 2>/dev/null)
    if [ -n "$slug" ] && grep -q "quebrada" "$envfile" 2>/dev/null; then touch "$FAKE_DIR/unhealthy-cliente-$slug-api"; else rm -f "$FAKE_DIR/unhealthy-cliente-$slug-api"; fi
    exit 0 ;;
  *) exit 0 ;;
esac
`;

const setup = () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "clientes-"));
  const bin = path.join(root, "bin");
  const fake = path.join(root, "fake");
  const chat = path.join(root, "chat");
  const tenants = path.join(root, "clientes");
  fs.mkdirSync(bin); fs.mkdirSync(fake); fs.mkdirSync(path.join(chat, "backend/scripts"), { recursive: true });
  fs.mkdirSync(path.join(chat, "deploy"), { recursive: true });
  fs.symlinkSync(HERE, path.join(chat, "deploy/tenants"));
  // a version of the system that creates the first administrator by invitation (ESP-015)
  fs.writeFileSync(path.join(chat, "backend/scripts/bootstrap-production.js"), "// ADMIN_INVITE\n");
  fs.writeFileSync(path.join(bin, "docker"), FAKE_DOCKER, { mode: 0o755 });
  // the lock of processar-pedidos.sh (util-linux; not on every machine that runs these tests): one run at a time here anyway
  fs.writeFileSync(path.join(bin, "flock"), "#!/usr/bin/env bash\nexit 0\n", { mode: 0o755 });
  fs.mkdirSync(tenants);
  fs.writeFileSync(path.join(tenants, "config.env"), "BASE_DOMAIN=clientes.teste.local\nAPP_URL_TEMPLATE=https://{cliente}.app.teste.local\nTENANT_MEM=900m\nPLATFORM_PAYEE_CODE=DONOWALLET01\n");
  // the server's memory (server_mem_pct): 50% in use unless a test says otherwise; never the real machine's
  const meminfo = path.join(fake, "meminfo");
  fs.writeFileSync(meminfo, "MemTotal:       16000000 kB\nMemFree:         1000000 kB\nMemAvailable:    8000000 kB\n");
  const env = { ...process.env, BACKUP_ROOT: path.join(root, "clientes-backups"), MEMINFO_FILE: meminfo, PATH: `${bin}:${process.env.PATH}`, CHAT_ROOT: chat, TENANTS_ROOT: tenants, FAKE_LOG: path.join(fake, "log"), FAKE_DIR: fake, CADDY_RELOAD: "true", NODE_UID: String(process.getuid ? process.getuid() : 1000), UPDATE_WAIT: "2" };
  const sh = (script, args = [], extra = {}) => spawnSync("bash", [path.join(HERE, script), ...args], { env: { ...env, ...extra }, encoding: "utf8" });
  const dockerLog = () => (fs.existsSync(env.FAKE_LOG) ? fs.readFileSync(env.FAKE_LOG, "utf8") : "");
  return { root, tenants, fake, meminfo, sh, dockerLog };
};
const mode = f => (fs.statSync(f).mode & 0o777).toString(8);
const secretsOf = envFile => fs.readFileSync(envFile, "utf8").split("\n").filter(l => /^(DB_PASS|JWT_SECRET|JWT_REFRESH_SECRET|API_PSEUDONYM_SECRET|RESELLER_METRICS_TOKEN)=/.test(l)).map(l => l.split("=")[1]);

test("nome de cliente inválido ou reservado é recusado antes de qualquer coisa", () => {
  const t = setup();
  for (const bad of ["ab", "Escola", "1escola", "escola_norte", "api", "painel", "escola-", "a".repeat(31)]) {
    const r = t.sh("novo-cliente.sh", [bad, "--email", "a@b.com"]);
    assert.notStrictEqual(r.status, 0, `aceitou ${bad}`);
  }
  assert.strictEqual(t.dockerLog(), "", "o docker foi chamado para um nome inválido");
});

test("--dry-run mostra tudo o que faria e não cria nem muda nada", () => {
  const t = setup();
  const r = t.sh("novo-cliente.sh", ["escola-norte", "--email", "diretora@escola.com", "--dry-run"]);
  assert.strictEqual(r.status, 0, r.stderr);
  for (const s of ["banco cli_escola_norte", "contêiner cliente-escola-norte-api", "Caddy", "painel", "Nada será alterado", "Fim da simulação"]) assert.match(r.stdout, new RegExp(s), `faltou "${s}"`);
  assert.ok(!fs.existsSync(path.join(t.tenants, "escola-norte")), "criou a pasta do cliente");
  assert.ok(!fs.existsSync(path.join(t.tenants, ".db.env")), "criou a senha do banco");
  assert.ok(!/docker (compose|exec|run|network create)/.test(t.dockerLog()), `mudou algo no Docker: ${t.dockerLog()}`);
  assert.ok(!r.stdout.includes("diretora@escola.com"), "o e-mail apareceu inteiro");
});

test("criar: segredos próprios com permissão 600, nunca impressos; banco só do cliente; subdomínio e painel; rodar de novo não troca nada", () => {
  const t = setup();
  const r = t.sh("novo-cliente.sh", ["escola-norte", "--email", "diretora@escola.com", "--nome", "Diretora", "--plano", "completo"]);
  assert.strictEqual(r.status, 0, r.stderr + r.stdout);
  const dir = path.join(t.tenants, "escola-norte");
  const envFile = path.join(dir, ".env");
  assert.strictEqual(mode(envFile), "600");
  assert.strictEqual(mode(path.join(t.tenants, ".db.env")), "600");
  const env = fs.readFileSync(envFile, "utf8");
  for (const line of ["DB_NAME=cli_escola_norte", "DB_HOST=chat-clientes-db", "API_DOMAIN=escola-norte.clientes.teste.local", "FRONTEND_URL=https://escola-norte.app.teste.local", "ADMIN_EMAIL=diretora@escola.com", "ADMIN_INVITE=true", "WHATSAPP_MAX_QR=5", "PLANO=completo", "PLATFORM_FEE_PCT=7.82", "PLATFORM_PAYEE_CODE=DONOWALLET01"]) {
    assert.ok(env.includes(`${line}\n`), `faltou ${line}`);
  }
  assert.ok(!/ADMIN_PASSWORD/.test(env), "o administrador não veio por convite");
  const secrets = secretsOf(envFile);
  assert.strictEqual(secrets.length, 5);
  secrets.forEach(s => assert.ok(/^[0-9a-f]{48,64}$/.test(s), "segredo fraco"));
  const printed = r.stdout + r.stderr + t.dockerLog();
  secrets.forEach(s => assert.ok(!printed.includes(s), "um segredo apareceu na saída ou num comando"));
  // the SQL with the password went by stdin, and nobody else may connect to the database
  const sql = fs.readFileSync(path.join(t.fake, "last-stdin"), "utf8");
  assert.match(sql, /REVOKE CONNECT ON DATABASE "cli_escola_norte" FROM PUBLIC/);
  assert.match(sql, /REVOKE CONNECT ON DATABASE postgres FROM PUBLIC/);
  assert.ok(sql.includes(secrets[0]), "a senha do banco não foi para o SQL");
  // the container and its limits
  const compose = fs.readFileSync(path.join(dir, "compose.env"), "utf8");
  assert.match(compose, /TENANT_SLUG=escola-norte/); assert.match(compose, /TENANT_MEM=900m/);
  assert.match(t.dockerLog(), /compose -p cliente-escola-norte .* up -d --no-build/);
  // the subdomain and the panel
  const caddy = fs.readFileSync(path.join(t.tenants, "caddy/escola-norte.caddy"), "utf8");
  assert.match(caddy, /^escola-norte\.clientes\.teste\.local \{/); assert.match(caddy, /reverse_proxy cliente-escola-norte-api:8080/);
  const panelFile = path.join(t.tenants, "painel/clientes/escola-norte.json");
  assert.strictEqual(mode(panelFile), "600");
  const panel = JSON.parse(fs.readFileSync(panelFile, "utf8"));
  assert.deepStrictEqual([panel.slug, panel.plano, panel.estado, panel.url], ["escola-norte", "completo", "ativo", "http://cliente-escola-norte-api:8080"]);
  assert.strictEqual(panel.tokenMetricas, secrets[4]);
  assert.match(r.stdout, /d\*\*\*@escola\.com/);
  // again: nothing changes (the same secrets)
  const before = fs.readFileSync(envFile, "utf8");
  const again = t.sh("novo-cliente.sh", ["escola-norte"]);
  assert.strictEqual(again.status, 0, again.stderr);
  assert.strictEqual(fs.readFileSync(envFile, "utf8"), before, "rodar de novo trocou os segredos");
});

test("com a memória do servidor em 80% ou mais, cliente novo é recusado (--forcar cria); um que já existe continua sendo completado", () => {
  const t = setup();
  assert.strictEqual(t.sh("novo-cliente.sh", ["escola-norte", "--email", "a@b.com"]).status, 0);
  fs.writeFileSync(t.meminfo, "MemTotal:       16000000 kB\nMemAvailable:    2400000 kB\n");
  const before = t.dockerLog();
  const r = t.sh("novo-cliente.sh", ["escola-sul", "--email", "a@b.com"]);
  assert.notStrictEqual(r.status, 0);
  assert.match(r.stderr, /85%.*--forcar/);
  assert.ok(!fs.existsSync(path.join(t.tenants, "escola-sul")), "criou a pasta do cliente recusado");
  assert.strictEqual(t.dockerLog(), before, "mexeu no Docker antes de recusar");
  assert.strictEqual(t.sh("novo-cliente.sh", ["escola-norte"]).status, 0, "recusou completar um cliente que já existe");
  const forced = t.sh("novo-cliente.sh", ["escola-sul", "--email", "a@b.com", "--forcar"]);
  assert.strictEqual(forced.status, 0, forced.stderr);
  assert.match(forced.stdout + forced.stderr, /AVISO: memória do servidor em 85%/);
  assert.strictEqual(t.sh("capacidade.sh").status, 2, "capacidade.sh não alertou com a mesma medida");
});

test("sem o administrador por convite na versão do sistema, o script recusa (a senha aleatória iria para o log)", () => {
  const t = setup();
  fs.writeFileSync(path.join(t.root, "chat/backend/scripts/bootstrap-production.js"), "// versão antiga\n");
  const r = t.sh("novo-cliente.sh", ["escola-sul", "--email", "a@b.com"]);
  assert.notStrictEqual(r.status, 0);
  assert.match(r.stderr, /convite/);
});

test("suspender mantém os dados e põe o aviso no endereço; reativar volta; o painel acompanha", () => {
  const t = setup();
  assert.strictEqual(t.sh("novo-cliente.sh", ["escola-norte", "--email", "a@escola.com"]).status, 0);
  const s = t.sh("suspender-cliente.sh", ["escola-norte"]);
  assert.strictEqual(s.status, 0, s.stderr);
  assert.match(fs.readFileSync(path.join(t.tenants, "caddy/escola-norte.caddy"), "utf8"), /respond "Ambiente suspenso.*" 503/);
  assert.strictEqual(fs.readFileSync(path.join(t.tenants, "escola-norte/estado"), "utf8").trim(), "suspenso");
  assert.match(fs.readFileSync(path.join(t.tenants, "painel/clientes/escola-norte.json"), "utf8"), /"estado":"suspenso"/);
  assert.match(t.dockerLog(), /compose -p cliente-escola-norte .* stop/);
  assert.ok(!/ down|volume rm|rm -f/.test(t.dockerLog()), "suspender apagou algo");
  assert.ok(fs.existsSync(path.join(t.tenants, "escola-norte/.env")), "os segredos sumiram");
  assert.notStrictEqual(t.sh("novo-cliente.sh", ["escola-norte"]).status, 0, "criar por cima de um suspenso");
  const a = t.sh("reativar-cliente.sh", ["escola-norte"]);
  assert.strictEqual(a.status, 0, a.stderr);
  assert.match(fs.readFileSync(path.join(t.tenants, "caddy/escola-norte.caddy"), "utf8"), /reverse_proxy/);
  assert.match(fs.readFileSync(path.join(t.tenants, "painel/clientes/escola-norte.json"), "utf8"), /"estado":"ativo"/);
});

test("atualizar os clientes: um por vez; o que falha volta ao que rodava e para a rodada; os seguintes ficam como estavam", () => {
  const t = setup();
  for (const c of ["aaa-um", "bbb-dois", "ccc-tres"]) assert.strictEqual(t.sh("novo-cliente.sh", [c, "--email", "a@b.com"]).status, 0);
  assert.strictEqual(t.sh("suspender-cliente.sh", ["ccc-tres"]).status, 0);
  const ok = t.sh("atualizar-clientes.sh", [], { GIT_SHA: "v2" });
  assert.strictEqual(ok.status, 0, ok.stderr + ok.stdout);
  for (const c of ["aaa-um", "bbb-dois"]) assert.match(fs.readFileSync(path.join(t.tenants, c, "compose.env"), "utf8"), /GIT_SHA=v2/);
  assert.match(ok.stdout, /ccc-tres: suspenso/);
  // a broken image: the first client fails, goes back, and the second is not touched
  const bad = t.sh("atualizar-clientes.sh", [], { GIT_SHA: "v3", NEW_IMAGE: "chat-academico-api:quebrada" });
  assert.strictEqual(bad.status, 1, bad.stdout);
  const a = fs.readFileSync(path.join(t.tenants, "aaa-um/compose.env"), "utf8");
  assert.ok(!/quebrada/.test(a) && !/GIT_SHA=v3/.test(a), `o cliente que falhou não voltou: ${a}`);
  assert.match(fs.readFileSync(path.join(t.tenants, "bbb-dois/compose.env"), "utf8"), /GIT_SHA=v2/);
  assert.match(bad.stdout, /parando a atualização dos clientes/);
  // the client's compose.env decides its version and image: the GIT_SHA of the shell must not reach compose (it would win over the file,
  // and the client that went back would still report v3)
  const shellEnv = t.dockerLog().split("\n").filter(l => l.startsWith("compose-shell-env"));
  assert.ok(shellEnv.length > 0, "o docker compose não foi chamado");
  for (const l of shellEnv) assert.strictEqual(l, "compose-shell-env GIT_SHA= TENANT_IMAGE=", `o ambiente do shell chegou ao compose: ${l}`);
});

test("o simulador da atualização não muda nada", () => {
  const t = setup();
  assert.strictEqual(t.sh("novo-cliente.sh", ["aaa-um", "--email", "a@b.com"]).status, 0);
  const before = fs.readFileSync(path.join(t.tenants, "aaa-um/compose.env"), "utf8");
  const r = t.sh("atualizar-clientes.sh", ["--dry-run"], { GIT_SHA: "v9" });
  assert.strictEqual(r.status, 0, r.stderr);
  assert.match(r.stdout, /\[simulação\] aaa-um/);
  assert.strictEqual(fs.readFileSync(path.join(t.tenants, "aaa-um/compose.env"), "utf8"), before);
});

test("o cron dos clientes só entra quando o dono cria o config.env (publicar o sistema não liga nada como root)", () => {
  // prepare_clients of deploy/vps/update.sh, alone: the folders the compose mounts always exist; the cron waits for the owner
  const update = fs.readFileSync(path.join(HERE, "../vps/update.sh"), "utf8");
  const fn = update.match(/^prepare_clients\(\) \{[\s\S]*?^\}/m);
  assert.ok(fn, "prepare_clients não encontrado no update.sh");
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "clientes-cron-"));
  const tenants = path.join(root, "clientes");
  const cron = path.join(root, "cron.d-clientes");
  const run = () => spawnSync("bash", ["-c", `log() { echo "$*"; }\n${fn[0]}\nprepare_clients`], { env: { ...process.env, TENANTS_ROOT: tenants, CLIENTS_CRON: cron }, encoding: "utf8" });
  const off = run();
  assert.ok(fs.existsSync(path.join(tenants, "painel/pedidos")), `as pastas do painel não foram criadas: ${off.stderr}`);
  assert.ok(!fs.existsSync(cron), "o cron foi instalado sem o config.env do dono");
  assert.match(off.stdout, /config\.env/);
  fs.writeFileSync(path.join(tenants, "config.env"), "BASE_DOMAIN=clientes.teste.local\n");
  run();
  assert.ok(fs.existsSync(cron), "com o config.env, o cron não foi instalado");
  assert.match(fs.readFileSync(cron, "utf8"), /processar-pedidos\.sh/);
});

// S-R1 and S-R2 (Segurança, revenda_303_305.md): painel/ belongs to the API of the operation (uid 1000, exposed to the internet). Whoever runs code
// there can put a link in place of any name in it; root (update.sh, the scripts of this folder, the cron) must never write, chown or chmod through it.
const outside = t => {
  const dir = path.join(t.root, "fora");
  fs.mkdirSync(dir, { recursive: true, mode: 0o755 });
  fs.chmodSync(dir, 0o755);
  const file = path.join(dir, "arquivo-do-sistema");
  fs.writeFileSync(file, "original\n", { mode: 0o644 });
  return { dir, file };
};
const isLink = p => { try { return fs.lstatSync(p).isSymbolicLink(); } catch { return false; } };

test("S-R2: publicar não aplica chmod por um link plantado em painel/ (update.sh e a base dos scripts)", () => {
  const update = fs.readFileSync(path.join(HERE, "../vps/update.sh"), "utf8");
  const fn = update.match(/^prepare_clients\(\) \{[\s\S]*?^\}/m)[0];
  const t = setup();
  const o = outside(t);
  fs.mkdirSync(path.join(t.tenants, "painel"), { recursive: true });
  fs.symlinkSync(o.dir, path.join(t.tenants, "painel/clientes"));
  fs.symlinkSync(o.dir, path.join(t.tenants, "painel/pedidos"));
  const r = spawnSync("bash", ["-c", `log() { echo "$*"; }\n${fn}\nprepare_clients`], { env: { ...process.env, TENANTS_ROOT: t.tenants, CLIENTS_CRON: path.join(t.root, "cron") }, encoding: "utf8" });
  assert.strictEqual(mode(o.dir), "755", `update.sh mudou a permissão da pasta de fora: ${r.stderr}`);
  for (const sub of ["clientes", "pedidos"]) assert.ok(!isLink(path.join(t.tenants, "painel", sub)) && fs.statSync(path.join(t.tenants, "painel", sub)).isDirectory(), `painel/${sub} continuou um link`);
  // the same in ensure_base (novo-cliente.sh)
  fs.rmSync(path.join(t.tenants, "painel/pedidos"), { recursive: true });
  fs.symlinkSync(o.dir, path.join(t.tenants, "painel/pedidos"));
  const c = t.sh("novo-cliente.sh", ["escola-norte", "--email", "a@b.com"]);
  assert.strictEqual(c.status, 0, c.stderr + c.stdout);
  assert.strictEqual(mode(o.dir), "755", "novo-cliente.sh mudou a permissão da pasta de fora");
  assert.ok(!isLink(path.join(t.tenants, "painel/pedidos")), "painel/pedidos continuou um link");
});

test("S-R1: a linha do painel não é escrita por um link plantado (o .tmp, o próprio arquivo ou a pasta trocada)", () => {
  const t = setup();
  const o = outside(t);
  fs.mkdirSync(path.join(t.tenants, "painel/clientes"), { recursive: true });
  fs.symlinkSync(o.file, path.join(t.tenants, "painel/clientes/escola-norte.json.tmp"));
  fs.symlinkSync(o.file, path.join(t.tenants, "painel/clientes/escola-norte.json"));
  const r = t.sh("novo-cliente.sh", ["escola-norte", "--email", "a@b.com"]);
  assert.strictEqual(r.status, 0, r.stderr + r.stdout);
  assert.strictEqual(fs.readFileSync(o.file, "utf8"), "original\n", "o root escreveu no arquivo de fora");
  assert.strictEqual(mode(o.file), "644", "o root mudou a permissão do arquivo de fora");
  const entry = path.join(t.tenants, "painel/clientes/escola-norte.json");
  assert.ok(!isLink(entry), "a linha do painel continuou um link");
  assert.strictEqual(JSON.parse(fs.readFileSync(entry, "utf8")).estado, "ativo");
  // the whole folder swapped for a link: suspending still works, and nothing is written outside
  fs.rmSync(path.join(t.tenants, "painel/clientes"), { recursive: true });
  fs.symlinkSync(o.dir, path.join(t.tenants, "painel/clientes"));
  const s = t.sh("suspender-cliente.sh", ["escola-norte"]);
  assert.strictEqual(s.status, 0, s.stderr);
  assert.deepStrictEqual(fs.readdirSync(o.dir), ["arquivo-do-sistema"], "o root criou um arquivo na pasta de fora");
  assert.strictEqual(fs.readFileSync(path.join(t.tenants, "escola-norte/estado"), "utf8").trim(), "suspenso");
});

test("S-R1: o cron dos pedidos não escreve o resultado por um link nem executa um pedido que é link", () => {
  const t = setup();
  const o = outside(t);
  assert.strictEqual(t.sh("novo-cliente.sh", ["escola-norte", "--email", "a@b.com"]).status, 0);
  assert.strictEqual(t.sh("novo-cliente.sh", ["escola-sul", "--email", "a@b.com"]).status, 0);
  const q = path.join(t.tenants, "painel/pedidos");
  // a real request, with a link where its result goes
  fs.writeFileSync(path.join(q, "p1.json"), '{"acao":"suspender","cliente":"escola-norte","pedidoEm":"2026-12-03T00:00:00Z"}\n');
  fs.symlinkSync(path.join(o.dir, "novo"), path.join(q, "p1.resultado"));
  // a request that is a link to a file of the server that looks like one
  const fake = path.join(o.dir, "pedido.json");
  fs.writeFileSync(fake, '{"acao":"suspender","cliente":"escola-sul"}\n');
  fs.symlinkSync(fake, path.join(q, "p2.json"));
  const r = t.sh("processar-pedidos.sh");
  assert.strictEqual(r.status, 0, r.stderr + r.stdout);
  assert.ok(!fs.existsSync(path.join(o.dir, "novo")), "o resultado foi escrito fora do painel");
  assert.ok(!isLink(path.join(q, "p1.resultado")), "o resultado continuou um link");
  assert.strictEqual(JSON.parse(fs.readFileSync(path.join(q, "p1.resultado"), "utf8")).ok, true);
  assert.strictEqual(mode(path.join(q, "p1.resultado")), "600");
  assert.match(fs.readFileSync(path.join(q, "p1.json"), "utf8"), /escola-norte/, "o pedido sumiu da lista do painel");
  assert.strictEqual(fs.readFileSync(path.join(t.tenants, "escola-norte/estado"), "utf8").trim(), "suspenso");
  assert.strictEqual(fs.readFileSync(path.join(t.tenants, "escola-sul/estado"), "utf8").trim(), "ativo", "executou um pedido que era link");
  assert.ok(fs.existsSync(fake), "apagou o arquivo de fora");
});

// ESP-019 C3 (Segurança S-R6): each client's backups are encrypted with a key of its own (not the operation's), kept by root outside the
// client's .env, never printed; with BACKUP_RCLONE_REMOTE they also go to the client's own folder outside the server
test("C3: cada cliente nasce com a própria senha de backup; o backup sai com ela e vai para a pasta dele fora do servidor", () => {
  const t = setup();
  const remote = path.join(t.root, "fora-do-servidor");
  fs.mkdirSync(path.join(t.root, "chat/deploy/vps"), { recursive: true });
  const key = path.join(t.root, "recuperacao.key"), pub = path.join(t.root, "recuperacao.pub");
  spawnSync("openssl", ["genpkey", "-algorithm", "RSA", "-pkeyopt", "rsa_keygen_bits:2048", "-out", key]);
  spawnSync("openssl", ["pkey", "-in", key, "-pubout", "-out", pub]);
  fs.writeFileSync(path.join(t.root, "chat/deploy/vps/.env"), `BACKUP_PASSPHRASE=chave-da-operacao\nBACKUP_RCLONE_REMOTE=${remote}\nBACKUP_RECOVERY_PUBKEY=${pub}\n`);
  const outs = [];
  for (const c of ["escola-a", "escola-b"]) { const r = t.sh("novo-cliente.sh", [c, "--email", "a@b.com"]); assert.strictEqual(r.status, 0, r.stderr); outs.push(r.stdout + r.stderr); }
  const keyFile = s => path.join(t.tenants, s, "backup.env");
  const keyOf = s => fs.readFileSync(keyFile(s), "utf8").match(/^BACKUP_PASSPHRASE=([0-9a-f]{64})$/m)[1];
  const [ka, kb] = [keyOf("escola-a"), keyOf("escola-b")];
  assert.notStrictEqual(ka, kb);
  assert.strictEqual(mode(keyFile("escola-a")), "600");
  assert.ok(!fs.readFileSync(path.join(t.tenants, "escola-a/.env"), "utf8").includes(ka), "a senha de backup foi para o .env do contêiner");
  const again = t.sh("novo-cliente.sh", ["escola-a"]);
  assert.strictEqual(keyOf("escola-a"), ka, "rodar de novo trocou a senha (os backups antigos não abririam mais)");
  const b = t.sh("backup-cliente.sh", ["escola-a"]);
  outs.push(again.stdout + again.stderr, b.stdout + b.stderr, t.dockerLog());
  const hasRclone = spawnSync("sh", ["-c", "command -v rclone"]).status === 0;
  assert.strictEqual(b.status, hasRclone ? 0 : 1, b.stderr + b.stdout);
  const dir = path.join(t.root, "clientes-backups", "escola-a");
  const dump = fs.readdirSync(dir).find(f => /^banco-.*\.dump\.enc$/.test(f));
  assert.ok(dump, `sem dump cifrado: ${fs.readdirSync(dir)}`);
  const open = key => spawnSync("openssl", ["enc", "-d", "-aes-256-cbc", "-pbkdf2", "-pass", "env:K", "-in", path.join(dir, dump)], { env: { ...process.env, K: key }, encoding: "utf8" });
  assert.match(open(ka).stdout, /DUMP-DO-BANCO.*cli_escola_a/);
  // a wrong key fails, or (about 1 time in 256 with AES-CBC) passes the padding check and gives garbage: either way it must not read the dump
  const reads = k => { const r = open(k); return r.status === 0 && /DUMP-DO-BANCO/.test(r.stdout || ""); };
  assert.ok(!reads("chave-da-operacao"), "a senha da operação abriu o backup do cliente");
  assert.ok(!reads(kb), "a senha de B abriu o backup de A");
  if (hasRclone) {
    const sent = fs.readdirSync(path.join(remote, "clientes/escola-a/backups"));
    assert.ok(sent.includes(dump) && sent.some(f => /^dados-.*\.tar\.gz\.enc$/.test(f)), `cópia externa: ${sent}`);
    assert.ok(!fs.existsSync(path.join(remote, "clientes/escola-b")), "o backup de A foi para a pasta de B");
    const escrow = spawnSync("openssl", ["pkeyutl", "-decrypt", "-inkey", key, "-pkeyopt", "rsa_padding_mode:oaep", "-pkeyopt", "rsa_oaep_md:sha256", "-in", path.join(remote, "clientes/escola-a/chave-de-backup.rsa")], { encoding: "utf8" });
    assert.strictEqual(escrow.stdout, ka, "a senha de A não está fora do servidor (só a chave privada do dono a abre)");
  }
  for (const k of [ka, kb]) assert.ok(!outs.join("\n").includes(k), "uma senha de backup apareceu na saída");
});


// O app da Meta da revenda (WhatsApp oficial em um clique, docs/WHATSAPP-NUMEROS.md): um só app (Tech Provider) para todos os clientes. O dono
// põe META_APP_ID, META_APP_SECRET e META_ES_CONFIG_ID no config.env do servidor; cada cliente recebe os três no .env do seu contêiner (600),
// ao ser criado, atualizado ou reativado. A chave secreta nunca aparece na saída nem num comando.
const META_ID = "123456789012345";
const META_SECRET = "0123456789abcdef0123456789abcdef";
const META_CONFIG = "987654321098765";
const withMeta = (t, extra = "") => fs.appendFileSync(path.join(t.tenants, "config.env"), `META_APP_ID=${META_ID}\nMETA_APP_SECRET=${META_SECRET}\nMETA_ES_CONFIG_ID=${META_CONFIG}\n${extra}`);
const metaLines = envFile => fs.readFileSync(envFile, "utf8").split("\n").filter(l => /^META_(APP_ID|APP_SECRET|ES_CONFIG_ID)=/.test(l)).sort();

test("app da Meta da revenda: o cliente novo recebe os três valores no .env (600); a chave não aparece; o config.env fica 600", () => {
  const t = setup();
  withMeta(t);
  const r = t.sh("novo-cliente.sh", ["escola-norte", "--email", "a@b.com"]);
  assert.strictEqual(r.status, 0, r.stderr + r.stdout);
  const envFile = path.join(t.tenants, "escola-norte/.env");
  assert.deepStrictEqual(metaLines(envFile), [`META_APP_ID=${META_ID}`, `META_APP_SECRET=${META_SECRET}`, `META_ES_CONFIG_ID=${META_CONFIG}`]);
  assert.strictEqual(mode(envFile), "600");
  assert.strictEqual(mode(path.join(t.tenants, "config.env")), "600", "o config.env com a chave da Meta ficou legível por outros");
  assert.ok(!(r.stdout + r.stderr + t.dockerLog()).includes(META_SECRET), "a chave secreta da Meta apareceu na saída ou num comando");
  // the compose.env (what docker compose reads) never carries it
  assert.ok(!fs.readFileSync(path.join(t.tenants, "escola-norte/compose.env"), "utf8").includes(META_SECRET));
  // again: the same file
  const before = fs.readFileSync(envFile, "utf8");
  assert.strictEqual(t.sh("novo-cliente.sh", ["escola-norte"]).status, 0);
  assert.strictEqual(fs.readFileSync(envFile, "utf8"), before, "rodar de novo mudou o .env");
});

test("app da Meta da revenda: atualizar os clientes leva os valores aos que já existiam, troca quando o dono troca e tira quando ele apaga", () => {
  const t = setup();
  for (const c of ["aaa-um", "bbb-dois"]) assert.strictEqual(t.sh("novo-cliente.sh", [c, "--email", "a@b.com"]).status, 0);
  const envOf = c => path.join(t.tenants, c, ".env");
  assert.deepStrictEqual(metaLines(envOf("aaa-um")), [], "sem o app no config.env, o cliente recebeu algo");
  const own = secretsOf(envOf("aaa-um"));
  withMeta(t);
  // the simulation changes nothing
  const dry = t.sh("atualizar-clientes.sh", ["--dry-run"], { GIT_SHA: "v2" });
  assert.strictEqual(dry.status, 0, dry.stderr);
  assert.deepStrictEqual(metaLines(envOf("aaa-um")), [], "a simulação mudou o .env");
  assert.ok(!(dry.stdout + dry.stderr).includes(META_SECRET));
  const r = t.sh("atualizar-clientes.sh", [], { GIT_SHA: "v2" });
  assert.strictEqual(r.status, 0, r.stderr + r.stdout);
  for (const c of ["aaa-um", "bbb-dois"]) {
    assert.deepStrictEqual(metaLines(envOf(c)), [`META_APP_ID=${META_ID}`, `META_APP_SECRET=${META_SECRET}`, `META_ES_CONFIG_ID=${META_CONFIG}`], c);
    assert.strictEqual(mode(envOf(c)), "600");
  }
  assert.deepStrictEqual(secretsOf(envOf("aaa-um")), own, "os segredos próprios do cliente mudaram");
  assert.ok(!(r.stdout + r.stderr + t.dockerLog()).includes(META_SECRET), "a chave secreta da Meta apareceu na saída ou num comando");
  // the owner changes the secret: it follows; clears the app: it leaves the clients (they fall back to their own settings)
  const cfg = path.join(t.tenants, "config.env");
  fs.writeFileSync(cfg, fs.readFileSync(cfg, "utf8").replace(META_SECRET, "fedcba9876543210fedcba9876543210"));
  assert.strictEqual(t.sh("atualizar-clientes.sh", [], { GIT_SHA: "v3" }).status, 0);
  assert.ok(metaLines(envOf("bbb-dois")).includes("META_APP_SECRET=fedcba9876543210fedcba9876543210"));
  fs.writeFileSync(cfg, fs.readFileSync(cfg, "utf8").replace(/^META_.*\n/gm, ""));
  assert.strictEqual(t.sh("atualizar-clientes.sh", [], { GIT_SHA: "v4" }).status, 0);
  assert.deepStrictEqual(metaLines(envOf("aaa-um")), [], "o app apagado no config.env ficou no cliente");
  assert.deepStrictEqual(secretsOf(envOf("aaa-um")), own);
});

test("app da Meta da revenda: um cliente suspenso recebe os valores ao ser reativado", () => {
  const t = setup();
  assert.strictEqual(t.sh("novo-cliente.sh", ["escola-norte", "--email", "a@b.com"]).status, 0);
  assert.strictEqual(t.sh("suspender-cliente.sh", ["escola-norte"]).status, 0);
  withMeta(t);
  const r = t.sh("reativar-cliente.sh", ["escola-norte"]);
  assert.strictEqual(r.status, 0, r.stderr);
  assert.strictEqual(metaLines(path.join(t.tenants, "escola-norte/.env")).length, 3);
  assert.ok(!(r.stdout + r.stderr + t.dockerLog()).includes(META_SECRET));
});

test("app da Meta da revenda: um valor inválido no config.env para o script antes de mexer no cliente, sem mostrar a chave", () => {
  const t = setup();
  assert.strictEqual(t.sh("novo-cliente.sh", ["escola-norte", "--email", "a@b.com"]).status, 0);
  const envFile = path.join(t.tenants, "escola-norte/.env");
  const before = fs.readFileSync(envFile, "utf8");
  for (const bad of ["META_APP_ID=12ab\n", "META_ES_CONFIG_ID=1x2\n", "META_APP_SECRET='a b'\n"]) {
    fs.writeFileSync(path.join(t.tenants, "config.env"), `BASE_DOMAIN=clientes.teste.local\nMETA_APP_ID=${META_ID}\nMETA_APP_SECRET=${META_SECRET}\nMETA_ES_CONFIG_ID=${META_CONFIG}\n${bad}`);
    const r = t.sh("atualizar-clientes.sh", [], { GIT_SHA: "v2" });
    assert.notStrictEqual(r.status, 0, `aceitou ${bad}`);
    assert.match(r.stderr, /META_/);
    assert.ok(!(r.stdout + r.stderr).includes(META_SECRET));
    assert.strictEqual(fs.readFileSync(envFile, "utf8"), before, "mexeu no cliente com um valor inválido");
  }
});

test("--tipo ingressa_vendas: a instalação de prospecção nasce com INSTALL_KIND; outro tipo é recusado", () => {
  const t = setup();
  assert.notStrictEqual(t.sh("novo-cliente.sh", ["vendas-a", "--email", "a@b.com", "--tipo", "outra"]).status, 0);
  assert.ok(!fs.existsSync(path.join(t.tenants, "vendas-a")), "criou com um tipo inválido");
  assert.strictEqual(t.sh("novo-cliente.sh", ["vendas-a", "--email", "a@b.com", "--tipo", "ingressa_vendas"]).status, 0);
  assert.match(fs.readFileSync(path.join(t.tenants, "vendas-a/.env"), "utf8"), /^INSTALL_KIND=ingressa_vendas$/m);
  assert.strictEqual(t.sh("novo-cliente.sh", ["escola-x", "--email", "a@b.com"]).status, 0);
  assert.doesNotMatch(fs.readFileSync(path.join(t.tenants, "escola-x/.env"), "utf8"), /INSTALL_KIND/);
});
