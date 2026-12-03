/* eslint-disable */
// A NEW installation (ESP-015): an empty database, migrated, with no brand of the current operation; the administrator says who the company
// is (Configurações → Empresa) and the screens follow. Also: the installation that existed before keeps its values (the migration writes
// them only where nothing was chosen). Runs the real backend on its own port with throw-away databases. Usage: npm run test:company
const { spawn, execFileSync } = require("child_process");
const crypto = require("crypto");
const path = require("path");
const axios = require("axios");

const ROOT = path.resolve(__dirname, "..");
const PGBIN = process.env.PG_BIN || path.dirname(execFileSync("which", ["psql"]).toString().trim());
const PGUSER = process.env.PGUSER || require("os").userInfo().username;
const psql = (db, q) => execFileSync(`${PGBIN}/psql`, ["-X", "-U", PGUSER, "-d", db, "-At", "-c", q]).toString().trim();
const DB = `chat_company_${process.pid}_${crypto.randomBytes(4).toString("hex")}`;
const DB_OLD = `${DB}_old`;
const [PORT] = require("./e2e-ports").freePorts(1);
const API = `http://localhost:${PORT}`;
const sleep = ms => new Promise(r => setTimeout(r, ms));
const waitFor = async (fn, ms = 12000, label = "condition") => {
  const end = Date.now() + ms;
  while (Date.now() < end) { try { if (await fn()) return true; } catch (e) {} await sleep(200); }
  throw new Error(`timeout waiting for ${label}`);
};
const assert = (c, m) => { if (!c) throw new Error(m || "assertion failed"); };
const results = [];
const test = async (name, fn) => {
  try { await fn(); results.push([true, name]); console.log(`  ✓ ${name}`); }
  catch (e) { results.push([false, `${name} -> ${e.message}`]); console.log(`  ✗ ${name}\n      ${e.message}`); }
};
const http = axios.create({ baseURL: API, validateStatus: () => true });
const as = t => ({ headers: { Authorization: `Bearer ${t}` } });
// a valid CNPJ made up for the test (check digits computed), and a 1x1 PNG
const CNPJ = "11.222.333/0001-81";
const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==", "base64");
const form = (buf, name, type) => { const FormData = require("form-data"); const f = new FormData(); f.append("file", buf, { filename: name, contentType: type }); return f; };

const baseEnv = db => {
  const env = {
    ...process.env, DATABASE_URL: "", DATABASE_URL_POOL: "", DB_SSL: "false", NODE_ENV: "test", DB_NAME: db, DB_HOST: "localhost", DB_USER: PGUSER, DB_PASS: process.env.PGPASSWORD || "", DB_PORT: "5432", DB_DIALECT: "postgres",
    PORT: String(PORT), PROXY_PORT: String(PORT), BACKEND_URL: "http://localhost", PUBLIC_URL: API, FRONTEND_URL: "http://localhost:3000",
    JWT_SECRET: "e2e", JWT_REFRESH_SECRET: "e2e-r", LOGIN_RATE_MAX: "1000", SKIP_WHATSAPP_SESSIONS: "1", SKIP_DEFAULT_DATA: "1", LOG_LEVEL: "warn", SETTINGS_CACHE_MS: "0"
  };
  // a new installation: no profile of the current operation and no time zone of the server
  delete env.COMPANY_PROFILE;
  delete env.APP_TIMEZONE;
  return env;
};

let backend;
(async () => {
  const cleanup = () => {
    if (backend) backend.kill();
    for (const db of [DB, DB_OLD]) { try { psql("postgres", `DROP DATABASE IF EXISTS ${db} WITH (FORCE)`); } catch (e) {} }
  };
  try {
    // ------------------------------------------------------------ the installation that existed before keeps its values
    console.log("\nInstalação que já existia");
    await test("the migration writes the values of the current operation only where nothing was chosen, and only where there are people", async () => {
      psql("postgres", `CREATE DATABASE ${DB_OLD}`);
      const env = baseEnv(DB_OLD);
      execFileSync("npx", ["sequelize", "db:migrate", "--to", "20270211000001-notification-body-longer.js"], { cwd: ROOT, env, stdio: "ignore" });
      // a running installation: people, and a time zone chosen on the screen
      psql(DB_OLD, `INSERT INTO "Users" (name, email, "passwordHash", profile, "createdAt", "updatedAt") VALUES ('Pessoa', 'p@x.com', 'x', 'admin', NOW(), NOW())`);
      psql(DB_OLD, `UPDATE "Settings" SET value = 'America/Manaus' WHERE key = 'appTimezone'`);
      psql(DB_OLD, `INSERT INTO "Settings" (key, value, "createdAt", "updatedAt") VALUES ('institution_name', 'Nome escolhido na tela', NOW(), NOW())`);
      execFileSync("npx", ["sequelize", "db:migrate"], { cwd: ROOT, env, stdio: "ignore" });
      const s = k => psql(DB_OLD, `SELECT value FROM "Settings" WHERE key = '${k}'`);
      assert(s("company_name") === "Cruzeiro do Sul Virtual" && s("company_logo") === "builtin" && s("company_footer") === "Educação a distância", `company of the current operation: ${s("company_name")}|${s("company_logo")}|${s("company_footer")}`);
      assert(s("appTimezone") === "America/Manaus", `the time zone chosen on the screen changed: ${s("appTimezone")}`);
      assert(s("mec_rules_enabled") === "true", "the rules of the MEC were not kept on");
      assert(s("institution_name") === "Nome escolhido na tela", `the name chosen on the screen changed: ${s("institution_name")}`);
    });

    // ------------------------------------------------------------ a new installation
    console.log("\nInstalação nova (banco vazio)");
    psql("postgres", `CREATE DATABASE ${DB}`);
    const env = baseEnv(DB);
    execFileSync("npx", ["sequelize", "db:migrate"], { cwd: ROOT, env, stdio: "ignore" });
    execFileSync("npx", ["sequelize", "db:seed:all"], { cwd: ROOT, env, stdio: "ignore" });
    backend = spawn("node", ["dist/server.js"], { cwd: ROOT, env, stdio: ["ignore", "pipe", "pipe"] });
    let log = "";
    backend.stdout.on("data", d => (log += d));
    backend.stderr.on("data", d => (log += d));
    global.__backendLog = () => log;
    await waitFor(async () => (await axios.post(`${API}/auth/login`, { email: "admin@whaticket.com", password: "admin" }, { validateStatus: () => true })).status === 200, 30000, "backend up");
    const admin = (await http.post("/auth/login", { email: "admin@whaticket.com", password: "admin" })).data.token;
    const mkUser = async (name, email, role) => {
      const r = await http.post("/users", { name, email, password: "senha123", role, profile: "user" }, as(admin));
      assert(r.status === 200, `create ${name}: ${r.status} ${JSON.stringify(r.data)}`);
      return (await http.post("/auth/login", { email, password: "senha123" })).data.token;
    };
    const coord = await mkUser("Coordenação Teste", "coord@x.com", "coordenacao");
    const consultor = await mkUser("Consultor Teste", "consultor@x.com", "consultor");

    await test("a new installation has no brand: no name, no logo, not configured, the time zone of Brasília", async () => {
      const r = await http.get("/company/public");
      assert(r.status === 200, `public ${r.status}`);
      assert(r.data.configured === false && r.data.name === "" && r.data.logo === "" && r.data.cnpj === "" && r.data.footer === "", `public company: ${JSON.stringify(r.data)}`);
      assert(r.data.timezone === "America/Sao_Paulo", `time zone ${r.data.timezone}`);
      assert(!/cruzeiro|sested|porto velho|porto_velho/i.test(JSON.stringify(r.data)), "the public company mentions the current operation");
      assert(psql(DB, `SELECT COUNT(*) FROM "Settings" WHERE key IN ('company_name', 'company_logo', 'company_footer', 'mec_rules_enabled', 'institution_name')`) === "0", "the migration wrote values of the current operation on an empty database");
      assert(psql(DB, `SELECT value FROM "Settings" WHERE key = 'appTimezone'`) === "America/Sao_Paulo", "the time zone of the current operation stayed on a new installation");
      assert((await http.get("/company/logo")).status === 404, "a logo is served on a new installation");
    });

    await test("only the administrator reads and changes the company; anyone reads the public part", async () => {
      assert((await http.get("/company")).status === 401 && (await http.put("/company", { name: "X" })).status === 401, "without login");
      assert((await http.get("/company", as(coord))).status === 403 && (await http.put("/company", { name: "Rede Teste" }, as(coord))).status === 403, "the coordination changed the company");
      assert((await http.get("/company", as(consultor))).status === 403 && (await http.put("/company", { name: "Rede Teste" }, as(consultor))).status === 403, "a consultant changed the company");
      const pub = await http.get("/company/public");
      assert(JSON.stringify(Object.keys(pub.data).sort()) === JSON.stringify(["cnpj", "color", "colorAccent", "configured", "footer", "legalName", "logo", "name", "supportEmail", "supportPhone", "timezone"]), `public fields: ${Object.keys(pub.data)}`);
    });

    await test("the administrator fills the company: wrong data is refused with a clear code, right data shows at once", async () => {
      const bad = async (body, code) => { const r = await http.put("/company", body, as(admin)); assert(r.status === 400 && r.data.error === code, `${JSON.stringify(body)}: ${r.status} ${JSON.stringify(r.data)}`); };
      await bad({ name: "" }, "ERR_COMPANY_NAME");
      await bad({ name: "Rede Teste", cnpj: "11.222.333/0001-80" }, "ERR_COMPANY_CNPJ");
      await bad({ name: "Rede Teste", color: "azul" }, "ERR_COMPANY_COLOR");
      await bad({ name: "Rede Teste", supportEmail: "não é e-mail" }, "ERR_COMPANY_EMAIL");
      await bad({ name: "Rede Teste", supportPhone: "123" }, "ERR_COMPANY_PHONE");
      await bad({ name: "Rede Teste", timezone: "Lua/Base" }, "ERR_INVALID_TIMEZONE");
      assert(psql(DB, `SELECT COUNT(*) FROM "Settings" WHERE key = 'company_name'`) === "0", "a refused change was saved");
      const ok = await http.put("/company", { name: "Rede Teste de Polos", legalName: "Rede Teste Ltda", cnpj: "11222333000181", color: "#123ABC", colorAccent: "#00AA55", footer: "Cursos a distância", supportEmail: "Suporte@Exemplo.com", supportPhone: "(11) 3333-4444", timezone: "America/Manaus" }, as(admin));
      assert(ok.status === 200 && ok.data.cnpj === CNPJ && ok.data.color === "#123abc" && ok.data.supportEmail === "suporte@exemplo.com" && ok.data.supportPhone === "1133334444", `saved: ${ok.status} ${JSON.stringify(ok.data)}`);
      const pub = (await http.get("/company/public")).data;
      assert(pub.configured === true && pub.name === "Rede Teste de Polos" && pub.timezone === "America/Manaus" && pub.footer === "Cursos a distância", `public after saving: ${JSON.stringify(pub)}`);
      // a field that did not come stays as it was
      assert((await http.put("/company", { footer: "Outra frase" }, as(admin))).data.name === "Rede Teste de Polos", "a partial change erased the name");
    });

    await test("the time zone of the company decides the days of the system at once (no restart)", async () => {
      const settings = (await http.get("/settings", as(admin))).data;
      assert(settings.find(s => s.key === "appTimezone").value === "America/Manaus", "the time zone is not the one of the company");
      await http.put("/company", { timezone: "America/Sao_Paulo" }, as(admin));
      assert((await http.get("/company/public")).data.timezone === "America/Sao_Paulo", "the time zone did not change");
    });

    await test("the logo: only PNG, JPEG or WebP up to 1 MB; served to anyone with its type; removed on request", async () => {
      const send = (buf, name, type, tok = admin) => { const f = form(buf, name, type); return http.post("/company/logo", f, { headers: { ...f.getHeaders(), Authorization: `Bearer ${tok}` } }); };
      const svg = await send(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>'), "logo.svg", "image/svg+xml");
      assert(svg.status === 400 && svg.data.error === "ERR_COMPANY_LOGO", `an SVG was accepted: ${svg.status}`);
      const fake = await send(Buffer.from("not a png at all"), "logo.png", "image/png");
      assert(fake.status === 400 && fake.data.error === "ERR_COMPANY_LOGO", `a file named .png that is not one was accepted: ${fake.status}`);
      const big = await send(Buffer.concat([PNG, Buffer.alloc(1024 * 1024 + 10)]), "grande.png", "image/png");
      assert(big.status === 413 || (big.status === 400 && big.data.error === "ERR_COMPANY_LOGO_SIZE"), `a file over 1 MB: ${big.status} ${JSON.stringify(big.data)}`);
      assert((await send(PNG, "logo.png", "image/png", coord)).status === 403, "the coordination changed the logo");
      const ok = await send(PNG, "logo.png", "image/png");
      assert(ok.status === 200 && ok.data.logo === "custom", `upload ${ok.status} ${JSON.stringify(ok.data)}`);
      const served = await http.get("/company/logo", { responseType: "arraybuffer" });
      assert(served.status === 200 && served.headers["content-type"] === "image/png" && served.headers["x-content-type-options"] === "nosniff" && Buffer.from(served.data).equals(PNG), `served: ${served.status} ${served.headers["content-type"]}`);
      const first = psql(DB, `SELECT value FROM "Settings" WHERE key = 'company_logo'`);
      assert((await send(PNG, "outro.png", "image/png")).status === 200, "second upload");
      assert(!require("fs").existsSync(path.join(ROOT, "public", first)), "the replaced logo stayed on the disk");
      const removed = await http.delete("/company/logo", as(admin));
      assert(removed.status === 200 && removed.data.logo === "" && (await http.get("/company/logo")).status === 404, "the logo was not removed");
    });
  } catch (err) {
    results.push([false, `setup -> ${err.stack || err.message}`]);
    console.log(`  ✗ setup\n      ${err.stack || err.message}`);
  } finally {
    cleanup();
  }
  const failed = results.filter(r => !r[0]);
  console.log(`\n${results.length - failed.length}/${results.length} checks passed`);
  failed.forEach(f => console.log(`  FAILED: ${f[1]}`));
  if (failed.length && global.__backendLog) console.log("--- backend log tail ---\n" + global.__backendLog().slice(-2500));
  process.exit(failed.length ? 1 : 0);
})();
