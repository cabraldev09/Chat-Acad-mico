import { QueryInterface, DataTypes } from "sequelize";

// Who answers the replies of a campaign and where: an AI agent with what it should do (aiAgentId, aiInstructions; the campaign keeps an
// internal flow of one "Etapa com IA" in flowId, a ChatFlow of kind "campaign" that no list of flows shows) and another number by QR Code
// where the conversation continues (replyWhatsappId).
module.exports = {
  up: async (queryInterface: QueryInterface) => {
    const table: any = await queryInterface.describeTable("Campaigns");
    if (!table.aiAgentId) await queryInterface.addColumn("Campaigns", "aiAgentId", { type: DataTypes.INTEGER, allowNull: true });
    if (!table.aiInstructions) await queryInterface.addColumn("Campaigns", "aiInstructions", { type: DataTypes.TEXT, allowNull: true });
    if (!table.replyWhatsappId) await queryInterface.addColumn("Campaigns", "replyWhatsappId", { type: DataTypes.INTEGER, allowNull: true });
  },
  down: async (queryInterface: QueryInterface) => {
    await queryInterface.removeColumn("Campaigns", "replyWhatsappId");
    await queryInterface.removeColumn("Campaigns", "aiInstructions");
    await queryInterface.removeColumn("Campaigns", "aiAgentId");
  }
};
