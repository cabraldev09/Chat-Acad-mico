import { QueryInterface, DataTypes } from "sequelize";

// Publicações: the posts the team prepares and schedules for the social networks (docs/PUBLICACOES.md). One row per post, for any
// network: `network` says which one ("instagram" today; Facebook Pages and TikTok come in later as other values) and `options` keeps
// what only that network uses (JSON), so a new network needs no new column. The queue columns (attempts, nextAttemptAt, claimedAt,
// progress) are the publisher's (services/PostServices/PublishQueue.ts): `progress` remembers the containers already created and
// whether the publish call was made, so a retry never publishes the same post twice.
module.exports = {
  up: async (queryInterface: QueryInterface) => {
    await queryInterface.createTable("SocialPosts", {
      id: { type: DataTypes.INTEGER, autoIncrement: true, primaryKey: true, allowNull: false },
      network: { type: DataTypes.STRING(20), allowNull: false, defaultValue: "instagram" },
      // the connection (an Instagram account today); empty while it is a draft
      whatsappId: { type: DataTypes.INTEGER, allowNull: true, references: { model: "Whatsapps", key: "id" }, onDelete: "SET NULL" },
      // image | carousel | reel | story
      kind: { type: DataTypes.STRING(20), allowNull: false, defaultValue: "image" },
      caption: { type: DataTypes.TEXT, allowNull: true },
      firstComment: { type: DataTypes.TEXT, allowNull: true },
      // [{ file, type: "image" | "video", name }]: files of the public folder, sent to the network by a signed public address
      media: { type: DataTypes.TEXT, allowNull: false, defaultValue: "[]" },
      // what only one network uses (JSON)
      options: { type: DataTypes.TEXT, allowNull: false, defaultValue: "{}" },
      // draft | scheduled | publishing | published | failed
      status: { type: DataTypes.STRING(12), allowNull: false, defaultValue: "draft" },
      scheduledAt: { type: DataTypes.DATE, allowNull: true },
      publishedAt: { type: DataTypes.DATE, allowNull: true },
      externalId: { type: DataTypes.STRING(64), allowNull: true },
      permalink: { type: DataTypes.STRING(300), allowNull: true },
      error: { type: DataTypes.STRING(500), allowNull: true },
      // the first comment, published right after the post: none | sent | failed
      firstCommentStatus: { type: DataTypes.STRING(12), allowNull: false, defaultValue: "none" },
      attempts: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },
      nextAttemptAt: { type: DataTypes.DATE, allowNull: true },
      claimedAt: { type: DataTypes.DATE, allowNull: true },
      progress: { type: DataTypes.TEXT, allowNull: false, defaultValue: "{}" },
      poloId: { type: DataTypes.INTEGER, allowNull: true, references: { model: "Polos", key: "id" }, onDelete: "SET NULL" },
      createdBy: { type: DataTypes.INTEGER, allowNull: true, references: { model: "Users", key: "id" }, onDelete: "SET NULL" },
      createdAt: { type: DataTypes.DATE(6), allowNull: false },
      updatedAt: { type: DataTypes.DATE(6), allowNull: false }
    });
    await queryInterface.addIndex("SocialPosts", ["status", "nextAttemptAt"]);
    await queryInterface.addIndex("SocialPosts", ["scheduledAt"]);
  },
  down: async (queryInterface: QueryInterface) => {
    await queryInterface.dropTable("SocialPosts");
  }
};
