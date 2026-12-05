import { QueryInterface, DataTypes } from "sequelize";

// How many retakes the AI agent already sent since the person last wrote (docs/IA-E-CONVERSAS.md, "Retomadas"): the agent may send up to three,
// each after its own wait. Cleared, with botReminderAt, by the person's next message.
module.exports = {
  up: async (queryInterface: QueryInterface) => {
    await queryInterface.addColumn("Tickets", "botReminderCount", { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 });
    // a conversation already reminded under the single retake counts as one sent
    await queryInterface.sequelize.query(`UPDATE "Tickets" SET "botReminderCount" = 1 WHERE "botReminderAt" IS NOT NULL`);
  },
  down: async (queryInterface: QueryInterface) => {
    await queryInterface.removeColumn("Tickets", "botReminderCount");
  }
};
