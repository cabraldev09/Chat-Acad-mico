// DB_STATEMENT_TIMEOUT_MS: the longest a single query of the API may run, in milliseconds (default 30000; 0 = off).
// A stuck report or a missing index then fails that one request instead of holding a connection of the pool for minutes
// and queueing every other request behind it. Only the API's connection gets it (config/database.ts, `api`): the
// migrations (sequelize-cli reads the top level of that file) and the leader lock (helpers/SingleInstance) have no limit.
export const statementTimeoutMs = (raw: string | undefined = process.env.DB_STATEMENT_TIMEOUT_MS): number => {
  if (raw === undefined || String(raw).trim() === "") return 30000;
  const n = Number(raw);
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : 0;
};
