import { QueryInterface, DataTypes } from "sequelize";

// The renewals of the login (the "jrt" cookie): each refresh token is used once. A token used again after a short margin (a copy in someone
// else's hands) ends the whole chain of that login (its family), not only that cookie.
module.exports = {
  up: async (queryInterface: QueryInterface) => {
    const tables = (await queryInterface.showAllTables()).map((t: any) => (typeof t === "string" ? t : t.tableName));
    if (tables.includes("RefreshSessions")) return;
    await queryInterface.createTable("RefreshSessions", {
      id: { type: DataTypes.STRING(36), primaryKey: true, allowNull: false },
      userId: { type: DataTypes.INTEGER, allowNull: false, references: { model: "Users", key: "id" }, onUpdate: "CASCADE", onDelete: "CASCADE" },
      family: { type: DataTypes.STRING(36), allowNull: false },
      usedAt: { type: DataTypes.DATE, allowNull: true },
      revokedAt: { type: DataTypes.DATE, allowNull: true },
      expiresAt: { type: DataTypes.DATE, allowNull: false },
      createdAt: { type: DataTypes.DATE, allowNull: false },
      updatedAt: { type: DataTypes.DATE, allowNull: false }
    });
    await queryInterface.addIndex("RefreshSessions", ["family"]);
    await queryInterface.addIndex("RefreshSessions", ["userId"]);
    await queryInterface.addIndex("RefreshSessions", ["expiresAt"]);
  },
  down: async (queryInterface: QueryInterface) => {
    await queryInterface.dropTable("RefreshSessions");
  }
};
