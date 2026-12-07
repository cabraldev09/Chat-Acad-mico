import { QueryInterface, DataTypes } from "sequelize";

// Publicações: the comment automation chosen with a scheduled post (words, public reply, private message, flow). When the post goes out,
// the system creates the "Comentário em post" trigger for the id the network gave (services/PostServices/PostAutomation.ts) and keeps it
// in triggerId. Only new columns, nothing changes in the ones that exist.
module.exports = {
  up: async (queryInterface: QueryInterface) => {
    await queryInterface.addColumn("SocialPosts", "automation", { type: DataTypes.TEXT, allowNull: true });
    await queryInterface.addColumn("SocialPosts", "triggerId", {
      type: DataTypes.INTEGER, allowNull: true, references: { model: "AutomationTriggers", key: "id" }, onDelete: "SET NULL"
    });
  },
  down: async (queryInterface: QueryInterface) => {
    await queryInterface.removeColumn("SocialPosts", "triggerId");
    await queryInterface.removeColumn("SocialPosts", "automation");
  }
};
