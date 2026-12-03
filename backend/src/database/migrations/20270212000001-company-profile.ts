import { QueryInterface, QueryTypes } from "sequelize";

// The company of the installation becomes a set of settings (helpers/Company). A NEW installation (an empty database) gets nothing here: it
// starts with no brand of another client and the administrator fills it in (setup assistant). The installation that already runs (it has
// people) keeps exactly what it shows today: the values that used to be written in the code are written here as its settings, only where
// a setting does not exist yet (a value chosen on the screen is never replaced). COMPANY_PROFILE=atual does the same on an empty database:
// the test suites use it to check that the current operation does not change.
const CURRENT: Record<string, string> = {
  company_name: "Cruzeiro do Sul Virtual",
  company_footer: "Educação a distância",
  company_logo: "builtin",
  mec_rules_enabled: "true"
};

module.exports = {
  up: async (q: QueryInterface) => {
    const people = await q.sequelize.query(`SELECT COUNT(*)::int AS n FROM "Users"`, { type: QueryTypes.SELECT }) as Array<{ n: number }>;
    const current = Number(people[0]?.n || 0) > 0 || process.env.COMPANY_PROFILE === "atual";
    if (!current) {
      // a new installation: an older migration (20261019000001) wrote the time zone of the current operation for everybody; a new
      // installation gets the one of its server (APP_TIMEZONE), else Brasília, and chooses its own in the setup assistant
      await q.sequelize.query(`UPDATE "Settings" SET value = :tz, "updatedAt" = NOW() WHERE key = 'appTimezone' AND value = 'America/Porto_Velho'`, {
        replacements: { tz: process.env.APP_TIMEZONE || "America/Sao_Paulo" }
      });
      return;
    }
    const existing = new Set(((await q.sequelize.query(`SELECT key FROM "Settings"`, { type: QueryTypes.SELECT })) as Array<{ key: string }>).map(r => r.key));
    const values: Record<string, string> = {
      ...CURRENT,
      // the time zone it runs in today: the one of the server, else Rondônia (the default of the code until now)
      appTimezone: process.env.APP_TIMEZONE || "America/Porto_Velho",
      // the name the assistant speaks for (Configurações → Geral), the same default of the code until now
      institution_name: "Cruzeiro do Sul Virtual"
    };
    const now = new Date();
    const rows = Object.entries(values).filter(([key]) => !existing.has(key)).map(([key, value]) => ({ key, value, createdAt: now, updatedAt: now }));
    if (rows.length) await q.bulkInsert("Settings", rows);
  },
  // only the values written above, and only while they are still the ones written (a value changed on the screen stays)
  down: async (q: QueryInterface) => {
    for (const [key, value] of Object.entries(CURRENT)) {
      // eslint-disable-next-line no-await-in-loop
      await q.sequelize.query(`DELETE FROM "Settings" WHERE key = :key AND value = :value`, { replacements: { key, value } });
    }
  }
};
