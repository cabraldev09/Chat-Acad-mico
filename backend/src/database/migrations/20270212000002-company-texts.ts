import { QueryInterface, QueryTypes } from "sequelize";

// The texts that used to name the current operation now come from the company of the installation (helpers/Company, helpers/Institution).
// - The installation that existed before (it has people; or COMPANY_PROFILE=atual in the test suites): the article of its name in the
//   e-mails ("do Cruzeiro do Sul Virtual") and the mark of the profile of the current operation (its slogan and its public pages keep the
//   values they always had), only where nothing was chosen.
// - A NEW installation (an empty database): older migrations wrote data with the name of the current operation (the first university,
//   three proposal models and two quick replies). They get neutral names; the administrator renames them in the setup assistant.
module.exports = {
  up: async (q: QueryInterface) => {
    const people = await q.sequelize.query(`SELECT COUNT(*)::int AS n FROM "Users"`, { type: QueryTypes.SELECT }) as Array<{ n: number }>;
    const current = Number(people[0]?.n || 0) > 0 || process.env.COMPANY_PROFILE === "atual";
    if (current) {
      const existing = new Set(((await q.sequelize.query(`SELECT key FROM "Settings"`, { type: QueryTypes.SELECT })) as Array<{ key: string }>).map(r => r.key));
      const now = new Date();
      const rows = Object.entries({ company_article: "o", company_profile: "atual" })
        .filter(([key]) => !existing.has(key))
        .map(([key, value]) => ({ key, value, createdAt: now, updatedAt: now }));
      if (rows.length) await q.bulkInsert("Settings", rows);
      return;
    }
    await q.sequelize.query(`UPDATE "Institutions" SET name = 'Instituição principal', slug = CASE WHEN slug = 'cruzeiro-do-sul-virtual' THEN 'instituicao-principal' ELSE slug END, "updatedAt" = NOW() WHERE name = 'Cruzeiro do Sul Virtual' AND "logoFile" IS NULL AND cnpj IS NULL`);
    const renames: Array<[string, string]> = [["Pós-graduação Cruzeiro", "Pós-graduação"], ["SESTED: técnicos e pós", "Técnicos e pós"], ["SESTED: profissionalizante", "Profissionalizante"]];
    for (const [from, to] of renames) {
      // eslint-disable-next-line no-await-in-loop
      await q.sequelize.query(`UPDATE "ProposalTemplates" SET name = :to, "updatedAt" = NOW() WHERE name = :from`, { replacements: { from, to } });
    }
    // the quick replies say the name of the company with the variable {{empresa}}, filled when the reply is used
    await q.sequelize.query(`UPDATE "QuickAnswers" SET message = REPLACE(message, 'Cruzeiro do Sul Virtual', '{{empresa}}'), "updatedAt" = NOW() WHERE message LIKE '%Cruzeiro do Sul Virtual%'`);
  },
  down: async (q: QueryInterface) => {
    await q.sequelize.query(`DELETE FROM "Settings" WHERE (key = 'company_article' AND value = 'o') OR (key = 'company_profile' AND value = 'atual')`);
  }
};
