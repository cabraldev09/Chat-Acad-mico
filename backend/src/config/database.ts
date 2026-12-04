require("../bootstrap");

// eslint-disable-next-line @typescript-eslint/no-var-requires
const { sqlShape } = require("../helpers/Redact");

// PostgreSQL only (the server, Supabase and the tests). Several parts depend on it (advisory locks, RETURNING, the retention SQL).
//   DB_DIALECT=postgres                                (optional; anything else stops the API at start)
//   DATABASE_URL=postgresql://user:pass@host:5432/db   (optional, wins over DB_*)
//   DB_SSL=true                                        (Supabase needs SSL)
// Every timestamp is stored in UTC; the company timezone (APP_TIMEZONE /
// Setting "appTimezone") is applied only when dates are shown or day-bounded.
const fromUrl = (raw = process.env.DATABASE_URL): Record<string, any> => {
  if (!raw) return {};
  const u = new URL(raw);
  return {
    host: u.hostname,
    port: u.port ? Number(u.port) : undefined,
    database: u.pathname.replace(/^\//, ""),
    username: decodeURIComponent(u.username),
    password: decodeURIComponent(u.password)
  };
};

if (process.env.DB_DIALECT && process.env.DB_DIALECT !== "postgres") {
  throw new Error(`Banco não suportado: DB_DIALECT=${process.env.DB_DIALECT}. O sistema funciona só com PostgreSQL (DB_DIALECT=postgres).`);
}
if (process.env.DATABASE_URL && !/^postgres/.test(process.env.DATABASE_URL)) {
  throw new Error("Banco não suportado: a DATABASE_URL não é de PostgreSQL. O sistema funciona só com PostgreSQL.");
}
const dialect = "postgres";

const useSsl = process.env.DB_SSL === "true";

const sslOptions = useSsl
  // The connection is always encrypted. The certificate is verified only when its authority is provided (DB_SSL_CA) or
  // DB_SSL_STRICT=true: Supabase's pooler certificate is not in Node's default list and a strict check stops the API
  // from starting ("self-signed certificate in certificate chain").
  ? { ssl: { require: true, rejectUnauthorized: !!process.env.DB_SSL_CA || process.env.DB_SSL_STRICT === "true", ...(process.env.DB_SSL_CA ? { ca: require("fs").readFileSync(process.env.DB_SSL_CA, "utf8") } : {}) } }
  : {};

// DB_STATEMENT_TIMEOUT_MS (default 30000; 0 = off): the longest one query of the API may run (see statementTimeout.ts).
// eslint-disable-next-line
const timeout: number = require("./statementTimeout").statementTimeoutMs();

module.exports = {
  define: {},
  dialect,
  timezone: "+00:00",
  host: process.env.DB_HOST,
  port: process.env.DB_PORT ? Number(process.env.DB_PORT) : undefined,
  database: process.env.DB_NAME,
  username: process.env.DB_USER,
  password: process.env.DB_PASS,
  // The top level is what sequelize-cli (the migrations) and the backup read: a session connection (DATABASE_URL) and no
  // statement timeout, so a long migration is never cut in the middle.
  ...fromUrl(process.env.DATABASE_URL),
  lock: fromUrl(process.env.DATABASE_URL),
  // The API's own connection (database/index.ts merges it over the top level).
  // DATABASE_URL_POOL (optional): the same database through Supabase's transaction pooler (port 6543) for the API's
  // requests. The leader lock and the migrations need a session connection, so they keep using DATABASE_URL (see `lock`).
  api: {
    ...fromUrl(process.env.DATABASE_URL_POOL || process.env.DATABASE_URL),
    dialectOptions: { ...sslOptions, ...(timeout > 0 ? { statement_timeout: timeout } : {}) }
  },
  dialectOptions: sslOptions,
  // Supabase offers two poolers: "session" (port 5432) allows only ~15 connections for the whole project, and a deploy
  // briefly runs two copies of the API, so the pool stays small there. "Transaction" (port 6543) serves many clients
  // from few connections, so the pool can be larger and requests do not queue behind each other.
  pool: {
    max: Number(
      process.env.DB_POOL_MAX ||
        (/pooler\.supabase\.com/.test(process.env.DATABASE_URL_POOL || process.env.DATABASE_URL || "")
          ? /:6543\//.test(process.env.DATABASE_URL_POOL || process.env.DATABASE_URL || "") ? 12 : 4
          : 20)
    ),
    idle: 10000,
    acquire: 30000
  },
  // queries slower than SLOW_QUERY_MS (default 400) are written to the log with the time they took, without their values (phones, names, CPF)
  benchmark: true,
  logging: (sql: string, ms?: number) => {
    const limit = Number(process.env.SLOW_QUERY_MS || 400);
    if (typeof ms === "number" && ms >= limit) {
      // eslint-disable-next-line no-console
      console.warn(`[slow-query] ${Math.round(ms)}ms ${sqlShape(sql)}`);
    }
  }
};
