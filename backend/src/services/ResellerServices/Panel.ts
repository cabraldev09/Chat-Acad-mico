import { createHash, randomBytes, timingSafeEqual } from "crypto";
import { promises as fs } from "fs";
import path from "path";
import { QueryTypes } from "sequelize";

import sequelize from "../../database";
import AppError from "../../errors/AppError";

// THE RESELLER PANEL (ESP-017): one environment per client on the same server (deploy/tenants). The panel lives in the installation of the
// operation (only its administrator): it lists the clients the scripts registered (RESELLER_PANEL_DIR/clientes/<cliente>.json), asks each
// environment for its numbers with a read-only token (GET /revenda/metricas: counts only, never a person), and writes the requests of its
// buttons (create, suspend, reactivate) in RESELLER_PANEL_DIR/pedidos: the API never runs Docker; the server's cron carries them out
// (deploy/tenants/processar-pedidos.sh).

// ---- on every environment: its own numbers, for the panel
const sameToken = (given: string, expected: string): boolean => {
  const a = createHash("sha256").update(given).digest();
  const b = createHash("sha256").update(expected).digest();
  return timingSafeEqual(a, b);
};
// 404 when the environment has no token (it is not a client of the panel); 401 for a wrong one
export const assertMetricsToken = (authorization: string | undefined): void => {
  const expected = String(process.env.RESELLER_METRICS_TOKEN || "");
  if (expected.length < 32) throw new AppError("ERR_NOT_FOUND", 404);
  const given = String(authorization || "").replace(/^Bearer\s+/i, "");
  if (!given || !sameToken(given, expected)) throw new AppError("ERR_SESSION_EXPIRED", 401);
};

const one = async (sql: string, replacements: Record<string, any> = {}): Promise<number> => {
  const [row] = (await sequelize.query(sql, { replacements, type: QueryTypes.SELECT })) as any[];
  return Number(row ? Object.values(row)[0] : 0) || 0;
};
const monthStart = (now = new Date()): Date => new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));

export interface EnvironmentMetrics {
  versao: string | null;
  plano: string | null;
  polos: number;
  usuarios: number;
  conexoes: number;
  conexoesQr: number;
  conexoesLigadas: number;
  limiteQr: number | null;
  mensagensNoMes: number;
  iaChamadasNoMes: number;
  iaTokensNoMes: number;
  // the size of the client's database (MB) and its use against the limits of its plan (counts only: helpers of PlanServices/Usage)
  bancoMb: number | null;
  uso: { barras: Array<{ key: string; used: number; limit: number | null }>; ia: { used: number; limit: number | null } } | null;
  geradoEm: string;
}
export const environmentMetrics = async (now = new Date()): Promise<EnvironmentMetrics> => {
  const since = monthStart(now);
  const [polos, usuarios, conexoes, conexoesQr, conexoesLigadas, mensagensNoMes, iaChamadasNoMes, iaTokensNoMes] = await Promise.all([
    one(`SELECT COUNT(*) FROM "Polos"`),
    one(`SELECT COUNT(*) FROM "Users"`),
    one(`SELECT COUNT(*) FROM "Whatsapps"`),
    one(`SELECT COUNT(*) FROM "Whatsapps" WHERE channel = 'whatsapp'`),
    one(`SELECT COUNT(*) FROM "Whatsapps" WHERE status = 'CONNECTED'`),
    one(`SELECT COUNT(*) FROM "Messages" WHERE "createdAt" >= :since`, { since }),
    one(`SELECT COUNT(*) FROM "AiUsage" WHERE "createdAt" >= :since`, { since }),
    one(`SELECT COALESCE(SUM(COALESCE("inputTokens", 0) + COALESCE("outputTokens", 0)), 0) FROM "AiUsage" WHERE "createdAt" >= :since`, { since })
  ]);
  const bancoMb = await one(`SELECT ROUND(pg_database_size(current_database()) / 1048576.0)`).catch(() => null);
  const uso = await import("../PlanServices/Usage")
    .then(m => m.planBars())
    .then(b => ({ barras: b.bars.map(x => ({ key: x.key, used: Number(x.used) || 0, limit: x.limit ?? null })), ia: { used: Number(b.ai.used) || 0, limit: b.ai.limit ?? null } }))
    .catch(() => null);
  const limit = Number(process.env.WHATSAPP_MAX_QR);
  return {
    versao: String(process.env.GIT_SHA || "").slice(0, 7) || null,
    plano: process.env.PLANO || null,
    polos, usuarios, conexoes, conexoesQr, conexoesLigadas,
    limiteQr: Number.isFinite(limit) ? limit : null,
    mensagensNoMes, iaChamadasNoMes, iaTokensNoMes,
    bancoMb, uso,
    geradoEm: now.toISOString()
  };
};

// ---- in the installation of the operation: the list of clients and the requests of the buttons
export const panelDir = (): string | null => process.env.RESELLER_PANEL_DIR || null;

export const SLUG_RE = /^[a-z][a-z0-9-]{2,29}$/;
const RESERVED = ["api", "www", "app", "admin", "painel", "revenda", "mail", "smtp", "caddy", "db", "chat", "operacao", "status", "static"];
export const validSlug = (s: string): boolean => SLUG_RE.test(s) && !s.endsWith("-") && !RESERVED.includes(s);
// basico/completo: the first two plans of the panel; captacao, polo, rede and gestao: the plans of docs/PLANOS.md (they set INSTALL_PLAN of the client)
export const PLANS = ["basico", "completo", "captacao", "polo", "rede", "gestao"];

export interface PanelEntry { slug: string; dominio: string; plano: string; estado: string; criadoEm: string; url: string; tokenMetricas?: string; banco?: string }

// where the database of a client lives (deploy/tenants: "servidor" or "supabase:<host>", never the user nor the password); anything else = unknown
export const dbOf = (banco: unknown): { tipo: "servidor" | "supabase"; host: string | null } | null => {
  const v = String(banco || "servidor");
  if (v === "servidor") return { tipo: "servidor", host: null };
  const m = /^supabase:([A-Za-z0-9.-]{1,120})$/.exec(v);
  return m ? { tipo: "supabase", host: m[1] } : null;
};

export const readEntries = async (dir = panelDir()): Promise<PanelEntry[]> => {
  if (!dir) return [];
  const folder = path.join(dir, "clientes");
  let names: string[] = [];
  try { names = await fs.readdir(folder); } catch { return []; }
  const out: PanelEntry[] = [];
  for (const name of names.filter(n => n.endsWith(".json")).sort()) {
    try {
      // eslint-disable-next-line no-await-in-loop
      const e = JSON.parse(await fs.readFile(path.join(folder, name), "utf8"));
      if (e && validSlug(String(e.slug)) && `${e.slug}.json` === name) out.push(e);
    } catch { /* a broken line is left out, never the whole panel */ }
  }
  return out;
};

// the internal address of a client's API (never anything else: the panel does not fetch arbitrary URLs); the end-to-end tests run the client's API
// on localhost, so NODE_ENV=test also accepts http://localhost:<port>
export const tenantBase = (entry: { url: string }): string | null =>
  /^http:\/\/cliente-[a-z0-9-]+-api:8080$/.test(entry.url) || (process.env.NODE_ENV === "test" && /^http:\/\/localhost:\d{2,5}$/.test(entry.url)) ? entry.url : null;

// asks one environment for its numbers and its health (a few seconds at most; an environment down is shown as such, never an error of the panel)
export const probe = async (entry: PanelEntry, fetcher: typeof fetch = fetch, timeoutMs = 4000): Promise<{ saude: "ok" | "fora"; metricas: EnvironmentMetrics | null }> => {
  if (entry.estado !== "ativo") return { saude: "fora", metricas: null };
  const base = tenantBase(entry);
  if (!base) return { saude: "fora", metricas: null };
  const get = async (p: string, auth?: string) => {
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), timeoutMs);
    try { return await fetcher(`${base}${p}`, { signal: ctl.signal, headers: auth ? { Authorization: `Bearer ${auth}` } : {} }); } finally { clearTimeout(timer); }
  };
  try {
    const health = await get("/health");
    if (!health.ok) return { saude: "fora", metricas: null };
    const r = entry.tokenMetricas ? await get("/revenda/metricas", entry.tokenMetricas) : null;
    return { saude: "ok", metricas: r && r.ok ? ((await r.json()) as EnvironmentMetrics) : null };
  } catch {
    return { saude: "fora", metricas: null };
  }
};

export type RequestAction = "criar" | "suspender" | "reativar" | "plano";
export interface PanelRequest { acao: RequestAction; cliente: string; email?: string; nome?: string; plano?: string; limites?: Record<string, number | null> | null; por: string }

// the limits a request carries to a client's .env (PLAN_LIMITS): only the known numbers, whole, or null (no limit)
const LIMIT_KEYS = ["users", "polos", "qr", "official", "aiCredits"];
export const cleanLimits = (v: unknown): Record<string, number | null> | null => {
  if (!v || typeof v !== "object") return null;
  const out: Record<string, number | null> = {};
  for (const k of LIMIT_KEYS) {
    const n = (v as any)[k];
    if (n === null) out[k] = null;
    else if (Number.isInteger(n) && n >= 0 && n <= 99999999) out[k] = n;
  }
  return Object.keys(out).length ? out : null;
};

const clean = (v: unknown, max: number): string => String(v ?? "").replace(/["\\\n\r\t]/g, "").trim().slice(0, max);

// a request of a button, checked, written for the server's cron (one file each; the cron writes "<file>.resultado" when done)
export const writeRequest = async (req: PanelRequest, dir = panelDir()): Promise<string> => {
  if (!dir) throw new AppError("ERR_RESELLER_PANEL_OFF", 409);
  if (!validSlug(req.cliente)) throw new AppError("ERR_RESELLER_SLUG", 400);
  const entries = await readEntries(dir);
  const exists = entries.some(e => e.slug === req.cliente);
  if (req.acao === "criar") {
    if (exists) throw new AppError("ERR_RESELLER_EXISTS", 409);
    if (!/^[^@\s"]+@[^@\s"]+\.[^@\s"]+$/.test(String(req.email || ""))) throw new AppError("ERR_RESELLER_EMAIL", 400);
    if (!PLANS.includes(String(req.plano))) throw new AppError("ERR_RESELLER_PLAN", 400);
  } else if (!exists) throw new AppError("ERR_RESELLER_NOT_FOUND", 404);
  if (req.acao === "plano" && !PLANS.includes(String(req.plano))) throw new AppError("ERR_RESELLER_PLAN", 400);
  const limites = req.acao === "plano" ? cleanLimits(req.limites) : null;
  const body = {
    acao: req.acao,
    cliente: req.cliente,
    ...(req.acao === "criar" ? { email: clean(req.email, 120), nome: clean(req.nome, 80) || "Administrador", plano: req.plano } : {}),
    ...(req.acao === "plano" ? { plano: req.plano, ...(limites ? { limites } : {}) } : {}),
    por: clean(req.por, 120),
    pedidoEm: new Date().toISOString()
  };
  const id = `${Date.now()}-${req.acao}-${req.cliente}-${randomBytes(3).toString("hex")}`;
  const file = path.join(dir, "pedidos", `${id}.json`);
  await fs.mkdir(path.join(dir, "pedidos"), { recursive: true });
  await fs.writeFile(file, `${JSON.stringify(body)}\n`, { mode: 0o600 });
  return id;
};

// the requests of the last days, with their results (what the screen shows under the list)
export const readRequests = async (dir = panelDir(), limit = 20): Promise<Array<{ id: string; acao: string; cliente: string; pedidoEm: string; resultado: { ok: boolean; terminadoEm: string; mensagem: string } | null }>> => {
  if (!dir) return [];
  const folder = path.join(dir, "pedidos");
  let names: string[] = [];
  try { names = await fs.readdir(folder); } catch { return []; }
  const ids = names.filter(n => n.endsWith(".json")).map(n => n.slice(0, -5)).sort().reverse().slice(0, limit);
  const out = [];
  for (const id of ids) {
    try {
      // eslint-disable-next-line no-await-in-loop
      const r = JSON.parse(await fs.readFile(path.join(folder, `${id}.json`), "utf8"));
      let resultado = null;
      // eslint-disable-next-line no-await-in-loop
      try { resultado = JSON.parse(await fs.readFile(path.join(folder, `${id}.resultado`), "utf8")); } catch { resultado = null; }
      out.push({ id, acao: r.acao, cliente: r.cliente, pedidoEm: r.pedidoEm, resultado });
    } catch { /* skip */ }
  }
  return out;
};
