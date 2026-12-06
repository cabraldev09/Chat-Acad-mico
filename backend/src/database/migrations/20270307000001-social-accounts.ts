import { QueryInterface, DataTypes } from "sequelize";

// Publicações: the accounts of the networks that are only for publishing (TikTok today), which are not conversation channels and so
// do not live in Whatsapps (docs/PUBLICACOES.md). `config` keeps the tokens sealed (helpers/Secrets.ts sealConfig, the same seal as the
// channels). A post of such a network points to its account by SocialPosts.accountId (the posts of Instagram and of the Facebook Page
// keep using whatsappId). Only new table and new column.
module.exports = {
  up: async (queryInterface: QueryInterface) => {
    await queryInterface.createTable("SocialAccounts", {
      id: { type: DataTypes.INTEGER, autoIncrement: true, primaryKey: true, allowNull: false },
      // tiktok
      network: { type: DataTypes.STRING(20), allowNull: false },
      // the id of the account on the network (TikTok: open_id)
      externalId: { type: DataTypes.STRING(128), allowNull: false },
      name: { type: DataTypes.STRING(120), allowNull: true },
      avatarUrl: { type: DataTypes.STRING(600), allowNull: true },
      // JSON with the tokens (sealed), their validity and the scopes the person gave
      config: { type: DataTypes.TEXT, allowNull: false, defaultValue: "{}" },
      // CONNECTED | DISCONNECTED (the network refused the access: the person enters again)
      status: { type: DataTypes.STRING(20), allowNull: false, defaultValue: "CONNECTED" },
      // like Whatsapps.ownerId: empty = the institution's (administration); a person = connected by the coordination
      ownerId: { type: DataTypes.INTEGER, allowNull: true, references: { model: "Users", key: "id" }, onDelete: "SET NULL" },
      createdAt: { type: DataTypes.DATE(6), allowNull: false },
      updatedAt: { type: DataTypes.DATE(6), allowNull: false }
    });
    await queryInterface.addIndex("SocialAccounts", ["network", "externalId"], { unique: true });
    await queryInterface.addColumn("SocialPosts", "accountId", {
      type: DataTypes.INTEGER, allowNull: true, references: { model: "SocialAccounts", key: "id" }, onDelete: "SET NULL"
    });
  },
  down: async (queryInterface: QueryInterface) => {
    await queryInterface.removeColumn("SocialPosts", "accountId");
    await queryInterface.dropTable("SocialAccounts");
  }
};
