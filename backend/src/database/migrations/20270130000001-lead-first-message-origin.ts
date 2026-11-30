import { QueryInterface, DataTypes } from "sequelize";

// The real dates of a lead: when the person first wrote (firstMessageAt) and whether the lead is new in the period or came with the
// portfolio of a connected WhatsApp (origin = 'importado': the person wrote long before the lead existed). "Leads novos" counts the first
// message of the client; the imported portfolio is shown apart. Only the two new columns are filled here: no date the lead already has is
// rewritten (reorganizing the existing leads is a separate step, shown first and applied only with the owner's ok).
module.exports = {
  up: async (queryInterface: QueryInterface) => {
    const table: any = await queryInterface.describeTable("Leads");
    if (!table.firstMessageAt) await queryInterface.addColumn("Leads", "firstMessageAt", { type: DataTypes.DATE, allowNull: true });
    if (!table.origin) await queryInterface.addColumn("Leads", "origin", { type: DataTypes.STRING(20), allowNull: false, defaultValue: "novo" });
    await queryInterface.sequelize.query(`UPDATE "Leads" l SET "firstMessageAt" = x.first FROM (
        SELECT t."contactId", MIN(m."createdAt") AS first FROM "Messages" m JOIN "Tickets" t ON t.id = m."ticketId"
        WHERE m."fromMe" = false AND t."isGroup" = false GROUP BY t."contactId") x
      WHERE x."contactId" = l."contactId" AND l."firstMessageAt" IS NULL`);
    await queryInterface.sequelize.query(`UPDATE "Leads" SET origin = 'importado'
      WHERE origin = 'novo' AND (source = 'WhatsApp do consultor' OR "firstMessageAt" < "createdAt" - INTERVAL '1 day')`);
    await queryInterface.sequelize.query(`CREATE INDEX IF NOT EXISTS leads_arrived ON "Leads" ((COALESCE("firstMessageAt", "createdAt"))) WHERE origin = 'novo'`);
  },
  down: async (queryInterface: QueryInterface) => {
    await queryInterface.sequelize.query(`DROP INDEX IF EXISTS leads_arrived`);
    await queryInterface.removeColumn("Leads", "origin");
    await queryInterface.removeColumn("Leads", "firstMessageAt");
  }
};
