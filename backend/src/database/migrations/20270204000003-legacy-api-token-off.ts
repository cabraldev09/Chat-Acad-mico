import { QueryInterface, QueryTypes } from "sequelize";

// The old single API token of Configurações gives full access to every polo and never expires. It is turned off where no integration used it
// in the last 30 days (Configurações → Integração turns it on again); where it is in use it stays on, and the screen keeps showing its use.
module.exports = {
  up: async (queryInterface: QueryInterface) => {
    const sq = queryInterface.sequelize;
    const read = async (key: string): Promise<string | null> => {
      const rows = (await sq.query(`SELECT value FROM "Settings" WHERE key = :key`, { replacements: { key }, type: QueryTypes.SELECT })) as Array<{ value: string }>;
      return rows.length ? rows[0].value : null;
    };
    const current = await read("api_legacy_token_enabled");
    if (current === "false") return;
    const usedAt = new Date(String((await read("api_legacy_token_used_at")) || "")).getTime();
    const inUse = Number.isFinite(usedAt) && Date.now() - usedAt < 30 * 86400000;
    const value = inUse ? "true" : "false";
    if (current === null) {
      await sq.query(`INSERT INTO "Settings" (key, value, "createdAt", "updatedAt") VALUES ('api_legacy_token_enabled', :value, NOW(), NOW())`, { replacements: { value } });
    } else {
      await sq.query(`UPDATE "Settings" SET value = :value, "updatedAt" = NOW() WHERE key = 'api_legacy_token_enabled'`, { replacements: { value } });
    }
  },
  down: async () => undefined
};
