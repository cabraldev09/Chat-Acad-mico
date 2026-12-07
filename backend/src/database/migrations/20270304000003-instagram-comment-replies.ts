import { QueryInterface, DataTypes } from "sequelize";

// Instagram: the "Comentários" of a connection, where the team answers a comment in public or in private (services/ChannelServices/
// InstagramCommentInbox.ts). The Meta allows ONE private reply per comment, within 7 days: privateReplyAt is that lock.
module.exports = {
  up: async (queryInterface: QueryInterface) => {
    await queryInterface.addColumn("InstagramComments", "publicReply", { type: DataTypes.TEXT, allowNull: true });
    await queryInterface.addColumn("InstagramComments", "publicReplyAt", { type: DataTypes.DATE, allowNull: true });
    await queryInterface.addColumn("InstagramComments", "privateReplyAt", { type: DataTypes.DATE, allowNull: true });
    // who answered (the last answer from the screen)
    await queryInterface.addColumn("InstagramComments", "repliedBy", { type: DataTypes.INTEGER, allowNull: true, references: { model: "Users", key: "id" }, onDelete: "SET NULL" });
  },
  down: async (queryInterface: QueryInterface) => {
    await queryInterface.removeColumn("InstagramComments", "repliedBy");
    await queryInterface.removeColumn("InstagramComments", "privateReplyAt");
    await queryInterface.removeColumn("InstagramComments", "publicReplyAt");
    await queryInterface.removeColumn("InstagramComments", "publicReply");
  }
};
