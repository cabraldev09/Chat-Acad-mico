import { QueryInterface, DataTypes } from "sequelize";

// The conversation that started by answering a campaign with an AI agent: which campaign (campaignId) and until when its agent answers it
// (campaignUntil, 7 days after the reply). Only new nullable columns, no index and no update of the existing rows.
module.exports = {
  up: async (queryInterface: QueryInterface) => {
    const cols: any = await queryInterface.describeTable("Tickets");
    if (!cols.campaignId) await queryInterface.addColumn("Tickets", "campaignId", { type: DataTypes.INTEGER, allowNull: true });
    if (!cols.campaignUntil) await queryInterface.addColumn("Tickets", "campaignUntil", { type: DataTypes.DATE, allowNull: true });
  },
  down: async (queryInterface: QueryInterface) => {
    await queryInterface.removeColumn("Tickets", "campaignUntil");
    await queryInterface.removeColumn("Tickets", "campaignId");
  }
};
