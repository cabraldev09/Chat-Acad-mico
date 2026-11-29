import { QueryInterface, DataTypes } from "sequelize";

// Who wrote each message that left this side: the person (from the system or, on a WhatsApp by QR Code, from the phone of the owner of
// the number) or 0 for the system itself. The statistics count the work by it. The past is filled from what is known: the sends of the
// outbox (the person who sent) and the messages typed on the phone of a number with an owner.
module.exports = {
  up: async (queryInterface: QueryInterface) => {
    const table: any = await queryInterface.describeTable("Messages");
    if (!table.authorUserId) {
      await queryInterface.addColumn("Messages", "authorUserId", { type: DataTypes.INTEGER, allowNull: true });
    }
    await queryInterface.sequelize.query(`CREATE INDEX IF NOT EXISTS messages_author_created ON "Messages" ("authorUserId", "createdAt") WHERE "fromMe" = true`);
    await queryInterface.sequelize.query(`UPDATE "Messages" m SET "authorUserId" = o."userId" FROM "OutboundMessages" o
      WHERE o."providerMsgId" = m.id AND o.status = 'sent' AND m."fromMe" = true AND m."authorUserId" IS NULL`);
    await queryInterface.sequelize.query(`UPDATE "Messages" m SET "authorUserId" = w."ownerId" FROM "Tickets" t JOIN "Whatsapps" w ON w.id = t."whatsappId"
      WHERE t.id = m."ticketId" AND m."fromMe" = true AND m."authorUserId" IS NULL AND w.channel = 'whatsapp' AND w."ownerId" IS NOT NULL
        AND left(COALESCE(m.body, ''), 1) <> chr(8206)`);
  },
  down: async (queryInterface: QueryInterface) => {
    await queryInterface.sequelize.query(`DROP INDEX IF EXISTS messages_author_created`);
    await queryInterface.removeColumn("Messages", "authorUserId");
  }
};
