import { QueryInterface, DataTypes } from "sequelize";

// Instagram: every comment the webhook brings on the posts of a connection (not only the ones a trigger answered), so the team sees them
// and the moderation hides the ones with personal data (services/ChannelServices/InstagramModeration.ts). One row per comment (unique
// commentId): a webhook the Meta delivers twice is moderated and listed once.
module.exports = {
  up: async (queryInterface: QueryInterface) => {
    await queryInterface.createTable("InstagramComments", {
      id: { type: DataTypes.INTEGER, autoIncrement: true, primaryKey: true, allowNull: false },
      whatsappId: { type: DataTypes.INTEGER, allowNull: false, references: { model: "Whatsapps", key: "id" }, onDelete: "CASCADE" },
      commentId: { type: DataTypes.STRING(64), allowNull: false, unique: true },
      mediaId: { type: DataTypes.STRING(64), allowNull: true },
      fromId: { type: DataTypes.STRING(64), allowNull: false },
      username: { type: DataTypes.STRING(64), allowNull: true },
      text: { type: DataTypes.TEXT, allowNull: true },
      // the moderation: none | hidden | failed, and why (telefone, cpf, email, palavra); the reason never carries the data itself
      hideStatus: { type: DataTypes.STRING(12), allowNull: false, defaultValue: "none" },
      hiddenReason: { type: DataTypes.STRING(20), allowNull: true },
      createdAt: { type: DataTypes.DATE(6), allowNull: false },
      updatedAt: { type: DataTypes.DATE(6), allowNull: false }
    });
    await queryInterface.addIndex("InstagramComments", ["whatsappId", "createdAt"]);
  },
  down: async (queryInterface: QueryInterface) => {
    await queryInterface.dropTable("InstagramComments");
  }
};
