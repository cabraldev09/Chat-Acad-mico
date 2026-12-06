import { QueryInterface, DataTypes } from "sequelize";

// Instagram: what the "Comentário no Instagram" triggers did with each comment (the public reply, the private message and the flow
// that starts when the person answers). One row per comment (unique commentId): a webhook the Meta delivers twice is handled once.
// services/ChannelServices/InstagramComments.ts.
module.exports = {
  up: async (queryInterface: QueryInterface) => {
    await queryInterface.createTable("InstagramCommentActions", {
      id: { type: DataTypes.INTEGER, autoIncrement: true, primaryKey: true, allowNull: false },
      whatsappId: { type: DataTypes.INTEGER, allowNull: false, references: { model: "Whatsapps", key: "id" }, onDelete: "CASCADE" },
      triggerId: { type: DataTypes.INTEGER, allowNull: true, references: { model: "AutomationTriggers", key: "id" }, onDelete: "SET NULL" },
      commentId: { type: DataTypes.STRING(64), allowNull: false, unique: true },
      mediaId: { type: DataTypes.STRING(64), allowNull: true },
      fromId: { type: DataTypes.STRING(64), allowNull: false },
      username: { type: DataTypes.STRING(64), allowNull: true },
      text: { type: DataTypes.TEXT, allowNull: true },
      publicReply: { type: DataTypes.TEXT, allowNull: true },
      // sent | failed | none
      publicStatus: { type: DataTypes.STRING(12), allowNull: false, defaultValue: "none" },
      dmStatus: { type: DataTypes.STRING(12), allowNull: false, defaultValue: "none" },
      error: { type: DataTypes.STRING(300), allowNull: true },
      // the flow that starts when the person answers the private message (within 7 days)
      flowId: { type: DataTypes.INTEGER, allowNull: true },
      flowStartedAt: { type: DataTypes.DATE, allowNull: true },
      createdAt: { type: DataTypes.DATE(6), allowNull: false },
      updatedAt: { type: DataTypes.DATE(6), allowNull: false }
    });
    await queryInterface.addIndex("InstagramCommentActions", ["triggerId", "createdAt"]);
    await queryInterface.addIndex("InstagramCommentActions", ["whatsappId", "fromId", "createdAt"]);
  },
  down: async (queryInterface: QueryInterface) => {
    await queryInterface.dropTable("InstagramCommentActions");
  }
};
